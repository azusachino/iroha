# ADR-0015: Read-only MCP endpoint and per-client agent credentials

- Status: Proposed (owner aligned on multi-agent revocable tokens and full read-only scope including expenses on 2026-12-16; cross-reviewed by Gemini 4 Neon High on 2026-12-16)
- Date: 2026-12-16
- Scope: `POST /mcp` on `iroha-server`, `tb_mcp_credentials`, `/api/v1/admin/mcp-credentials`, `iroha-admin mcp-token`, and the ADR-0008 non-browser credential boundary

## Context

[ADR-0008](0008-health-auto-export-http-intake.md) established Iroha's single-owner authentication model: private `/api/v1/*` routes require an interactive browser session, `POST /api/v1/intake/health` is the sole non-browser credentialed route, and any future non-browser client requires a separately approved design.

Personal agents now need live, structured read access to Iroha's canonical records — activities, sleep, daily recovery vitals, metric series, multimedia history, monthly reports, and expenses — to draft exercise and gym plans, give sleep advice, recommend books/anime/manga/games, and ground plans in spending history.
Multiple agents will consume this surface concurrently:

- **Luna** (in-cluster Telegram secretary bot), and
- **Tailnet desktop and coding agents** (`claude`, `agy`, `pi`) running on the owner's machines.

Iroha remains the evidence-derived personal data cockpit; drafted plans, training logs, and notes belong in Apricot or the agent's workspace rather than being written back into Iroha.

## Decision

1. **Expose a stateless Streamable HTTP MCP endpoint at `POST /mcp` outside `/api/v1`.**
   - Mount `POST /mcp` directly on `iroha-server`'s top-level Chi router using `github.com/modelcontextprotocol/go-sdk` with `StreamableHTTPOptions{Stateless: true, JSONResponse: true}`.
   - Placing `/mcp` outside `/api/v1` bypasses browser session, CSRF, and CORS middleware cleanly; `GET /mcp` and `DELETE /mcp` return `405 Method Not Allowed` (`Allow: POST`).
   - Reject any request carrying an `Origin` header with `403 Forbidden` (MCP Streamable HTTP DNS-rebinding defense; all clients are non-browser agents).
   - `iroha-web`'s `Caddyfile` must never proxy `/mcp`; requests to `https://iroha.azusachino.com/mcp` continue to receive the SPA shell.
   - **Tailnet routing:** expose `https://iroha.h.azusachino.com/mcp` via a **separate** `websecure`-only Traefik `IngressRoute` (`entryPoints: [websecure]`, `tls: {}`, `iroha-strip-forwarded-client`) so plain HTTP (`entryPoints: [web]`) never routes to `iroha-server`.
   - **In-cluster routing for Luna:** route Luna directly to `http://iroha-server.harus-core/mcp` with narrow `NetworkPolicy` egress/ingress rules between `harus-tools/app=luna` and `harus-core/app=iroha-server:8080` (matching Luna's existing `memos` and `searxng` in-cluster links, since Luna's egress policy intentionally blocks `100.64.0.0/10` tailnet CGNAT). Never honor `Cf-Connecting-Ip` on `/mcp`, so Luna's `scratch-bash` sidecar cannot forge client IPs and has no access to `LUNA_IROHA_MCP_TOKEN`.
   - Stateless JSON-response mode supports both standard MCP clients (`initialize` -> `tools/list` -> `tools/call`) and Luna's direct `fetch` calls (sending `MCP-Protocol-Version`) without SSE session affinity.

2. **Authenticate `/mcp` with per-client, revocable, DB-backed bearer credentials.**
   - Mirror `pkg/intakecredential` in a dedicated `pkg/mcpcredential` service backed by a separate `tb_mcp_credentials` table (`id`, `name`, `token_sha256`, `created_at`, `last_used_at`, `revoked_at`, with `CHECK` constraints matching `00021_intake_credentials.up.sql`) and prefixed IDs (`ids.MCPCredentialPrefix = "mcpcred"`).
   - Issue 256-bit random tokens prefixed with `iroha_mcp_` (`iroha_mcp_` + base64url(32 random bytes)), storing only the SHA-256 hex verifier and returning the plaintext once.
   - Manage credentials through the authenticated owner admin API (`/api/v1/admin/mcp-credentials`), the admin web UI, and `iroha-admin mcp-token {issue|list|revoke}`.
   - Fail closed: if no active MCP credential exists (or the verifier is nil), `/mcp` returns `503 Service Unavailable`; missing, malformed, revoked, or unknown tokens return `401 Unauthorized` with `WWW-Authenticate: Bearer realm="iroha-mcp"`.
   - Throttle `last_used_at` updates (`WHERE id = ? AND (last_used_at IS NULL OR last_used_at < now() - interval '5 minutes')`) so bursty parallel MCP tool calls do not serialize row locks or churn WAL on a read-only surface.
   - Issuing a new credential leaves existing credentials active so rotations overlap cleanly; revoking one agent's token immediately cuts off only that client.

