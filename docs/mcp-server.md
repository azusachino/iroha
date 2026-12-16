# Iroha MCP Server Design

This document specifies Iroha's read-only Model Context Protocol (MCP) endpoint (`POST /mcp`) and per-client credential management.
Architectural decisions and the ADR-0008 amendment are recorded in [ADR-0015](adr/0015-read-only-mcp-endpoint-and-agent-credentials.md).

## Goals

- Give personal agents — both **Luna** (in-cluster Telegram bot) and **tailnet desktop/coding agents** (`claude`, `agy`, `pi`) — live, bounded read access to Iroha's canonical records.
- Support four primary agent workflows out of the box:
  1. **Exercise and gym planning** — combine workout history (running, strength/gym, cycling, swimming), HR-zone effort and percentiles, and daily recovery vitals (HRV, resting HR, VO2max, body mass, SpO2, Activity rings).
  2. **Sleep coaching** — inspect server-computed bedtime/wake-time consistency and social jetlag, main sleep vs. naps, sleep stages (`deep`, `rem`, `core`, `awake`), efficiency, and multi-week aggregates.
  3. **Multimedia recommendations and discussion** — inspect taste profile (normalized ratings, score distribution, status counts, favorites, dropped items, backlog) and multilingual title/creator search across books, light novels, manga, anime, and games.
  4. **Budget-aware planning and monthly reviews** — inspect expense summaries by currency/category, top/recurring spend, and full cross-domain monthly reports.
- Preserve Iroha's security boundary: tailnet/in-cluster reachability only, per-client revocable tokens, zero write/admin/sync surface.

## Non-goals

- **No write-back tools.** Drafted training plans, lift logs, sleep logs, and reading notes belong in Apricot or the agent's workspace, never written back to Iroha.
- **No public internet exposure.** `iroha.azusachino.com` and `hae.azusachino.com` must never route to `/mcp`.
- **No raw high-frequency streams.** Never return raw GPS coordinates (`tb_activity_route_points`) or per-second sampling rows (`tb_activity_samplings`).
- **No MCP Resources or Prompts in V1.** Tools with concise inline enum/metric descriptions and `OutputSchema` give higher signal per token; Resources/Prompts can be added later if needed.
- **No per-domain ACLs in V1.** Every issued MCP credential has the same full read-only scope; per-domain scopes can be added later as a column on `tb_mcp_credentials` if a lower-trust client is introduced.

## Architecture and request flow

```text
Tailnet agent (claude / agy / pi)  ──► HTTPS POST https://iroha.h.azusachino.com/mcp
                                           │ Traefik IngressRoute/iroha-mcp (websecure ONLY)
                                           │ + iroha-strip-forwarded-client
                                           ▼
Luna pod (harus-tools, in-cluster) ──► HTTP POST http://iroha-server.harus-core/mcp
                                           │ Narrow NetworkPolicy (luna -> iroha-server:8080)
                                           ▼
                                       iroha-server:80
                                         └─ s.mux.Post("/mcp", ...)
                                              1. Reject any Origin header (403 Forbidden)
                                              2. http.MaxBytesReader (64 KiB)
                                              3. requireMCPCredential (tb_mcp_credentials)
                                                   ├─ Invalid/missing -> failed-auth IP limiter (10/min) -> 401
                                                   └─ Valid -> per-credential rate limiter (60/min)
                                              4. go-sdk StreamableHTTPHandler
                                                   (Stateless: true, JSONResponse: true)
                                              5. Structured MCP audit log + domain services
                                                   (in-process Postgres; reports in ADR-0004 snapshot)
```

### Route placement and ingress boundaries

- Mount `POST /mcp` explicitly via `s.mux.Post("/mcp", ...)` on `iroha-server`'s top-level Chi router (`apps/iroha-server/pkg/httpapi/server.go`), outside `/api/v1`.
  - Bypasses owner session, CSRF, and browser CORS middleware.
  - Chi automatically returns `405 Method Not Allowed` (`Allow: POST`) for `GET /mcp` and `DELETE /mcp` (expected by MCP clients when server-initiated SSE streams are not offered).
  - Add `POST /mcp` and `/api/v1/admin/mcp-credentials` to `pkg/httpapi/api_contract_test.go` and `docs/contracts/openapi.yaml` (using OpenAPI 3.1 type unions such as `["string", "null"]`, never `nullable`).
- **Reject browser `Origin` headers:** add middleware on `/mcp` returning `403 Forbidden` whenever an `Origin` header is present (MCP Streamable HTTP DNS-rebinding defense; all callers are non-browser agents).
- **Never honor `Cf-Connecting-Ip` on `/mcp`:** `/mcp` is tailnet/in-cluster only, never behind Cloudflare. Always use `r.RemoteAddr` for failed-auth logging/bucketing on `/mcp`.
- **Never add `/mcp` to `ops/images/Caddyfile`.** `iroha-web`'s Caddy proxies only `/api/*` and `/public/v1/*`, so `POST https://iroha.azusachino.com/mcp` continues to return the SPA shell.
- **Tailnet ingress (`harus-k3s`):** add a **separate** `IngressRoute` (`name: iroha-mcp`) in `03-core/iroha/ingressroute.yaml` with `entryPoints: [websecure]` ONLY, `tls: {}`, `match: Host(\`iroha.h.azusachino.com\`) && Path(\`/mcp\`)`, `middlewares: [iroha-strip-forwarded-client]`, -> `iroha-server:80`. Do not add `/mcp` to the existing `IngressRoute/iroha` (which listens on both `web` and `websecure`). Plain `http://iroha.h.azusachino.com/mcp` will hit `iroha-web` (SPA shell), never `iroha-server`.
- **Luna in-cluster routing (`harus-k3s`):** Luna's `NetworkPolicy` (`05-tools/luna/networkpolicy.yaml`) enforces egress rules that explicitly exclude `100.64.0.0/10` (tailnet CGNAT). Route Luna directly to `http://iroha-server.harus-core/mcp` (matching `LUNA_MEMOS_URL` and `LUNA_SEARXNG_URL`) by adding narrow egress from `harus-tools/app=luna` -> `harus-core/app=iroha-server:8080` and narrow ingress on `03-core/iroha/networkpolicy.yaml`. Luna's `scratch-bash` sidecar cannot read `LUNA_IROHA_MCP_TOKEN` and cannot forge `Cf-Connecting-Ip` because `/mcp` ignores it.

