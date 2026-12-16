# AGENTS.md

Project conventions and orientation for contributors and coding agents working in this repo. Read this before making changes. User-facing contribution flow is in [CONTRIBUTING.md](CONTRIBUTING.md).

Read [CONSTRAINTS.md](CONSTRAINTS.md) before writing code. Do not weaken it to make a change pass.

## What this is

A personal data cockpit. Raw exports are canonical evidence; they are normalized into a durable Postgres/PostGIS store and exposed through a private API/web app. First module: running & fitness.

## Layout

```text
apps/iroha-runtime/   Shared runtime packages (cache, IDs, jobs, persistence models)
apps/iroha-server/    Go service (cmd/iroha-server, pkg/{httpapi,activities,daily,sleep,config,rawfiles})
apps/iroha-job/       Go background worker service
apps/iroha-web/       Svelte 5 + Vite web app (Bun workspace, Node LTS tooling)
apps/iroha-server/db/migrations/   SQLx SQL migrations (00001_*.up/.down.sql)
scripts/              Bun TypeScript dev scripts (dev_stack.ts, real_import_smoke.ts, db.ts)
docs/                 design docs
```

## Toolchain & tasks

- **mise-first**: tools are pinned to minor versions in `.mise.toml` (`mise install`). `make` targets run through `mise exec --`; CI uses the same selection policy. Application
  dependencies use frozen lockfiles. Record actual tool versions for verification; see `docs/dev-runtime.md`.
- **`make` is the task runner** — always reference `make <target>`. `make check` is the pre-commit gate; `make validate` is the pre-PR gate (both enforced by local hooks).
- Migrations run through **SQLx CLI** via `make db-up` / `make db-reset` (which call `scripts/dev_stack.ts`). There is **no** GORM AutoMigrate — the SQL migration is the source of truth and the
  hand-written structs in `internal/models/models.go` must match it.

## Conventions

- **Uber Go Style Guide** orientation, enforced by `golangci-lint` (`.golangci.yml`), formatted with `gofumpt`. Run `make lint`.
- **Named constants, not magic literals** — versions/defaults/status/table-names/env-keys live in a single `const` (e.g. `imports.DefaultParserVersion`); never re-inline the literal.
- **2-space indent** for YAML/TOML/JSON; tabs for Go.
- **Conventional commits**, no emojis. Stage specific files, never `git add -A`.
- Prefer extracting **pure, DB-free helpers** so logic is unit-testable without Postgres (see `imports/decision.go`, `parsers` key/hash helpers).
- **Frontend UI & styling**: scoped Svelte CSS + CSS custom properties (no Tailwind). Prefer native web platform primitives first (`<dialog>`, `popover`, CSS Anchor Positioning, `light-dark()`); use headless `bits-ui` for complex interactive widgets (calendars, tabs, comboboxes, date-range pickers) styled with Grapher tokens.

## Theme asset boundary (hard rule)

Iroha's registered design languages (Grapher, the default since 2026-09-28; Almanac registered for the public archive and selectable cockpit) are a core product asset, not `iroha-web` implementation details. The source of truth for design identities, the registry,
theme-specific compositions, shared visual primitives, charts, controls, and theme-aware presentation components **must live under `packages/`** (currently `packages/iroha-shared/`, or a dedicated
package when the boundary is split). They must not be created or maintained solely under `apps/iroha-web/src/`.

The applications are adapters and hosts:

- `iroha-web` owns API clients, route state, loading/error behavior, and navigation callbacks. It may adapt canonical API data into the shared view contracts, but it must not own a theme composition
  or duplicate a theme primitive. The public archive (Miles & Margins, `/showcase`, adapters in `apps/iroha-web/src/lib/public/`) is part of this app: its static content/data adapter consumes the
  same shared theme assets and must not fork a visual component because its data is sanitized or static.
- Shared theme code accepts typed data, snippets, and callbacks. It must not import `$lib/api`, route modules, server packages, or another application's source path.

