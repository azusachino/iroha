# Iroha v0.6.2 full audit

Date: 2026-12-10
Auditor: agent (writer lane `iroha-improve` / `task/iroha-improve-audit`)
Subject: iroha as deployed, `iroha v0.6.2` (`VERSION` = `0.6.2`, tag `ee746e07`), base commit `75d5cbbb1b0224dbce1c4cd85d8ec7391c38e4a5`
Public site: `http://127.0.0.1:18080/` (port-forward to the cluster's `iroha-public-site`), API `http://127.0.0.1:18080/public/v1/<part>?date=<YYYY>` for `meta, summary, activities, routes, books, anime, manga, games`

## Method and evidence boundary

Everything here was measured on the running deployment, read-only, or read from this repository's source at the base commit. No database was queried, no cluster resource was touched beyond GET/HEAD/OPTIONS to the port-forward, nothing was written outside this checkout. Findings that came from a source read and not from a live measurement say so.

- `docs/audits/evidence/2026-12-10-full-audit/metrics.json` — DOM, layout, paint, request and tab-switch measurements at 1280x900 and 390x844, produced by `measure.mjs`.
- `docs/audits/evidence/2026-12-10-full-audit/metrics-slow.json` — the same page under Slow 4G + 4x CPU, produced by `measure-slow.mjs`.
- `docs/audits/evidence/2026-12-10-full-audit/live-headers.txt` — response headers of `/`, `/public/v1/books`, and the CORS preflight.
- `docs/audits/evidence/2026-12-10-full-audit/assets.txt` — every JS/CSS asset the public first load references, raw and gzip bytes, asset counts.
- Full-page screenshots of the live archive: `/home/haru/Projects/project-github/harus-workstation/.tmp/iroha-improve/shots/{desk,phone}-{0-open,1-Run,2-Books,3-Anime,4-Games,5-Manga}.png` (by the lead's `shots.mjs`; no console errors, no 4xx/5xx, no horizontal overflow).

Severity: **P1** broken (a user-visible promise of the product does not hold), **P2** degraded (works, but costs trust, time or a public surface), **P3** polish.

## Summary — top 10 findings, ranked

| # | Sev | Finding | Where |
| --- | --- | --- | --- |
| 1 | P1 | The public archive renders inside the private cockpit chrome: a "PRIVATE WORKSPACE" rail and a "Sign in" button frame the public page | `packages/iroha-shared/src/theme-ui/grapher/Shell.svelte:10`, `apps/iroha-web/src/routes/+layout.svelte:132-171` |
| 2 | P1 | No covers anywhere in the archive, though every media item has a cover URL; the public wire types cannot even carry one | `apps/iroha-server/pkg/media/query.go:114,148`, `apps/iroha-server/pkg/publicexport/publicexport.go:91-102,147-160` |
| 3 | P1 | The native (Japanese) title never reaches the archive — the second line is Chinese or English; the private list already computes the native title and the public query does not | `apps/iroha-server/pkg/media/query.go:115,149`, `apps/iroha-web/src/lib/public/media.ts:39-45` |
| 4 | P2 | The sport taxonomy knows 5 of the 12 types in the data, so 24 of 104 activities in 2026 render as an identical grey pill, and the by-sport breakdown merges them into one bucket | `packages/iroha-shared/src/domain/sport.ts:7-22`, `apps/iroha-web/src/lib/public/showcase-helpers.ts:37-48` |
| 5 | P2 | The archive is a client-rendered SPA: `GET /` ships no archive content, and on Slow 4G + 4x CPU the first activity row appears at 2,725 ms | `apps/iroha-web/src/routes/+layout.ts:3`, `apps/iroha-web/src/routes/+page.ts:5` |
| 6 | P2 | The public first load ships the cockpit: 24 stylesheet links including `Expenses`, `Reports`, `Sleep`, `Today`, `Daily`; 53 modulepreloads; 990,484 raw / 348,206 gzip bytes over 77 assets | `apps/iroha-web/src/routes/+layout.svelte:1-25` |
| 7 | P2 | Security headers are framing-only: CSP has 4 directives and no `default-src`/`script-src`/`img-src`/`connect-src`; no `Strict-Transport-Security`, no `Permissions-Policy`, no `X-Frame-Options` | `ops/images/Caddyfile:14` |
| 8 | P2 | The Games tab is permanently empty — 0 game records in every year 2020–2026 — yet it is a first-class tab that loads a part for nothing | `apps/iroha-web/src/lib/components/PublicShowcase.svelte:107-130` |
| 9 | P2 | Device titles leak (`sport_type: cardio_dance` keeps Apple Health's `"CardioDance"` as the row title) and the `Total time` tile silently means moving time — 35.06 h shown against 67.97 h of elapsed time | `apps/iroha-web/src/lib/public/showcase-helpers.ts:58-70,100-125`, `apps/iroha-web/src/lib/components/PublicShowcase.svelte:746-753` |
| 10 | P2 | The archive is one unbroken 4,620 px desktop / 8,940 px phone column with no `content-visibility` containment | `apps/iroha-web/src/lib/components/PublicActivityTable.svelte:81-140`, `packages/iroha-shared/src/theme-ui/components/ActivityHeatmap.svelte:87-100` |

The remaining P3 findings (11–16) are in the sections below and in the backlog.

## Public archive (`/showcase`, Miles & Margins)

The archive is reachable and healthy: `GET /` → `200`, no console errors, no failing requests, no horizontal overflow at 1280 or 390 (`metrics.json` `requests.failing: []`, `overflowing_elements: []` on the desktop pass). Every tab renders, the year scope works, the routes map tiles load, and the tabs are a correct WAI-ARIA tablist with roving `tabindex` and arrow/Home/End keys (`apps/iroha-web/src/lib/tab-keys.ts:1-24`, `apps/iroha-web/src/lib/components/PublicShowcase.svelte:694-710`). The problems are about what the public page *is*, not whether it works.

### F1 — P1 — the public archive wears the private cockpit's chrome

**Location:** `packages/iroha-shared/src/theme-ui/grapher/Shell.svelte:10` (`<p class="rail-label">Private workspace</p>`, rendered for every route), `apps/iroha-web/src/routes/+layout.svelte:132-141` (`GrapherShell` wraps all children; only the *content* is switched by auth), `packages/iroha-shared/src/theme-ui/grapher/Shell.svelte:43` (`height: 100vh` rail).

**Evidence:** `metrics.json` → `viewports.desk.sidebar.text_head` = `"iroha / v0.6.2 /  / PRIVATE WORKSPACE"`, `viewports.desk.shell.sign_in_button` = `true`, `viewports.phone.sidebar.text_head` = `"iroha / v0.6.2 / Sign in"`. Screenshot `desk-3-Anime.png`: a 240 px left rail reading `iroha v0.6.2`, `PRIVATE WORKSPACE`, and a `Sign in` button, beside the public "Miles & Margins" header. The rail is `100vh` tall and `position: sticky`, so on the 4,620 px archive it covers the viewport and then ends mid-page (`desk-1-Run.png`).

**Why it matters:** the owner's word for the public part is "crippled", and this is the first thing a visitor sees: an unauthenticated public archive advertising a private workspace and a login it must not use. It also means the public surface inherits every cockpit layout decision.

**Fix:** branch the shell, not just the content. Either add a `chrome` prop to `GrapherShell` (`chrome: "cockpit" | "public"`) that omits the rail label, nav and sign-in action, or move the public routes into a `(public)` route group with its own `+layout.svelte` that renders the archive header only. Keep `auth.status === "ready"` rendering the cockpit. Delete the rail label from the shared shell so a public route can never inherit it by accident.

## Media works (titles, covers)

The archive's media tabs (Books, Anime, Manga, Games) are text-only lists grouped by month. Measured: `imgs: 0` and `thumbs: 0` on both viewports (`metrics.json`), and the rendered rows carry a title, an optional second line, and a meta line (`packages/iroha-shared/src/theme-ui/components/PublicMediaList.svelte:47-75`).

### F2 — P1 — covers exist in the store and are not served

**Location:** `apps/iroha-server/pkg/media/query.go:114` (`ExportBooks` select: `item.id, item.title, ...`), `apps/iroha-server/pkg/media/query.go:148` (`ExportFamily` select), `apps/iroha-server/pkg/publicexport/publicexport.go:91-102` (`Book`), `:147-160` (`MediaEntry`).

**Evidence:** the private list query already selects `item.cover_image_url` (`apps/iroha-server/pkg/media/query.go:21`) and the detail query too (`:245`); the two export queries do not. Live payload: `curl -s 'http://127.0.0.1:18080/public/v1/anime?date=2026'` returns objects with exactly `id, title, original_title, original_language, format, status, progress_units, progress_total, started_at, finished_at` — no cover field. The enforced wire contract is in `apps/iroha-server/pkg/httpapi/public_media_integration_test.go:120`, which lists the allowed keys and does not include a cover.

Production data (measured by the lead, cited): `cover_image_url` is set on effectively every item, on hosts `s4.anilist.co`, `lain.bgm.tv`, `cdn.weread.qq.com` and a myqcloud CDN.

**Fix:** add `item.cover_image_url` to both export selects, add `CoverImageURL string` to `Book`/`MediaEntry` (`json:"cover_image_url,omitempty"`), extend the allowed-key assertion, and render it in `PublicMediaList.svelte` as a fixed-size `aspect-ratio: 2/3` thumbnail with `width`/`height`, `loading="lazy"` for below-the-fold rows and `fetchpriority="high"` only if a cover becomes the LCP image. Because the images come from third-party CDNs, either proxy them through the server (recommended: keeps the `img-src` allowlist short and the CDN URL out of the public payload) or add the four hosts to the CSP `img-src` from F7.

### F3 — P1 — the native title is replaced, not shown

**Location:** `apps/iroha-server/pkg/media/query.go:115` and `:149` — `coalesce(nullif(item.original_title, ''), work.original_title, '') AS original_title`; `apps/iroha-web/src/lib/public/media.ts:39-45` (`originalTitleOf` keeps one secondary line); `packages/iroha-shared/src/theme-ui/components/PublicMediaList.svelte:52-60` (renders `originalTitle`, then `title`).

**Evidence:** `curl -s 'http://127.0.0.1:18080/public/v1/anime?date=2026'` includes `{"title":"You and I Are Polar Opposites","original_title":"相反的你和我"}` and `{"title":"Even the Student Council Has Its Holes!","original_title":"学生会也有洞！"}` — the "original" line is Chinese, not the Japanese title. Screenshot `desk-3-Anime.png` shows the same rows. The data facts (lead, production `iroha_v05`): `tb_media_items.original_title` equals the display title for 944/1156 manga, 425/572 anime, 459/459 books; `tb_media_works.original_title` equals `primary_title` for all 2310 works; the Japanese titles live in `tb_media_titles` with `title_kind='original'` (anilist 1676, bangumi 600).

**Fix:** stop using `original_title` as the native slot. The private list already has the correct scalar subquery (`apps/iroha-server/pkg/media/query.go:41-44`):

```sql
(SELECT t.title FROM tb_media_titles t
 WHERE t.scope_type = 'item' AND t.scope_id = item.id AND t.title_kind = 'original'
 ORDER BY t.is_primary DESC, t.created_at ASC LIMIT 1) AS native_title
```

Add it to both export selects and to the public structs as `native_title`, map it to `PublicMediaRow.originalTitle`, and keep the resolved title as the row's primary line. That is a three-line change in two queries plus the DTO and the existing mapper, and it makes the archive's second line the Japanese title the owner expects.

**Superseded 2026-12-10:** the fix shipped differently, so do not apply the `native_title` suggestion above. The work's original title is now a projection of its `original` claims only, served as `original_title`, and `native_title` does not exist (ADR 0012 amendment, PR #277).

### F4 — P2 — the sport taxonomy knows five types; the data has twelve

**Location:** `packages/iroha-shared/src/domain/sport.ts:7-22` (`canonicalSport` maps only run/walk/hike/swim/ride, everything else → `other`), `packages/iroha-shared/src/domain/sport-icons.ts:6-13`, `packages/iroha-shared/src/theme/palette.css:174-179` (six `--sport-*` tokens), `apps/iroha-web/src/lib/public/showcase-helpers.ts:37-48` (a second, divergent distance-sport list: `run, walk, hike, ride, cycl, swim`).

**Evidence:** `curl -s 'http://127.0.0.1:18080/public/v1/activities?date=2026' | jq -c '[group_by(.sport_type)[]|{(.[0].sport_type):length}]|add'` → `{"cardio_dance":1,"elliptical":2,"fitness_gaming":22,"ride":3,"run":55,"swim":2,"walk":19}`. 25 of 104 activities in 2026 land in `other`, and `fitness_gaming` (21%) is the second-largest type in the year. Screenshot `desk-1-Run.png`: `Elliptical` and `Cardio Dance` are the same grey pill and the same grey by-sport bar; the "2026 BY SPORT" legend implies five sports exist. The lead's production scan lists `elliptical`, `rowing`, `cardio_dance`, `snow_sports`, `snowboarding`, `other` with no taxonomy entry.

**Fix:** extend the one canonical taxonomy. Add `elliptical`, `rowing`, `dance`, `strength`, `snow` keys with `light-dark()` color pairs in `palette.css`, matching lucide icons in `sport-icons.ts`, and map Apple Health's `sport_type` strings onto them in `canonicalSport`. Then delete the duplicate distance-sport lists in `showcase-helpers.ts:37-48` and `:54-58` and read `isDistanceSport` from the shared domain module, so the pill, the bar, the table column and the totals cannot disagree.

### F5 — P2 — device titles leak into the public row

**Location:** `apps/iroha-web/src/lib/public/showcase-helpers.ts:58-70` (`hasMeaningfulActivityTitle` whitelists only Run/Walk/Ride/Swim generics), `apps/iroha-web/src/lib/components/PublicActivityTable.svelte:54-140` (uses the activity title), payload field `title` in `apps/iroha-server/pkg/publicexport/publicexport.go:64-80`.

**Evidence:** `curl -s '.../public/v1/activities?date=2026'` → `{"sport_type":"cardio_dance","title":"CardioDance"}` and `{"sport_type":"elliptical","title":"Elliptical"}`. `CardioDance` is Apple Health's internal identifier with camel case intact; the badge beside it reads "Cardio Dance", so the same row names the sport twice, differently.

**Fix:** derive the label from the taxonomy (`sportLabel(sport_type)`) and use the stored `title` only when it carries information the sport does not (an outdoor route name, a class name). Extend `hasMeaningfulActivityTitle`'s generic table from the taxonomy rather than four hard-coded sports, so a new type cannot reintroduce the leak.

### F9 — P2 — the Games tab is permanently empty

**Location:** `apps/iroha-web/src/lib/components/PublicShowcase.svelte:107-130` (the media-tab table; `games` is a first-class entry with its own lazy-part fetch).

**Evidence:** `curl -s 'http://127.0.0.1:18080/public/v1/meta?date=2026'` → `games: 0` for every year 2020–2026. `metrics.json` tab-switch measurement: clicking `Games` loads a panel with `rows: 0`. Screenshot `desk-4-Games.png`: "No game records yet." and nothing else.

**Fix:** render a tab only when the year index says that family has records in any year (`meta.years[*].games > 0`), or replace the empty panel with the honest boundary: "iroha has no games import; there is nothing to show here." Do not fetch a part for a family the meta index reports as empty — it costs a request per year switch for a guaranteed empty list.

## Activities (types, gym workouts)

The Run tab is the strongest page in the archive: hero totals, activity heatmap, cumulative-distance and monthly charts, a route map with geocoded city groups, and a sortable table with an explicit "columns are preserved" contract and a load-more at 50 rows (`desk-1-Run.png`). Beyond F4 and F5:

### F10 — P2 — gym workouts are second-class data, and "Total time" means two things

**Location:** `apps/iroha-web/src/lib/public/showcase-helpers.ts:37-48` (`isNonDistanceSport` returns true for everything that is not run/walk/hike/ride/cycl/swim), `apps/iroha-web/src/lib/public/showcase-helpers.ts:100-125` (`summarizePublicActivities` adds `moving_time_s` *and* `duration_s`), `apps/iroha-web/src/lib/components/PublicShowcase.svelte:746-753` (`value={formatHumanDuration(selectedYearTotals.moving_time_s || selectedYearTotals.duration_s)}`), `apps/iroha-web/src/lib/components/PublicActivityTable.svelte:88-140` (Distance and Pace columns are always present).

**Evidence (measured in the live page):** `fetch('/public/v1/activities?year=2026')` in the page's own context sums `duration_s` to **67.97 h** and `moving_time_s` to **35.06 h**; the tile reads **"TOTAL TIME 35 h 03 min"** and is captioned only `2026 · All sports`. So the tile shows moving time for this year, and for any activity whose payload has no `moving_time_s` the same accumulator adds full duration — one label, two quantities, no caption saying which. Separately, the 22 `fitness_gaming` activities and the `cardio_dance` record carry no `distance_m` at all, so Distance and Pace render an em dash for 23 of 104 rows while the query-visible sport set still offers those columns.

**Fix:** split the two quantities into named tiles ("Moving time" and "Elapsed"), and sum only one field per tile so a mixed payload cannot average the two. Caption each tile with its population (the component already computes `distance_known_count` / `distance_unknown_count`). Make the table's columns follow the filtered sport set: a gym/strength/dance filter drops Distance and Pace instead of rendering a column of em dashes.

## Private cockpit routes

Not exercised end to end: every cockpit route is behind the owner's session, and this audit made no authenticated request. The statements below come from a source read and are marked as such.

- The auth gate holds: `apps/iroha-web/src/routes/+layout.svelte:139-171` renders children only for `auth.status === "ready"` or for `/` and `/showcase`, and shows "Owner login required" otherwise.
- `/` is overloaded: `apps/iroha-web/src/routes/+page.svelte:10-14` renders `TodayCockpit` when the session is ready and `PublicShowcase` otherwise, so the archive and the cockpit share one URL and one shell. This is F1's root cause: a separate public route group (or a `/today` cockpit home) is what makes "public" a place rather than an auth state.
- **F12 — P3 — dead cockpit branch.** `apps/iroha-web/src/routes/+page.ts:7-13` returns `{ isCockpit: true }` when a `?date=` parameter is present; no component reads `data.isCockpit` (`rg -n isCockpit apps/iroha-web/src` → only the three writes in `+page.ts`). Either remove the field or use it, but as written a `?date=2026` URL selects nothing.
- **F13 — P3 — the public tab loader re-implements the loading primitive.** `apps/iroha-web/src/lib/public/lazy-part.svelte.ts:1-51` is a hand-rolled `loading`/`unavailable` pair plus a `generation` request-id counter, and `apps/iroha-web/src/lib/components/PublicShowcase.svelte:76-100` adds a second `loading`/`loadError` pair on top. `AGENTS.md` ("Loading state (hard rule)") forbids exactly this shape and points at `createAsyncResource`; 16 files already use it. Route the parts through `createAsyncResource` (or add a `createLazyResource`) so a refetch cannot re-trigger a first-load overlay.

## Modern web platform conformance

Each finding below names the Modern Web Guidance guide it is measured against. Guide paths are absolute because they live outside this repository, under `/home/haru/Projects/project-github/harus-workstation/.agents/skills/modern-web-guidance/guides/`.

### F6 — P2 — the archive has no server-rendered content

**Location:** `apps/iroha-web/src/routes/+layout.ts:3` (`export const ssr = false`), `apps/iroha-web/src/routes/+page.ts:5` (`ssr = false`, `prerender = false`), re-exported to `/showcase` by `apps/iroha-web/src/routes/showcase/+page.ts:1`.

**Evidence:** `curl -s http://127.0.0.1:18080/` is an 8,679-byte shell with no archive markup (`Content-Length: 8679`, `live-headers.txt`). Under Slow 4G + 4x CPU (`metrics-slow.json`): `fcp: 1248` — and that paint is the chrome, not the archive — `load: 1667`, `ms_until_first_activity_row: 2725`. On the fast local profile the first row lands in well under a second (`metrics.json` `paints.first-contentful-paint: 48`), which is why this does not show up in local testing.

**Guide:** `/home/haru/Projects/project-github/harus-workstation/.agents/skills/modern-web-guidance/guides/performance/out-of-order-html-streaming.md` (ship the content HTML early and stream the rest) and `/home/haru/Projects/project-github/harus-workstation/.agents/skills/modern-web-guidance/guides/performance/identify-heavy-scripts.md` (measure the JavaScript that must run before content exists).

**Fix:** this is the one finding that needs a design decision, not a patch: either enable SSR for the public routes with a cached server-side fetch of `meta`/`summary`/`activities` (the Go server already serves those parts), or ship a prerendered static shell of the newest year at build time from `iroha-export-public` and hydrate the rest. Until then the archive cannot be indexed, and it cannot paint before the referenced bundle (348,206 gzip bytes) and its import-time chunk (313,044 gzip bytes) have both arrived.

### F7 — P2 — the public first load ships the cockpit's CSS and 53 preloads

**Location:** `apps/iroha-web/src/routes/+layout.svelte:1-25` (the root layout imports the cockpit components, `@iroha/shared/theme/chart-presentation`, and `app.css`, and every route lives under it).

**Evidence:** `assets.txt` — `GET /` links **24 stylesheets**, of which `Daily`, `Dashboard`, `Expenses`, `Media`, `MediaDetail`, `Reports`, `Sleep`, `Today`, `Activities`, `ActivityDetail` belong to authenticated cockpit routes; **53** `rel="modulepreload"` links; **77** JS/CSS assets totalling **990,484 raw / 348,206 gzip bytes** (body size 8,679 bytes, `live-headers.txt`). The single largest transfer is not one of those 77: `/_app/immutable/chunks/CgpT0d3g.js` is imported by one of them and measures **1,102,077 raw / 313,044 gzip bytes** (`curl -s -o /dev/null -w '%{size_download}'` with and without `Accept-Encoding: gzip`). The browser fetched 118 requests and ~1,014,024 encoded bytes on the desktop pass (`metrics.json` → `requests`).

**Guide:** `/home/haru/Projects/project-github/harus-workstation/.agents/skills/modern-web-guidance/guides/performance/identify-heavy-scripts.md` (find what makes the bundle heavy before optimising it) and `/home/haru/Projects/project-github/harus-workstation/.agents/skills/modern-web-guidance/guides/performance/optimize-preload-priority.md` (only preload what the current page needs; the priority signal is wasted on resources the route never uses).

**Fix:** the `(public)` route group from F1 also fixes the CSS graph: the public layout must not import cockpit-only components or `chart-presentation`. Then check the 314 KB chunk's owner with `make web-bundle-report` and either split it behind the cockpit route or drop the dependency from the public path.

### F8 — P2 — a single 8,940 px column with no rendering containment

**Location:** `apps/iroha-web/src/lib/components/PublicActivityTable.svelte:81-140` (up to 50 `<tr>` per page), `packages/iroha-shared/src/theme-ui/components/ActivityHeatmap.svelte:87-100` (365 day cells, each with a `title`), `packages/iroha-shared/src/theme-ui/grapher/Shell.svelte:23-43` (`grid-template-rows: minmax(100vh, 1fr)`, `height: 100vh`).

**Evidence:** `metrics.json` → `viewports.phone` `doc_height: 8940` at 390x844 (10.6 viewports), `viewports.desk` `doc_height: 4620`; `longtasks: 1` / `longtask_ms: 103` on desktop, `2` / `154` on phone, during load alone.

**Guide:** `/home/haru/Projects/project-github/harus-workstation/.agents/skills/modern-web-guidance/guides/performance/defer-rendering-heavy-content.md` (`content-visibility: auto` for below-the-fold containers) and `/home/haru/Projects/project-github/harus-workstation/.agents/skills/modern-web-guidance/guides/css/responsive-design.md` (use `dvh`, not `vh`, for a full-height rail so the mobile address bar cannot clip it).

**Fix:** add `content-visibility: auto; contain-intrinsic-size: auto 120px` to the activity-table row groups and to each heatmap month block, and switch `Shell.svelte:43`'s `100vh` to `100dvh`. On the phone layout, collapse the four stat tiles into a 2x2 grid and move the by-sport breakdown behind a `<details>`; the phone column spends roughly 3,000 px on panels before the first activity row.

### F14 — P3 — no speculative loading or view transition between the two archive URLs

**Location:** `apps/iroha-web/src/lib/components/PublicShowcase.svelte:559-640` (the `/` ↔ `/showcase` switch is a full document load), no `<script type="speculationrules">` anywhere (`rg -n speculationrules apps packages` → no match).

**Evidence:** `metrics.json` `tab_switch` — tab changes cost 19–36 ms locally (fine); the cross-document navigation from `/` to `/showcase` re-downloads the shell and the whole bundle (same 77-asset set), which is the cost F7 measures.

**Guide:** `/home/haru/Projects/project-github/harus-workstation/.agents/skills/modern-web-guidance/guides/performance/improve-next-page-load-performance.md` and `/home/haru/Projects/project-github/harus-workstation/.agents/skills/modern-web-guidance/guides/performance/faster-spa-view-transitions.md`.

**Fix:** emit one `speculationrules` block for the two public URLs with `eagerness: "moderate"`, and either make `/showcase` a redirect to `/` or give the two URLs distinct prerendered documents. Add a same-document `view-transition-name` on the archive header so the tab switch does not flash.

## Performance (Core Web Vitals risks)

Measured, not modelled:

| Signal | Desktop 1280x900 | Phone 390x844 | Slow 4G + 4x CPU @390 |
| --- | --- | --- | --- |
| First contentful paint | 48 ms | 64 ms | 1,248 ms |
| Largest contentful paint | 200 ms (`H1`, 7,980 px²) | 224 ms (`H1`) | not reported before idle |
| Cumulative layout shift | 0 | 0 | 0 |
| Long tasks during load | 1 (103 ms) | 2 (154 ms) | — |
| First activity row | < 1 s | < 1 s | 2,725 ms |
| Document height | 4,620 px | 8,940 px | — |
| Requests / encoded bytes | 118 / 1,014,024 B | 117 / 951,712 B | — |
| Largest single asset | `CgpT0d3g.js`, 1,102,077 raw / 313,044 gzip | same | — |

The LCP element is the `H1` on both viewports, and it is 7,980 px² of text — so LCP is *bound to the JavaScript that renders it*, not to an image. The three risks in order: F6 (nothing paints until the bundle runs), F7 (990 KB of referenced JS+CSS plus a 1.1 MB lazy chunk to fetch first), and the absence of cover images (F2) means adding covers will introduce a new LCP candidate that must ship with `width`/`height` and `aspect-ratio`, or CLS will go from 0 to a visible jump.

## Accessibility

**F11 — P3 — language of parts.** `<html lang="en">` is declared (`metrics.json` `html_lang: "en"`), but `lang_attrs: 1` on both viewports — the only `lang` attribute on the page is the document's. Every Chinese and Japanese title renders without a `lang` declaration: `packages/iroha-shared/src/theme-ui/components/PublicMediaList.svelte:52-60` emits `<span class="media-resolved">{row.title}</span>` with no `lang` from `entry.original_language`/`native_language`. A screen reader will pronounce `相反的你和我` with an English voice. **Guide:** `/home/haru/Projects/project-github/harus-workstation/.agents/skills/modern-web-guidance/guides/accessibility/accessibility.md:246-248` (WCAG 3.1.1 and 3.1.2). **Fix:** carry the language code on the public media row and set `lang={row.language}` on the title span.

**F15 — P3 — the page's only `h1` is a link.** `apps/iroha-web/src/lib/components/PublicShowcase.svelte:611-618` puts `<h1 class="brand-title">Miles & Margins</h1>` inside `<a aria-label="Miles & Margins home">`, and adds a third copy of the name in a `visually-hidden` span. The heading outline is otherwise clean (one `h1` per view, `metrics.json` `h1_count: 1`, `desk-4-Games.png`). **Guide:** `/home/haru/Projects/project-github/harus-workstation/.agents/skills/modern-web-guidance/guides/accessibility/accessibility.md` (heading semantics and links' accessible names). **Fix:** keep the `h1` outside the anchor and let the anchor wrap the brand mark only; drop the redundant visually-hidden span.

**Checked and clean:** tablist semantics and keyboard (roving tabindex, Arrow/Home/End, `aria-selected`, `aria-controls`) in `PublicShowcase.svelte:694-710`; the heatmap exposes one accessible `role="img"` summary rather than 365 focusable cells with an `aria-hidden` grid (`ActivityHeatmap.svelte:78-100`); the routes map is not the only route representation (the city list is real text); no horizontal overflow at 390 or 1280; no keyboard trap observed. Contrast, zoom reflow and text scaling were *not* re-measured in this audit — the previous scorecard at `docs/audits/2026-10-07-v0.6-ux-scorecard.md` is the standing evidence, and this audit did not reproduce it.

## Security headers

**F16 — P2 — the policy stops at framing.** **Location:** `ops/images/Caddyfile:14`:

```text
Content-Security-Policy "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'"
```

**Evidence:** `live-headers.txt` — `/` and `/public/v1/*` both carry exactly those four directives and nothing else; present: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`; absent: `Strict-Transport-Security`, `Permissions-Policy`, `X-Frame-Options`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, `Content-Security-Policy-Report-Only`/`Reporting-Endpoints`. The API answers a cross-origin preflight with `Access-Control-Allow-Origin: *` and `Access-Control-Allow-Methods: GET`, which is deliberate for a public read API and should stay.

**Guide:** `/home/haru/Projects/project-github/harus-workstation/.agents/skills/modern-web-guidance/guides/security/security.md:44` (Phase 3 headers: CSP with nonces/hashes, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`, Trusted Types, plus COOP/CORP/Fetch Metadata, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`), `:56` (HSTS), `:214` (companion headers in parallel), `:237` (keep reporting wired).

**Fix:** in `ops/images/Caddyfile`, extend the CSP with `default-src 'self'`, `script-src 'self' 'nonce-{http.request.header.X-Nonce}'` (or hashes of the two inline scripts the build emits), `style-src 'self'`, `img-src 'self' data:`, `connect-src 'self'`, `font-src 'self'`, `frame-src 'none'`, `require-trusted-types-for 'script'` in report-only first; add `Strict-Transport-Security: max-age=31536000; includeSubDomains` at the TLS terminator, `Permissions-Policy: camera=(), microphone=(), geolocation=()` (the routes map needs no sensor), and `X-Frame-Options: DENY` alongside `frame-ancestors 'none'`. Add the four cover hosts (F2) to `img-src` only if the covers are not proxied. Roll it out with `Content-Security-Policy-Report-Only` for one release and a `Reporting-Endpoints` sink before enforcing.

## Backlog

P1 — The public archive renders inside the private cockpit chrome — render a public shell for `/` and `/showcase` (rail label, nav and sign-in omitted) and keep the cockpit behind auth — `packages/iroha-shared/src/theme-ui/grapher/Shell.svelte`, `apps/iroha-web/src/routes/+layout.svelte`
P1 — Covers exist in the store and are not served by the archive — select `item.cover_image_url` in both export queries, add `cover_image_url` to `Book`/`MediaEntry`, render a fixed-ratio thumbnail (proxy the CDN or allowlist it in `img-src`) — `apps/iroha-server/pkg/media/query.go`, `apps/iroha-server/pkg/publicexport/publicexport.go`, `apps/iroha-server/pkg/httpapi/public_media_integration_test.go`, `packages/iroha-shared/src/theme-ui/components/PublicMediaList.svelte`
P1 — The native Japanese title never reaches the archive — select the `tb_media_titles` `title_kind='original'` subquery as `native_title`, expose it on the public DTO, map it to the row's second line — `apps/iroha-server/pkg/media/query.go`, `apps/iroha-server/pkg/publicexport/publicexport.go`, `apps/iroha-web/src/lib/public/media.ts`
  - Superseded 2026-12-10: shipped as a work projection of `original` claims only (`original_title`, no `native_title`; ADR 0012 amendment, PR #277).
P2 — The sport taxonomy knows five of the twelve types in the data — add elliptical/rowing/dance/strength/snow keys with colors and icons and map Apple Health's strings onto them; delete the duplicate distance-sport lists — `packages/iroha-shared/src/domain/sport.ts`, `packages/iroha-shared/src/domain/sport-icons.ts`, `packages/iroha-shared/src/theme/palette.css`, `apps/iroha-web/src/lib/public/showcase-helpers.ts`
P2 — The archive has no server-rendered content (2,725 ms to first row on Slow 4G) — enable SSR or prerender the newest year for the public routes — `apps/iroha-web/src/routes/+layout.ts`, `apps/iroha-web/src/routes/+page.ts`, `apps/iroha-web/src/routes/showcase/+page.ts`
P2 — The public first load ships the cockpit's CSS and 53 preloads (990 KB referenced JS+CSS, plus a 1.1 MB chunk) — move public routes into a `(public)` route group that does not import cockpit components or `chart-presentation`, then split the 314 KB chunk — `apps/iroha-web/src/routes/+layout.svelte`, `apps/iroha-web/src/lib/components/PublicShowcase.svelte`
P2 — Security headers stop at framing — extend CSP to `default-src`/`script-src`/`img-src`/`connect-src` behind report-only first, add HSTS, `Permissions-Policy`, `X-Frame-Options`, and a reporting endpoint — `ops/images/Caddyfile`
P2 — The Games tab is permanently empty — hide families the year index reports as empty, or state the import boundary instead of fetching a part — `apps/iroha-web/src/lib/components/PublicShowcase.svelte`
P2 — Device titles and gym workouts are second-class, and `Total time` silently means moving time (35.06 h shown, 67.97 h elapsed) — derive labels from the taxonomy, split moving/elapsed into named tiles with their population, and drop Distance/Pace for non-distance filters — `apps/iroha-web/src/lib/public/showcase-helpers.ts`, `apps/iroha-web/src/lib/components/PublicShowcase.svelte`, `apps/iroha-web/src/lib/components/PublicActivityTable.svelte`
P2 — The archive is one unbroken 8,940 px phone column — add `content-visibility: auto` to row groups and heatmap month blocks, replace `100vh` with `100dvh`, and collapse the phone panels — `apps/iroha-web/src/lib/components/PublicActivityTable.svelte`, `packages/iroha-shared/src/theme-ui/components/ActivityHeatmap.svelte`, `packages/iroha-shared/src/theme-ui/grapher/Shell.svelte`
P3 — Language of parts is missing on every non-English title — carry the language code on the public media row and set `lang` on the title span — `packages/iroha-shared/src/theme-ui/components/PublicMediaList.svelte`, `apps/iroha-web/src/lib/public/media.ts`
P3 — `isCockpit` is written and never read — remove the `?date=` branch or use it — `apps/iroha-web/src/routes/+page.ts`
P3 — The public tab loader re-implements `createAsyncResource` — route the parts through the shared resource so a refetch cannot re-trigger the first-load overlay — `apps/iroha-web/src/lib/public/lazy-part.svelte.ts`, `apps/iroha-web/src/lib/components/PublicShowcase.svelte`
P3 — No speculative loading between `/` and `/showcase`, no view transition on the archive header — add a `speculationrules` block and a `view-transition-name` — `apps/iroha-web/src/lib/components/PublicShowcase.svelte`
P3 — The page's only `h1` is a link with the brand name repeated three times — keep the `h1` outside the anchor and drop the redundant visually-hidden span — `apps/iroha-web/src/lib/components/PublicShowcase.svelte`
P3 — Presentation helpers are duplicated between the web app and the shared package (`formatSport` and friends), which is how F4's two distance-sport lists drifted apart — have `apps/iroha-web/src/lib/format.ts` re-export from `@iroha/shared/format/format` instead of redefining — `apps/iroha-web/src/lib/format.ts`, `packages/iroha-shared/src/format/format.ts`