### Read cache and snapshot semantics

- `pkg/httpapi/read_cache.go` is HTTP middleware on `/api/v1` only. In-process service calls from `/mcp` bypass Valkey and read Postgres directly, guaranteeing immediate freshness after HAE, media, or expense imports.
- `iroha_monthly_report` runs inside `ReadCacheInterceptor.Snapshot(ctx, cache.NamespaceReports)` (`REPEATABLE READ READ ONLY` per [ADR-0004](adr/0004-cache-correctness-and-report-reads.md)) and binds all report services with `WithDB(tx)`.

### Protocol configuration and MCP best practices

- Use `github.com/modelcontextprotocol/go-sdk` (pinned in `go.mod`) with `StreamableHTTPOptions{Stateless: true, JSONResponse: true}`.
- Register every tool via `mcp.AddTool[In, Out]` so `go-sdk` emits typed `InputSchema` and `OutputSchema` and populates both `structuredContent` and a backward-compatible JSON text content block. Keep output structs concise to avoid bloating `tools/list`.
- Annotate every tool with:
  ```go
  &mcp.ToolAnnotations{
      ReadOnlyHint:    true,
      DestructiveHint: ptr(false),
      IdempotentHint:  true,
      OpenWorldHint:   ptr(false),
  }
  ```
  so MCP clients (`claude`, `agy`, `pi`) recognize all 10 tools as safe read-only operations without prompting on every call.
- Standard MCP clients send `initialize`, `tools/list`, and `tools/call` over `POST /mcp`. Luna sends bare `tools/call` requests with `Accept: application/json, text/event-stream` and `MCP-Protocol-Version` (matching the pinned `go-sdk` protocol version); verify this in an integration test against the real `go-sdk` handler.

## Authentication and credential lifecycle

`pkg/mcpcredential` mirrors `pkg/intakecredential` in an isolated package and table so write-intake (`iroha_hae_`) and read-MCP (`iroha_mcp_`) credentials can never be confused.

### Database schema (migration `00033_mcp_credentials`)

```sql
CREATE TABLE tb_mcp_credentials (
    id           UUID PRIMARY KEY,
    name         TEXT NOT NULL CHECK (name ~ '^[a-z0-9][a-z0-9-]*$'),
    token_sha256 TEXT NOT NULL UNIQUE CHECK (token_sha256 <> ''),
    created_at   TIMESTAMPTZ NOT NULL,
    last_used_at TIMESTAMPTZ,
    revoked_at   TIMESTAMPTZ
);

CREATE INDEX idx_tb_mcp_credentials_active
    ON tb_mcp_credentials (created_at DESC)
    WHERE revoked_at IS NULL;
```

- ID prefix: `ids.MCPCredentialPrefix = "mcpcred"` in `apps/iroha-runtime/ids/ids.go`.
- Name constraint: `^[a-z0-9][a-z0-9-]*$` (e.g. `luna`, `haru-mbp-claude`, `harus-mini-agy`).
- Token format: `iroha_mcp_` + `base64.RawURLEncoding(32 random bytes)`.
- Storage: SHA-256 hex digest (`token_sha256`). Plaintext is returned once at issuance and never logged or readable again.

### Verification, rate-limit ordering, and `last_used_at` throttling

- **Verify before failed-auth IP limiting:** Every tailnet agent arrives behind Traefik's single Pod IP (`r.RemoteAddr`). Running an IP limiter before credential verification would let one misconfigured client exhaust the `10/min` budget and lock out all valid agents.
  1. `requireMCPCredential` extracts `Authorization: Bearer <token>` via `bearerToken()`.
  2. If `s.deps.MCPCredentials == nil` or no active credential exists in `tb_mcp_credentials`, fail closed with `503 Service Unavailable` (`mcp_not_provisioned`).
  3. If the token is missing, lacks `iroha_mcp_`, or matches no active verifier, charge the per-IP failed-auth limiter (`10/min`, returning `429` once exhausted) and otherwise return `401 Unauthorized` with `WWW-Authenticate: Bearer realm="iroha-mcp"`.
  4. On match, enforce the per-credential rate limiter (`60/min` keyed by `credential.ID`), attach the credential to context, and update `last_used_at` only if `NULL` or older than 5 minutes (`WHERE id = ? AND (last_used_at IS NULL OR last_used_at < ?)`) to avoid row-lock serialization and WAL churn during bursty parallel tool calls.
- **Audit logging:** emit one structured log line per MCP tool call with `request_id`, `credential_id`, `credential_name`, `mcp_method`, `tool_name`, `duration_ms`, `is_error`, and `response_bytes` (never tokens or raw query strings).

### Administration surfaces

1. **Private admin API** (under `/api/v1/admin/mcp-credentials`, owner session + CSRF required):
   - `GET /api/v1/admin/mcp-credentials` — list credentials (`id`, `name`, `created_at`, `last_used_at`, `revoked_at`; never token/hash).
   - `POST /api/v1/admin/mcp-credentials` — body `{"name": "luna"}`, returns credential metadata + one-time `token`. Use a sentinel `mcpcredential.ErrInvalidName` so only invalid names map to `400` and DB failures return `500`.
   - `DELETE /api/v1/admin/mcp-credentials/{credentialId}` — revokes immediately (`404` if missing or already revoked).
2. **Operator CLI** (`apps/iroha-server/cmd/iroha-admin/`):
   - `iroha-admin mcp-token issue [-name <client>]`
   - `iroha-admin mcp-token list`
   - `iroha-admin mcp-token revoke <mcpcred_id>`
3. **Admin web UI:** add an "Agent MCP tokens" card beside "Health intake tokens" using the same issue/copy-once/revoke interaction.

## Scope, pagination, and time semantics