The `apps/iroha-web/src/lib/themes/` migration-debt tree has been removed and is forbidden by `tools/check-theme-boundary.ts`. Do not re-create `src/lib/themes/` or add web-local shared visual primitives. Before adding a component, search `packages/` first and decide whether it is an app adapter or a reusable theme asset. A review is incomplete unless it checks both file placement and import direction:

```bash
rg -n 'src/lib/themes|from "\$lib/(api|routes)' apps packages
rg -n 'THEME_IDS|THEME_IDENTITIES|ThemeRoute|ThemeDefinition' apps packages
```

Design identities, route registrations, design compositions, and theme-aware CSS must have one canonical definition. The registry is extensible: a new design must be promoted into the shared registry
and receive a deliberate shared implementation before it is considered adopted. A web-local copy, wrapper that changes the design language, or a CSS switch without a deliberate composition is a
boundary violation.

The `theme-ui/grapher/` files (`Media.svelte`, `Shell.svelte`, and similar) are a single composition set, not parameterized copies of a shared component. That does not exempt them from "one canonical
definition" for whatever is shared across components — a loading guard, a filter-chip set, a width convention. Before calling a fix in one component complete, `rg` its filename across
`packages/iroha-shared/src/theme-ui/` and `apps/iroha-web/src/` and check whether the same fix applies to any parallel copy there too.

## Loading state (hard rule)

Route-level async data goes through `apps/iroha-web/src/lib/asyncResource.svelte.ts` (`createAsyncResource`) — never a hand-rolled `loading`/`error` pair plus a manual request-id counter.
`LoadingBoundary` takes a `resource`/`resource[]` prop, not `loading`/`ready` booleans, specifically so a caller cannot recompute `ready` as `!loading`: that expression is non-sticky and flips back to
`false` on every refetch, which re-triggers the boundary's first-load overlay (and its `inert`/`aria-hidden` content) on a routine period or filter change instead of the intended quiet "Updating…"
pill. This was a real, shipped bug on four routes before `AsyncResource` made the mistake unrepresentable — see the `v0.4.1` release audit's "Post-tag hardening" section. If a route needs `ready`
outside `LoadingBoundary` (a fallback branch, a button's disabled state), read it off the resource (`resource.ready`); never re-derive it from `loading`.

## Month/year/lifetime scope (hard rule)

Viewing the same data at different time granularities, and comparing across them, is core to what iroha is for — not an optional nicety on top of a "current month" view. The scope model is already
fully built, on both sides:

- Server: `ReadScope`/`ResolveReadScope` (`apps/iroha-server/pkg/httpapi/read_scope.go`) parses a `date=` query param of `"YYYY"` (year), `"YYYY-MM"` (month), or `"YYYY-MM-DD"` (day), or an explicit
  `lifetime` flag, into calendar bounds. List-style endpoints (expenses, daily, sleep, activities, media events) resolve it through `scope_filters.go`'s per-domain wrappers (`parseExpenseFilters`,
  `parseDailyFilters`, ...) and treat a nil bound as "no filter" — lifetime queries are not a special case the service layer has to know about.
- Client: `CalendarScope` (`packages/iroha-shared/src/format/scope.ts`) mirrors the same three-way `{lifetime, year, month}` (plus day) model — `parseCalendarScope`, `scopeBounds`, `scopeFromParts`.
  `PeriodSelector.svelte` renders "Lifetime" and "All months" options gated by `showAllYears`/`showAllMonths` (both default `true`).

**The rule**: before wiring a route's period selector, decide _deliberately_ per level whether it applies, and make the choice actually true end to end:

- If a level applies, the option must work — not just render. `date=2026` (year) reaching an endpoint that only ever reads `from`/`to` from a hand-rolled month string is not "supported," it's a dead
  option users can select and watch do nothing. This exact bug shipped on the Expenses route: `selectPeriodMonth` regex-rejected the "" value "All months" sends, so the URL and every chart silently
  stayed pinned to whatever month was last selected. Fixing the handler wasn't enough by itself either — the category/currency totals charts read `series[0].points[0]` assuming the requested `grain`
  produces exactly one bucket spanning the query window; leaving `grain: "month"` for a year-wide query would have "worked" (no error) while silently showing only the first month's total as if it were
  the year's.
