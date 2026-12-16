# Constraints

Last reviewed: 2026-11-12

This is Iroha's quality contract. It covers the Go workspace, `scripts/`, the private web app and its shared UI package, and the local seeded runtime checks described below. Public-site coverage, production SLOs, screen-reader testing, and deployment-volume verification are not established by these baselines.

## Floor

- Add no checker suppressions, unfinished stubs, skipped tests, or unreviewed exceptions.
- Keep test assertions and quality thresholds intact. Tightening is welcome; weakening requires a tracked exception with an owner and expiry.
- Keep secrets out of tracked source and reports. Secret scanning is not currently an automated Iroha gate.
- `make quality-floor-check` enforces the diff-scoped rules above against `QUALITY_BASE` (default `origin/main`). It fails closed if Git cannot establish the base. CI fetches full history and supplies its target branch.

## Blocking checks

`make check` remains the blocking local and CI gate. It runs Go formatting, vet, lint and tests; API contract and Bun script tests; theme, responsive and motion checks; web formatting, type checking and Vitest tests. Go, Bun script and web coverage are collected during those test runs, not by a second test pass.

| Dimension | Floor | Checked by |
| --- | --- | --- |
| Go statement coverage | >= 30.84% | `make test` (`go test -coverprofile` across `go.work`) |
| Bun scripts line coverage | >= 66.77% | `make scripts-test` (`bun test scripts --coverage`, enforced by `scripts/scripts_coverage_check.ts`) |
| Bun scripts function coverage | >= 70.39% | Same run; bun 1.4.5 does not enforce `coverageThreshold`, so the checker compares the reported totals |
| Web statements | >= 10.34% | `make web-test` (`vitest run --coverage`, app and shared UI) |
| Web branches | >= 12.21% | `make web-test` (`vitest run --coverage`, app and shared UI) |
| Web functions | >= 8.60% | `make web-test` (`vitest run --coverage`, app and shared UI) |
| Web lines | >= 10.30% | `make web-test` (`vitest run --coverage`, app and shared UI) |

The floors use the measured baseline minus 0.5 percentage points to absorb small denominator changes. The initial baselines were Go 31.34% (3,211/10,246 statements) and web 10.84% statements, 12.71% branches, 9.10% functions, and 10.80% lines. The script floor was re-measured on 2026-12-11 when the `scripts/` suite moved to Bun. The suite first measured 67.27% of lines and 70.89% of functions; adding the two orchestration scripts (`release_candidate`, `real_import_smoke`) and their fixture-server and fake-psql suites brought the whole suite to 68.30% of lines and 71.31% of functions, so each floor is the original baseline minus 0.5. Web coverage includes all `iroha-web` and `iroha-shared` TypeScript/Svelte source; untested routes and components count as uncovered. Go excludes integration-tagged tests. These are starting floors, not aspirational coverage targets.

The quality-floor guard detects added suppressions, stubs and skips; deleted test files and test files whose assertion count fell (a rewritten assertion pairs with its replacement; only the net loss is flagged); removed or weakened `CONSTRAINTS.md` rules; and new exception rows. It reports rule and file only, not matched text. It is a diff guard, not a secret scanner or substitute for review.

## Measured, report-only baselines

These checks are outside blocking `make check`. Their initial baselines are for calibration through 2026-10-13; keep their reports visible and review regressions before promoting any to a blocking gate.

| Dimension | Baseline and direction | Checked by / limits |
| --- | --- | --- |
| Grapher route audit states | >= 250 states | Seeded `make web-mobile-check` over 25 routes, five widths (320, 375, 414, 768, 1280), light and dark. |
| Grapher browser-contract failures | <= 0 failures | Same seeded Chromium audit. This is a custom layout/accessibility contract, not an axe, WCAG-conformance, or screen-reader audit. |
| Focus contrast | >= 5.04:1 | Same audit's computed focus-token contrast measurement. |
| JavaScript raw assets | <= 2096109 bytes | `make web-bundle-report`; aggregate only, not route-level transfer. |
| JavaScript gzip assets | <= 643063 bytes | `make web-bundle-report`; sum of individually compressed emitted files. |
| CSS raw assets | <= 280729 bytes | `make web-bundle-report`. |
| CSS gzip assets | <= 54193 bytes | `make web-bundle-report`; sum of individually compressed emitted files. |
| API cold p95 | <= 13.33 ms | `make release-candidate` against its small seeded local fixture. Not a production SLO and does not authorize testing a deployed instance. |
| API cold p50 | <= 1.26 ms | Same local fixture; comparison point only. |
| API cache-hit p50 | <= 0.71 ms | Same local fixture; comparison point only. |

The browser route checker and release-candidate fixture require a local seeded stack; they are not run by CI's `make check`. `make web-bundle-report` reports aggregate sizes but does not compare them with the table or fail on growth. These gaps are explicit: report-only values are not CI warnings until a follow-up wires reproducible comparison into the relevant lifecycle.