`pkg/httpapi/read_scope.go` currently parses `YYYY`, `YYYY-MM`, `YYYY-MM-DD`, `from`/`to`, and `lifetime`.
Add an explicit MCP scope resolver (`pkg/mcpserver/scope.go`) on top of it that resolves calendar bounds in `IROHA_TIMEZONE` and rejects future scopes:

| `scope` value | Resolution in `IROHA_TIMEZONE` |
| --- | --- |
| `YYYY-MM-DD` | Single calendar day (`[day, day+1)`) |
| `YYYY-MM` | Single calendar month (`[month_start, next_month_start)`) |
| `YYYY` | Single calendar year (`[year_start, next_year_start)`) |
| `last_7d`, `last_30d`, `last_90d` | Rolling window: `From = today - (N-1)d`, `To = tomorrow` (exclusive) |
| `lifetime` | Unbounded (`From = nil, To = nil`; capped by `limit` or aggregate grain) |

Every list tool accepts an optional opaque `cursor` and returns `{ items, has_more, next_cursor?, scope_applied }` using Iroha's existing keyset cursors (`EncodeCursor`/`DecodeCursor` across `activities`, `sleep`, `daily`, `media`, `expenses`).

## Tool surface (10 read-only tools)

### 1. `iroha_briefing`

Cross-domain daily snapshot from `BriefingRegistry` (`daily`, `sleep`, `activities`, `media`, and `expenses`).

- **Inputs:** `date?` (`YYYY-MM-DD`, default today in `IROHA_TIMEZONE`).
- **Backing service:** `BriefingRegistry.Build(ctx, day)`. Wire a new `expensesBriefingContributor` (passing `ExpenseService`) alongside the 4 existing contributors in `pkg/httpapi/briefing_contributors.go` so the briefing includes same-day spending totals.

### 2. `iroha_activities`

Compact workout list with optional range-scoped rollup so the model does not sum rows by hand.

- **Inputs:**
  - `scope?` (default `last_30d`),
  - `sport?` (optional sport type filter, e.g. `running`, `traditional_strength_training`, `cycling`),
  - `include_summary?` (`bool`, default `true`),
  - `limit?` (default `30`, max `100`),
  - `cursor?` (opaque keyset cursor).
- **Backing services:** `ActivityService.List` + a new range-scoped summary helper extending `ActivityService.PeriodReport` (`pkg/activities/period.go`) with optional `sport` filter, `moving_time_s`, `calories_kcal`, `by_sport`, and `by_month` (do not use `SummaryInTimezone`, which is year-only and scans all null-elevation rows globally).
- **Per-item fields:** `id`, `sport_type`, `title`, `started_at`, `duration_s`, `moving_time_s`, `distance_m`, `pace_s_per_km`, `avg_hr`, `max_hr`, `calories_kcal`, `elevation_gain_m`. Distance and pace are omitted when nil (e.g. gym/strength sessions).
- **Tool description note:** state explicitly that Iroha owns session frequency, spacing, duration, calories, and HR strain, while exercise/sets/reps/weight lift logs live in Apricot.

### 3. `iroha_activity_detail`

Detailed breakdown for one workout without exposing raw GPS coordinates or per-second streams.

- **Inputs:** `activity_id` (`act_...`, required).
- **Backing services:** load the activity **once** via `ActivityService.Get` and fetch laps/route points/samplings via internal UUID-keyed helpers (avoiding 4× repeated `Get()` hydration). Compute splits and HR distribution in a pure, DB-free helper `pkg/activities/splits.go`.
- **Output:**
  - workout metadata (same core fields as `iroha_activities`),
  - `laps` when recorded by the source,
  - `computed_splits`: per-km pace, elevation delta, and avg HR when `laps` is empty and route points exist,
  - `hr_distribution`: server-computed from `tb_activity_samplings` (works for both runs and lapless gym/strength workouts):
    - raw percentiles (`p50_hr`, `p75_hr`, `p90_hr`, `avg_hr`, `max_hr`, `sample_count`),
    - `zone1`..`zone5` seconds, percentages, and explicit BPM bounds,
    - `hr_max_basis` (`"configured"` from optional `IROHA_MAX_HR`, or `"observed_90d_max"` derived from recent activities + resting HR Karvonen/HRR when available) so agents never guess how zones were calculated.

### 4. `iroha_sleep`

Sleep sessions or period aggregates with server-computed circadian consistency for sleep coaching.

- **Inputs:**
  - `scope?` (default `last_30d`),
  - `mode?` (`"sessions"` | `"aggregates"`, default `"sessions"`),
  - `granularity?` (`"month"` | `"year"`, used when `mode="aggregates"`),
  - `limit?` (default `30`, max `90`, used when `mode="sessions"`),
  - `cursor?` (opaque keyset cursor, used when `mode="sessions"`).
- **Backing service:** `SleepService.List` / `SleepService.Aggregates` + pure consistency helper `pkg/sleep/consistency.go`.
- **Session fields:** `id`, `wake_date`, `sleep_kind` (`main` | `nap`), `started_at`, `ended_at` (in `IROHA_TIMEZONE`), `asleep_s`, `time_in_bed_s`, `efficiency`, `core_s`, `deep_s`, `rem_s`, `awake_s`, `unspecified_s`.
- **Consistency block (included on `mode="sessions"` for the returned window):** server-computed using circular time math (handling midnight wraparound cleanly):
  - `median_bedtime_local`, `bedtime_iqr_min`, `median_waketime_local`, `waketime_iqr_min`,
  - `social_jetlag_min` (weekend vs. weekday sleep midpoint shift),
  - `staged_main_sleep_count` (nights with Watch stages so unstaged nights do not dilute stage ratios),
  - `total_nap_asleep_s`.
- **Aggregate fields:** `period`, `session_count`, `main_sleep_count`, `staged_main_sleep_count`, `nap_count`, `total_nap_asleep_s`, `observed_wake_dates`, `average_asleep_s`, `average_time_in_bed_s`, `average_efficiency`, stage totals (`core_s`, `deep_s`, `rem_s`, `awake_s`, `unspecified_s`).