- If a level genuinely doesn't apply, say so explicitly with `showAllYears={false}` / `showAllMonths={false}` — don't leave the option reachable and let the handler silently no-op. Reports is the
  legitimate case: `reportMonthScope` (`apps/iroha-server/pkg/httpapi/reports.go`) explicitly rejects any `ReadScope.Kind` other than `ScopeMonth` — there is no yearly or lifetime report, so
  `showAllMonths={false}` there is the honest state of the feature, not a workaround.
- A copy-pasted `selectPeriodMonth`/`selectPeriodYear` handler is not evidence the target route was designed the same way as its source — check what the route's own data-loading call can actually do
  with a year or lifetime bound before assuming the guard is load-bearing versus just inherited dead weight.

## Deployment scope

Classify the changed paths before building a local k3s image. A web-only visual or route change uses `make image-web VERSION=<tag>` and the k3s repo's `make apply-iroha-web`; it does not use
`make images` or `make apply-iroha`. Use the full image/apply path only when server, job, export, configuration, or migration changes require it. If a shared package has multiple runtime consumers,
build and verify each affected consumer explicitly.

## Data & import model (important)

- Raw files, source receipts, source observations and interpretation snapshots are the durable evidence chain. Canonical domain rows are projections of that evidence, not the replay authority.
  Raw file _bytes_ are the exception: a daily `raw_file_purge` job deletes them 7 days after upload (30 for failed imports; `IROHA_RAW_RETENTION_DAYS=0` disables it) and sets
  `tb_raw_files.purged_at`. The row, sha256 and receipts stay. A purged completed import is reused as parsed rather than replayed, so a parser-version bump cannot reinterpret it; re-uploading
  identical bytes restores the file.
- A full Apple Health export is a **complete snapshot** for the categories it contains; bounded Health payloads are partial and must not delete older history. Workout identity is a stable source key
  (`sourceName|normalized-device|type|start|end|duration`), **not** the zip hash. Strip the volatile `0x` pointer and creation date from HKDevice before using it in keys/hashes.
- An exact replay at the same `parser_version` is idempotent and can skip re-parsing. A replay at a different parser version creates a new interpretation and replays retained evidence without purging
  source observations, canonical identities, other-source facts, or user-authored decisions. Reprocessing must never create a human resolution inbox or require a destructive reset.
- Routes are attached to their owning workout; selected `Record` streams become `tb_activity_samplings` via a second streaming pass (records precede workouts in `export.xml`, so window-association is
  a two-pass, binary-searched lookup — keep it streaming; do not buffer the ~900MB file).
- `parser_version` is `IROHA_PARSER_VERSION` (default `imports.DefaultParserVersion`); bump it when parser semantics change. Preserve the raw evidence so the new interpretation can be replayed.

## Verification

- Unit tests: `make test`. DB-backed: `make test-integration`, which recreates a disposable `iroha_test` database on the dev server and runs every module's `integration`-tagged tests against it. Those tests
  truncate tables and delete the owner, so `apps/iroha-runtime/testdb` refuses any database not named `iroha_test*` (or declared throwaway with `IROHA_TEST_DB_DISPOSABLE=1`). Open test databases through
  `testdb.DSN(t)`, never `os.Getenv("DATABASE_URL")`.
- Real end-to-end: run both the server (`make run`) and the background worker (`make run-job`) with a shared `IROHA_DATA_DIR` environment variable, then run `make smoke-real-import FILE=...`;
  `real_import_smoke.ts` also has `--assert` (delta / no-dup checks) and `--assert-reprocess` modes.
- Never run `make db-reset` casually — it wipes locally imported data.

## Gotchas

- Root `.gitignore` was once a generic language template; over-broad rules (e.g. bare `lib/`) silently ignored `apps/iroha-web/src/lib`. Watch template rules against this TS/Go monorepo.
