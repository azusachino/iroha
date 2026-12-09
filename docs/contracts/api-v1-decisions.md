# API v1 contract decisions

Status: active-development decision record for v0.4.0

These decisions apply to the current `/api/v1` surface in place. They do not freeze a released v1 and do not introduce `/api/v2`. Until the first release, the contract, implementation, and frontend
may change together when the verification gate is updated in the same change.

## Surface ownership

- `/api/v1` is the private application API.
- `/public/v1` is the anonymous, read-only sanitized projection, served live by `iroha-server` and consumed by the public archive in `apps/iroha-web`; see [public-site publishing](../public-site-publishing.md).
- `/healthz` is an anonymous liveness endpoint and is not an application data contract.
- Roadmap-only resources are excluded from OpenAPI until their handlers exist.

## Resource and wire rules

- JSON field names use `snake_case`.
- IDs are opaque strings. Clients must not parse the embedded UUID or depend on the prefix beyond validating the documented resource type.
- Instants use RFC 3339 JSON timestamps. Calendar-only values use `YYYY-MM-DD` and are not midnight timestamps.
- Daily and sleep list/aggregate `from` and `to` filters accept `YYYY-MM-DD` with a half-open `[from,to)` range; the `to` date is the first date excluded. New period-based report methods use the same
  explicit half-open boundary internally and do not reuse these list filters.
- Monthly aggregate periods serialize as `YYYY-MM`; yearly aggregate periods serialize as `YYYY`.
- Daily rows expose ring measurements as a nullable `ring` object; metric-only days return `ring: null` rather than fabricated zero ring values. Daily aggregate `metrics` is always an array of
  `{metric, value, unit, observed_days}` entries, grouped by metric and unit.
- Sleep aggregates count naps separately; averages and stage totals are calculated from main sleeps only.
- Optional values are omitted when absent. A response field that is always present but can be empty uses an explicit empty string, empty array, empty object, or `null` according to its schema.
- Response objects use named schemas rather than exposing persistence models.
- Unknown response fields must be ignored by clients; unknown request fields are rejected once request validation is added.

## Temporal scope and timezone abstraction

Date-sensitive reads use one transport contract and domain-specific adapters:

- `date=YYYY`, `date=YYYY-MM`, or `date=YYYY-MM-DD` selects a year, month, or day when that route supports the grain;
- `scope=lifetime` explicitly selects the unbounded history view;
- `from=YYYY-MM-DD&to=YYYY-MM-DD` is an explicit half-open calendar range, with `to` excluded;
- `timezone` is an optional IANA timezone. The server resolves it against `IROHA_TIMEZONE` when omitted (default `Asia/Tokyo`) and rejects unknown zones.

The frontend's shared `@iroha/shared/scope` module parses and serializes canonical URL state, calculates date-only bounds, clamps future navigation, and uses the configured `PUBLIC_IROHA_TIMEZONE`.
Date-sensitive web requests send that effective timezone explicitly. The backend `httpapi.ReadScope` resolver validates the same vocabulary before cache lookup; its adapters then map a scope to either
UTC calendar-date bounds for date-keyed tables or local-midnight instant bounds for timestamp-keyed tables. Domain services and SQL remain responsible for their own reducers and predicates; they do
not share a fabricated universal SQL query.

The old `month`, `year`, and report `end` parameters remain read-only compatibility aliases. Cache keys normalize them to the canonical scope before lookup, so equivalent requests share one
representation.

## Pagination

List endpoints use this envelope:

```json
{
  "items": [],
  "next_cursor": null,
  "has_more": false
}
```

- `limit` is optional and defaults to 50 for paginated domain lists.
- Explicit `limit` values must be integers from 1 through 100; non-numeric, zero, negative, and larger values return `400`.
- Cursors are opaque, endpoint-specific, and must be returned unchanged to continue a listing.
- Invalid cursors return `400` with the common error schema.
- A cursor does not grant access and contains no client-authoritative filter state.
- Aggregate endpoints are not paginated unless their individual contract says otherwise.

## Errors

The common error response is:

```json
{
  "code": "invalid_cursor",
  "message": "cursor is invalid",
  "request_id": "req_01..."
}
```

`code` is a stable machine value for the endpoint family; `message` is for diagnostics and may change. `request_id` correlates a response with server logs. The OpenAPI document defines the status/code
matrix for each route.

## Authentication

`/healthz` is unauthenticated. `/api/v1` uses single-owner authentication:

- **First-owner setup**: Initialized via CLI (`iroha-admin owner setup [-username owner]`) reading password from stdin, or via `POST /api/v1/auth/setup` (optionally gated with `IROHA_SETUP_TOKEN` via `X-Setup-Token` header).
- **Interactive sessions**: Authenticates via Argon2id password or WebAuthn passkey (`POST /api/v1/auth/login` or passkey ceremony), establishing a hardened `iroha_session` cookie and returning a CSRF token for mutating requests (`POST`, `PUT`, `DELETE`).
- **Scoped intake credentials**: Automated mobile intake (such as Health Auto Export) uses a dedicated bearer token (`iroha_hae_...`) provisioned via intake credential commands and accepted only at `POST /api/v1/intake/health`, preventing intake clients from accessing general API endpoints.
- **Public surface**: The static export site is the only surface designed for public exposure, and it only ever serves sanitized data.

## Rate limiting

Rate limiting is part of the HTTP behavior, keyed by client IP:

- private API: 6000 requests per minute — generous, since the API is reachable only from the operator's own private network;
- static public export: no live request budget;
- geocode: 10 requests per minute;
- exhausted budgets return `429 Too Many Requests`, the common error body, and `Retry-After` in seconds.

These are initial defaults, not domain invariants. They are configurable by deployment, while the status/header/error behavior remains stable.
