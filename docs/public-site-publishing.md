# Public-site publishing

Companion to [roadmap Milestone 7](roadmap.md#milestone-7-privacy-and-publishing). That section says the design; this document is the operational detail. Tracks
[issue #41](https://github.com/azusachino/iroha/issues/41).

The public site reads live data. The public archive, part of `apps/iroha-web` (the separate `apps/iroha-public-site` app is retired), fetches the sanitized projection from iroha-server's anonymous `/public/v1` API in the browser (ADR-0008:
anonymous visitors see only the sanitized projection). There is no export job, no builder job, and no data baked into the build.

Earlier designs committed a snapshot to `main` for GitHub Pages, then exported to a volume that a nightly builder job compiled into a static site. Both are retired.

## Pipeline

```mermaid
flowchart LR
    DB[(Postgres/PostGIS)] --> SNAP["iroha-server: publicexport.BuildSnapshot<br/>+ Validate (schema + privacy gate)"]
    SNAP --> CACHE["in-memory snapshot<br/>(24h, rebuilt on activity revision change)"]
    CACHE --> API["GET /public/v1/{summary,activities,routes,books,anime,games,manga,meta}<br/>GET /public/v1/activities/{id}"]
    API --> SITE["iroha-web image<br/>(Caddy: static shell + /public/v1 and /api proxy)"]
    SITE --> LIVE["iroha.azusachino.com (Cloudflare Tunnel)"]
```

- **Endpoints.** `summary`, `activities`, `routes`, and `meta` come from one validated activity snapshot. `books`, `anime`, `games`, and `manga` come from one validated media snapshot. `activities/{id}`
  returns one activity's route, samplings, and laps, and the site fetches it only when an activity is opened.
- **Validation gate.** `publicexport.Validate` and `ValidateActivityDetails` run before the activity parts are served; `ValidateBooks`, `ValidateAnime`, `ValidateGames`, and `ValidateManga` run before
  the media parts are. A failure returns `500 public_unavailable`; unsanitized data is never served. The gate catches a raw (non-`act_`) ID, a negative metric, an `ended_at` before `started_at`, or an
  out-of-range coordinate: the shapes a change that bypassed the sanitizer would produce.
- **Route traces are public with privacy protections.** By owner decision (2026-09-28), public routes and details apply endpoint privacy trimming (the first and last 200m are dropped to prevent pinpointing home/work locations; tracks under 400m are omitted) and coordinate rounding to 5 decimal places (~1.1m precision) to remove micro-precision tracking.
- **Caching.** The server keeps each snapshot for up to 24 hours. The activity snapshot is keyed on the activity revision and the media snapshot on the media revision, so a new or changed item is visible on
  the next request and anonymous traffic cannot force a rebuild. The parts send `Cache-Control: no-cache` with their exact-byte ETag, so a browser revalidates on every visit — a 304 when nothing changed, and
  fresh year data the moment an import or reprocess changes the projection. Cover responses keep `public, max-age=31536000, immutable` because their `?v=<hash>` URL is immutable.
- **Limits.** Two per-client budgets, both per minute: the JSON parts share 120, and `/public/v1/media/{id}/cover` has its own 1200, because one media panel opens dozens of
  covers at once and a shared budget answered those covers `429` while the parts still had room. Covers are not unlimited: each cover URL is versioned and immutable, its upstream
  fetch is bounded by the finite public item set behind the cover cache and singleflight, and a client past 1200 cover requests in a minute gets `429 rate_limited` like any other
  public route. GET only; any origin may read.
- **Isolation.** The site's Caddy proxies only `/public/v1/*`. The private `/api/v1` is not reachable through it.

## What is public

Each part serves only the rows below. Every other row, in any media type, stays private.

| Part | Public rows | Statuses |
| --- | --- | --- |
| `summary` | Aggregate activity totals. | Not applicable. |
| `activities` | Sanitized activity records, paged. | Not applicable. |
| `activities/{id}` | One activity's route, samplings, and laps. | Not applicable. |
| `routes` | Route lines, with privacy trimming. | Not applicable. |
| `books` | `media_type = 'book'`. | `completed` only. |
| `anime` | `anime_season`, `movie`, `ona`, `ova`, `special`. | `completed`, and `in_progress` not hidden from the continue shelf. |
| `games` | `game`. | `completed`, and `in_progress` not hidden from the continue shelf. |
| `manga` | `manga`, `one_shot`, `light_novel`. | `completed`, and `in_progress` not hidden from the continue shelf. |
| `meta` | Snapshot generation time, route flag, activity count, the year index, the undated counts and the aggregate score buckets. | Not applicable. |

Planning, abandoned, and paused rows are not public. A paused row is an `in_progress` item hidden from the continue shelf.

Book entries carry a title, an original title, authors, a status, dates, and an optional cover. Anime, game, and manga entries carry a title, an original title, a format, a status, progress, dates, and an optional cover. `started_at` and `finished_at` are published only at day precision and are omitted when the source gave no day.

An anime, game or manga entry also carries `date`, `date_basis` and `date_precision`: the calendar date the archive files it under, which field resolved that date (`completed`, `started`, or `list_updated`), and how much of it the source supplied (`day`, `month` or `year`). A month or year date carries a representative first day so range queries stay correct, so a consumer must render it through the precision — "May 2024" or "2024", never the first of the month — and the archive labels `list_updated` as "logged", because the provider's list-entry time is when the entry was recorded, not when the work was finished.

- `original_title` is the work's own title in its own language (`原作の題名`, `潜水员戴夫`), with `original_language` beside it. It comes only from the work projection over the work's `title_kind = 'original'` claims (ADR-0012); when the work records no original claim the field is omitted rather than filled in from the resolved title. The resolved `title` still ships, so the archive can show a name the reader can search for.
- `cover_url` is the same-origin path `/public/v1/media/{id}/cover?v=<hash>` for a row whose item records a cover; the field is omitted otherwise. iroha fetches and caches that image itself, so a visitor's browser never contacts a provider CDN. The hash is the upstream cover URL's `imagefetch.Key`, so a replaced cover is a new URL and the response can be `immutable`.
- `progress_units` and `progress_total` are null when the title has no counted unit.
- `progress_total` is the progress record's own total when a source recorded one, else the item's stored count for the same unit: an anime in progress with `episode_count = 12` and no provider total serves `progress_total: 12`. A count is never borrowed across units, so a manga tracked in volumes has no `progress_total`. Values are served as stored: a position past its total (a re-watch, a special) ships as it is.
- Manga progress counts volumes. The unit name is not published.
- Provider ids, external refs, matching metadata, notes and reading time are never published. A per-title score, rating or rating scale is never published either; only the aggregate buckets `meta` carries below are.

## Scope: one calendar year per part

Every part takes `?year=`, so a visitor downloads one year instead of the whole archive. `routes` alone was 1.08 MB and `manga` 848 rows before scoping.

| Request | Serves |
| --- | --- |
| `?year=2026` | That calendar year, in the server's `IROHA_TIMEZONE`. |
| `?year=undated` | Media rows with no completion date, no start date and no provider list-entry time. Media parts only; any other part answers `400 invalid_year`. |
| no `?year=` | The current calendar year in the server's timezone. |
| anything else | `400 invalid_year`. There is no "every year" request: the archive browses one year at a time, so no single request can pull the whole catalog. |

`meta` carries `years`, newest first, each with the public record count of every part (`activities`, `books`, `anime`, `games`, `manga`). That index is how the archive offers a year without fetching it first, and it replaces what an "every year" request used to be for.

`meta` also carries `undated`, a separate object counting the public records per family that hold no usable date (`books`, `anime`, `games`, `manga`). It is never a row in `years`: an undated record belongs to no calendar year, so it cannot name one or be offered as one. The archive's Year control therefore lists calendar years only; each media panel ends with its own "Date unavailable (n)" group, which fetches `?year=undated` for that part when it is first opened (or immediately, when the selected year holds none of that family). Every count is present, and a family with no undated record reads `0`.

### Score distribution (aggregate only)

By owner decision (2026-12-11) the archive shows a score-distribution chart, and `meta` carries the aggregate it is drawn from: `score_buckets` and `score_unrated`, each keyed by family and then by scope, where a scope is `"all"` or a calendar year.

```json
"score_buckets": {"anime": {"all": [0, 0, 0, 0, 1, 2, 0, 3, 1, 4], "2026": [0, 0, 0, 0, 0, 1, 0, 2, 0, 3]}},
"score_unrated": {"anime": {"all": 7, "2026": 2}}
```

- A title's score is its rating normalised onto `rating / rating_scale * 10`, taken from its latest rated state; a rating above its own scale is clamped into the top bucket. A title counts once, at that one rating.
- The ten buckets are the half-open intervals `(0,1] … (9,10]`: index `i` holds a normalised score in `(i, i+1]`, and a score of exactly `0` is index `0`. A title with no rating at all is not a zero score; it is counted in `score_unrated` instead.
- The year keys are the years `meta.years` offers, filed by the same date expression and the same `IROHA_TIMEZONE` as the parts, so one year's bucket total plus its unrated count equals that year's part rows. `"all"` covers every public record, dated or undated.
- Every family answers every scope, with ten zeros where it holds no rated title, so a chart never reads a missing key as an empty one. Only public records are counted, under the same visibility rule as the parts.
- Buckets are published at family-and-year granularity with no minimum count, and the owner accepted the privacy cost of that on 2026-12-14 (#285). A family-year holding a single rated title narrows that title's score to one bucket of ten, and two or more scopes compose: subtracting a year's buckets from the `"all"` buckets leaves the other years, and comparing two snapshots taken a title apart isolates what changed between them. A minimum-count suppression rule would therefore buy little while hiding the small families it was meant to protect, so none is applied.

No per-title score, rating or rating scale is published anywhere: `publicexport.Validate*` rejects an entry that carries one, and `ValidateMeta` rejects a bucket array that is not ten counts long.

Each `(part, year)` representation has its own ETag, so a year change is never served another year's cached body, and a changed row only re-downloads the year it belongs to.

A media row's date is resolved in one order: its completion date at any precision, then its start date at any precision, then the provider's own last recorded time for the item's list entry (`tb_media_state_history.provider_recorded_at`, written from the source's list-update field such as AniList `MediaList.updatedAt`, never from iroha's own timestamps). That last step is published as `list_updated` and labelled "logged", and it is a calendar date in the server's zone (`IROHA_TIMEZONE`), the same zone `?year=` bounds and the activity summary bucket by, so an entry recorded at 05:00 on January 1st in the server's zone files under the new year even though it is still December 31st in UTC. Only a record with none of the three is undated, so the year index, the undated bucket, the counts and the parts all run the same expression and stay in agreement.

Inside a year, media is ordered newest first by that date, with the item id as the tiebreak; undated rows sort last. A coarse date sorts at the end of its own month or year, so a record dated only "May 2024" reads after a day-dated May record instead of at the month's start. Month or year precision is never promoted into a day, and no date is inferred.

## Public-host response policy

Content-hashed `/_app/immutable/*` assets carry `public, max-age=31536000, immutable`; HTML and API responses do not inherit that policy. Public JSON edge caching is unchanged and is not established by this configuration.

The tunnel terminates HTTPS. Caddy sends host-only HSTS (`max-age=31536000`), without `includeSubDomains` or `preload`. Permissions-Policy denies camera, microphone, geolocation, payment and USB: the site displays imported routes and does not need browser location access.

`make public-site-response-check BASE=http://127.0.0.1:18080` checks the isolated shell/asset fixture used in CI, including private-path isolation and public-proxy failure responses. It refuses non-local URLs. This is not deployed edge verification.

To roll back HSTS, serve `Strict-Transport-Security: max-age=0` over working HTTPS and verify that response at the edge before reverting the image. Removing the header alone does not clear clients' remembered policy. Host-only scope avoids changing sibling hosts; HTTPS must remain available during rollback. Immutable assets must keep content-addressed filenames; deploy a new hash rather than overwriting an existing asset.

## Rollback

| Symptom                               | Action                                                                                                                                                        |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public numbers look wrong             | Check `iroha-server` logs for `build public projection`, fix the data or the projection, and the next request rebuilds it once the activity revision changes. |
| A site release is broken              | Roll the `iroha-web` image pin back in the deployment repo.                                                                                           |
| `/public/v1` must go dark immediately | Block `/public/v1/*` at the ingress or scale `iroha-web` to zero in the deployment repo; the server keeps serving the private API.                                                           |

## Local development

`make web-dev` proxies `/public` to the local iroha-server (`IROHA_DEV_API_TARGET`, default `http://127.0.0.1:8080`), so the archive at `/showcase` shows whatever the local database
holds. The `iroha-export-public` CLI (`make export-public`) still writes a static snapshot to disk for manual inspection.

## Deployment contract

1. Build and deploy the `iroha-web` image (`make image-web`) with `IROHA_SERVER_UPSTREAM` pointing at iroha-server.
2. Let the `iroha-web` pods reach iroha-server on its HTTP port. The same Caddy also proxies `/api/*`, so the public host serves the private API behind the owner session; see [public exposure](iroha-server.md#auth).
3. Verify that `https://iroha.azusachino.com/` loads, opening an activity loads its detail, and a private `/api/v1/…` read on the public host without a session answers `401` rather than private data.