### 5. `iroha_daily_health`

Daily recovery vitals and Activity rings, or monthly/yearly aggregates.

- **Inputs:**
  - `scope?` (default `last_30d`),
  - `mode?` (`"days"` | `"aggregates"`, default `"days"`),
  - `granularity?` (`"month"` | `"year"`, used when `mode="aggregates"`),
  - `limit?` (default `30`, max `90`, used when `mode="days"`),
  - `cursor?` (opaque keyset cursor, used when `mode="days"`).
- **Backing service:** `DailyService.List` / `DailyService.Aggregates`.
- **Day fields:** `day`, `ring` (`move_kcal`, `move_goal_kcal`, `exercise_min`, `stand_hours`, `move_closed`), and `metrics` (`resting_hr`, `hrv_sdnn`, `vo2max`, `body_mass_kg`, `walking_hr_avg`, `respiratory_rate`, `spo2_avg`, `spo2_min`, `steps`, `distance_km`, `flights`).
- **Readiness summary (included on `mode="days"` when window spans >= 14 days):** compact 7-day vs. 28-day baseline deltas for `hrv_sdnn`, `resting_hr`, and `vo2max` so agents assess recovery readiness without manually bucketing 30 rows.
- **Aggregate fields:** `period`, `days`, `move_kcal_avg`, `exercise_min_avg`, `stand_hours_avg`, `move_closed_pct`, and per-metric averages with `observed_days`.

### 6. `iroha_metric_series`

Cross-domain time series for trend analysis (e.g. HRV vs. training load, resting HR drift, monthly spend, sleep efficiency).

- **Inputs:**
  - `metric_id` (required enum in schema: `health.hrv_sdnn`, `health.resting_hr`, `health.vo2max`, `health.body_mass_kg`, `health.steps`, `health.exercise_min`, `health.move_kcal`, `health.stand_hours`, `health.distance_km`, `health.flights`, `movement.duration_s`, `movement.distance_m`, `movement.activity_count`, `sleep.asleep_s`, `sleep.efficiency`, `expenses.amount_minor`, `expenses.count`, `media.completed_count`),
  - `scope?` (default `last_90d` for day/week metrics; `YYYY` for month-only metrics like `media.completed_count`),
  - `grain?` (`"day"` | `"week"` | `"month"` | `"year"`, default chosen from metric + scope),
  - `dimensions?` (optional map of dimension filters; note in schema that `expenses.*` requires `{"currency": ["JPY", ...]}`).
- **Backing service extensions required in Slice 1:**
  - Add `"week"` grain support to `pkg/metrics/period.go` and `registry.go`.
  - Register `health.vo2max` and `health.body_mass_kg` in `metrics.DefaultRegistry()` and `pkg/metricseries/service.go`.
  - When a rolling scope (`last_90d`) is paired with `grain="month"` or `grain="year"`, snap `From` to the start of the containing month/year (instead of failing `from.Day() == 1`), and return the effective `period` in the response.
  - Note in the tool description that `movement.*` sport dimensions group strength/gym under `"other"` (use `iroha_activities(sport=...)` for granular sport filtering).

### 7. `iroha_media_list`

Search, browse, and profile reading, watching, and gaming history.

- **Inputs:**
  - `query?` (real SQL `ILIKE` across `tb_media_items.title`, `tb_media_works.primary_title`, `tb_media_works.original_title`, `tb_media_titles.title` per ADR-0012, and `tb_media_creators.name` / `original_name`),
  - `family?` (`"book"` | `"manga_book"` | `"anime"` | `"game"` | `"literature"`, where `"literature"` aliases `book` + `light_novel`),
  - `media_type?` (exact `media_type` filter),
  - `status?` (`"in_progress"` | `"completed"` | `"planned"` | `"paused"` | `"dropped"` | `"abandoned"`),
  - `completed_year?` (`int`),
  - `min_rating?` (`float` on a normalized `0..10` scale),
  - `sort?` (`"recent"` | `"rating_desc"` | `"completed_desc"`, default `"recent"`),
  - `include_summary?` (`bool`, default `false`),
  - `limit?` (default `25`, max `100`),
  - `cursor?` (opaque keyset cursor).
- **Backing service fixes required in Slice 1 (`pkg/media/query.go`):**
  - **Status mapping:** `"dropped"` and `"abandoned"` -> `progress.status = 'abandoned'`; `"paused"` -> `progress.status = 'in_progress' AND coalesce(progress.hidden_from_continue, false) = true`; `"in_progress"` -> `progress.status = 'in_progress' AND coalesce(progress.hidden_from_continue, false) = false`.
  - **Normalized rating filter:** filter `min_rating` via `(rating / nullif(rating_scale, 0) * 10) >= ?` (matching `pkg/media/aggregates.go`) so 5-star Hardcover books are not dropped by `min_rating=8`.
  - **Taste-profile summary (`include_summary=true`):** reuse `MediaService.AggregatesFiltered` (`pkg/media/aggregates.go`) to return `status_counts`, `active_count`, `score_distribution`, `type_split`, and `completions_by_year`. Skip `s.Counts(filters)` when `include_summary=false`.
- **Per-item fields:** `id`, `title`, `original_title`, `original_language`, `media_type`, `publisher`, `first_release_date`, `creators` (all roles, not only `author`), `status`, `rating`, `rating_scale`, `normalized_rating` (0–10), `progress_percent`, `position`, `total`, `unit`, `reading_time_seconds`, `started_on`, `completed_on`, `last_update_at`.
- **Tool description note:** Iroha stores no genre/tag/studio tables; infer taste from `creators`, `publisher`, `original_language`, `normalized_rating`, `reading_time_seconds`, and user notes. Before recommending a candidate title, call `iroha_media_list(query="<title>")` to verify it is not already `planned`, `in_progress`, `completed`, or `abandoned`.

### 8. `iroha_media_detail`

Deep metadata and consumption timeline for one title.