3. **Keep `/mcp` strictly read-only across all personal domains, including expenses.**
   - Mount only coarse, bounded, aggregate-capable read tools backed by Iroha's domain services (`briefing`, `activities`, `sleep`, `daily`, `metricseries`, `media`, `expenses`, `reports`).
   - Annotate every tool with `mcp.ToolAnnotations{ReadOnlyHint: true, DestructiveHint: ptr(false), IdempotentHint: true, OpenWorldHint: ptr(false)}` and register via `mcp.AddTool[In, Out]` so `OutputSchema` and `StructuredContent` (with JSON text fallback) are populated automatically.
   - Mount zero write, admin, sync, intake, or account tools on `/mcp`.
   - Include expenses (`iroha_expenses`, plus full `iroha_monthly_report` and optional `expenses` briefing contributor) so agents can produce budget-aware plans and recommendations.
   - All MCP credentials share the same full read-only scope in V1. Per-domain scopes may be added later as a column on `tb_mcp_credentials` if a lower-trust client is introduced.

4. **Bound database load and preserve freshness.**
   - Cap request bodies at 64 KiB via `http.MaxBytesReader`.
   - Run credential verification **before** applying failed-auth IP rate limits: every tailnet client arrives behind Traefik's single Pod IP (`r.RemoteAddr`), so gating before verification would let one bad token lock out all valid agents. Apply a per-credential budget (`60/min` keyed by credential ID) to verified requests, and apply the `10/min` failed-auth limiter only to unauthenticated/invalid-token requests.
   - Bypass the `/api/v1` HTTP read cache (`pkg/httpapi/read_cache.go`) by calling domain services in-process, ensuring immediate freshness after HAE, media, or expense imports.
   - Run report tools inside `ReadCacheInterceptor.Snapshot(ctx, cache.NamespaceReports)` (`REPEATABLE READ READ ONLY` per [ADR-0004](0004-cache-correctness-and-report-reads.md)) with services bound via `WithDB(tx)`.

## Alternatives considered

### Single static `IROHA_MCP_TOKEN` environment variable

Rejected.
A shared static token forces Luna and every tailnet machine to carry the same secret, making per-client revocation impossible without rotating every consumer and restarting `iroha-server`.

### Routing Luna through `https://iroha.h.azusachino.com/mcp`

Rejected after inspecting `vendor/harus-k3s/05-tools/luna/networkpolicy.yaml`.
Luna's egress policy intentionally blocks `100.64.0.0/10` (where CoreDNS resolves `*.h.azusachino.com`), and widening egress to Traefik would expose every other tailnet app (Vaultwarden, Memos, Beszel) to `scratch-bash`. Direct in-cluster `http://iroha-server.harus-core/mcp` with narrow NetworkPolicy rules matches Luna's existing Memos/SearXNG pattern, while ignoring `Cf-Connecting-Ip` on `/mcp` removes the header-spoofing vector at the source.

### Reusing `tb_intake_credentials` with a kind column

Rejected.
Keeping HAE intake (`iroha_hae_`, write-only intake) and MCP read credentials (`iroha_mcp_`, read-only queries) in separate tables, packages, and prefixes makes cross-use between intake and read surfaces structurally impossible.

### Excluding expenses from MCP

Rejected by the owner on 2026-12-16.
Budget-aware exercise, lifestyle, and multimedia recommendations benefit from spending summaries, and the owner controls every issued MCP credential on the tailnet.

### Exposing write-back tools (notes, ratings, plans)

Rejected.
Iroha's canonical records are evidence-derived projections (ADR-0001). Drafted plans and notes belong in Apricot or the agent's workspace.

## Consequences

- [ADR-0008](0008-health-auto-export-http-intake.md) is amended to permit a second non-browser credential class (`tb_mcp_credentials`) scoped exclusively to read-only `POST /mcp` on the tailnet and in-cluster surfaces.
- `iroha-server` adds one forward SQLx migration (`00033_mcp_credentials`), `pkg/mcpcredential`, `pkg/mcpserver`, admin credential endpoints, and `iroha-admin mcp-token`.
- `TestActiveRouteInventory` and `docs/contracts/openapi.yaml` (using OpenAPI 3.1 type unions, no `nullable`) must register `POST /mcp` and `/api/v1/admin/mcp-credentials`.
- Public reachability guarantees remain intact: `iroha.azusachino.com/mcp` serves the SPA shell, `http://iroha.h.azusachino.com/mcp` hits `iroha-web` (never `iroha-server`), and `hae.azusachino.com/mcp` returns `404`.
- Detailed tool schemas, bounds, and client wiring live in [docs/mcp-server.md](../mcp-server.md).

## References

- [ADR-0004](0004-cache-correctness-and-report-reads.md), report snapshot isolation (`REPEATABLE READ READ ONLY`)
- [ADR-0008](0008-health-auto-export-http-intake.md), single-owner authentication and non-browser credential boundary
- [ADR-0012](0012-multilingual-i18n-taxonomy-and-native-title-preference.md), multilingual media titles
- [docs/mcp-server.md](../mcp-server.md), full MCP endpoint and tool specification
