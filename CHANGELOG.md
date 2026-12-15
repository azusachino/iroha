# Changelog

All notable changes to this project are documented in this file.

The format loosely follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). This project does not yet follow strict semantic versioning guarantees — pre-1.0 releases may change the API
contract between minor versions.

## [Unreleased]

### Added

- **The Almanac showcase gains a "How it works" tab beside the data tabs, and Grapher's showcase is unchanged (owner request, 2026-12-15).** The choice travels through `public-registry.ts` the way the other public compositions do: `getPublicShowcaseExtras` maps Almanac to its `how` tab descriptor and the new `almanac/HowItWorks.svelte` panel and Grapher to `undefined`, and `archiveSectionsFor` grows an optional `extraSection` the showcase state appends to its own list — so the tab joins the archive's tab machinery (ids, roving tabindex, arrow keys, the frame's scope line through its `context`) with the web component never branching on the language, and a Grapher visitor sees exactly the tabs they saw before. The panel is one ruled section whose five stages — Sources, Intake, Canonical store, Public projection, This archive — render from typed data in `almanac/how-it-works.ts` (unit-tested beside themselves: the order, one plain sentence per stage, and nothing matching the private-names pattern), each a serif label and one sentence true to `docs/import-pipeline.md` and `docs/public-site-publishing.md`; the ordered list is the screen reader's reading order, while the drawn stage numbers and the hairline connector arrows — left-to-right over the archive measure, stacked with down-chevrons at 390px — are decorative pseudo-elements. The stages reveal in sequence the first time the view opens or scrolls into view through slice 66's reveal helpers (`observeReveal`, `startsInView`, `prefersReducedMotion`), motion opt-in under `prefers-reduced-motion: no-preference` so the final state is the static default, and a reduced-motion reader paints it at once. `e2e/almanac-how-it-works.spec.ts` walks the tab — click and End-key reachability, the five labels in order as an ordered list, the reveal unfired below the fold and settled after entering view, the reduced-motion final state without scrolling, no horizontal overflow at 390 dark, and no such tab under the stored Grapher choice — and fails at the base commit `9b5ba0a7`, where the tab does not exist. Shots of the tab at 1280 light and 390 dark land in the `E2E_SHOTS_DIR` runs (#292).
- **The Almanac showcase draws no bar charts: the time series are animated reveal-on-scroll area charts and the breakdowns are a ring and a ranked dot row (owner decision, 2026-12-15).** Two new shared theme-ui components under `theme-ui/components/` — never a fork of `BarChart` with the bars swapped — carry the mechanic once: `RevealAreaChart.svelte` (smooth accent line, soft area fill, ruled axes, serif labels through a `labelFontToken`, the exact-values data table reused from `BarChartDataTable`) and `RevealBreakdownChart.svelte` (a proportional ring for parts of a whole within `RING_MAX_CATEGORIES` = 6 nominal categories, a ranked dot row past that or whenever the caller marks the categories ordinal). Both hand the first viewport entry to ECharts' own animation through an IntersectionObserver: a chart below the fold paints its full series data at rest (`animation: false`, so the first-render paint guard still holds) and draws in the first time it scrolls into view; a chart revealed at mount draws in on its first paint with no finished frame flashing first; `prefers-reduced-motion: reduce` never animates and paints the final state at once. Every chart names its geometry through a `data-chart-kind` attribute (`area` | `ring` | `dot`). The pure option builders and the reveal helpers live in `reveal-charts.ts` (unit-tested beside them: the ≤6 ring rule, the animation gate, the dot row's hidden connecting line — a stem would need the bar family this slice removes — and its one-interval axis headroom). `almanac/PublicMediaCharts.svelte` renders completions by month and titles by year as area charts, scores as an ordinal dot row (a ring would read the 1–10 scale as segments of a whole), and formats as a ring in the shared nominal palette; `almanac/PublicBooksTrend.svelte` and `almanac/PublicBooksYear.svelte` move their trend and monthly charts onto the area chart (the trend keeps its selected-year dimming and its own data table); the Run tab's monthly observations read as the area chart under Almanac with the same accessible name, while Grapher keeps `MonthlyBarChart` and every Grapher showcase chart unchanged (the Grapher-pinned specs pin them). `e2e/almanac-showcase-charts.spec.ts` reads the ECharts option through the shared inspector, which now reports each series' `type` and per-datum colours: no bar series on the Run, Books, Anime or Manga tab under Almanac (the assertion is red at the base commit, where the Run tab's monthly chart answers `"bar"`), a below-fold chart not animated before it scrolls into view and animated after, and the four charts' final state present at once under reduced motion; `almanac-media-tab.spec.ts`'s colour proof now reads the ring's per-slice palette as resolved paint values while the ordinal charts keep the mode's accent. Shots of each tab at 1280 light and 390 dark under Almanac are captured by the existing `E2E_SHOTS_DIR` runs (#292).
- **The cockpit's Library routes render as Almanac compositions when the owner selects the preview.** The registry's `ALMANAC_THEME` now owns `media` and `media-detail` beside `today`, `shell` and `activity-detail` (`routes: ["today", "activity-detail", "media", "media-detail"]`), and `(cockpit)/library/+page.svelte` and `(cockpit)/library/[id]/+page.svelte` render `getThemeComponent(language, "media"/"media-detail")` through the theme context instead of importing Grapher's compositions directly, so the pages keep owning data loading, `createAsyncResource`/`LoadingBoundary` and navigation while the composition varies. The display derivations exist once: `theme-ui/components/media-summary.ts` holds the family and status filter vocabularies MediaHeader renders, the library summary's figures and empty-statuses note, and the detail's provenance rows — Grapher's focal band, header and detail panel and Almanac's ruled figures are two renderings of the same strings. Almanac's compositions (`theme-ui/almanac/Media.svelte` + `MediaDetail.svelte`, with the family tabs and filters as `MediaControls.svelte` after the 400-line gate's split by responsibility) are the broadsheet spread: small-caps kicker over the serif name, small-caps family tabs, hairline filters, the summary as `StatRow` figures, the three shared bar charts on the paper, the titles as a ruled grid of shared `MediaAssetCard`s, and the detail as kicker/title/dateline with the rating as a serif figure, the hairline progress rule, the shared progress-history chart and `MediaUpdateList`, and ruled event-log and provenance lists — every control, filter, link and empty/loading/error state keeping Grapher's accessible names, with the generic surface tokens scoped to each composition's subtree so the shared components resolve to paper, hairlines and ink, flat, no card shadows. `e2e/almanac-cockpit-62.spec.ts` walks it: with `almanac` stored, each route renders the `data-composition` hook with no Grapher tile class, the family/status/year filters actually filter, an empty selection says so, the detail shows progress, history chart, event wording and provenance, both hold the broadsheet with no horizontal overflow at 390px dark; with nothing stored the routes render Grapher's compositions unchanged, and the Grapher-parity proof captures the same nothing-stored states at base and head as full-page screenshots that hash identically. The Almanac cases fail at base `cb4a545` (4 failed / 1 passed — the four `almanac stored` cases fail on the missing `data-composition` hooks, the nothing-stored Grapher case passes). `theme-registry.test.ts` pins Almanac's component map (`today`, `shell`, `activity-detail`, `media`, `media-detail`) and the Grapher fallback for everything else (#292).
- **Motion's record detail renders as the Almanac composition when the owner selects the preview.** The registry's `ALMANAC_THEME` now owns `activity-detail` beside `today` and `shell` (`routes: ["today", "activity-detail"]`), and `(cockpit)/motion/[id]/+page.svelte` renders `getThemeComponent(language, "activity-detail")` through the theme context instead of importing Grapher's composition directly, so the page's data loading, `createAsyncResource`/`LoadingBoundary`, error notices, navigation and its directly rendered shared charts stay in one place while the composition varies. The detail's display derivations exist once: `theme-ui/components/activity-detail-figures.ts` (unit-tested beside it) produces the summary items — the primary distance (or the page's route/sample-derived fallback, else a dashed Duration), elapsed and moving time, pace per km or per 100 m for swims, average and maximum heart rate, elevation joining only a thin summary, then the source brand — the exact record's evidence items (samples, moving time, maximum HR, route points; a stream the page has not read yet reads as a dash, not a premature zero), the missing-measurement note ("Average HR unavailable · Elevation unavailable") and the laps provenance line; `grapher/ActivityDetail.svelte`'s FocalBand primary, stats grid and evidence dl now consume the same helpers, so Almanac's ruled figure rows and Grapher's tiles are two renderings of one set of strings and cannot disagree about a record. The splits table moved the same way: `theme-ui/components/ActivityLapsTable.svelte` renders the "Activity laps" table (Lap/Distance/Duration/Pace/Avg HR) inside the size container that keeps all five columns whole at 390px, and both lap panels embed it — Grapher's `ActivityLapsPanel` keeps its PanelFrame, Almanac's keeps its ruled label — so neither language grows a second table that can drift; Grapher's rendered DOM is unchanged apart from svelte's per-file scope hashes (the parity proof below). Almanac's composition (`theme-ui/almanac/ActivityDetail.svelte` + `ActivityLapsPanel.svelte`) is the broadsheet entry: small-caps kicker over the serif title, the dateline, the indoor stamp and the shared source badge, the session summary and exact record as `StatRow` figures on the paper, the page's own route and chart panels between summary and laps (indoor records read their laps first, the same order Grapher renders), with the generic surface tokens scoped to the composition's subtree so the page's shared charts, map panel and badge resolve to paper, hairlines and ink instead of Grapher's navy glass — flat, no card shadows. `e2e/almanac-cockpit-60.spec.ts` walks it: with `almanac` stored, an indoor record renders the `data-composition="almanac-activity-detail"` hook with no Grapher tile class, the same summary values, derived lap splits summing to the record's distance, the fused chart's derived-pace caption and data table, the power/stride/energy panels and the exact-record figures; a routed record keeps its map, its measured laps and Grapher's panel order; both hold the broadsheet with no horizontal overflow at 390px dark; with nothing stored the page renders `article.grapher-detail` unchanged. `theme-registry.test.ts` pins Almanac's component map (`today`, `shell`, `activity-detail`) and the Grapher fallback for everything else. The Almanac cases fail at base `e6fd4328` (in a temporary worktree of the base with this spec copied in: 4 failed / 1 passed (27.3s) — the four `almanac stored` cases fail at `expect(page.locator('[data-composition="almanac-activity-detail"]')).toHaveCount(1)`, the hook no base page renders, and the nothing-stored Grapher case passes). The Grapher-parity proof captures the same nothing-stored state (indoor fixture, 1280 light) as a full-page screenshot in a temporary worktree of the base and at head, and the two files hash identically (both `sha256 1ac37ac02af45fe43ba46d62905bc76014ca852cfec8d0d01df656376a79cd5f`) (#292).
- **The cockpit renders inside an Almanac shell when the effective design language is `almanac` — page zero of the owner's decision that the whole cockpit becomes Almanac (2026-12-15).** The registry's `ALMANAC_THEME` now owns `shell` beside `today` (`components: { today, shell }`; routes stay `["today"]` — the frame is not a route), and a new `getThemeShell(language)` accessor resolves the cockpit's frame with the same one fallback as `getThemeComponent`: a language owning no shell renders Grapher's, so no caller ever receives undefined. `(cockpit)/+layout.svelte` renders `getThemeShell(language)` through `$derived` instead of importing Grapher's shell directly, so the frame follows the stored choice and the user menu's design switch without a reload, exactly as Today's composition already does. The new `theme-ui/almanac/Shell.svelte` implements the same `ShellThemeProps` contract as `grapher/Shell.svelte` and paints the page surface for the whole cockpit viewport: the prototype's broadsheet on the archive's 1180px measure — a slim ear row (host brand left, host actions right), a centred small-caps navigation band whose active entry underlines in the accent (the prototype's `nav a.on`; the prototype's text-only nav hides the labels' icons), the strong double rule under the band (`Rule.svelte`, the shell reuses it three times), the page column, and a quiet ruled footer carrying Grapher's evidence line — with `data-shell="almanac"` as the stable hook. The shell owns placement and decoration only: the brand, nav and actions snippets stay the host's markup with the same routes, accessible names, keyboard behaviour and `aria-current`, and the disclosure groups open on the paper (a hairline-ruled card instead of the glass panel). `Masthead` is deliberately absent — cockpit pages own their single h1 (Today renders the nameplate), so the frame does not compete. Pages not yet ported keep Grapher's compositions on the Almanac surface (dark-mode contrast tokens still resolve; the Grapher DOM at base vs head is unchanged — the parity proof below). `theme-registry.test.ts` now pins that every registered language owns a shell (the registry fallback would silently render Grapher's if one drifted away) and that Almanac's component map is exactly `today` + `shell`; `docs/frontend-theme-architecture.md`'s 2026-12-15 amendment now says the stored choice selects the Almanac cockpit shell. `e2e/almanac-cockpit-shell.spec.ts` walks it: with `almanac` stored, `/today` renders the shell hook with Grapher's rail gone, the same brand/nav/command accessible names, `aria-current` on the current page and moving across a click to `/overview` and back, a Domains group opening by click and closing on Escape, the command palette still opening, and the nav usable at 390px dark (every entry inside the viewport, a group opens, no horizontal overflow) with rendered text contrast measured in light and dark, plus full-page shots of `/today` and `/overview` at 1280 light and 390 dark under `E2E_SHOTS_DIR`; with nothing stored — and with `grapher` stored — the cockpit renders Grapher's rail unchanged. The five Almanac cases fail at base `45e705a3` (in a temporary worktree of the base with this spec copied in: 5 failed / 3 passed, `expect(locator).toBeVisible() failed — locator('[data-shell="almanac"]') — element(s) not found`), and the Grapher-parity proof dumps `document.body.innerHTML` at one state (`/today` and `/overview` under grapher with the same fixtures, dev bootstrap scripts stripped) in the base worktree and at head, and the dumps are byte-identical after removing svelte's per-component scope tokens, which are `hash(filename)` and therefore vary only with the temporary worktree's path (#292).
- **The public archive defaults to Almanac, and the cockpit keeps Grapher (owner decision 2026-12-15, D1; [ADR 0014](docs/adr/0014-almanac-is-the-public-archive-default.md)).** The first-paint script in `app.html` now picks the default from the path before anything paints: a route the `(public)` group serves (`/`, `/showcase`, `/?activity=…`) opens in Almanac with nothing stored, every other route keeps Grapher, and a stored `iroha-design-language` naming a known id still wins on both surfaces (so the owner can preview Almanac or opt out, and the Today preview switch keeps working). The script's route literal is pinned to `src/routes/(public)` by a new drift test in `theme-registry.test.ts`, beside the existing known-ids pin, so a future public route cannot silently open in the cockpit's default; the `catch` branch applies the same per-surface default. Everything on the public path already followed the effective language through `public-registry.ts` and the `(public)` layout, so no component changed. Grapher's public specs (`public-*.spec.ts` and the other specs that load an archive route expecting Grapher's markup — chart startup and scope, tabular tiles, compact reachability, the Grapher pilot baseline, the equivalence comparison's public page) now store Grapher explicitly through one shared `useDesignLanguage(page, "grapher")` e2e helper, with no assertion changed; `design-language-preview.spec.ts` asserts the new default (an unknown stored id and an empty store end on the route's default), and `almanac-public-shell.spec.ts` proves the default itself: nothing stored renders the Almanac masthead on `/` and `/showcase` while a signed-in owner's `/today` keeps Grapher and its primary navigation — the proof fails at the previous commit `a9920241`, where both archive routes opened in Grapher. The report-only `pilot-audit` public year-switch test, which drives Almanac's year-row buttons, now finds them without storing anything. `docs/adr/0014-almanac-is-the-public-archive-default.md` records D1–D4, the per-surface default, the registry and preview rules, and the rejected alternatives (#285).
- **The public Run tab reads as the Almanac archive the other tabs do, with one definition of each wrapper.** `public-registry.ts` now maps each language to a run composition - its stat figure and its panel section - beside the shell, frame, media and reading compositions: Grapher keeps `components/StatTile.svelte` and `components/PanelFrame.svelte` (its tiled stat grid stays in the panel itself, so `statRow` stays undefined there), and Almanac gets the extracted `theme-ui/almanac/StatFigure.svelte` - the small-caps key over a large serif tabular figure, now shared with `PublicMediaCharts.svelte`, whose stat row moved to the new `StatRow.svelte` so the media tabs' four figures and the run tab's five render through one piece - and the new `RuledSection.svelte`, a soft hairline over a small-caps label built on slice 47's `Rule.svelte` in place of the bordered card. `PublicShowcaseRunPanel.svelte` keeps its data wiring and markup shared: one `statFigures` derivation feeds both languages' rows (Grapher's per-tile `--accent` rides along unused under Almanac), and the charts, heatmap, sport bars, route map and activity table stay the same components with the same data. `e2e/almanac-run-tab.spec.ts` walks the tab with `almanac` stored: the five figures show the values Grapher's tiles show for the same fixture, both charts carry series data through the shared ECharts inspector, a year switch through the year row redraws the figures, the cumulative chart and the monthly chart, the six section labels are present, nothing overflows at 390px dark, and rendered contrast holds in light and dark; the Almanac cases fail when the panel renders Grapher’s wrappers unconditionally. The fix pass makes every panel read as the ruled archive the slice promised: the five figures stay on one line at five columns — `StatRow` derives a smaller serif token from the column count and `StatFigure` consumes it (`white-space: nowrap`, the media row’s four columns keep the display default) — and each of the six panels shows exactly one heading, the ruled small-caps label, which carries the year on the three chart panels and follows a year switch: the heatmap renders `embedded` inside the ruled Activity history section, and the routes and records sections and both charts drop their own headings and bordered cards under Almanac through optional `embedded`/`heading` props that default to Grapher’s look (the spec measures one-line figures at 1280 and 390, one ruled heading and no bordered card per panel, and the year-bearing labels across a switch) (#285).
- **Today renders as the Almanac composition when the owner selects the preview, through the first visible design control.** The user menu gains a Design group — Grapher and Almanac (preview) as `menuitemradio` options wired through the theme context's `select`, so the provider, `html[data-language]` and the stored `iroha-design-language` choice move together and the first-paint script keeps the choice across reloads. The registry's `ALMANAC_THEME` now owns `today` (`routes: ["today"]`, `components: { today }`), and `TodayCockpit` renders `getThemeComponent(language, "today")` instead of importing Grapher's composition directly, so the cockpit's data and state stay in one place while the composition varies. Almanac's Today implements the same `TodayThemeProps` contract without copying Grapher's behaviour: the prototype's masthead ("The Iroha Daily" over "Vol. <year> · Personal Edition" and the canonical day's dateline, one `h1`), the day scrubber reused as-is under it over the double rule, the ruled three-column day — each ring as a ruled figure (the large number, its goal, the provenance line, a hairline progress rule in the ring's own colour; no ring SVG, D3), plus steps, sessions and the night with its recorded stage strip and legend — the briefing whose lede composes the day's own facts through the pure `briefingLede` helper (unit-tested in `almanac/today.test.ts` beside the dateline, clock-time and figure-wording helpers) set with a drop cap when the lede begins with a letter (a digit-led lede reads whole rather than splitting its first figure), and the media ledger as ruled rows (clock time, serif title with CJK wrapping, the event's own wording) with its dated provider updates as ruled rows on the same tokens, worded through the shared `components/media-update` helpers MediaUpdateList itself uses. Missing sections say what is missing, never a blank — the figures column derives its missing-rings and missing-steps notes from the shared `todayFigureNotes` wording Grapher's focal band uses. `e2e/almanac-today.spec.ts` walks it with current-day fixtures: the control switches to Almanac and back and survives a reload, the composition's masthead, figures, columns, drop cap and ledger (CJK titles wrap with no overflow at 390px dark), exactly one `h1`, rendered contrast in light and dark, and Motion still rendering Grapher's composition under Almanac; the spec fails when `TodayCockpit` renders Grapher's Today unconditionally (#285).
- **The public Books tab renders as Almanac's reading composition when the effective design language is `almanac`.** `public-registry.ts` now maps each language to a whole reading composition beside its media composition — Grapher's `grapher/PublicReading.svelte`, and the new `theme-ui/almanac/PublicBooks.svelte`, which the panel picks once at mount by the same `effectivePublicLanguage` rule the shell, frame and media panel use, so the tab never flashes a second language — and the books panel keeps every behaviour Grapher's reading panel shows: the loading, unavailable and empty notes, the trend chart's decade window that follows the selected year, and the "Date unavailable" group with its lazy load. Almanac's composition opens with a ruled stat row (Finished, All years) whose counts derive from the same wire data the trend chart's table reads through the shared shaper (`components/public-reading.ts`, reused unchanged), then shows the books-finished-by-year trend chart — the shared `BarChart` in a horizontally scrolled window with the year select and, across a decade or more, the trend-range select — and the per-month completions chart, each under a hairline rule with a small-caps section label. The year's books are ruled rows grouped under month headings, each row a portrait cover through the unchanged `publicCoverImage` contract or the lettered paper block — now one shared `almanac/CoverBlock.svelte` with its `cover.ts` helpers, so the media tabs and the books tab never grow second versions — the title in the theme serif (Lora, CJK titles wrap and never overflow), and the meta line in small caps (authors, the finish date and its `<time>`). `e2e/almanac-books-tab.spec.ts` walks the tab with `almanac` stored: the trend chart carries series data and resolves its mark to the mode's accent, a year switch keeps the panel mounted and the trend chart's decade window alive across the quiet refetch (marked element, range value and data-table rows), the rows show a cover or the lettered block, a long CJK title wraps with no horizontal overflow at 390px, the undated group opens and lazy-loads, the empty and unavailable notes render, and rendered contrast holds in light and dark; the spec fails when the panel renders Grapher's reading composition unconditionally (#285).
- **The public media tabs render as Almanac's compositions when the effective design language is `almanac`: a ruled stat row of serif figures, the same four charts set in the broadsheet's tokens, and the title list as ruled rows.** The three tabs (Anime, Manga, Games) share one panel, so the language selection moved into the public registry: `public-registry.ts` now maps each language to a media composition — Grapher's `grapher/PublicMediaCharts.svelte` beside `components/PublicMediaList.svelte`, and the new `theme-ui/almanac/{PublicMediaCharts,PublicMediaList}.svelte` — and `PublicShowcaseMediaPanel.svelte` renders `Media.charts`/`Media.list` through it, so a tab never mixes a Grapher chart with an Almanac list. Almanac's charts composition opens with the prototype's ruled stat row — small-caps keys (Titles, Finished, In progress, All years) over large serif tabular figures, four columns that fold to two by two at the phone width — whose counts derive from the same wire data the charts read through the new pure `mediaFamilyStats` (`components/public-media-charts.ts`, unit-tested beside the other shapers; All years reuses the titles-by-year chart's own selection so the two surfaces cannot disagree), then shows the same four charts Grapher shows — completions by month, scores with the scope toggle, formats, titles by year — under hairline rules with small-caps section labels, keeping the empty-year notes, the year-only and no-score notes and the data tables byte for byte in what they say. Almanac's list composition renders the month/year headings as small-caps ruled rows, each row a portrait cover (through the unchanged `publicCoverImage` contract: sized, lazy, empty-alt) or a lettered paper block in the prototype's tinted style when the work records no cover — its letter is the title's first grapheme and its tint a stable hash of the title — the title in the theme serif with the `lang` attribute carried through, the meta line in small caps (format, status, counted progress, the dated label and its `<time>`), and the native progress bar as a hairline with the accent fill. `e2e/almanac-media-tab.spec.ts` walks both tabs with `almanac` stored: the stat row's counts equal the charts' tables', every chart carries series data and resolves its marks to concrete per-mode colours, the list shows covers and lettered blocks where the fixture says so, a long CJK original title wraps with no horizontal overflow at 390px, the undated group opens and lazy-loads, an empty year shows its notes, and rendered contrast holds at 1280 light and 390 dark; the spec fails when the panel renders Grapher's composition unconditionally (#285). `showcase-frame-props.ts`'s comment now says the Almanac frame renders `context` as its scope line, which 01b37434 made stale.
- **The public showcase's frame renders in Almanac when the effective design language is `almanac`: the site name reads once, the years are a row of serif figures, and the sections are uppercase tabs over a hairline rule.** The frame — the brand header, the archive-metadata line, the year control and the tab bar that wrap every tab — moved out of `PublicShowcase.svelte` (368 lines, under the 400-line gate at 279 now) into per-language components selected through the public registry: Grapher's frame went to `theme-ui/grapher/ShowcaseFrame.svelte` byte for byte in markup (its brand anchor stays a caller snippet because the app owns `BrandMark`, so the anchor's rules and the nameplate's hover colour remain in the app component), and the new `theme-ui/almanac/ShowcaseFrame.svelte` composes `YearRow.svelte` — serif figures with `aria-pressed` buttons, the selected year underlined in the accent, wrapping at the phone width — and `SectionTabs.svelte` — small uppercase spaced labels over a hairline rule with an accent underline on the selected tab, scrolling in its own box rather than overflowing the page. The tab machinery is unchanged for both languages: the tab ids, `aria-controls`/`aria-labelledby` wiring, roving tabindex and arrow-key handling arrive from the showcase state, so the panels resolve the same ids. The page's one `h1` now lives in the Almanac shell's masthead (`PublicShell.svelte` renders `Masthead` as `h1`), so the old duplicate nameplate heading is gone; the frame renders the scope line Grapher shows (`Observed year: … · All sports` on Run, each media section's own context elsewhere) in the theme's serif beside the status line, and the archive's load-error and selected-activity headings drop to `h2` under Almanac — which also stops repeating the site name in the hero — so every Almanac public state keeps exactly one `h1`, while Grapher's three states keep theirs; `e2e/almanac-showcase-frame.spec.ts` walks the scope line through a year and a tab switch and the one-`h1` rule across the loaded archive, the load error and the selected activity in both languages (#285). `public-registry.ts` maps each language to its frame beside its shell (and exports `effectivePublicLanguage`, the attribute-read rule the public layout applies) with `public-registry.test.ts` pinning the map and the import direction, and `e2e/almanac-showcase-frame.spec.ts` walks the frame with `almanac` stored — exactly one `h1` and one exact site name, a year-row switch that redraws the Run tab's cumulative chart per year (mirroring the per-year fixture in `public-year-switch.spec.ts`), tabs switching by click and by arrow keys, no horizontal overflow and rendered text contrast at 1280 light and 390 dark; the Almanac cases fail when the showcase renders Grapher's frame unconditionally (#285).
- **The public archive renders inside an Almanac shell when the effective design language is `almanac`.** A visitor with `almanac` stored — which the first-paint script keeps on `html[data-language]` — now gets the editorial broadsheet around the archive: a centred masthead (`PUBLIC ARCHIVE` kicker over the site name in large italic bold serif, `Masthead.svelte`, `h1`-capable through its `as` prop and snippet-capable through its `title`) sitting over a strong double rule (`Rule.svelte`, `single | double` from the `--almanac-rule` tokens), the content column on the prototype's 1180px measure with the theme's page gutter, and a quiet footer — with the **Sign in** link still in the first viewport (an ear above the masthead, so it survives at 390px) and again in the footer. The shell lives in `packages/iroha-shared/src/theme-ui/almanac/` beside the two primitives it is built from, and `theme-ui/public-registry.ts` maps a design language to its public shell importing only the two public shells — never `registry.ts`, whose cockpit compositions would land in the public first load; `(public)/+layout.svelte` reads the effective language once at mount (`document.documentElement.dataset.language`, which nothing on the public path changes, so a client navigation cannot flash the wrong shell; a host without a document or an unknown id falls back to Grapher). With `grapher` — the default, nothing stored — the archive is unchanged. The archive's year row, tabs, stat row and panels still render as Grapher's compositions today; only the shell is Almanac. `public-registry.test.ts` covers the map and pins its import direction, and `e2e/almanac-public-shell.spec.ts` walks the shell at 1280/390 in both modes (masthead, first-viewport Sign in, no horizontal overflow, rendered text contrast, no cockpit chunk) plus the unchanged Grapher default; the five Almanac cases fail when the layout hard-codes Grapher's shell (#285).
- **The theme registry holds a second design language, and a stored choice survives first paint.** `almanac` joins `THEME_IDS` beside `grapher` — Grapher stays the only curated language and the default everywhere — as a `preview` definition (`ALMANAC_THEME`) that owns no routes and no renderers yet: the registry test now reads each theme's own `routes` instead of assuming every language owns all ten, and `getThemeDefinition` is a lookup over `THEME_DEFINITIONS` whose one fallback, `getThemeComponent`, hands back Grapher's renderer for any page a preview does not own, so no caller ever receives `undefined`. The first-paint script in `app.html` keeps a stored `iroha-design-language` that names a known id (`grapher` or `almanac`), removes an unknown one, and defaults to `grapher` — until now it forced Grapher and deleted the stored value on every load — so a visitor who stored Almanac keeps it from first paint while an id retired later cannot leave a stale language stuck in storage. Nothing sets `almanac` for a visitor with no stored choice, and no surface reads the registry's `components` yet, so no visible page changes; `theme-registry.test.ts` covers the two definitions, the preview shape, the fallback and the unknown-id throw, pins the inline script's id list against `THEME_IDS` so the two cannot drift, and `e2e/design-language-preview.spec.ts` walks the stored, retired and empty cases in a real browser (#285).
- **Almanac's serif stack renders Lora for Latin text in upright and italic, and falls back to the system CJK serif stack.** By owner decision (2026-12-15, D2) the Almanac typeface is self-hosted Lora plus a system CJK serif, with no CJK webfont and no runtime request to a third-party host: `packages/iroha-shared/src/theme/fonts.css` gains an `@font-face` for the Latin-subset italic variable file (`lora-italic-variable.woff2`, 400–700, fetched once from Google Fonts' CSS API at build time like the other bundled faces), so the masthead's italic bold renders as Lora rather than an upright synthesis, and `--almanac-font-serif` in both Almanac modes now reads Lora first, then the system CJK serif stack (`"Noto Serif CJK SC"`, `"Noto Serif CJK JP"`, `"Source Han Serif SC"`, `"Songti SC"`, `"Hiragino Mincho ProN"`, then `serif`) — Latin first, CJK titles on whatever installed CJK serif the machine has. `NOTICE.md` records the italic file's licence row (OFL 1.1). `apps/iroha-web/e2e/almanac-fonts.spec.ts` loads Today with the stored almanac choice and proves, after `document.fonts.ready`, that both variable faces come from the self-hosted `@font-face` — a system-installed Lora would satisfy `document.fonts.check` without the bundled file, so the spec asserts the loaded `FontFace` objects themselves — that the serif token leads with Lora and carries the CJK fallbacks, and that no font request leaves the app's origin (#285).
- **The Almanac design language has a token layer, inert until a surface selects it.** The owner picked Almanac — the editorial broadsheet direction (warm paper and ink with a vermilion accent, dark warm charcoal with coral, serif display and body, hairline rules, huge numerals) — from three throwaway prototypes, so `packages/iroha-shared/src/theme/almanac.css` now carries its tokens under `html:root[data-language="almanac"]` (dark, the default mode) and `[data-theme="light"]`: paper, ink, muted ink, rule and soft-rule colours, the vermilion/slate accent pair, the bundled Lora/Crimson Pro serif stack, a masthead/display/headline/subhead type scale, every custom property the Grapher block defines (square corners, rule-flat tiles instead of shadows), and a concrete per-mode value for every colour token `palette.css` registers with `@property`, so canvas charts resolving `var()` through `chart-color.ts` always get a paintable value. Nothing sets `data-language="almanac"` yet — Grapher stays the only registered and selected language — so no page changes. `themes.css` imports the layer, and `apps/iroha-web/src/lib/almanac-tokens.test.ts` parses it and asserts, in both modes, that every Grapher and palette-registered token is defined and that body and muted text hold 4.5:1 on the paper while the accent and every chart mark hold 3:1 (#285).
- **A routeless (indoor) run's detail page charts pace over elapsed time beside heart rate, plus a panel for each other per-sample stream the run really carries.** The indoor detail drew only the sampled heart-rate chart — pace read per lap in the splits table — because the fused measurements chart was gated on having a GPS route line. The routeless branch now feeds the same shared `ActivityDetailChart` an elapsed-time axis (`elapsedXAxisFor`) with a derived pace series (`smoothedPaceFor` in the route's new `indoor-series.ts`): consecutive distance-sample deltas read as speed and smoothed with a 30 s centered rolling mean, and the chart states the derivation on a caption — "Pace from the run's distance samples: consecutive deltas, 30 s rolling mean" — so a derived series never reads as a measured one; a run whose timeline comes from speed samples captions that source instead. The detail page's samplings request widens from heart rate, speed and distance to also ask for `running_power`, `stride_length` and `active_energy` — the per-workout streams the Apple Health parser stores (`selectedRecordTypes`); Health Auto Export workouts carry heart rate only — and each stream the run actually carries renders as its own elapsed-time panel (new shared `ActivitySampleChart`, themed like the measurements chart) with an exact-values data table and its own source caption. A routed record renders exactly as before: no pace caption and no sample panels even though the request now asks for the extra streams. `indoor-series.test.ts` covers the elapsed axis, the rolling mean's window behavior, the per-series anchoring and the captions, and `e2e/indoor-detail.spec.ts` measures the indoor panels end to end, the unchanged outdoor page, and the one-GPS-fix record that must still draw no sample panels.
- **The public archive's Sign in link sits in the first viewport instead of under the whole archive.** `PublicShell` kept its only Sign in link in the footer, so on the live `v0.7.0-rc6` the owner had to scroll to the end of `/showcase` to log in. The shell now opens with a slim one-line bar — site name left, Sign in right, on the Grapher border and caption tokens — sharing the archive's 1440px column and inset, and the footer keeps its own copy. No cockpit rail, navigation or command palette leaks into the public shell: the bar adds one header line and nothing else. `apps/iroha-web/e2e/public-shell.spec.ts` measures the link inside a first viewport of 800px at 390px and at 1280px without a scroll, and asserts both links still point at `/today`.
- **A tracked source file may no longer grow past 400 lines.** `make file-size-check` runs `tools/check-file-size.ts`, which lists every git-tracked `.ts`, `.svelte`, `.go` and `.py` file above 400 lines with its count and exits 1. Tests (`*_test.go`, `*.test.ts`, `*.spec.ts`, `*_test.py`), declarations (`*.d.ts`), generated output (`*.gen.*`), anything under `e2e/` or `testdata/`, and `node_modules` are exempt; there is no allowlist and no exemption flag, so a file leaves the list by being split by responsibility. It is deliberately not in `make check` yet: 51 tracked source files on this base are still above the limit, and the gate is wired in once the splitting work lands. `tools/quality-floor-guard.ts` (474 lines) is itself split by concern under `tools/quality/` — diff reading, the exception table, scope globs, added-line patterns and threshold comparison — behind the same entry point and with the same exports, coverage unchanged (`bun test tools/tests` now also proves a 401-line `.ts` fails while a 400-line one and a 900-line test file pass).

### Changed

- **Almanac's Today keeps the rings, loses the Briefing, and reads as one page.** Owner feedback on live rc10 (2026-12-15, recorded as the amendment to [ADR 0014](docs/adr/0014-almanac-is-the-public-archive-default.md), which reverses D3): the figures column opens with the day's three rings drawn as a gauge on the Almanac tokens (the shared `activityRings`/`ringShape` shaping, never re-derived) — a soft-rule track, each arc in its ring's own mark colour — with the value / goal numbers and their provenance notes readable beside it, so `Figure.svelte`'s hairline progress rule is gone. The Briefing section is deleted with `briefingLede` and `DropCap.svelte` (it restated the figures), and the media ledger takes the full row. The "goal from <date>" wording is removed in both languages (Almanac's `figureNote` and Grapher's `RingGauge` legend), keeping the median and missing-goal notes. `.almanac-today` no longer paints its own `--almanac-paper` block inside the cockpit shell, and the Almanac token block now resolves the cockpit surface tokens (`--surface`, `--surface-2`, `--border`, `--text`, `--text-muted`, `--accent-glow`) to the broadsheet's paper, rule and ink, so the day scrubber and shared primitives inside the composition never wear a Grapher colour. `e2e/almanac-today.spec.ts` asserts the gauge, the absent Briefing heading, no `/goal from/i` text, and a transparent, borderless Today surface at 1280 light and 390 dark; the carried-goal specs in `today-visual-regressions.spec.ts` and `patterns-ring-goals.spec.ts` pin the removed wording's absence and the goal values that remain.

- **Dependencies**: bumped `@playwright/test` to `1.65.2`, `vitest` to `5.1.2`, `vite` to `8.4.1`, `svelte` to `5.60.2`, `@sveltejs/vite-plugin-svelte` to `7.3.3` and `golang.org/x/crypto` to `0.60.0` (#275, #274, #273, #272, #271, #270).

- **The publishing rule says what per-family, per-year score buckets give away, and that none of it is suppressed.** `docs/public-site-publishing.md` described `score_buckets` and closed with "no per-title score is published", which left the owner's accepted limit unwritten: a family-year holding one rated title narrows that title's score to one bucket of ten, subtracting a year's buckets from the `"all"` buckets leaves the other years, and comparing two snapshots taken a title apart isolates what changed between them. The score section now states that no minimum-count rule suppresses a small bucket, that such a rule would buy little while hiding the families it was meant to protect, and that the owner accepted this on 2026-12-14 (#285). No table or field changes.

- **A media progress event says how far it got instead of a bare "Progressed".** Today's media table answered a progressed event with the word `Progressed` and the media detail's event log with the event type `progressed`, so neither told the owner what had advanced. `mediaEventProgress` (`packages/iroha-shared/src/domain/media.ts`) now reads the event's own fields and says `Ep 5 / 12` for a count with a total, `Ep 5` without one, `Ch 120`, `Vol 3`, or `42%` when only a percent was recorded — the units the providers really send, short-formed, and matched whatever their case — and Today's `mediaEventVerb` and the detail log's new `mediaEventWording` both call it, so the two surfaces cannot drift. `Progressed` survives only as the fallback for a progress event that recorded no amount, and the detail log no longer repeats the percent beside the count. `media.test.ts` covers every unit with and without a total, percent only, and nothing at all.

- **A carried ring goal says it is a goal, and where it came from.** `RingGauge` labelled a goal carried forward from the last recorded one as `· set Dec 11`, which the owner read as a target the day itself had set, not as a goal inherited from an earlier day. The suffix now reads `· goal from Dec 11`, and the same-day case keeps its bare `value/goal unit` with no suffix. `apps/iroha-web/e2e/patterns-ring-goals.spec.ts` and `today-visual-regressions.spec.ts` pin the new wording on three rings each.

- **The public archive can draw a score distribution without publishing a single score.** By owner decision (2026-12-11) the showcase gets a score-distribution chart, so `meta` now carries `score_buckets` and `score_unrated`, keyed by family and then by scope (`"all"` or a calendar year): ten buckets of `(0,1] … (9,10]` over a title's rating normalised as `rating / rating_scale * 10`, plus the count of titles with no rating at all. A title counts once, at its latest rated state, so a re-rating moves it instead of counting it twice, and a title with no rating is not counted as a zero score. The scopes use the same `meta.years` set, the same archive-date expression and the same `IROHA_TIMEZONE` as the parts, so one year's bucket total plus its unrated count equals that year's part rows, `"all"` covers every public record dated or undated, and a family with nothing rated answers ten zeros rather than a missing key. The publishing rule in `docs/public-site-publishing.md` is amended the same way: aggregate buckets are allowed, a per-title `score`, `rating` or `rating_scale` still never is, and `publicexport.Validate*` rejects an entry that grows one while `ValidateMeta` rejects a bucket array that is not ten counts long. `TestIntegrationPublicMetaPublishesScoreBuckets` pins normalisation across a 10- and a 100-point scale, the 0/1/10 bucket edges, unrated counting, latest-rating-wins, and bucket total plus unrated against the parts; `TestScoreDistribution*` and the `TestValidateMeta*` cases cover the assembly and the validator.

- **The public archive dates fewer records "date unavailable", and every date it shows says what it is.** `media.datedMediaExpr` filed a record only by a day-precision completion or start date, so month- and year-precision dates were dropped and 419 live records (anime 40, games 13, manga 366) read "date unavailable" while their source knew the month or year. One expression now resolves a record's archive date in order — completion date at any precision, start date at any precision, then the provider's own last recorded time for the item's list entry (`tb_media_state_history.provider_recorded_at`, the projection of the source's list-update field such as AniList `MediaList.updatedAt`, never an iroha timestamp, filed by its calendar date in the server's zone rather than in UTC) — and the year scope, the undated scope, `meta.years`/`meta.undated` and the ordering all use it, so a count still equals the rows its part serves. Each published anime, game and manga entry gains `date`, `date_basis` (`completed`, `started`, `list_updated`) and `date_precision` (`day`, `month`, `year`); `started_at`/`finished_at` stay day-precision and are never filled from a coarse date. The archive renders a coarse date as "May 2024" or "2024" (never the representative first day) and a provider list update as "logged 2024-03-02" instead of "Finished", and orders a coarse date at the end of its own month or year. `TestIntegrationPublicMediaDatesResolveCompletionThenStartThenListUpdate`, `TestIntegrationPublicMediaOrdersCoarseDatesLastInTheirPeriod`, `TestValidateMediaEntryDateContract` and the showcase's "coarse or logged date" spec measure it. Books keep day-precision completion dating: the reading tab lists a book only under its day-precision `finished_at`, so a book is filed by its completion day when the source supplied one, else its start day when it did, else it stays in that panel's `Date unavailable` group — a book whose only date is a logged list update, or a month-precision completion, is no longer filed into a year its part cannot show; `TestIntegrationPublicMediaBooksKeepDayPrecisionDating` measures it.

- **The public archive states counted progress instead of a bare number.** `progress_total` was always `null` for every media entry: it shipped the progress record's own total, which no provider fills, while `tb_media_items.episode_count` held the real count for 558 of 572 anime seasons, 47 of 47 movies, 28 of 29 ONAs and 14 of 14 OVAs. The server's one counted-total expression (`media.progressTotalSQL`) now resolves the record's total first and falls back to the item's stored count for that same unit, so the public export and the cockpit list agree; a count is never borrowed across units, so a manga tracked in volumes still has no total. In the archive list an in-progress row with a known total reads "3/12 episodes" and draws a native, labelled `<progress>` bar, a row without one states what was consumed in words ("5 volumes read", "12 episodes watched"), and a finished row keeps its bare done/all count and no bar. `MediaAssetCard` and `MediaUpdateList` share the same `mediaProgressSummary` formatting, so the cockpit and the archive cannot drift.

### Fixed

- **A Health Auto Export night is no longer misread as a nap when HAE sends a non-zero unstaged `asleep`.** The parser read `asleep` first and used `totalSleep` only when `asleep` was `0`, but HAE can send an `asleep` that is *additional to* the staged total (`totalSleep = core + deep + rem`), not the night's whole sleep: the real 2026-12-13 night arrived as `asleep=1.4` beside `totalSleep=6.69` and stored `asleep_s=5040` with `is_main_sleep=false` — a 6.69-hour night presented as a 1.4-hour nap. Time asleep is now read as `totalSleep` when HAE sent it, else `asleep`, else `core + deep + rem`; the bed window, efficiency and stage rollups are unchanged, and the full Apple Health export parser is untouched (it unions core/deep/rem/unspecified intervals). `docs/capabilities/providers/health-auto-export.md` no longer claims `asleep` is always `0`. `DefaultParserVersion` becomes `health-2026-12-observations-v8` from `health-2026-12-observations-v7` because a raw file already completed at the same parser version is a skip: the bump is what lets a reprocess re-derive stored nights (owner action — files imported at v7 keep their stored values until re-submitted or a reprocess job is queued). `TestParseHealthAutoExportSleepPrefersTotalSleepOverUnstagedAsleep` pins the real payload (#292).
- **One canonical sleep session per night: a later push extends the night instead of adding a session, and an HAE and an Apple-export copy of one night no longer become two.** The per-source observation key included `ended_at` and the canonical session matched only on exact `started_at = ? and ended_at = ?`, so a later HAE push of the same night (same start, a later end) created a second observation that matched no session and forked a second canonical row — two nights in the cockpit for one sleep — and an HAE night plus the Watch's export copy of the same night never matched at all when their ends differed by an hour (05:58 vs 06:58). The observation key is now `sourceName | wake_date | started_at`, so a later push updates that source's observation, and the session match unites observations that share a wake date and overlap in time, updating the matched night through the observation (the source priority ladder keeps native Apple Health export over HAE, and the latest push wins within one source). A genuine nap does not overlap the night and stays its own session. `docs/sleep-module.md` replaces the exact-interval rule with this one. Existing duplicate rows are not removed by this change or by a reprocess (the import path never deletes rows): repairing stored nights needs an owner-run reprocess, and sessions already forked under the old rule keep their stale second row until a small owner-run cleanup. `TestIntegrationHealthAutoExportLaterPushSameNightKeepsOneSession` and `TestIntegrationSleepSameNightTwoSourcesOneSessionNapStaysANap` measure it (#292).
- **A signed-in owner no longer reads "Sign in" on the public archive.** The public shell was deliberately session-free: the layout rendered it with a fixed Sign in link and never asked whether the visitor already had an owner session, so on live rc9 a signed-in owner saw a top-right "Sign in" on `/showcase`. The public layout now makes one `GET /api/v1/auth/session` only after the archive has rendered — the archive's first paint never waits on the answer, and the request costs no cockpit chunk — and the shell labels its way in "Open cockpit" when the answer says `authenticated`, still pointing at `/today` in the bar and the footer. "Sign in" stays the answer for an anonymous visitor, a failing request and a pending one, so the anonymous default is never wrong (#285).
- **The Almanac figures' number and its unit keep a normal word space between them.** `StatFigure.svelte` set `font-variant-numeric: tabular-nums` on the whole `.stat-value`, and Lora's tabular set monospaces the word space too: in "12.50 km", "0 s" and "1 h 02 min" the space between number and unit rendered 0.60em wide (18px at the 30px display figure) instead of the font's normal 0.27em, so every run figure looked pried apart (slice 52's media row never showed it because its values are digits only). The value now splits into digit runs that carry `tabular-nums` in their own `.stat-digits` span — figures still line up digit for digit — while the spaces and unit words render at the font's normal widths (`e2e/almanac-run-tab.spec.ts` measures the rendered range of "12.50 km" at 1280 and 390: the gap stays ≤ 0.35em of the figure's font size, and the case fails with 0.60em at the old rule) (#285).
- **Switching years on the public archive's Run tab always redraws that year's cumulative-distance chart and route map, and a returning browser revalidates the year parts.** Three defects kept a year switch from showing the year it selected. `YearProgressChart` created its ECharts instance once in `onMount`, but a year switch sets `selectedYear` before the year's activities land, the `{#if !current}` empty branch swaps the plot div out, and the div mounted when the data landed never got a chart — the chart lifecycle is now an `$effect` keyed on the plot container, so every mounted div owns exactly one disposed-with-it instance. The routes part's one-shot request was re-armed by `reset()` but nothing re-fired it (the remount that re-ran the IntersectionObserver was removed when the archive stayed mounted), so after the reader had seen the map it stayed "Loading routes map…" — a reset of a part the reader has already asked for now loads the new year's routes at once, and `load()` carries the same generation guard `lazy-part.svelte.ts` uses, so a slow response for an abandoned year cannot overwrite the newer one (`showcase-routes.test.ts` proves both, red at the base). And the year parts answered `Cache-Control: public, max-age=86400`, so a browser that had already loaded the archive could show a year's data up to a day stale after an import or reprocess — they now send `Cache-Control: no-cache` (`publicYearCacheControl`), keeping their exact-byte ETag so a visit revalidates and answers 304 when nothing changed, while covers keep their immutable `public, max-age=31536000, immutable` header. The header tests (`public_integration_test.go`, `public_books_integration_test.go`, `public_media_integration_test.go`, `public_conditional_test.go`, `public_scope_integration_test.go`), `docs/public-site-publishing.md` and `docs/contracts/openapi.yaml` state the new header; `make e2e ARGS=public-year-switch` passes.
- **A briefing request that never answers no longer leaves Today stuck on "refreshing".** `requestJSON` handed `fetch` no `AbortSignal`, so one stalled response — a dropped connection, a server blocked on a recompute — kept `createAsyncResource`'s `loading` true forever, and since the Refresh button is disabled while loading, only a day change recovered. Every request now carries a default two-minute timeout, the server's own write budget (`WriteTimeout` in `apps/iroha-server/cmd/iroha-server/main.go`), after which it fails with a retryable `ApiError` whose code is `request_timeout` and whose message says the request timed out: `loading` clears and Today's retry notice offers "Retry daily briefing". The budget covers the whole exchange, body included, not just the wait for headers: the timer is cleared only after the response body has been read, and the body read is raced against the same abort, so a response that sends its headers and then stalls its body stream fails the same way instead of hanging forever. A caller that brings its own signal keeps it, combined with the timeout through `AbortSignal.any`, so a route tearing down still cancels its request. `apps/iroha-web/src/lib/api-request-timeout.test.ts` and `briefing-refresh-hang.test.ts` measure it, the latter including a `ReadableStream` body that is opened and never closed.
- **A routeless (indoor) run's detail page reads its laps, its own samples and plain tiles instead of going quiet.** The page derived every reading from GPS route points, so a treadmill run had no pace series, no lap splits and no summary of what the record was. The detail now derives a sample-based point series from the run's own distance/heart-rate samplings (`sampleRouteFromSamplings`) when the route is empty: heart rate charts over elapsed time and pace reads per lap in the splits panel; kilometer splits (with the partial tail lap, as Apple does) and their average HR fill the laps table that now sits first, where the map would be, and the summary tiles say what they are — elapsed vs moving time, average pace, average/max HR and the source — with a visible `Indoor` marker on a record that has no route. The route panel is not rendered at all when there is no route line, and a routed run renders exactly as before. `e2e/indoor-detail.spec.ts` measures both records.
- **A lap's distance counts one source's samples, never several devices' samples for the same minutes.** The owner's Watch wrote a 2 km run and its kilometer splits while the iPhone in the same pocket wrote its own `DistanceWalkingRunning` records, and pass 2 attached every source's records in the workout window, so each 1 km lap was summed over both devices and read about 2 km with a pace of about half the truth. Each lap's distance and pace now come from one source per workout: the workout's own `sourceName` when it logged distance samples, otherwise the source with the most distance samples in the window (a tie goes to the lexically first name), which is the iPhone in the common case of a watch that saw no distance at all. A workout with a single source is unchanged, and a record that carries no `sourceName` is a bucket of its own rather than a wildcard over every source, so when the unnamed records out-number every named one only they count. The record's source is carried on the in-memory `observations.Sampling.Source` and `observations.Activity.SourceName` for this choice only — no column stores either, and the persisted heart-rate and speed samplings are untouched. `DefaultParserVersion` becomes `health-2026-12-observations-v7` from `health-2026-12-observations-v6` because a raw file already completed at the same parser version is a skip: the bump is what makes a reprocess re-derive the lap distances, and files imported at v6 keep their stored laps until they are re-submitted or a reprocess job is queued.
- **The parser version moves to v6 so a reprocess replays the ring and lap fixes.** `DefaultParserVersion` becomes `health-2026-12-observations-v6` from `health-2026-11-observations-v5`. The HAE missing-ring-metric fix and the Apple Health lap fix changed what both parsers write, but a raw file already completed at the same parser version is a skip, so an import queued at v5 still returned its stored result and the new interpretations never reached stored data; the version bump is what makes a replay re-derive them. Files imported at v5 are reprocessed only when a new import job is queued for them, so a stored v5 interpretation and its rows stay until the file is re-submitted or a reprocess job is queued.
- **Reprocessing an HAE day no longer zeroes a ring value the payload omitted.** `tb_daily_summary_observations` stored an omitted ring metric as 0 (the columns were `not null`), and `restoreSelectedDailySummary` copied all three values from the selected observation, so the reprocess path — and `persistDailySummary`'s rejected-selection branch — wrote that 0 over a value a full export had recorded. Migration 00032 drops `not null` on the observation's `move_kcal`, `exercise_min` and `stand_hours`: the importer now writes NULL for a metric the source omitted, and a restore keeps the canonical value for a NULL field (`coalesce`). `tb_daily_summaries` stays NOT NULL, so the canonical row still always states a number, and existing observation rows keep their stored 0 — the migration rewrites no evidence. The down migration turns NULLs back into 0 before restoring `not null`. `TestIntegrationHealthAutoExportKeepsStoredRingValueForMissingMetric` now also asserts the observation's `exercise_min` is NULL and that a restore keeps the export's 30.
- **A Health Auto Export day that lacks one ring metric keeps its ring instead of vanishing.** HAE sends no data point for a metric with no samples that day, so a day with no exercise minutes arrives as `active_energy` and `apple_stand_hour` points only; the parser required a point for all three and dropped the whole day's summary, so a day the payload covered got no `tb_daily_summaries` row at all. `observations.DailySummary` now carries which ring values a source omitted (`RingMetricsMissing`), the HAE parser sets it per day instead of dropping the day, and the import writes only the metrics the payload sent: a value HAE omitted keeps whatever the day already stored — a full export's 30 exercise minutes are no longer overwritten with zero — while a day with nothing stored starts that metric at zero. An omitted ring metric is no longer counted in `unsupported_metrics`, because nothing is dropped any more, so such a payload stays `unknown` rather than `partial`. `TestParseHealthAutoExportKeepsDayWhenHAMissingOneRingMetric` and `TestIntegrationHealthAutoExportKeepsStoredRingValueForMissingMetric` measure it.
- **A workout's laps are the splits the watch recorded, and each lap carries its own distance and pace.** A `HKWorkoutEventTypeLap`/`Segment` event's `date` is the interval's start and its `duration` its length, but the parser read each `date` as a lap _end_, so an indoor 2 km run recorded as kilo- and mile-split segments became five laps (0:00, 0:00, 8:16, 4:34, 2:55) instead of two. Laps are now read as `[date, date+duration)`, an event with a zero or unusable duration is dropped (that terminal event was one of the zero-length laps, and when no lap event carries a duration at all the older end-marker reading applies instead, still without zero-length laps), and an interleaved kilo/mile event list is reduced to one split series by structure: each interval joins the series whose last split ended closest before it (within 2 s), so a pause that leaves a gap does not break a series in two, and the series with the most intervals wins, so kilometers beat miles. Each lap's `distance_m` is the sum of the workout's distance samples starting in its own `[start, end)` window, converted from the sample's unit, and `avg_pace_s_per_km` is its duration over that distance; both stay null when the workout has no distance samples. Existing activities keep their old laps until the Apple Health export is re-imported or reprocessed: the laps are stored rows, not a read-time projection.
- **Every day's rings are drawn against the goal in force that day, and a goal-less day against its own four-week median.** Ring goals exist only in the full `apple_health_export` observations, whose last import covers 2026-11-07; every later day — every day the `health_auto_export` snapshot writes — carried goal 0, so Today and Patterns drew grey tracks and said "goal unavailable". Apple ring goals are a persistent setting until the owner changes them, so `daily.List` now resolves each ring's effective goal in the same query as the page (a lateral over the recorded goal days): the goal recorded that day (`recorded`), the most recent goal recorded before it (`carried`, with the recording day in `*_goal_as_of` so the label reads "goal from Nov 7"), or, when no goal was ever recorded, the ring's trailing 28-day median (`baseline`, in `*_baseline_*`) as a value-only arc — dashed and dimmer, so the distinction never rests on colour alone. Stored rows are untouched: carrying is a projection, never written back. A baseline is a habit reference, not a goal, so `daily.Aggregates` counts a closed ring against the same effective goal and never closes a baseline day, which keeps Patterns' closed-ring share and Today's arcs from disagreeing. A day with neither a goal nor any history says "no goal recorded · no recent history" instead of the old error-toned "goal unavailable". `TestListCarriesTheLastRecordedRingGoalForward`, `TestListFallsBackToTheTrailingMedianWhenNoGoalWasEverRecorded`, `RingGauge.test.ts` and the Today/Patterns browser specs measure it.

## [0.7.0-rc4] - 2026-12-11

### Fixed

- **The archive's undated and per-year counts now match the parts they index.** `meta.undated` and `meta.years[].<family>` bucketed every stored media type outside books, games and the manga list into `anime` (`else 'anime'`), while the anime part serves only `anime_season`, `movie`, `ona`, `ova` and `special`. Bangumi subjects stored as `music`, `real` or `unknown` — 13 of them on the live `v0.7.0-rc3` — were therefore counted as undated anime the part never returned: the archive showed `Date unavailable (53)` above 40 rows, and the same catch-all inflated `meta.years[].anime`. Both indexes now run one query (`media.publicFamilyCounts`) over the family map the parts filter by (`publicFamilies`, built from `familyMediaTypes`) and the one public-record predicate the parts, the cover route and both indexes share (`publicMediaSQL`), so a family is counted by the types its part serves and a type no part publishes is counted nowhere. `TestIntegrationPublicMetaCountsMatchParts` asserts, per family, `meta.undated[f] == len(<part>?year=undated)` and `meta.years[y][f] == len(<part>?year=y)` across completed, in-progress, paused, planned, started-only and undated records.

## [0.7.0-rc3] - 2026-12-11

### Fixed

- **Opening every media panel on the public archive no longer exhausts its rate limit.** One media panel loads dozens of covers, and the archive opens several panels and their `Date unavailable` groups at once, but cover requests spent the same 120-per-minute per-client budget as the JSON parts: the live `v0.7.0-rc2` answered `429` for most `/public/v1/media/{id}/cover` requests, and the Manga undated group rendered 0 of its 366 rows. The cover route now carries its own budget (`publicCoverRateLimitPerMin = 1200`) while the parts keep 120, so a panel's covers cannot spend the parts' allowance; covers are still limited rather than exempt, and a client past 1200 cover requests in a minute still gets `429 rate_limited`.

## [0.7.0-rc2] - 2026-12-11

### Fixed

- **Today's record tables line up, its sport mark is a rule, and its day chevrons are centred.** Three defects the owner saw on the v0.7.0-rc1 deployment looked like the `(cockpit)` layout move had dropped styles, but all three reproduce identically at the v0.6.2 base `75d5cbbb`, so none is a regression of that move: they are older and were fixed here.
  - `MetricTable`'s cell rules were scoped to the component, but route compositions render their own `<thead>`/`<tbody>` markup into it, so those cells never carried its scope class. Headers therefore kept the UA's centred `<th>` default while their cells were left-aligned, on Sessions and Media record alike. The cell rules now hang off the table element, which the component does own.
  - The Sessions sport mark is a 4px left rule; an 8px corner radius (`--radius-sm`) rounded its two ends past each other and the rule read as a lone `(`. The radius is capped at half the rule's width.
  - Today's `‹`/`›` day controls were text guillemets, whose ink rides the font's quote height and sits high in the round button. They are now chevron icons in a centring grid.
  - The same text glyph drove `DayPicker`'s month prev/next buttons, so the day picker's round controls are chevron icons too; `MonthNavigator`'s four step buttons got the same swap, though that component is unmounted legacy debt with no route importing it, so no browser test reaches it.
  - `apps/iroha-web/e2e/today-visual-regressions.spec.ts` measures each one: header text over its own column's cell text, the sport rule's corner radius against its width, and each chevron's box against its button.
- **Undated records are reachable without being offered as a year.** The Year control listed "Date unavailable" beside the calendar years: choosing it blanked the Run tab, which holds no undated record, and hid nothing else reliably — a dead option under the scope rule. `meta` now carries `undated`, a separate object counting the public records per family with no usable date (`media.PublicUndatedCounts`, validated as non-negative by `publicexport.ValidateMeta`), so the control lists years only and each media panel ends with its own `Date unavailable (n)` disclosure that fetches `?year=undated` for that part on first open, and starts open when the selected year holds none of that family. A family whose every record is undated (the live archive's games) keeps its tab, because `familiesWithRecords` reads the undated counts as records too. The reading panel drops its own undated option for the same group.
- **The public archive keeps a page inset.** `PublicShell` now gives `/` and `/showcase` a centred content column: the cockpit shell's own 1440px measure, centred, with an inline gutter that is fluid between 1rem and 2rem. The brand, year select, tab list, panels and footer no longer run flush to the viewport edge, which they did once the `(public)` route group stopped inheriting the cockpit shell's padding. `apps/iroha-web/e2e/public-shell.spec.ts` measures the `h1`, the tab list and the first panel at 1280px and 390px and fails on a page that touches either edge.

## [0.7.0-rc1] - 2026-12-11

### Added

- **Gym, cardio-machine and snow sports in the activity taxonomy**: `elliptical`, `rowing`, `cardio_dance`, `snow_sports`, `snowboarding`, `stair_climbing`, `step_training`, `mixed_cardio`, `core_training`, `cross_training`, `flexibility`, `cooldown`, `pilates`, `jump_rope`, `kickboxing`, `boxing` and `preparation_and_recovery` are canonical entries with Apple's own English title, so a workout recorded by Health Auto Export or the native Apple Health export lands on one key and one sport slug instead of an unmapped provider slug. Every slug keeps the value already stored, so production rows classify without a migration. Each sport also carries its own theme colour and icon instead of the generic fallback.
- **Covers on the public archive.** `books`, `anime`, `games` and `manga` entries carry a `cover_url` pointing at iroha's own `GET /public/v1/media/{id}/cover`, which reuses the private cover cache and answers `Cache-Control: public, max-age=31536000, immutable` because the URL carries the upstream cover's hash. Only an item a public part publishes has a cover there; any other id answers 404, so the route cannot confirm an id exists, and a visitor's browser never contacts a provider CDN. The reading list and the media lists show a fixed-ratio thumbnail (explicit size, lazy, empty alt) or a neutral placeholder.

### Changed

- **An original title is a work fact, projected only from `title_kind = 'original'` claims.** The display title no longer fills it: `tb_media_items.original_title` (migration 00030) and the two display-title fallbacks in the import path are gone, so a work with no original claim has an empty original title and language instead of a copy of its display title. Ties break by confidence, then provider rank (anilist, then bangumi); romanized and localized claims never win. A WeRead `zh` title is now a localized edition claim and Hardcover's work title an original claim, so matched books gain a real original title instead of their Chinese edition title.
- **`iroha-job -backfill-media-titles`** rebuilds every work's original title and language from its stored claims without a provider replay. It is idempotent: a second run rewrites nothing.
- **Migration 00031 relabels the stored WeRead edition titles.** The adapter already emits `localized` for a WeRead title, but the 459 books already imported kept `title_kind = 'original'`, so the backfill projected a Chinese edition title as the work's original title. The migration rewrites those claims once (its `down` restores them), and `i18n.NormalizeTitleKind` stops the ingest path writing a new one, so a matched book's catalog original title now wins.
- **The private media API's `native_title` is now `original_title`.** It carries the work's projected original title from one source, the same value the public archive already publishes, is omitted when the work records none, and has no compatibility alias. The library card, update list, today table and item detail show the item title as the headline and the original title as a secondary line only when it differs; the item-scoped subtitle queries behind the old key are gone.
- **The public archive has its own shell**: `/` and `/showcase` live in a `(public)` route group that renders a public shell with no private-workspace rail, no cockpit navigation, no command palette and no auth dialog; the cockpit routes moved into a `(cockpit)` group that keeps the Grapher shell and its auth gate, and their URLs are unchanged. The design-language provider moved into the cockpit layout, so the public first load no longer imports the theme registry's Grapher compositions: the built `index.html` links one stylesheet instead of 24. A signed-in owner landing on `/` is sent to `/today` (which is now the cockpit's Today page instead of a redirect) with a history replace, `/showcase` stays public for the owner, and the archive footer carries the quiet `Sign in` link that reaches the cockpit only when used.
- **The archive's only `h1` is the site name, not a link**, and the duplicate visually-hidden brand text is gone.
- **The archive shows only the media families the year index holds, and names time and titles honestly.** A media family with 0 records in every year the index reports (`meta.years[*].<family>`) gets no tab and no part request, so the permanently empty Games tab is gone; a family with records keeps its tab and still shows its own empty state for a year without any. The header's `Total time` tile is split into `Moving time` (the moving field only, captioned with the records that carry it) and `Elapsed time`. An activity row whose stored title is only the provider's name for the sport (`CardioDance` for `cardio_dance`, `Running` for `run`) shows the shared taxonomy's label instead of the device string, a custom title stays verbatim, and a non-distance sport filter drops the Distance and Pace columns instead of rendering a column of em dashes. An original title carries its recorded language as `lang`, omitted when the source recorded none.

## [0.6.2] - 2026-12-04

### Changed

- **`/public/v1` no longer serves `?year=all`** (#265): the archive browses one year at a time, so no single request can pull the whole catalog. `meta` carries `years`, newest first, each with the public record count of `activities`, `books`, `anime`, `games` and `manga`, which is how the archive offers a year without fetching it first.
- **The archive owns the year** (#265): a header selector lists the years the index reports plus "Date unavailable", every part refetches for that year, each media panel groups its rows by month with a heading, and the reading panel's year dropdown drives the same scope instead of filtering a list it no longer holds. A year change refetches quietly: the page no longer drops to a loading shell, so a panel's own state survives it.
- **The archive opens on the newest year the index reports**, falling back to the current year only when the index is empty, so a new year with no records cannot leave the archive blank.

## [0.6.1] - 2026-12-04

### Added

- **Year-scoped public parts** (#263): every `/public/v1` part takes `?year=YYYY`, `?year=all` or `?year=undated`, and a bare request serves the current calendar year in `IROHA_TIMEZONE`. Each `(part, year)` representation carries its own ETag, so one changed row re-downloads one year instead of the whole archive (`routes` alone was 1.08 MB). An unknown value is `400 invalid_year`; `undated` is accepted by the media parts only.
- **Original work titles in the archive** (#263): `books`, `anime`, `games` and `manga` entries carry `original_title` and `original_language`, taken from the item row and then its work row, and omitted when neither records one. The panels show the work's own title with the resolved title beneath it when the two differ.
- **Public media archive parts** (#260, #261): `/public/v1` serves `anime`, `games` and `manga` beside `summary`, `activities`, `activities/{id}`, `routes` and `books`. Every part lists public item IDs, titles, statuses and supported dates, excludes source IDs, provider IDs, notes, scores and exact progress, and the four media parts share one `readcache.NamespaceMedia` revision check. The archive gains Anime, Games and Manga tabs; the Manga panel states its counts are volumes. Public media statuses are `completed`, or `in_progress` with `hidden_from_continue` false — paused is not a status. `docs/public-site-publishing.md` names every part and the families it covers.
- **One canonical calendar-date parser** (`parseCalendarDate`): the public archive adapter, the reading list and the shared format helpers share it instead of three spellings of "leading ten characters plus a `YYYY-MM-DD` test".

### Changed

- **Media ordering follows completion**, newest first, then start date, with the item id as the tiebreak; undated rows sort last. The previous order was "most recently touched", which no calendar view could read.
- **Cockpit on the focal band** (#237, #246): Reports, Library, Patterns and To-Go adopt the shared focal band, `PanelFrame` and `EmptyNote` primitives, the tinted-canvas light tokens and the shared scales; the reports period statements are annotated with the specific `CONSTRAINTS.md` entries they carry, and the cockpit scroll/pager/overview end-to-end assertions were restored rather than dropped.
- **Reading chart month labels** (#257): the public reading chart labels its columns `01`–`12` instead of single letters, so the axis matches the rest of the app.
- **SvelteKit 3.4.1** (#258): the root load's return is declared with `satisfies PageLoad`. The previous `: PageLoad` annotation widened the return type, and `showcase` re-exporting it was the real cause of red #252; this fixes it with no suppression.
- **`quality-floor-guard` counts assertions per file** and flags only a net loss, so a test rewritten with one more assertion than it replaces passes. Residual risk, stated in #261: two meaningful assertions replaced by two trivial ones still pass.
- **Tooling** (#239, #240, #243, #244): the container runtime is resolved once and every operation runs through its own builder; the six TS-tree checks run on Bun with a parity gate against their Python originals, and the seven Python checkers were then deleted with the coverage floor re-based; five unused explorers were deleted and the coverage floor re-based again.
- **Lean PR CI** (#245, #234): one PR job, database integration on demand and coverage as a report; the long-running Playwright shards are gone.
- **One PostGIS version everywhere** (#241): the dev stack, the CI runner and local verification all use `postgis/postgis:18-3.7-alpine`.
- **Dependencies**: go-redis 9.24.1, vite 8.4.0, `vite-plugin-svelte` 7.3.2, `@lucide/svelte` 1.84.0, `@types/node` 26.6.11, coverage 7.18.0.

### Removed

- **Source-regex guard for the shared date parser** (#261, reverted in #260): it failed on correct code wrapped by Prettier and passed on four planted copies. #259 records the analysis; the chosen answer is review plus the canonical-parser doc comment, not a gate.

## [0.6.0] - 2026-11-25

### Changed

- **Drop unused Tailwind CSS v4 & adopt headless `bits-ui`** (#226): removed unused `tailwindcss` / `@tailwindcss/vite` (~13.4 KB less raw CSS) in favor of an explicit minimal reset and scoped CSS custom properties, and migrated `DayPicker` (`Calendar`) and `AccountDialog` (`Tabs`) to headless `bits-ui`.
- **Remove `lib/themes` migration-debt layer & single-theme indirection** (#227): deleted `apps/iroha-web/src/lib/themes/` (enforced in `scripts/check_theme_boundary.py`), retired `defineThemeRegistry`, `ThemeRouteRenderer`, and `Component<never>` prop erasure, mounted `GrapherShell` and shared `ThemeProvider` directly in `+layout.svelte`, replaced unreachable `{:else}` route fallbacks with direct typed `Grapher*` imports (~4,300 net lines removed), and wired `onRefresh` / `refreshing` into `GrapherMedia`.
- **Decompose `PublicShowcase` and `expenses` route** (#228): extracted `expenses-state.svelte.ts` (dropping ~265 lines of dead CSS and its unused-CSS suppression), split `PublicShowcase.svelte` into `showcase-helpers.ts`, `PublicRoutesSection.svelte`, and `PublicActivityTable.svelte`, and cleared `state_referenced_locally` warnings.
- **Dependencies**: bumped `@lucide/svelte` to `1.77.0` (#221).

## [0.6.0-rc6] - 2026-11-24

### Added

- **Public reading list**: the public archive gains a sanitized reading list beside the running archive, with separate Run and Books tabs (Run is selected by default) under the name Miles & Margins. Signed-in owners reach it through More → Public archive or `/showcase`; `/` stays the private Today page. Responses carry public item IDs, titles, authors, reading status and supported reading dates, and exclude source IDs, notes, ratings and progress. Paused books show as paused.
- **Finished books by year and month**: the public Books tab lists finished books only, with an all-time total, yearly counts, a monthly chart and the selected year's books. Completed books without a valid completion date sit in a separate undated list; no date is inferred from progress.
- **Reading totals across years**: the public Books page compares yearly completions in the same chart style as Reports. It opens on the latest ten years, older decades are selectable, and years with no completions show zero.
- **Live-filterable CommandPalette with quick actions**: `Cmd/Ctrl+K` now includes instant search filtering across navigation items plus quick actions (cycle theme, open public showcase) on a native `<dialog>`.

### Changed

- **Modern web platform primitives & chrome cleanup**: synchronized `<meta name="color-scheme">` and `<meta name="theme-color">` across tabs with `light-dark()` palette tokens (`@property` `<color>` for Canvas/ECharts), converted `ConfirmDialog` and `CommandPalette` to native `<dialog>` with `closedby="any"` + fallback, scroll containment, and `@starting-style` top-layer transitions, migrated floating `NavigationMenu` and `UserMenu` to `popover="auto"` + CSS Anchor Positioning with `@supports` fallback, replaced 11 copy-before-sort/reverse calls with `.toSorted()`/`.toReversed()` and manual grouping with `Object.groupBy()`, removed retired `.language-picker` CSS, deduplicated `LoadingBoundary` styles, and replaced `ThemeToggle`'s `MutationObserver` with reactive Svelte 5 state.
- **Runtime images build on the workstation's shared runtime base**: the `server`, `job` and `db-migrate` stages and the web runtime stage now run on `media-base` (Debian trixie, glibc) instead of `alpine` and `caddy:2-alpine`, so every workstation service shares one runtime base. Builders are unchanged (only `rust:alpine` stays musl, because its `sqlx` binary is static), and so are the image contracts: iroha stays `100:101`, tini stays PID 1 for the Go services, `EXPOSE 8080` and the Caddyfile entrypoint are as before. The web image still copies the upstream Caddy binary and strips its `cap_net_bind_service` file capability, since it only binds `:8080`. The `job` image installs `procps` because its Kubernetes liveness probe runs `pgrep -f iroha-job`, which the base image does not ship.
- **Dependencies & docs refresh**: consolidated Bun/Web (`playwright`, `@lucide/svelte`, `maplibre-gl`, `vite`, `prettier`), Go (`pgx/v5`, `golang.org/x/{crypto,sync,text}`), and Python (`psycopg`, `coverage`) updates; refreshed `docs/roadmap.md` and removed retired `apps/iroha-public-site` wording.

### Fixed

- **Patterns rings with missing goals**: when the latest activity reading has no ring goals (Health Auto Export supplies none), Patterns uses the last observed goals from the 100 most recent daily records and dates them on the page. When no earlier goals exist, it shows the goals as unavailable instead of a misleading zero-length arc.

## [0.6.0-rc5] - 2026-11-12

### Fixed

- **Today no longer duplicates consumed media**: provider updates that repeat a same-day consumption event for the same title (progress or completion) are dropped from the briefing media section, and event dates render in the effective timezone instead of raw UTC — one viewing session shows once, with one date.

## [0.6.0-rc4] - 2026-11-12

### Added

- **Anime and manga consumption in reports and Today**: AniList list activities now emit consumption events — completions become `completed` events, episode/chapter/volume advances become `progressed` events keyed to the activity id — so watching and reading tracked on AniList reach the Today page, media feeds and report aggregates alongside books. Paused/dropped/planning activities stay state-only.

## [0.6.0-rc3] - 2026-11-12

### Fixed

- **Reports page crash on duplicate VO2 max labels**: canonicalize the VO2 max unit across the Health Auto Export and Apple Health parsers (HealthKit's `ml/(kg·min)` folded onto `ml/kg/min`), bump the parser version for replay, and disambiguate repeated labels in `ReportReceipt` / `ReportFactGrid` so no unit aliasing can crash the keyed each-block again.
- **Missing reading records for in-progress books**: the Drifter adapter now emits a day-keyed `progressed` event per reading day (percent + last-read instant, reading day in the import timezone), so books being read appear on the Today page and media feeds without waiting for completion. Report aggregates still count only `finished`/`completed` events.

## [0.6.0-rc2] - 2026-11-11

### Added

- **Multilingual activity taxonomy and titles**: a canonical activity catalog with universal English keys and CJK script detection (17 canonical activities) in `apps/iroha-core/i18n/` (ADR-0012). Apple Health and Health Auto Export parsers read indoor/outdoor metadata instead of guessing from labels. Migration 00027 canonicalizes activity titles and records the change in an audit table. Media titles prefer native titles from script and language evidence, replacing the title-language ranking heuristic.
- **Drifter reading gateway**: a Drifter connector with Bearer auth, cursor pagination, rate-limit mapping and honest WeRead status and progress mapping. Media creators persist by role, and a first-class publisher column arrives with migration 00028. `drifter`, `weread` and `hardcover` register at source priority 2.
- **Cross-edition work linking**: editions that share a Hardcover work ID attach to one canonical work and link to their siblings as editions. Fuzzy title and year matching no longer auto-attaches books.
- **Reading time and publisher metadata**: reading time is stored per progress record (migration 00029), exposed in the API, and shown as `Xh Ym read` on the detail view, which also renders the publisher.
- **Same-Origin Cover Image Proxy & Disk Cache**:
  - Add `GET /api/v1/media/{mediaId}/cover` proxy with disk caching in `$IROHA_DATA_DIR/covers` and HTTP 304 `ETag` / `If-None-Match` validation.
  - Automatically rewrite media cover URLs across all listing and detail endpoints to `/api/v1/media/{mediaId}/cover`, preventing third-party tracking blocks (Privacy Badger) and CDN hotlink errors across books, anime, and manga.
  - Add `referrerpolicy="no-referrer"` to cover images across cockpit and library views.
- **Navigation Icons Across Shell & Command Palette**:
  - Add Lucide icons to all top-level navigation groups (`Domains` -> Layers, `Analyze` -> TrendingUp, `More` -> Ellipsis).
  - Add distinct icons for every navigation item in `NavigationMenu` popovers and `CommandPalette` (`Motion` -> Activity, `Night` -> Moon, `Library` -> BookOpen, `Expenses` -> Receipt, `Patterns` -> Sparkles, `Reports` -> FileText, `To-go` -> ListTodo, `Admin` -> Shield, `Manual` -> BookMarked).

### Changed

- **CI toolchain pins**: CI pins bun 1.4, go 1.27, rumdl 0.3 and uv 0.13 from this repository's own `.mise.toml`, instead of relying on the workstation's shared mise config.
- **Drifter & Media Sync Polish**:
  - Filter unread/planned books from Drifter sync so only finished or in-progress books appear.
  - Order unstarted items last in library lists and media feeds.
  - Add loading spinner during session resolution on hard refresh to prevent flash of "Owner login required" gate.

## [0.6.0-rc1] - 2026-11-07

### Added

- **Consolidated Web Cockpit & Public Showcase**:
  - Consolidate \`apps/iroha-web\` and \`apps/iroha-public-site\` into a single SvelteKit application, completing ADR-0008 item 2.
  - Root route (\`/\`) serves the public activity showcase (heatmap, year tabs, activity list, route maps) backed by sanitized \`/public/v1/*\` data.
  - Dedicated \`/today\` route preserves the day-scrubber cockpit with ring gauges and keyboard shortcuts intact.
  - Cross-domain overview lives at \`/overview\`.
  - Passkey-first WebAuthn authentication via centered \`AuthDialog\` with discoverable credentials and username/password fallback.
  - Route guards on private cockpit endpoints, prompting unauthenticated visitors to sign in without blocking public views.
  - Reverse-proxy both \`/public/v1/*\` and \`/api/*\` through Caddy.
  - Retire \`apps/iroha-public-site\`, simplifying Bun workspace and CI pipelines.
- **Dependency Modernization**:
  - Bump \`github.com/jackc/pgx/v5\` to 5.12.0 in \`apps/iroha-server\`.
  - Bump \`@sveltejs/kit\` to 3.1.1, \`@sveltejs/adapter-static\` to 4.0.1, \`svelte\` to 5.57.3, \`@lucide/svelte\` to 1.66.0, and \`@types/node\` to 26.6.6.
- **Frontend & Cockpit UI**:
  - Upgrade SvelteKit to 3.0 (`@sveltejs/kit@^3.0.0` and `@sveltejs/adapter-static@^4.0.0`) across `apps/iroha-web` and `apps/iroha-public-site`, unlocking `cookie@2.0.1` and migrating to SvelteKit 3 API contracts.
  - Grapher Foundations (Phase 1 & Phase 2): unified pilot chrome, typed roles, shared formatting, axis/chart presentation contracts, contrast checks, keyboard zoom (200%), motion controls, and palette parity.
  - Private cockpit visual overhaul: obsidian surface tokens, elevated light theme, tactile card geometry, harmonized domain headers across Library, Expenses, Motion, and Night, and clean subtraction of legacy metrics route.
  - Public archive overhaul: fast streaming static loading, `ActivityHeatmap`, code-split charts, deferred route map loading, streamlined "harus track" brand header, and responsive light/dark preview screenshots in the README.
  - Trustworthy state preservation: preserve observed scope and evidence across failed reads and recovery for Motion, Night, Library, Reports, and Intake.
  - Accessibility & Navigation: full keyboard focus visibility, command palette option traversal, and WCAG contrast conformance certified across a 172-cell structural test matrix.
- **Ingestion & Data Model**:
  - Expanded Health Auto Export (HAE) Format v2 JSON parser: parse Active Energy, Exercise Time, and Stand Hours into daily ring summaries when all three have points for that day, reporting other days truthfully as unsupported; map Blood Oxygen to SpO2.
  - Retain daily ring goals when HAE summaries replace or overlay full Apple Health exports.
  - Parse workout GPS routes and continuous heart rate samplings directly from HAE workout payloads into canonical activity observations.
  - Streaming NDJSON domain exports and GPX activity exports on private routes.
  - Source delivery deadlines and overdue warning indicators in Admin.
  - Request rate limiting and credential quotas for intake endpoints.
- **Operations & Tooling**:
  - Portable Kubernetes manifests (`ops/k8s`) with Kustomize support.
  - Modernized dependencies: Vite 8.3.4, Svelte 5.57.2, Playwright 1.64.0, @lucide/svelte 1.53.0, MapLibre GL 6.13.0, Vitest 5.0.3, Bun 1.4.2, @types/node 26, dorny/paths-filter 4, jdx/mise-action 5, Go and Python ecosystem dependencies.
  - Change detection and path-based filtering in GitHub Actions CI workflows.
  - Local check caching and sharded Playwright E2E browser tests.

### Changed

- Bump import parser version so reprocessing retained evidence uses the expanded HAE mappings.
- Supersonic singleflight read caching and cache invalidation coalescing for revision-safe private responses.

### Fixed

- Preserve privacy by enforcing coordinate rounding and endpoint privacy trimming on public routes, with sport alias canonicalization.
- Suppress SQL bound parameter logging in server and job logs, and harden outbound HTTP clients.
- Fix local dev stack permissions under rootless Podman by mapping the host user to the image's `iroha` user (100:101) and hardening raw evidence directory permissions (0700/0600).
- Keep Intake token, Today layout, and domain read states truthful and resilient across failed retries and network errors.

## [0.5.1] — 2026-09-29

### Fixed

- Compute average pace for Health Auto Export workouts from duration and distance, as the Apple Health importer does. Bump the import parser version so re-importing an HAE file replays retained evidence; at an unchanged version the import is skipped as already completed.
- Show average heart rate next to pace on the Motion list and the public site's activity table for distance sports; runs previously showed only pace, so HAE runs displayed neither.
- Redirect unknown paths on the public site to `/` instead of serving the app shell with a client-side 404.

### Changed

- Bump pgx to 5.11.0, vite to 8.3.1, bun to 1.4.2 (mise and images), golangci-lint to 2.14.0, rumdl to 0.2.77, and psycopg to 3.3.6.

## [0.5.0] — 2026-09-27

### Added

- Add the single-owner login from ADR-0008: a one-time setup screen, Argon2id password login, server-side sessions in an `HttpOnly` `Secure` `SameSite=Lax` cookie, and CSRF tokens on state-changing
  requests. Every private `/api/v1` route now requires the owner session.
- Add passkeys (ADR-0008 item 6): username-less passkey sign-in, and add/rename/remove under Account settings → Security with a password re-confirmation. Enabled by `IROHA_WEBAUTHN_RP_ID` and
  `IROHA_WEBAUTHN_ORIGINS` (migration 00024).
- Replace the sign-in and setup screens with a Kite-style card, move log out into a header user menu on every page, and add a display name (migration 00023).
- Rebuild Admin as tabs: System (versions, schema, storage, cache), Sources (per-source status and sync; replaces the Sources strip on Today and Overview), Jobs (pause/resume and run schedules now,
  retry failed and cancel queued jobs), Imports (browser upload, history, reprocess), and Intake tokens.
- Add HAE intake-token management to the Admin page, and the break-glass `iroha-admin password reset`.
- Rate-limit login and setup (10/min) and HAE intake (30/min) per client, with per-credential intake quotas (120 requests/hour, 512 MiB/day). Behind a proxy in `IROHA_TRUSTED_PROXY_CIDRS`, the client
  is taken from `Cf-Connecting-Ip`.
- Run the web image as a non-root user on port 8080, with the Caddy admin API off and security headers set.
- Serve the public site's data live from an anonymous, rate-limited `/public/v1` API (summary, activities, routes, meta, and per-activity detail), cached up to 24 hours and rebuilt when activities
  change. The public site is now a client shell in its own `iroha-public-site` image; the export and builder jobs are retired, and iroha-job disables the `projection_refresh` schedule when no export
  directory is configured.
- Scripts that call the private API log in with `IROHA_USERNAME`/`IROHA_PASSWORD`; the release-candidate gate creates a throwaway owner.
- Add native Health Auto Export (HAE) Format v2 JSON parser and provider adapter for continuous, automated daily health data intake (`KindHealthAutoExport = "health_auto_export"`).
- Support sparse metric ingestion: unconfigured metrics are omitted safely; sleep durations in fractional hours are converted to integer seconds; non-empty metric units defensively default to conform
  to database check constraints.
- Parse GPS route trackpoints and continuous heart rate samplings directly from HAE workout payloads into canonical activity observations.
- Expand `POST /api/v1/intake/health` request body limit to 10 MiB to accommodate high-resolution GPS tracks and workout vital series.
- Add setup documentation ([`docs/health-auto-export-setup.md`](docs/health-auto-export-setup.md)) with detailed user stories, iOS/watchOS export settings, and troubleshooting instructions.
- Add architecture decision record [ADR-0008](docs/adr/0008-health-auto-export-http-intake.md) documenting the two-tier ingestion model, the required intake credential, and bounded replacement
  semantics.
- Replace the legacy schema boundary with a fresh SQLx-managed schema through migration 00025. This is a cut-over release: raw evidence is replayed into the new schema; no legacy-schema migration or
  Goose adoption is provided.
- Replay the complete 2026-09-08 Apple Health export without destructive purges, preserving source receipts, interpretation history, canonical activities, daily health, and sleep projections.
- Add scheduled AniList/Bangumi sync runs, agent-applied matching decisions, and source-aware cockpit attention.
- Add expense accounts, linked and unlinked refunds, revision-backed consistent reads, report evidence status, connection actions, restored agent CLI parity, and an honest sanitized public exporter
  boundary.

### Changed

- Require a dedicated intake credential on every `POST /api/v1/intake/health` request (ADR-0008). Each device gets its own revocable credential; only a SHA-256 verifier of the `iroha_hae_`-prefixed
  token is stored (migration 00021). Intake fails closed with `503` until `iroha-admin intake-token issue` issues one, and the credential name sets the source instance.
- Label Health Auto Export coverage in the effective timezone (`IROHA_TIMEZONE`) and widen it to whole device-local days. Previously every HAE import failed on a server running in UTC.
- Accept only Health Auto Export Format v2: intake rejects workouts without an `id` or with an offset-less start time, and imports fail loudly on malformed timestamps or unsummarized sleep instead of
  silently dropping data.
- Fix HAE distance conversion (only the first point of a miles metric was converted), convert metres, and convert workout energy reported in kJ.
- Rewrite the Health Auto Export setup guide and add a reference page for HAE settings and payloads.
- Delete raw file bytes after a retention window: a daily `raw_file_purge` job removes them 7 days after upload (30 for failed imports) and sets `tb_raw_files.purged_at` (migration 00025); the row and
  its sha256 stay. `IROHA_RAW_RETENTION_DAYS=0` disables it. Re-uploading identical bytes restores a purged file.
- Report Health Auto Export metrics Iroha does not map: the upload's `health` coverage becomes `partial` and lists them, with data-point counts, under `scope.unsupported_metrics`.
- Isolate DB-backed Go tests: they refuse any database not named `iroha_test*` (or declared throwaway), and `make test-integration` recreates `iroha_test` and runs every module's integration tests.

### Fixed

- Admin and Account-settings tabs now follow the WAI-ARIA tabs keyboard pattern (arrow, Home and End keys, roving tabindex).
- A manual run of `raw_file_purge` with `IROHA_RAW_RETENTION_DAYS=0` no longer purges every completed import.

### Removed

- Remove five of the six design languages (atlas, field-journal, phenology, cadence, archive), their ambient backgrounds, the design compositions, the language picker, and both `/design` workbench
  pages. Grapher is the only design language.
- Remove the dead iOS Shortcuts receiver (`apple_health_shortcut.go`, test fixture, and setup documentation) in favor of native Health Auto Export background sync.

### Verification

- `make release-candidate` passed against an isolated PostGIS database: migrations 1–20, all Go integration packages, seeded API/performance checks, production web build, readiness, and the 6-theme ×
  light/dark × 3-route browser matrix.
- `make check` and `make test-integration` pass cleanly with full coverage of the new Health Auto Export bounded replacement ingestion.

## [0.4.5] — 2026-08-28

### Added

- Give Atlas an ambient WebGL background: a flat survey chart of scattered teal "dust" points and larger amber legend markers with a handful of faint triangulation lines between them, drifting at a
  near-imperceptible compass-card rotation. This is the first slice of a per-theme ambient layer (infra: `packages/iroha-shared/src/theme-ui/ambient/`) mounted once at the root layout behind
  everything — every data tile already paints an opaque `--tile-surface`, so the canvas only shows through chrome and empty space and never touches data legibility. A theme with no registered scene
  (Grapher, and the four not yet built) renders nothing, continuing Grapher's established plainest-of-six identity. Reduced motion is a state contract, not a slower loop: a preferring client gets
  exactly one rendered frame and `requestAnimationFrame` is never scheduled. Adds `three` (core entrypoint only — no loaders/postprocessing) as a lazily-imported dependency, dynamically loaded from
  inside the host component so it never lands on the initial critical-path bundle: production build grew from 3.5M to 4.0M on disk, entirely inside one new lazy chunk (518 kB raw / 128 kB gzip, absent
  from `index.html`'s eager references) that only fetches once the ambient layer actually needs to build a scene. This is the "recorded seam justification and bundle comparison" the v0.4.4 plan's
  decision #4 asked for before any Three.js dependency — approved for this pass as a deliberate personal-project "try the fancy stuff" call, not a user-problem fix.
- Give Field Journal, Phenology, Cadence, and Archive their own ambient WebGL scene, completing the per-theme ambient layer Atlas started above. Field Journal: two columns of ruled margin tick-marks
  drifting downward and wrapping, a bullet-journal's date/note column down each page edge. Phenology: a phase wheel — a ring of dial ticks with four season markers hubbed to the center by spokes, the
  whole wheel slowly rotating, the one scene where rotation is the primary motion rather than a near-imperceptible touch. Cadence: a level-meter rack of 24 independently pulsing vertical bars, each on
  a phase/frequency derived deterministically from its own index, never driven by any audio input — matching Cadence's own lens copy ("do not pretend expense data is audio"). Archive: a card-catalog
  drawer sweep — a row of vertical card-edge ticks whose brightness travels left to right and wraps, fading toward `--surface` rather than to black so a dim card reads as "unlit," not "gone." Every
  scene was verified via `visual-check.mjs`'s `CANVAS_SELECTOR` pixel-readback mode rather than a literal screenshot, since headless Chromium's software compositor doesn't reliably paint WebGL canvas
  content into `page.screenshot()` even when the canvas genuinely has drawn content.
- Add `CoverageBars.svelte`, a real DOM/CSS bar list for daily-health metrics with a per-metric icon and label, replacing an ECharts chart that couldn't host a Svelte icon component inside its own
  canvas-rendered axis labels. Bars show the metric's real value; for the 4 of 11 tracked metrics with a genuine, citable, general-adult-population reference range (resting HR: American Heart
  Association; SpO₂ avg/min: clinical pulse-oximetry consensus; respiratory rate: American Lung Association — see `domain/health-metric-ranges.ts` for exact sourcing), the bar is positioned within
  that range and switches to the theme's own `--danger` color when the value falls outside it. The other 7 metrics (steps, distance, flights, walking HR, HRV, VO₂max, body mass) intentionally get no
  range — none of them has one that's both official and general-population (steps' "10,000" is a popularized proxy, not WHO's actual activity-minutes-based guidance; HRV and VO₂max need age/sex
  percentile bands this app's data model doesn't carry; body mass needs height to mean anything) — and a fabricated range would be worse than none.
- Plot a real month-over-month line trend for every daily-health metric with data in the twelve-month window ("Twelve-month trends"), replacing a single "Observed days" line that only ever measured
  how many days had _any_ value, never what the value was. Required a small backend addition: the monthly report series endpoint was already computing per-metric averages for every month but
  discarding them down to `observed_days` alone when reducing into a trend point.
- Add per-sport, per-expense-category, and per-health-metric icons to `SportBadge`, `ExpenseLedger`, every theme's `Activities.svelte` table, and a new `IconLegend` strip above the Movement and
  Expenses reports charts — icons are colored by a stable per-identity color map (`domain/*-colors.ts`, keyed by identity rather than array position) instead of an order-dependent categorical palette,
  so a metric or category's color no longer changes just because the API happened to return it in a different order.

### Changed

- Give Atlas its own semantic status colors and no-data copy voice instead of sharing the app-wide neon danger/positive/warning set and the generic "No records" fallback with all six languages. Danger
  moves to a clay/terracotta already in Atlas's own `--ring-exercise` family; positive/warning tie directly to the map's own water/brass accents (`--accent`/`--accent-2`). Report cards' zero-data
  fallback now reads "Uncharted", scoped to Atlas's own `Reports.svelte`.
- Give Field Journal, Phenology, Cadence, and Archive their own semantic status colors and no-data copy voice, completing the pass Atlas started above. Field Journal: a ballpoint-red danger and
  highlighter-amber warning read as bullet-journal ink. Phenology: a wilted/dried-bloom danger and a growth-green positive. Cadence: a mixing-console clip-light danger. Archive: a
  due-date/withdrawn-stamp danger and a certification-gold positive. Each theme's own "no records" fallback: "No record" (Field Journal, already in place), "Dormant" (Phenology), "Silence" (Cadence),
  "Uncatalogued" (Archive).
- Change the daily-health panel's bars to show each metric's real value instead of an `observed_days / period_days` coverage percent — coverage reads as near-100% noise for anything that syncs daily
  (HRV) and never actually said what the value was. Coverage moves into the row's tooltip instead. Also fixes the panel's `unit="%"` label, stale now that rows carry mixed real units (km, bpm, ms, %,
  ...) instead of one shared percentage.
- Give Admin a real operational question instead of a generic heading, per the v0.4.4 scorecard's own follow-up note ("give app-only Admin a specific operational question and compact utility-header
  contract"). Replace the "Admin" hero heading with "What needs attention?" at the compact `--grapher-utility-title-size` scale Motion/Night/Patterns/Library already use (Admin's own heading was still
  at full editorial hero size). Swap the static "Metric catalog" status card for a "Needs attention" card surfacing the failed-job count — the metric catalog total is still shown in the Metric
  definitions panel header, just no longer duplicated as its own status tile that didn't answer the page's question.
- Give every registered design language real ownership of the persistent app-bar/nav shell instead of leaving it fully host-owned and identical regardless of theme. `Shell.svelte`'s contract
  (`ShellThemeProps`) now accepts `brand`/`nav`/`actions` snippets from the host, and each of the six languages restyles that shared markup into its own header via scoped selectors — a dashed
  map-legend for Atlas, flat axis-tick tabs for Grapher, a dotted/wavy-underline masthead for Field Journal, a phase-dot pill for Phenology, a rack-style "mixing console" for Cadence, and a
  card-catalog drawer strip for Archive — without duplicating the underlying interactive elements, so the existing audited focus order, tap-target sizes, and accessible names carry over unchanged.
- Give every language its own `--tile-surface`/`--tile-shadow` (every data tile app-wide reads these) and its own glyph for the shared "no records" empty-state mark, instead of both being identical
  across all six and differing only by accent color. Atlas's active nav item also gets a small triangle marker ahead of the label, borrowed from cartography's own convention for "the most important
  point." The empty-state glyphs are sourced from each theme's real-world reference rather than invented: bullet-journal notation for Field Journal, a coordinate crosshair for Atlas, a phase-wheel
  glyph for Phenology, paused-channel bars for Cadence, and the empty-set symbol for Archive.
- Give Field Journal and Phenology's shell root the `font-family` each already declared via `--font-serif` but never actually applied outside a few hand-styled headings, so their whole page reads in
  the theme's typeface rather than falling back to the shared default sans. Give Atlas its own monospace stack instead of reusing Cadence's byte-identical one. Add `--body-leading` and
  `--heading-tracking`, consumed by `body`/`h1`/`h2`, so line-height and letter-spacing also vary per language.
- Fix the language-switch cross-fade, which was silently inert: its wrapper was `display: contents`, a box-less display mode that opacity/transform transitions cannot render anything on. A distinct
  motion signature per language (lateral pan, overshoot bloom, stamp scale, etc.) was tried and read as over-designed in practice, so the fix keeps one shared plain fade for all six — a
  full-composition swap should stay calm regardless of which language is switching in. Each language still gets its own `--motion-micro`/`--motion-quick-state` hover/press timing.
- Give the shared sport/source badges (`SportBadge`, `SourceBadge`) each theme's own corner radius via the existing `--radius` token instead of a hardcoded pill shape — the only two shared controls
  with no per-language styling; every other shared control (`SelectControl`, `MonthNavigator`, `PeriodToolbar`/`PeriodDrill`, most chart/report components) already had it. Give `LoadingBoundary`'s
  shared progress-bar track its own shape and texture per language the same way the empty-state mark got one.
- Self-host the Latin subset of each theme's display typeface (Space Mono, IBM Plex Mono, Roboto Slab, Lora, Crimson Pro, Outfit; both `iroha-web` and the public-site design workbench) instead of
  naming a system font and hoping it's installed, with no third-party font request at runtime. Insert the self-hosted fallback into Field Journal's and Phenology's `--font-serif` stacks (before the
  final generic `serif`) so they no longer converge on the same generic serif when their preferred system fonts aren't present, and add one to the shared base `--font-sans`.
- Rename the `sound-map` design language to `cadence`. Its identity copy already described "cadence, intensity, and flow" without ever mentioning anything spatial — the built design (rack-style mixing
  console, level meters, channel strips) is a rhythm/audio language, not a cartographic one, so "Sound Map" over-promised a "map" half it never delivered. `Cadence` is the word its own lens copy
  already used. The design itself, its route implementation, and every color/token are unchanged; only the id (`DesignLanguage`, `theme-ui/cadence/`, `data-language="cadence"`) and label
  (`Iroha Sound Map` → `Iroha Cadence`) moved.
- Drop the header brand icons (Atlas's compass, Cadence's meter bars, Archive's stamp) added earlier this release — an accident of which theme already had a reusable footer glyph to promote, not a
  deliberate rule, and it read as clutter once all six were compared side by side. Each icon stays exactly where it already lived, in the footer.

### Fixed

- Un-clobber every theme's tile shadow: `app.css` declared `.tile` twice, and the second declaration's hardcoded `box-shadow` silently won over the first's `var(--tile-shadow)` (same specificity,
  later in source order) — every language's per-theme tile shadow from this release has been invisible since it landed. Merged into one rule that keeps both the per-theme shadow and the existing
  glossy top-edge highlight. Also moved `.tile`/`.tile-interactive`'s hover transition off a hardcoded 140–180ms onto `var(--motion-micro)`, so each theme's hover feel actually reaches the most
  frequent interaction in the app instead of only the once-per-session language switch.

## [0.4.4] — 2026-08-24

### Added

- Add executable private-route checks for skip-link/main-landmark integrity, heading order, compact visual/focus order, 24x24px standalone controls, and semantic table drill-down controls across the
  existing language, mode, motion, and mobile viewport matrix.
- Add a seeded representative UI/UX scorecard covering Today, Overview, Patterns, Metrics, To-go, and Admin without retaining private screenshots or payloads.
- Introduce a liquid-glass material (backdrop blur + saturate + a layered inset highlight) for floating chrome only — the app bar, primary-nav pill, command palette, and the Domains/Analyze/More and
  month-picker popovers — with a `prefers-reduced-transparency` fallback to an opaque surface on every surface it touches. Data tiles and route content stay opaque.
- Add a named `--motion-*` token set (`micro`, `quick-state`, `data-update`, `language-switch`) in the shared theme package and apply it across four felt vertical slices: `LoadingBoundary`'s loading →
  ready arrival transition, the shared ring gauges' (and three per-language inline rings') value-change sweep, a cross-fade on design-language switching, and a reveal transition on the
  Domains/Analyze/More navigation popover (`@starting-style` + `transition-behavior: allow-discrete`, since it lives inside a native `<details>`).
- Animate Grapher's Today headline numbers (Move, Exercise, Steps, sleep efficiency) on change via a new shared `AnimatedNumber` primitive (`svelte/motion`'s `tweened`), jumping instead of tweening
  across `null`/absent-data transitions.
- Add `make motion-tokens-check` (wired into `make check`): fails if a `var(--motion-*)` reference has no matching definition in the shared theme package.

### Changed

- Give Grapher's frequently used Motion, Night, Patterns, and Library routes a compact utility-title scale while preserving the editorial Today and Overview hierarchy.
- Require an explicit Metrics dimension selection instead of guessing the first catalog value; preserve explicit empty selections and load catalog/series state through the shared latest-request-wins
  async resource.
- Replace mouse-only Patterns table rows in all six design languages with native period buttons that provide keyboard-equivalent evidence navigation.
- Give every design language a real base typeface instead of falling back to `system-ui` — five of six languages, and the base document text in both the private cockpit and the public site, had no
  `--font-sans` of their own.
- List a period selector's month dropdown newest-first, matching the year dropdown's own long-standing convention — every consumer (Motion, Overview, Expenses, Reports, Metrics, Night) listed January
  first regardless of which month was actually most recent.
- Narrow the global `prefers-reduced-motion` rule so it stops decorative/infinite loops without crushing every transition duration to near-zero via `!important`, which foreclosed any deliberate
  reduced-motion result a component might need.

### Fixed

- Add a first-focus skip link and one canonical focusable main landmark, align compact header DOM and visual order, raise audited standalone controls to the product's 24x24px floor, and restore Today
  and Overview's H1-first outline.
- Give empty Today a `Jump to latest recorded day` action and defer its URL synchronization until SvelteKit's router is initialized.
- Normalize the API's `null` dimension list for canonical metrics so dimensionless series such as Steps render instead of failing after catalog load.
- Restore the desktop-centered primary navigation without reopening the compact focus-order fix above — the DOM reorder that fixed 375px focus order had also pushed the nav flush right on desktop; the
  compact "own full row" treatment now targets the app-bar actions instead of the nav, so DOM order still matches visual order at every width.
- Retint dark mode's tile shadow to match the background hue (light mode already did this), and fix a popover shadow that referenced an undefined `--shadow` custom property and always silently fell
  back to a flat black default regardless of theme.
- Stop the Overview route-summaries table from blowing out of its card and off the page — a pre-existing `min-width: auto` grid-overflow bug — and relax its flat `34rem` minimum width so the actual
  content fits without forcing an unnecessary horizontal scroll in a half-width dashboard card.

## [0.4.3] — 2026-08-16

### Changed

- Move the Bangumi->MAL->AniList cross-provider media resolution bridge from two ConfigMap-mounted JSON files (rebuilt and redeployed manually, no queryability) to a `tb_media_ref_bridge` Postgres
  table (migration `00012_media_ref_bridge.sql`). `iroha-job` still loads both hops into an in-memory map at startup; refresh is now a manual, on-demand `media_bridge_refresh` job handled by the
  already-running worker (no new pod or scheduled job), triggered from a new "Media bridge" button on `/to-go` next to the existing AniList/Bangumi sync actions.
- `scripts/build_media_bridge.py` now upserts into Postgres via `psycopg` instead of writing JSON files (still available for local dev convenience).

## [0.4.2] — 2026-08-16

### Added

- Add `scripts/paypay_import.py`, a PayPay transaction-history CSV importer that creates canonical expenses idempotently (safe to re-run against overlapping exports), excluding balance top-ups,
  points, PayPay's spare-change auto-invest, received money, and refunds from spend totals.
- Complete the frontend modularization follow-up from issue #53: extract `library`/`patterns` route business logic into co-located `.svelte.ts` state modules, and reorganize
  `packages/iroha-shared/src`'s 42 flat files into domain subdirectories (`view-contracts/`, `domain/`, `format/`, `components/`, `theme/`).
- Document the month/year/lifetime scope model as a hard rule in AGENTS.md.

### Fixed

- Fix Expenses' "All months" period option, which was reachable but silently did nothing; the category/currency totals charts also needed their metric-series aggregation grain switched to match the
  selected scope width so a year view reflects the real year-wide total instead of only its first month.
- Fix `BarChart`'s horizontal-orientation grid right margin clipping longer formatted value labels (e.g. a JPY total with a thousands separator).
- Fix `ops/images/Containerfile.server`'s `export-public` stage missing `tzdata`, needed for the CronJob's Asia/Tokyo schedule check.

## [0.4.1] — 2026-08-15

### Added

- Add one backend-neutral runtime cache module with Postgres, Valkey, and explicit `none` backends; production process-memory caching is not used.
- Add complete response caching for monthly and twelve-month reports under the `read_reports` namespace.
- Add bounded Postgres cache cleanup for expired and superseded-generation entries, including hourly worker maintenance.
- Add a deterministic large-fixture release performance gate for cold canonical reads, cache hits, mutation freshness, and cache retention.
- Add canonical media provider history and dated AniList activity import, keeping exact consumption events separate from provider state changes.
- Add a distinct Book media family, separate from manga and light novels, ahead of future book-provider adapters.
- Add `apps/iroha-web/src/lib/asyncResource.svelte.ts`, one shared reactive resource primitive (data/loading/error/sticky-ready) that every route's `LoadingBoundary` usage now goes through instead of
  a hand-rolled loading/error/request-counter triple per route.

### Changed

- Make cache identity include the server's effective timezone, so omitted and explicit default-timezone requests cannot collide with another interpretation.
- Make cache population generation-safe and make successful canonical mutations invalidate their dependent namespaces after commit.
- Make known invalidation failures bypass affected cache namespaces until a later invalidation succeeds.
- Keep direct expense records live and canonical while caching derived metric and report representations.
- Make media library filters, current-status totals, completion-year selection, charts, Today updates, and detail history use the same canonical scope.
- Preserve provider date precision and source basis; connector snapshots never become exact daily consumption sessions.
- Make period navigation (year/month selectors, including arrow-key shifts) clamp to the real imported data range instead of the current date.
- Consolidate each theme's page-shell width into a single `--shell-width` custom property instead of a literal duplicated across the base rule, the mobile breakpoint, and (for three themes) the footer
  padding calc.

### Fixed

- Refresh expense metric/report reads after expense create, replace, and delete.
- Refresh activity route representations after geocode changes and media/report representations after media resolution changes.
- Correct media detail evidence to distinguish exact events from dated provider updates and hide internal observation snapshots.
- Normalize Grapher media-detail titles to a regular responsive record-heading scale instead of a landing-page hero scale.
- Fix Grapher Activities/Dashboard and the shared movement-series chart replacing their whole DOM structure with a status message on every data refetch (period/filter change) instead of only the first
  load; the same non-sticky-ready bug was live on Motion, Night, Patterns, and Overview and is now structurally prevented by `LoadingBoundary` taking an async resource directly rather than
  caller-computed loading/ready booleans.
- Fix the To-go page's oversized headline crowding the actual task list on what's meant to be a short, fast, daily-use page.

## [0.4.0] — 2026-08-14

### Added

- Add the canonical private expense ledger with idempotent create, list, detail, replacement, and tombstone-delete APIs.
- Add synchronous monthly reports with typed movement, sleep, daily health, media, and expense sections.
- Add the general local CLI transport and expense/report commands, plus private `/expenses` and `/reports` cockpit pages.

### Changed

- Keep expenses and reports out of the sanitized public export; add a serialized projection regression test for that boundary.
- Adopt `requests` for the Python CLI transport and lock its dependencies with `uv`.
- Document the v0.4 local-agent boundary: OCR may happen outside Iroha, while Iroha validates and stores canonical JSON deterministically.
- Move canonical theme identities, route compositions, charts, controls, and adopted design compositions into `@iroha/shared`; both the private cockpit and public design workbench consume the same
  assets.
- Make monthly reports chart-first with twelve-month comparison, truthful empty/partial months, canonical units, provenance, and exact evidence below the visual summary.
- Add the v0.4 release-candidate contract gates: deterministic seeded integration/runtime checks, six-language light/dark browser coverage, mobile overflow/reduced-motion checks, and the shared-theme
  boundary check.
- Harden compact navigation and shared theme layouts at 320, 375, 390, and 414 CSS pixels without changing the private/public data boundary.

## [0.3.1] — 2026-08-12

### Added

- Publish the explicitly approved activity's grapher detail, including its full route, heart-rate samples, and laps, through `activity-details.json`.
- Show the public site's iroha version in its header/footer.

### Changed

- Shorten the README to the private/public boundary, quick start, and documentation references.

## [0.3.0] — 2026-08-11

### Fixed

- The favicon/app icon was only ever wired through a client-hydrated `<link rel="icon">` in `+layout.svelte`, so bookmarks, "Add to Home Screen", and a direct `/favicon.ico` request all missed it.
  Both `iroha-web` and `iroha-public-site` now ship a real `favicon.ico`/`favicon.svg`, `apple-touch-icon.png`, and a web manifest, linked directly in `app.html`.
- The Dashboard's route footprint required an explicit "Load route footprint" click before it would render, a 2026-08-04 change that turned out to be the wrong call. It loads automatically again on
  page load, same as the rest of the Dashboard's data.
- The Night page's daily bar chart rendered every date label as an identical, truncated `2026-0…` in the atlas, field-journal, and sound-map themes, since a full `yyyy-MM-dd` never fit a narrow
  per-bar slot. Labels now use a short `Aug 4` form; the full date remains available on hover.
- sound-map Dashboard's sport-breakdown legend truncated long category names (`FitnessGaming`, `High Intensity Interval Training`) with no way to see the full name; each band now exposes it via
  `title` on hover.

### Added

- The Dashboard's sport-breakdown chart (archive's "Sessions by sport", sound-map's "Sessions by band") is now clickable — both the bar and its legend row navigate to `/activities?sport=<key>`,
  landing on the Activities list pre-filtered to that sport.
- Today and Overview only ever reflected activity data across all six curated themes, even though sleep and media have been part of the product for a while. Overview's stats row now includes Sleep
  (recent average asleep time) and Media (completed count) alongside distance/activities/time/routes. Today now shows a Media section (mirroring the existing Activities section) — the underlying
  briefing API already returned media events, but the curated themes' Today components never received them as a prop.
- The Patterns page's Apple Health Move/Exercise/Stand rings were only ever wired into the ungated fallback theme, not any of the six curated themes — they showed a generic step chart with no
  recognizable ring visualization. Added a rings hero (reusing the same `RingGauge` component) to the top of all six themes' Patterns page.
- Replaced the hand-rolled, non-interactive SVG/div bar charts on the Patterns and Night pages (all six themes, 12 chart instances) with a new shared `BarChart` component built on the same ECharts
  stack `LineChart` already used elsewhere — every chart now has a real hover tooltip and, on Night, click-to-select. Each theme keeps its own accent color and bar orientation; move-goal-closure and
  sleep-efficiency, previously encoded only as an ambiguous bar-color gradient, are now a proper secondary line series visible in the tooltip.
- Every media item's `description` has always been empty — no AniList/Bangumi provider ever wrote to it, so every media detail page across every theme showed the same generic fallback text. AniList
  sync now fetches `description(asHtml:false)` and writes it to `tb_media_works.description` on both create and reconcile; the frontend renders it with `white-space: pre-line` so paragraph breaks
  survive instead of running into one wall of text. Bangumi's collection API doesn't include summaries at all (it needs a separate per-subject detail call, a bigger N+1-shaped change) —
  Bangumi-sourced items still show the fallback, tracked as a follow-up.

## [0.2.0] — 2026-08-05

### Added

- `publicexport.Validate` — a schema/privacy regression gate that `iroha-export-public` runs before writing any output file, catching an unprefixed activity ID, a negative total/metric, or an
  out-of-range route coordinate before it reaches the public site.
- `meta.json` in the public-site export, carrying `generated_at`; the public site now shows "Data as of \<date\>" instead of implying its data is live.
- A post-deploy smoke check in `.github/workflows/public-site.yml` that curls the deployed `/iroha` base path and its `data/*` snapshot files before the workflow is considered successful.
- `make media-bridge-build` (`scripts/build_media_bridge.py`) builds the Bangumi→MAL→AniList media resolution bridge cache from BangumiExtLinker/Fribb into the `map[string]string` shape
  `TwoHopMediaRefBridge` expects — this data was previously only ever produced ad hoc by the throwaway `media_bridge_explore.py` coverage script, so the bridge env vars
  (`IROHA_BANGUMI_BRIDGE_PATH`/`IROHA_MAL_ANILIST_BRIDGE_PATH`) had nothing real to point at. Added `TestLoadTwoHopMediaRefBridge` covering the on-disk loader, which previously had no direct test
  coverage.
- `GET /api/v1/media/resolution-tasks` and `PATCH /api/v1/media/resolution-tasks/{taskId}` give the media cross-provider resolution inbox (`tb_media_resolution_tasks`) an API and a small `/admin`
  panel — dedupe-candidate and progress-conflict tasks the resolver already wrote were previously invisible, with no way to list or act on them. Resolving records the operator's decision in
  `resolution_json` only; it does not merge media rows or apply a progress choice — that remains a documented "later" item.

### Changed

- `ci.yml` and `public-site.yml` provision tools with `jdx/mise-action` against the checked-in `.mise.toml`; local and CI resolve the exact same pinned tool versions. The obsolete Nix flake was
  removed after the 0.3.0 release. Updated `README.md`, `CONTRIBUTING.md`, `AGENTS.md`, and `docs/dev-runtime.md` to match.

### Fixed

- Synced media never had cover art: the AniList and Bangumi connectors fetched list data but never requested/mapped either API's cover image field, so every `tb_media_items` row has always had an
  empty `cover_image_url`, regardless of how long ago it synced. AniList's query now selects `coverImage{large}` and Bangumi's `subjectRecord` now decodes `images.large`; both map into
  `observations.Media.CoverImageURL`, which the import pipeline already threaded through on both insert and reconcile-update. A resync backfills existing items, since the update path only skips a
  column when the incoming value is empty.
- Cross-provider media resolution was silently creating duplicate items instead of deduping them: `titleYearCandidates`'s `Where(...).Or(...)` chain OR'd the base scope condition into the whole clause
  instead of ANDing it against each title alternative, so it matched almost every item released in the same calendar year regardless of title (verified in prod: 1961/2000 items sat as false-positive
  `dedupe_candidate` tasks). Separately, an exact-calendar-year filter made same-work items structurally unmatchable whenever providers disagreed on release date by more than a few months, and a real
  candidate match was never actually used — the resolver logged an advisory task but still created a new item every time. `titleYearCandidates` now scopes on `media_type` + `item_role` and a ±400-day
  release-date window instead of an exact year, and `resolveMediaItem` auto-attaches to a single unambiguous candidate (logging an already-resolved audit task) while an ambiguous multi-candidate match
  still opens a task for a human, same as before.
- Even after the above, exact-string title matching still missed real cross-provider duplicates whenever the two providers rendered the same title slightly differently — a trailing bracketed reading
  gloss kept on one side and dropped on the other, the same in-title gloss in a different bracket style (fullwidth `（）` vs CJK `《》`), or a fullwidth `～` vs ASCII `~` plus incidental spacing
  differences (all verified against real production duplicates a plain lowercase/whitespace-normalized match let through). `normalizeMediaTitle` now NFKC-folds the title (which also collapses
  fullwidth punctuation to ASCII) and strips bracketed annotations before comparing; `titleYearCandidates` fetches its scoped candidate set from SQL and applies this normalization in Go on both sides,
  since neither transform has a cheap SQL equivalent.
- One more real duplicate shape survived even that: Bangumi running a title straight into its tilde-delimited subtitle with no space, AniList inserting one (`...好きすぎる～真摯...` vs
  `...好きすぎる ～真摯...`). Collapsing whitespace doesn't help when there's no redundant whitespace to collapse — the two sides simply disagree on whether a separator space exists at all.
  `normalizeMediaTitle`'s comparison key now drops whitespace entirely instead of collapsing it to single spaces.
- Blanket bracket-stripping was itself unsafe: a collision-safety unit test (`TestNormalizeMediaTitle_CanonicalKeyCollisionSafety`) caught it collapsing "薬屋のひとりごと（第二期）" (a real Season 2
  marker) onto "薬屋のひとりごと" (Season 1), and "Fullmetal Alchemist (2003)" onto "... (2009)", a different remake — bracketed content isn't always a reading gloss. `normalizeMediaTitle` now only
  strips a bracketed span when its content is entirely hiragana/katakana; kanji, digits, and Latin letters (season markers, years, initialisms) are left in place.
- Measured directly against production (every Bangumi manga ID actually synced vs. `bangumi_to_mal.json`'s keys): the Bangumi→AniList bridge covers 0% of manga, only anime (~66%, matching the existing
  spike number). `docs/media-sync-connectors.md` previously implied the bridge was a general cross-provider mechanism with an anime-shaped tail; corrected to state that title/date matching is the
  _sole_ cross-provider dedup path for manga, not a fallback — manga is the majority of most Bangumi+AniList libraries, so this is the more consequential path, not the less.
- One duplicate shape no normalization could fix: a provider omitting a work's entire trailing subtitle rather than reformatting it (verified real case: Bangumi's title for a manga ran straight to the
  end where AniList's had an additional "～世界最強はオレだけど、世界最カワは妹に違いない～" clause, absent, not reworded). `titlePrefixCandidates` now detects a ≥12-rune shared prefix as a
  lower-confidence signal — but deliberately only ever opens a `tb_media_resolution_task` for a human, never auto-attaches, since two different works sharing a long specific opening and diverging only
  in the subtitle is exactly the collision case `TestNormalizeMediaTitle_CanonicalKeyCollisionSafety` already guards against for bracketed content. (25 runes was the original floor; lowered after a
  second real pair, "異世界グルメで成り上がり無双", showed only a 14-rune shared prefix — since this path never auto-merges, a false positive only costs a dismiss click, so erring low was the safer
  call than erring high and staying silently invisible.)
- Every media list/detail view (all 6 UI variants) displayed a percentage next to progress even when no total was known, via `formatPercent(item.progress_percent ?? 0)` — coercing null to 0 defeated
  `formatPercent`'s own correct "—" handling and rendered as a confident, fabricated "0%" for an item with real logged progress (e.g. 46 chapters read, but no known total). Replaced with
  `formatProgressCount`, which shows a done/all count when the total is known and just the done count otherwise — never a fabricated percentage.
- `titlePrefixCandidates`' rune-count floor turned out insufficient on its own: verified in prod that "My Hero Academia" vs "My Hero Academia Season 2" (and equivalents — `Komi Can't Communicate` vs
  `... Part 2`, `進撃の巨人 第三季` vs `... Part.2`) both clear a 12-rune shared prefix, but a missing season/part marker means a different installment of the same franchise, not a duplicate. No
  rune-count threshold can distinguish that from a genuinely omitted subtitle — the trailing content itself has to be inspected. `titlePrefixMatch` now rejects a match when the remainder after the
  shared prefix looks like a season/part/cour marker (English `Season N`/`Part N`/`Cour N`/`OVA`/`Movie`, Japanese `第N期`/`最終季`/`劇場版`, Chinese equivalents).
- That keyword list is necessarily incomplete — a franchise doesn't have to spell "Season 2" to mean it. Gintama's real sequels are the base title plus a single mark (`銀魂` → `銀魂゜` → `銀魂°`),
  which matches no keyword pattern. Measured every case found in prod: every false-positive remainder (season/part markers) was 1–7 runes; every genuine omitted subtitle was 25+ runes. Added
  `titleRemainderMinRunes = 10` as a general-purpose backstop in that gap — rejects any prefix match whose remainder is too short to plausibly be a subtitle clause, regardless of whether it matches a
  known keyword, catching symbolic sequel marks no enumerable list could cover.
- The media detail page's title heading used a viewport-only `clamp()` with no regard for title length, so a 100+ character title (not uncommon for these titles) rendered as many lines of oversized
  text. `heroTitleFontSize` (`$lib/hero-title.ts`) scales each theme's own clamp down as title length grows; wired into the default page and all five theme `MediaDetail.svelte` components.
- `formatProgressCount`'s done/all count still looked wrong for a real case: Bangumi reports `status: completed, position: 10` for a finished anime season but never a numeric `total`, so "10 episodes"
  sat next to a "completed" label with no way to tell it was actually finished, and the progress bar/ring next to it rendered empty (`progressValue()`/`boundPercent(item.progress_percent)` had no
  total to derive a fill from). A completed item's position _is_ its total by definition. `effectiveTotal` (internal to `$lib/format.ts`) infers this when `status === "completed"` and no total was
  recorded; `formatProgressCount` and the new `progressPercent` (replacing ad hoc `boundPercent(item.progress_percent)` bar/ring math across all 6 list views and the shared detail `progressValue()`)
  both use it, so a completed item now reads "10/10 episodes" with a full bar instead of a bare, ambiguous count next to an empty one.
- `titleSeasonMarkerPattern` anchored the keyword at the very start of the remainder, so a season marker introduced with a leading separator slipped through: "Ore dake Level Up na Ken: Season 2 -
  Arise from the Shadow" vs "Ore dake Level Up na Ken" put a colon at remainder position 0, one character before "season" ever appears. Titles routinely introduce a subtitle/season marker this way
  ("Title: Season 2", "Title - Part 2"); the pattern now allows one optional leading separator before the keyword.

## [0.1.4] — 2026-08-04

### Added

- **Private control room** — `/admin` and the front-page Daily to-go lane provide personal task tracking, recent durable-job visibility, and named AniList/Bangumi sync triggers.
- **Release identity** — the root `VERSION` file drives image tags and the frontend's subtle version note; sleep sessions now have a detail endpoint/page as well.
- **Frontend request audit** — persisted route-by-route traffic findings, a scoped control-room job feed, and lazy Daily history loading with browser regression coverage.

### Removed

- **`/public/v1`.** The sanitized public API surface, and the in-app `/share` page that rendered it, were never actually exposed to the internet — dead weight of an open-CORS route, a second
  rate-limit budget, and six themed frontend variants serving a page nobody could reach. A separate static site, deployable to GitHub Pages and kept fresh by a k3s CronJob (not a self-hosted GitHub
  Actions runner — see [roadmap Milestone 7](docs/roadmap.md#milestone-7-privacy-and-publishing)), takes over that role instead.

### API and publishing

- `GET /api/v1/activities/summary` and `GET /api/v1/activities/routes` — private equivalents of the removed public endpoints. The dashboard and activities pages depended on the public routes directly
  for their own totals/routes-map widgets, not only the removed share page.
- `apps/iroha-server/pkg/publicexport` — the sanitized activity DTO and query logic, extracted out of the HTTP layer so both the new private routes and the static-export CLI below reuse it.
- `apps/iroha-server/cmd/iroha-export-public` — writes a static `summary.json`/`activities.json`/`routes.geojson` snapshot for the public site (`make export-public`, `OUT=...`).
- `apps/iroha-public-site` — a new SvelteKit app (adapter-static, fully prerendered) rendering that snapshot, deployable to GitHub Pages as a project page (`make public-site-build`,
  `BASE_PATH=/iroha`).
- `ops/scripts/export-public-cron.sh` and the `export-public` target in `ops/images/Containerfile.server` — the k3s CronJob container that regenerates and pushes the snapshot from inside the private
  network (the CronJob resource itself lives in harus-k3s). `.github/workflows/public-site.yml` builds and deploys the site on an ordinary GitHub-hosted runner whenever that push lands.
- `make image-server` / `image-job` / `image-db-migrate` / `image-web` / `image-export-public` / `images` — build with Podman and import straight into the local k3s node's containerd store, for the
  `azusachino.icu/iroha-*` local image naming already used elsewhere in the homelab.

### Changed

- **Read response cache** — successful JSON reads for briefing, activities, sleep, daily, and media are cached by canonical method/path/query keys. Import completion advances all five read namespaces,
  and Valkey keys use the `iroha:cache:v1:` application prefix; tasks, jobs, and mutations remain uncached.
- GORM query logs are routed through the app's `*slog.Logger` instead of GORM's own ANSI-colored default logger; `iroha-server`/`iroha-job` now emit uniform JSON log lines throughout.
- `ops/local-dev/` split into `ops/local-dev/` (Podman Compose orchestration: compose files, initdb, README) and `ops/images/` (environment-agnostic build definitions: both Containerfiles, Caddyfile,
  migrate-entrypoint.sh) — these were always consumed by both local dev and manual production builds, but living under a folder named "local-dev" obscured that.
- `ops/images/Containerfile.web`'s `PUBLIC_IROHA_API_BASE` build-arg now defaults to empty (same-origin) instead of the local-dev convenience value `http://127.0.0.1:8080`, so images built for k3s no
  longer bake in a value that only makes sense on a developer's machine.
- The `migrate` Containerfile target/image is renamed `db-migrate` for clearer naming in the shared homelab image list.

### Fixed

- A media-import race: two `iroha-job` workers resolving the same `(provider, external_id)` at once could both pass a lookup-then-insert "not found" check and collide on `tb_media_external_refs`'s
  unique constraint, aborting the job transaction. Replaced with `INSERT ... ON CONFLICT (provider, external_id) DO NOTHING` plus a re-fetch.
- The `goose` binary bundled into the `db-migrate` image was built with cgo enabled in the glibc build stage and copied into the alpine/musl final stage, so it couldn't run (`goose: not found`,
  despite the file existing). Built with `CGO_ENABLED=0` instead.

## [0.1.1] — 2026-07-20

### Removed

- **JWT authentication.** `/api/v1` is now unauthenticated, matching the actual deployment model: iroha is a single-user personal project running on a private NAS, and only the (not yet exposed)
  `/public/v1` share surface is ever meant to be reachable from outside that network. The JWT layer was always a self-signed static credential standing in for network-level access control — it added a
  secret-provisioning step (`IROHA_JWT_SECRET`, token minting) without changing who could actually reach the API. Removed `golang-jwt/jwt/v5`, the `AuthConfig`/`IROHA_LOCAL_NO_AUTH`/`IROHA_JWT_*`
  config surface, and the web client's `PUBLIC_IROHA_API_TOKEN` build argument. Rate limiting is unchanged and still guards both `/api/v1` and `/public/v1`.

## [0.1.0] — 2026-07-20

First tagged release. Iroha owns personal running/fitness, sleep, daily activity, and media-consumption history end to end: raw exports in, canonical Postgres/PostGIS facts out, private and
sanitized-public read surfaces on top.

### Added

- **Import core** — raw-file archive with content-hash dedupe, a durable `tb_import_jobs` lifecycle, and a Postgres-backed `tb_jobs` queue (`FOR UPDATE SKIP LOCKED`) consumed by the standalone
  `iroha-job` worker.
- **Apple Health domains** — activities (workouts, routes, laps, per-sample streams), sleep sessions and stage segments, and daily summaries/metrics (Move/Exercise/Stand rings, steps, distance,
  flights, body vitals), all reconciled from a full-export snapshot rather than blindly appended.
- **Media sync** — AniList and Bangumi connectors (`POST /api/v1/media/sync/{connectorId}`) with canonical media items/events, aggregates, and a MAL↔AniList/Bangumi bridge cache.
- **Postgres/PostGIS cache backend** — durable, invalidation-aware cache (`tb_cache_entries`) with Valkey kept as an optional compatibility backend; durable geocode reverse-lookup with retry/backoff
  against Nominatim.
- **Private API v1 contract** — JWT authentication, per-route rate limiting, an OpenAPI v1 spec (`docs/contracts/openapi.yaml`), and a route-inventory test that fails the build if a registered route
  drifts from the contract.
- **Themed Svelte cockpit** — a switchable multi-design frontend (grapher, field journal, atlas, phenology, sound-map, archive, and default themes) sharing one typed theme registry and route renderer.
- **Sanitized public views** — `/public/v1` activity/route/summary projections, always derived, never the canonical store.
- **Local dev stack** — Podman Compose profile for Postgres/PostGIS, server, worker, and web behind a Caddy edge container, with `scripts/dev_stack.py` owning lifecycle and migrations.
- **k3s deploy readiness** — a standalone `migrate` container image (goose CLI + bundled migrations) for running as a Job/initContainer, non-root `server`/`job`/`migrate` containers, bounded-retry
  Postgres connect on startup, and graceful shutdown (SIGTERM-aware drain) in `iroha-server`.

### Changed

- Cache backend defaults to Postgres; Valkey is opt-in via `IROHA_CACHE_BACKEND`.
- `rawfiles` moved from `iroha-server` into the shared `iroha-runtime` module so both the API and the worker own the same file-storage boundary.

### Fixed

- Geocode retry storms now back off instead of hammering Nominatim on rate-limit responses.
- Local stack startup sequencing (dependencies before app containers, migrations before server).

[0.5.1]: https://github.com/azusachino/iroha/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/azusachino/iroha/compare/v0.4.5...v0.5.0
[0.3.0]: https://github.com/azusachino/iroha/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/azusachino/iroha/compare/v0.1.4...v0.2.0
[0.1.4]: https://github.com/azusachino/iroha/compare/v0.1.1...v0.1.4
[0.1.1]: https://github.com/azusachino/iroha/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/azusachino/iroha/releases/tag/v0.1.0