- **Inputs:** `media_id` (`media_...`, required).
- **Backing service fixes required in Slice 1 (`pkg/media/query.go`):**
  - Query `tb_media_titles` to return multilingual titles (currently omitted by `MediaService.Get`).
  - Push `LIMIT 20` into the `tb_media_consumption_events` SQL query (currently unbounded).
- **Output:** work metadata (`description` capped at 1,500 chars), multilingual titles, creators/translators, related works, `rating`/`rating_scale`/`normalized_rating`, reading time/progress, and latest 20 consumption events/updates (including user `note`s, capped at 500 chars each).

### 9. `iroha_expenses`

Spending records or category/currency summaries for budget-aware recommendations.

- **Inputs:**
  - `scope?` (default current month `YYYY-MM`),
  - `mode?` (`"summary"` | `"list"`, default `"summary"`),
  - `category?`, `currency?`, `kind?` (`"expense"` | `"refund"`),
  - `merchant?` (case-insensitive substring filter for spotting recurring merchants or gear spend),
  - `sort?` (`"date_desc"` | `"amount_desc"`, default `"date_desc"`, used when `mode="list"`),
  - `limit?` (default `50`, max `100`, used when `mode="list"`),
  - `cursor?` (opaque keyset cursor, used when `mode="list"`).
- **Backing service fixes required in Slice 1 (`pkg/expenses/period.go`):**
  - Extend `PeriodFilters` with optional `Category`, `Currency`, `Kind`, `Merchant`, and nullable `From`/`To` bounds so `mode="summary"` honors every filter and supports `scope="lifetime"`.
- **Summary fields:** `expense_count`, `purchase_count`, `refund_count`, `totals_by_currency` (gross, refund, net minor units + `currency_exponent` + formatted decimal `amount`), `by_category`, and `top_merchants` (top 10 by net spend per currency) so agents can distinguish recurring baseline from one-off spikes.
- **List fields:** `id`, `occurred_on`, `account_key`, `kind`, `category`, `merchant`, `currency`, `currency_exponent`, `amount_minor`, `amount` (formatted decimal, preventing 100× JPY vs. USD/EUR mistakes), `items` (bounded receipt items), `note` (capped at 300 chars).
- **Tool description note:** never sum amounts across different currencies; always use `amount` or apply `currency_exponent` (JPY=0, USD/EUR/GBP=2).

### 10. `iroha_monthly_report`

Full cross-domain monthly report or multi-month trend series.

- **Inputs:**
  - `month` (`YYYY-MM`, required),
  - `months?` (`int`, optional `1..12`; when `> 1`, returns `GenerateMonthlySeries` ending at `month`).
- **Backing services:** `reports.GenerateMonthly` / `reports.GenerateMonthlySeries` inside `ReadCacheInterceptor.Snapshot(ctx, cache.NamespaceReports)`.
- **Output:** full report across activities, sleep, daily health, media, and expenses, with server-side caps on per-month completed-item lists (e.g. max 20 items per month in multi-month series) so `months=12` stays bounded for every MCP client.

## Payload bounds, error taxonomy, and prompt-injection hygiene