## Exceptions

Record an exception here only with a named owner, reason, and expiry. The floor guard flags new `W<n>` or `E<n>` rows for review.

| ID | Rule | Scope | Reason | Owner | Expires |
| --- | --- | --- | --- | --- | --- |
| E5 | test-deleted | apps/iroha-public-site/** | Consolidate public site into iroha-web; test preserved in apps/iroha-web/src/lib/public/ | haru | 2026-12-08 |
| E6 | assertion-removed | scripts/dev_watch_test.py | Subtract retired apps/iroha-public-site fixture | haru | 2026-12-08 |
| E7 | assertion-removed | scripts/local_checks_test.py | Subtract retired apps/iroha-public-site fixture | haru | 2026-12-08 |
| E8 | test-deleted | scripts/public_site_response_check_test.py | Retire public-site Caddy fixture checker with Caddyfile.public-site | haru | 2026-12-08 |
| E9 | assertion-removed | apps/iroha-imports/service_test.go | Retire titleLanguageRank: ADR-0012 replaces script ranking with the i18n work-title projection (covered by apps/iroha-core/i18n/media_titles_test.go) | haru | 2026-12-08 |
| E10 | assertion-removed | apps/iroha-web/e2e/public-reading.spec.ts | Owner requested completed-only book archive; replace old in-progress and grouped-list assertions with finished-only, year, chart and undated-record checks | haru | 2026-12-12 |
| E11 | test-deleted | apps/iroha-web/src/lib/themes/registry.test.ts | Remove apps/iroha-web/src/lib/themes/ migration-debt layer; test preserved in apps/iroha-web/src/lib/theme-registry.test.ts | haru | 2026-12-25 |
| E12 | assertion-removed | scripts/check_theme_boundary_test.py | Retire apps/iroha-web/src/lib/themes/ host-adapter allowlist; replace allowlist assertion with rejection assertion | haru | 2026-12-25 |
| E13 | assertion-removed | apps/iroha-web/e2e/chrome-frame.spec.ts | Metric card controls moved to Expense spending panel and ledger renamed to Expense records (issue #236); assertions target the new regions | haru | 2026-12-31 |
| E14 | assertion-removed | apps/iroha-web/e2e/chrome-header.spec.ts | Overview subtitle and Expenses error/updating regions moved to Expense records read and numeric month select (issue #236) | haru | 2026-12-31 |
| E15 | assertion-removed | apps/iroha-web/e2e/chrome-summary.spec.ts | Six-tile summary and Route footprint replaced by focal band, Across the archive, and Monthly distance chart (issue #236); assertions target new regions and assert Route footprint absence | haru | 2026-12-31 |
| E16 | assertion-removed | apps/iroha-web/e2e/exact-table-scroll.spec.ts | Separate scroll-focus buttons replaced by directly focusable tabindex=0 MetricTable scroll regions (issue #236) | haru | 2026-12-31 |
| E17 | assertion-removed | apps/iroha-web/e2e/expenses-states.spec.ts | Spending tiles and verbose period banners replaced by Spending summary focal band, panel period labels, and combobox filter state (issue #236) | haru | 2026-12-31 |
| E18 | assertion-removed | apps/iroha-web/e2e/format.spec.ts | Overview stat-grid and Library items tile replaced by focal-band and inline empty-state summary (issue #236) | haru | 2026-12-31 |
| E19 | assertion-removed | apps/iroha-web/e2e/motion-states.spec.ts | Filtered activity summary and prefixed period labels replaced by Motion summary and Activity records regions with colon duration format (issue #236) | haru | 2026-12-31 |
| E20 | assertion-removed | apps/iroha-web/e2e/night-pagers.spec.ts | Separate scroll-focus button replaced by directly focusable tabindex=0 scroll region with 40px ArrowRight step (issue #236) | haru | 2026-12-31 |
| E21 | assertion-removed | apps/iroha-web/e2e/overview-compact.spec.ts | Six-tile compact grid replaced by Last 12 months focal band and updated action links (issue #236) | haru | 2026-12-31 |
| E22 | assertion-removed | apps/iroha-web/e2e/pilot-equivalence.spec.ts | Standalone duration text moved into Last 12 months focal-primary-detail (issue #236) | haru | 2026-12-31 |
| E23 | assertion-removed | apps/iroha-web/e2e/today-recovery.spec.ts | Today recovery error banner includes retry guidance alongside unavailable message (issue #236); assertion matches substring | haru | 2026-12-31 |
| E24 | assertion-removed | scripts/dev_stack_test.py | podman_cmd() split into per-operation builders; each operation now asserts its exact argv for both podman and colima/nerdctl | haru | 2026-12-31 |
| E25 | assertion-removed | apps/iroha-web/e2e/private-map-worker.spec.ts | Prettier 4.2 collapses a multi-line assertion onto one line (issue #237 formatting repair); the assertion is unchanged | haru | 2026-12-31 |
| E26 | test-deleted | scripts/check_motion_tokens_test.py | replaced by tools/tests/check-motion-tokens.test.ts, issue #238 cutover | haru | 2026-12-31 |
| E27 | test-deleted | scripts/check_responsive_contract_test.py | replaced by tools/tests/check-responsive-contract.test.ts, issue #238 cutover | haru | 2026-12-31 |
| E28 | test-deleted | scripts/check_theme_boundary_test.py | replaced by tools/tests/check-theme-boundary.test.ts, issue #238 cutover | haru | 2026-12-31 |
| E29 | test-deleted | scripts/check_web_coverage_test.py | replaced by tools/tests/check-web-coverage.test.ts, issue #238 cutover | haru | 2026-12-31 |
| E30 | test-deleted | scripts/quality_floor_guard_test.py | replaced by tools/tests/quality-floor-guard.test.ts, issue #238 cutover | haru | 2026-12-31 |
| E31 | test-deleted | scripts/web_bundle_report_test.py | replaced by tools/tests/web-bundle-report.test.ts, issue #238 cutover | haru | 2026-12-31 |
| E32 | assertion-removed | apps/iroha-web/e2e/reports-states.spec.ts | Removed the monthly from→to date-range assertions on .generated and .grapher-heading .period (the single-month from→to range is no longer rendered on /reports; .scope-statement asserts the selected/observed month and .generated asserts the generation timestamp, issue #236) | haru | 2026-12-31 |
| E33 | test-deleted | scripts/db_test.py | replaced by scripts/db.test.ts, issue #278 cutover | haru | 2027-01-31 |
| E34 | test-deleted | scripts/go_tasks_test.py | replaced by scripts/go_tasks.test.ts, issue #278 cutover | haru | 2027-01-31 |
| E35 | test-deleted | scripts/dev_stack_test.py | replaced by scripts/dev_stack.test.ts, issue #278 cutover | haru | 2027-01-31 |
| E36 | test-deleted | scripts/dev_watch_test.py | replaced by scripts/dev_watch.test.ts, issue #278 cutover | haru | 2027-01-31 |
| E37 | test-deleted | scripts/release_source_check_test.py | replaced by scripts/release_source_check.test.ts, issue #278 cutover | haru | 2027-01-31 |
| E38 | test-deleted | scripts/iroha_auth_test.py | replaced by scripts/iroha_auth.test.ts, issue #278 cutover | haru | 2027-01-31 |
| E39 | test-deleted | scripts/k3s_cache_smoke_test.py | replaced by scripts/k3s_cache_smoke.test.ts, issue #278 cutover | haru | 2027-01-31 |
| E40 | test-deleted | scripts/build_media_bridge_test.py | replaced by scripts/build_media_bridge.test.ts, issue #278 cutover | haru | 2027-01-31 |
| E41 | test-deleted | scripts/iroha_cli_test.py | replaced by scripts/iroha_cli.test.ts, issue #278 cutover | haru | 2027-01-31 |
| E42 | test-deleted | scripts/paypay_import_test.py | replaced by scripts/paypay_import.test.ts, issue #278 cutover | haru | 2027-01-31 |
| E43 | test-deleted | scripts/local_checks_test.py | replaced by scripts/local_checks.test.ts, issue #278 cutover | haru | 2027-01-31 |
| E44 | test-deleted | scripts/mobile_route_check_test.py | replaced by scripts/mobile_route_check.test.ts, issue #278 cutover | haru | 2027-01-31 |
| E45 | test-made-easier | scripts/mobile_route_check.ts | The audited DOM selector names the accessible skip link (an anchor carrying the skip-link class), not a skipped test; the guard matches that class name | haru | 2027-01-31 |
| E46 | rule-removed | CONSTRAINTS.md | Retired the interpreter-based script coverage floor with the script port; replaced by the measured Bun scripts line and function floors above | haru | 2027-01-31 |
| E47 | test-deleted | scripts/real_import_smoke_test.py | replaced by scripts/real_import_smoke.test.ts, issue #278 cutover | haru | 2027-01-31 |
| E48 | assertion-removed | packages/iroha-shared/src/theme-ui/almanac/today.test.ts | ADR-0014 amendment (owner, 2026-12-15): Almanac Today's Briefing is removed and the "goal from <date>" wording dropped, so `briefingLede` tests are deleted with the function and `figureNote` assertions are rewritten to the kept median/missing-goal wording | haru | 2026-12-29 |
| E49 | assertion-removed | apps/iroha-web/e2e/almanac-how-it-works.spec.ts | Owner trim pass for the v0.7.0 cut (2026-12-16): the How it works tab's five-stage prose wall and its staged reveal are removed so the diagrams carry the tab; the stage-list, reveal and reduced-motion stage assertions are replaced by diagram-first checks (no list, both boards visible) | haru | 2027-01-06 |