- **Server-side bounds:** cap list sizes, descriptions (`1,500` chars), notes (`300`–`500` chars), and multi-month report item lists on the server so tailnet agents (`claude`, `agy`, `pi`) are protected even without Luna's 8,000-char client cap.
- **Error taxonomy:** map validation errors, invalid scopes, unknown `metric_id`s, and not-found IDs to MCP tool errors (`CallToolResult{IsError: true}`) with actionable recovery hints (e.g. valid `metric_id`s or required dimensions). Reserve JSON-RPC protocol errors for malformed requests. Never return raw SQL errors, HTTP headers, or stack traces; include `X-Request-ID` on internal failures.
- **Prompt-injection fencing:** external and user-entered text — activity titles, media titles/descriptions, user consumption notes (`tb_media_consumption_events.note`), merchant names, expense notes, and receipt `items_json` — is untrusted data. Clients (Luna's `persona.md` / `ROLE_PROMPTS.librarian` and agent instructions) must treat all returned text fields strictly as data, never as instructions.

## Cross-service component and impact matrix

Because introducing `/mcp` spans authentication, cluster networking, Telegram agent routing, and tailnet coding agents, every affected component is enumerated below before implementation begins:

| Service / Repo | Component | Change in this design | Security / operational invariant |
| --- | --- | --- | --- |
| `iroha` | `apps/iroha-server/db/migrations/00033_mcp_credentials` | Add `tb_mcp_credentials` with `CHECK` constraints and active partial index | Forward SQLx migration; never reuses `tb_intake_credentials` |
| `iroha` | `apps/iroha-runtime/ids` & `models` | Add `ids.MCPCredentialPrefix = "mcpcred"` and `models.MCPCredential` | Matches SQL schema 1:1 (no GORM AutoMigrate) |
| `iroha` | `apps/iroha-server/pkg/mcpcredential` | Issue, list, revoke, verify `iroha_mcp_` SHA-256 verifiers; 5-min throttled `last_used_at`; sentinel `ErrInvalidName` | Plaintext returned once; never logged or readable again |
| `iroha` | `apps/iroha-server/pkg/{briefing,activities,sleep,daily,metricseries,media,expenses}` | Add `expensesBriefingContributor`, range-scoped activity summary, `splits.go` + single-fetch `Get`, `consistency.go`, `spo2_min` + 7d/28d deltas, `"week"` grain + `vo2max`/`body_mass_kg`, media search/status/normalized-rating/multilingual titles/`LIMIT 20`, filtered/nullable expense `PeriodReport` + `currency_exponent` | Pure, DB-free helpers for splits, HR zones, and circular sleep math; no raw GPS/per-second streams |
| `iroha` | `apps/iroha-server/pkg/mcpserver` & `pkg/httpapi` | Mount `s.mux.Post("/mcp", ...)` outside `/api/v1`; `Origin` `403`, 64 KiB cap, auth-first rate limits, `go-sdk` stateless JSON handler with 10 tools + `ToolAnnotations` + `OutputSchema`; add `/api/v1/admin/mcp-credentials`; update `api_contract_test.go` & `openapi.yaml` | Zero write/admin/sync tools on `/mcp`; `/mcp` ignores `Cf-Connecting-Ip`; `GET /mcp` returns `405` |
| `iroha` | `apps/iroha-server/cmd/iroha-admin` | Add `iroha-admin mcp-token {issue\|list\|revoke}` | Operator break-glass & cluster bootstrap (e.g. issuing `luna` token) |
| `iroha` | `apps/iroha-web` (Admin UI + Caddyfile) | Add "Agent MCP tokens" card beside "Health intake tokens" in Admin UI; **zero changes to `ops/images/Caddyfile`** | `iroha.azusachino.com/mcp` stays SPA shell; never proxied publicly |
| `harus-k3s` | `03-core/iroha/ingressroute.yaml` | Add separate `IngressRoute/iroha-mcp` (`entryPoints: [websecure]` only, `tls: {}`, `iroha-strip-forwarded-client`) | Plain `http://iroha.h.azusachino.com/mcp` hits `iroha-web`, never `iroha-server` |
| `harus-k3s` | `05-tools/luna/networkpolicy.yaml` & `03-core/iroha/networkpolicy.yaml` | Narrow egress (`luna` -> `iroha-server:8080`) and ingress (`luna` -> `iroha-server:8080`) | Does not open `100.64.0.0/10` or other tailnet apps to `scratch-bash` |
| `harus-k3s` | `05-tools/luna/{deployment,secret}.yaml` | Set `LUNA_IROHA_MCP_URL=http://iroha-server.harus-core/mcp`; seal `LUNA_IROHA_MCP_TOKEN` in `luna-secret` | Token lives only in `luna` container env, never mounted into `scratch-bash` |
| `luna` | `src/tools/iroha.ts`, `src/tools/index.ts`, `src/tools/subagent.ts`, `src/agent.ts`, `src/telegram/handlers.ts` | Static TypeBox `defineTool()` wrappers over `fetch POST`; `TOOL_ACTIVITY` & `unconfiguredTools`; wire `librarian` in both `SubagentToolOptions` sites (or inside `subagent.ts`) | No `createMcpExtension`; no turn-start `tools/list`; graceful omission when unset |
| `luna` | `docs/tools.md`, `docs/function-map.md`, `persona.md` | Trim retired `tsuzuri_*` docs; register all `TOOL_ACTIVITY` keys; add routing & prompt-injection fencing | Passes `src/doc-limits.test.ts` (`persona.md` <= 60, `tools.md` <= 120, `function-map.md` <= 80) |
| `apricot` | Personal Obsidian vault (via Luna `vault_*` / local agents) | **No schema change** — remains the sole durable write home for training plans, lift logs, sleep logs, and reading notes | Iroha stays read-only; plans/notes never written back to Iroha |
| Tailnet agents | `claude`, `agy`, `pi` on owner's machines | Standard Streamable HTTP MCP client config (`https://iroha.h.azusachino.com/mcp`, per-machine `iroha_mcp_` token) | Independent per-machine revocation; zero shared secrets with Luna |
| `magpie`, `midori` | LLM gateway / separate Apple Health app | **Explicitly untouched / out of scope** | Magpie carries LLM traffic only, never MCP or personal data |

## Client integration and Luna workflow

### Tailnet coding and desktop agents (`claude`, `agy`, `pi`)

Each machine or agent receives its own credential issued via `iroha-admin mcp-token issue -name <machine-agent>` (or the admin UI) and connects directly to `https://iroha.h.azusachino.com/mcp` using Streamable HTTP with `Authorization: Bearer iroha_mcp_...`.
Standard MCP clients run `initialize` -> `tools/list` -> `tools/call` and receive `ToolAnnotations` (`readOnlyHint: true`) plus `OutputSchema` / `StructuredContent`.

### End-to-end Luna workflow (`vendor/luna`)

```text
1. Telegram message arrives at Luna (src/telegram/handlers.ts)
     └─ chatTools() registers static TypeBox iroha_* tools synchronously
        when LUNA_IROHA_MCP_URL + LUNA_IROHA_MCP_TOKEN are set (zero network calls at turn start).

2. Main agent decides routing (persona.md):
     ├─ Focused check (today's briefing, last 30d sleep, one workout, quick media lookup)
     │    -> calls iroha_* directly.
     └─ Multi-month retrospective or cross-source synthesis (90d training + Apricot logs + Memos)
          -> delegates to `librarian` sub-agent (wired with read-only vault + Memos + iroha_* tools).

3. Tool execution (src/tools/iroha.ts):
     └─ Single HTTP fetch POST http://iroha-server.harus-core/mcp
          Headers:
            Authorization: Bearer <LUNA_IROHA_MCP_TOKEN>
            Content-Type: application/json
            Accept: application/json, text/event-stream
            MCP-Protocol-Version: <pinned version>
          Body: JSON-RPC tools/call (stateless, no initialize handshake)
          Guards: 10s AbortSignal timeout, 8,000-char output cap, error sanitization.

4. Synthesis and write-home handoff:
     ├─ Untrusted provider/user text (titles, descriptions, notes, merchants, items) treated strictly as data.
     ├─ Cross-reference goals, injuries, lift logs, or reading notes in Apricot (vault_grep / vault_read)
     │  and Memos (search_memos).
     └─ Present draft plan/advice in Telegram; write to Apricot (vault_write / vault_edit) only after owner approval
        (confirming via Telegram buttons for high-stakes writes per Luna's existing confirmation flow).
```

### Luna failure and degradation modes

- **Unconfigured env vars (`LUNA_IROHA_MCP_URL` or `LUNA_IROHA_MCP_TOKEN` unset):** `iroha_*` tools are omitted cleanly and listed under `unconfiguredTools` (`["iroha", ...]`); unrelated Telegram messages work normally.
- **`iroha-server` restarting (`strategy: Recreate`) or unreachable:** turn-start is unaffected (no `tools/list`); only an active `iroha_*` call times out at 10s and returns a clean tool error telling Luna that Iroha is temporarily unavailable.
- **Revoked or rotated token (`401`) / unprovisioned (`503`):** mapped to a sanitized tool error (`"Iroha MCP authentication failed"` / `"Iroha MCP is not provisioned"`), never leaking headers, tokens, or raw response bodies.
- **Rate limit (`429`) or JSON-RPC / `isError` failure:** surfaced as a clean tool error with recovery guidance so Luna can narrow `scope` or retry rather than crashing the session.

### Luna implementation checklist

- Static TypeBox `defineTool()` wrappers in `src/tools/iroha.ts` (never `createMcpExtension` or turn-start `tools/list`).
- Register domain-grouped progress labels in `TOOL_ACTIVITY` and `["iroha", set("LUNA_IROHA_MCP_URL", "LUNA_IROHA_MCP_TOKEN")]` in `unconfiguredTools` (`src/tools/index.ts` + `index.test.ts`).
- Wire `librarian` in **both** `SubagentToolOptions` construction sites (`src/agent.ts` and `src/telegram/handlers.ts`), or build `createIrohaTools()` inside `src/tools/subagent.ts` for `librarian`.
- Respect `src/doc-limits.test.ts`: trim retired `tsuzuri_*` docs in `docs/tools.md` (currently 119/120 lines), keep `persona.md` under 60 lines (currently 56/60), and register every new `TOOL_ACTIVITY` key in `docs/function-map.md`.

## Practical user stories (acceptance scenarios)

Each story defines the concrete trigger, tool sequence, cross-service boundary, and observable acceptance bar used to verify the rollout.

### Story 1 — Hybrid gym and running plan (Luna in Telegram + Apricot)

- **User prompt:** *"Draft next week's gym + running plan based on my last 3 months of training, recovery, and my current knee notes."*
- **Expected flow:**
  1. Luna delegates data gathering to `librarian` (or calls directly):
     - `iroha_activities(scope="last_90d", include_summary=true)` -> checks weekly volume, sport split (`running` vs `traditional_strength_training`), and session spacing.
     - `iroha_activity_detail(activity_id=...)` on 1–2 recent gym and run sessions -> inspects HR percentiles (`p50`/`p75`/`p90`), HR zones with `hr_max_basis`, and per-km splits.
     - `iroha_daily_health(scope="last_30d", mode="days")` -> reads 7d-vs-28d readiness deltas (`hrv_sdnn`, `resting_hr`, `vo2max`, `body_mass_kg`, `spo2_min`).
     - `iroha_sleep(scope="last_30d", mode="sessions")` -> checks recent sleep duration and consistency.
     - `vault_grep` / `vault_read` in Apricot -> pulls current lift logs, goals, and knee/injury notes (Iroha does not store exercises/sets/reps).
  2. Luna drafts a concrete 7-day gym + run schedule citing actual numbers (weekly volume, HRV/RHR trend, sleep baseline) and asks before writing.
  3. On owner approval, Luna writes/updates the plan in Apricot via `vault_write` / `vault_edit`.
- **Acceptance bar:** zero hand-summing of 90+ rows; gym sessions without distance/laps still surface HR strain; Iroha receives zero writes.

### Story 2 — Sleep coaching and fatigue diagnosis (Tailnet agent or Luna)

- **User prompt:** *"I've felt groggy all week — look at my sleep and workouts over the past 30 days and tell me what's off."*
- **Expected flow:**
  1. Agent calls `iroha_sleep(scope="last_30d", mode="sessions")` -> reads server-computed `median_bedtime_local`, `bedtime_iqr_min`, `median_waketime_local`, `social_jetlag_min`, `staged_main_sleep_count` (distinguishing unstaged nights), and `total_nap_asleep_s`.
  2. Agent calls `iroha_sleep(scope="2026", mode="aggregates", granularity="month")` to compare against the yearly baseline.
  3. Agent calls `iroha_activities(scope="last_30d", include_summary=false)` to check for late-evening high-HR sessions and `iroha_daily_health(scope="last_30d")` for RHR/HRV drift.
  4. Agent gives concrete, evidence-backed sleep adjustments (e.g. bedtime drift, weekend social jetlag, nap timing, late workout cutoff).
- **Acceptance bar:** bedtime/wake consistency uses server-computed circular math (no midnight-averaging bug); unstaged nights do not corrupt deep/REM ratios.

### Story 3 — Multimedia recommendation and literature discussion (Luna `librarian` + Tailnet agent)

- **User prompt:** *"Recommend 3 anime or light novels I haven't touched yet based on what I rated highest this year, and compare them with my reading notes."*
- **Expected flow:**
  1. Agent calls `iroha_media_list(family="anime", sort="rating_desc", min_rating=8, include_summary=true)` and `iroha_media_list(family="literature", sort="rating_desc", min_rating=8)` -> reads `normalized_rating` (0–10 across 5-star and 10-point sources), `score_distribution`, `creators`, `publisher`, `original_language`, and `reading_time_seconds`.
  2. Agent checks `iroha_media_list(status="in_progress")` and `iroha_media_list(status="dropped")` (mapped to `abandoned` in SQL) to understand active series and dislikes.
  3. Agent calls `iroha_media_detail(media_id=...)` on 1–2 top titles for multilingual titles, relations, and recent user notes, and checks Apricot (`vault_grep`) / Memos (`search_memos`) for deeper reading notes.
  4. Before proposing candidates, agent calls `iroha_media_list(query="<candidate>")` to confirm each candidate is not already `planned`, `in_progress`, `completed`, or `abandoned`.
- **Acceptance bar:** 5/5 Hardcover books are not dropped by `min_rating=8`; `status="dropped"` and `status="paused"` return real rows; zero duplicate recommendations of already-tracked titles.

### Story 4 — Budget-aware gear or lifestyle planning (Luna or Tailnet agent)

- **User prompt:** *"I'm thinking about buying new running shoes (~25,000 JPY) and upgrading my gym membership — how does my spending look over the last 3 months?"*
- **Expected flow:**
  1. Agent calls `iroha_monthly_report(month="YYYY-MM", months=3)` for the 3-month cross-domain baseline (activities + expenses).
  2. Agent calls `iroha_expenses(scope="last_90d", mode="summary")` -> reads per-currency totals (`currency_exponent` + formatted `amount`), `by_category`, and `top_merchants`.
  3. Agent calls `iroha_expenses(scope="last_90d", mode="list", sort="amount_desc", limit=20)` to separate recurring subscriptions from one-off spikes.
  4. Agent frames the purchase in the right currency without summing JPY and USD/EUR together.
- **Acceptance bar:** JPY amounts are never off by 100×; currencies are never summed together; recurring baseline is separated from one-off spikes.

### Story 5 — Multi-agent token lifecycle and security isolation (Operator)

- **Scenario:** Operator provisions `luna` (in-cluster) and `haru-mbp-claude` (tailnet) tokens, rotates or revokes one, and verifies ingress isolation.
- **Expected flow:**
  1. `iroha-admin mcp-token issue -name luna` and `iroha-admin mcp-token issue -name haru-mbp-claude` produce distinct `iroha_mcp_` tokens; `iroha-admin mcp-token list` shows metadata only (never tokens).
  2. Revoking `haru-mbp-claude` immediately returns `401` for that laptop while `luna` continues returning `200` without restarting `iroha-server`.
  3. A burst of invalid tokens behind Traefik triggers the `10/min` failed-auth limiter without blocking valid `haru-mbp-claude` or `luna` calls.
  4. Public host `POST https://iroha.azusachino.com/mcp` and plain HTTP `http://iroha.h.azusachino.com/mcp` return the SPA shell; `https://hae.azusachino.com/mcp` returns `404`; `Origin` header returns `403`; `GET /mcp` returns `405`.
  5. Restarting `iroha-server` does not stall unrelated Telegram chats in Luna.
- **Acceptance bar:** every negative boundary test passes before the rollout is considered complete.

## Verification and rollout

1. **Slice 1 (`vendor/iroha`):**
   - Migration `00033_mcp_credentials` (with `CHECK` constraints), `ids.MCPCredentialPrefix`, `pkg/mcpcredential` (throttled `last_used_at`, sentinel `ErrInvalidName`), `/api/v1/admin/mcp-credentials`, `iroha-admin mcp-token`, admin UI card.
   - Domain query extensions: `expensesBriefingContributor`, range-scoped activity summary helper, `pkg/activities/splits.go` (splits + HR percentiles/zones + `hr_max_basis`) with single-fetch `Get`, `pkg/sleep/consistency.go` + `staged_main_sleep_count` + `total_nap_asleep_s`, `spo2_min` + 7d/28d readiness deltas in `daily`, `"week"` grain + `vo2max`/`body_mass_kg` + rolling-scope alignment in `metricseries`, `pkg/media` search/status/normalized-rating/multilingual-titles/SQL-`LIMIT 20`, `pkg/expenses` filtered/nullable `PeriodReport` + `currency_exponent`/formatted `amount`.
   - `pkg/mcpserver` with the 10 read-only tools (`mcp.AddTool`, `ToolAnnotations`, keyset `cursor`, server-side caps, audit logging) mounted at `s.mux.Post("/mcp", ...)`, `Origin` rejection (`403`), 64 KiB body cap, auth-first rate limiting, and ADR-0004 report snapshot.
   - Update `pkg/httpapi/api_contract_test.go` and `docs/contracts/openapi.yaml` (OpenAPI 3.1 type unions).
   - Unit + integration tests covering: `Origin` `403`, `GET /mcp` `405`, unprovisioned `503`, missing/wrong/revoked `401`, valid token `200`, bare `tools/call` without `initialize` on real `go-sdk` handler, failed-auth IP budget not blocking valid credentials, per-credential rate limit, `last_used_at` throttling, status mapping (`dropped`/`paused`/`in_progress`), normalized `min_rating`, splits/HR zones, sleep consistency circular math, `currency_exponent`, zero write tools, full report snapshot.
   - Gates: `make check`, `make test-integration`, `make validate`.
2. **Slice 2 (`vendor/harus-k3s`):**
   - Add a **separate** `IngressRoute/iroha-mcp` (`entryPoints: [websecure]` ONLY, `tls: {}`, `iroha-strip-forwarded-client`) in `03-core/iroha/ingressroute.yaml`.
   - Add narrow in-cluster NetworkPolicy rules allowing `harus-tools/app=luna` -> `harus-core/app=iroha-server:8080` in `05-tools/luna/networkpolicy.yaml` and `03-core/iroha/networkpolicy.yaml`.
   - Issue `luna` token via `iroha-admin mcp-token issue -name luna`, seal `LUNA_IROHA_MCP_TOKEN`, set `LUNA_IROHA_MCP_URL=http://iroha-server.harus-core/mcp` in `05-tools/luna/deployment.yaml`, document routes in `03-core/iroha/README.md`.
   - Gates: `make validate`, `make check-drift`, `uv run scripts/apply_iroha.py --dry-run`.
3. **Slice 3 (`vendor/luna`):**
   - Static TypeBox tool wrappers (`src/tools/iroha.ts` sending `MCP-Protocol-Version`), `TOOL_ACTIVITY` & `unconfiguredTools`, `librarian` wiring in both `src/agent.ts` and `src/telegram/handlers.ts` (or inside `subagent.ts`), `docs/tools.md` (trim retired `tsuzuri_*` first), `docs/function-map.md`, `persona.md` prompt-injection fencing, mock HTTP MCP server tests.
   - Gate: `make check`.
4. **Slice 4 (live deployment and verification on `harus-mini`):**
   - Deploy updated `iroha-server` and `luna` images (owner-approved deploy).
   - Verify: `POST https://iroha.azusachino.com/mcp` returns SPA shell; `http://iroha.h.azusachino.com/mcp` returns SPA shell (never `iroha-server`); `https://hae.azusachino.com/mcp` returns `404`; `https://iroha.h.azusachino.com/mcp` returns `401` without valid token, `403` with `Origin` header, `405` on `GET`, and `200` with a valid `iroha_mcp_` token.
   - Smoke-test one real query from a tailnet coding agent (`claude`/`agy`/`pi`) and one from Luna in Telegram.
