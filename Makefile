# iroha task runner. Tools come from the checked-in mise configuration.

SHELL := bash
TOOL_ENV := mise exec --
SERVER_DIR := apps/iroha-server
WEB_DIR := apps/iroha-web
JOB_DIR := apps/iroha-job
SHARED_DIR := packages/iroha-shared
# Must match the image prefix harus-k3s pins in SERVICE_VERSIONS.yaml and its
# manifests. imagePullPolicy is Never, so a mismatch here is not a pull failure
# to debug later -- it is ErrImageNeverPull at apply time.
IMAGE_NS := azusachino.com
VERSION := $(shell tr -d '\n' < VERSION)
TAG := v$(VERSION)
SOURCE_REVISION ?= $(shell git rev-parse HEAD)$(if $(shell git status --porcelain),-dirty)
OUT := ./dist/public-data
QUALITY_BASE ?= origin/main
PRIVACY ?= 0
IROHA_TIMEZONE ?= Asia/Tokyo
PUBLIC_IROHA_TIMEZONE ?= $(IROHA_TIMEZONE)
MOBILE_DEFAULT_THEMES := atlas,grapher,field-journal,phenology,cadence,archive
MOBILE_DEFAULT_MODES := light,dark
MOBILE_DEFAULT_MOTION := normal,reduced

.DEFAULT_GOAL := help
.PHONY: test-integration-ci help fmt fmt-check vet lint test contract-check test-integration scripts-test tools-test gate-parity quality-floor-check quality-floor-check-py theme-boundary-check theme-boundary-check-py responsive-check responsive-check-py motion-tokens-check motion-tokens-check-py web-coverage-check-py build run run-job export-public media-bridge-build shared-install web-install web-fmt web-fmt-check web-check web-test web-build web-bundle-report web-bundle-report-py web-dev web-visual-install web-visual-check web-mobile-check fmt-docs fmt-docs-check check validate release-candidate dev-up dev-watch db-up db-down db-status db-logs db-reset smoke-real-import smoke-local soak-local smoke-k3s-cache image-server image-job image-db-migrate image-web images

PRETTIER := bun run prettier
MARKDOWN_FILES = $(shell rg --files -g '*.md' -g '!**/node_modules/**')
DOC_CONFIG_FILES = $(shell rg --files -g '*.yaml' -g '*.yml' -g '*.json' -g '!apps/iroha-web/**' -g '!node_modules/**')

help: ## List available targets
	@grep -hE '^[a-zA-Z_-]+:.*## ' $(MAKEFILE_LIST) | \
		awk 'BEGIN{FS=":.*## "}{printf "  \033[36m%-13s\033[0m %s\n", $$1, $$2}'

## --- Go (all workspace modules; discovered from go.work by scripts/go_tasks.py) ---
# Each target enters the active tool environment once; go_tasks.py fans the
# task out over every module in go.work, so a new module needs no Makefile edit.
fmt: ## Format Go code across all modules (gofumpt + goimports)
	$(TOOL_ENV) uv run python scripts/go_tasks.py fmt

fmt-check: ## Fail if any Go file is unformatted (all modules)
	$(TOOL_ENV) uv run python scripts/go_tasks.py fmt-check

vet: ## Run go vet across all modules
	$(TOOL_ENV) uv run python scripts/go_tasks.py vet

lint: ## Run golangci-lint across all modules (Uber Go Style Guide orientation)
	$(TOOL_ENV) uv run python scripts/go_tasks.py lint

test: ## Run Go tests across all modules
	$(TOOL_ENV) uv run python scripts/go_tasks.py test

contract-check: ## Verify the registered HTTP route inventory and OpenAPI contract
	$(TOOL_ENV) go -C $(SERVER_DIR) test ./pkg/httpapi -run '^Test(ActiveRouteInventory|OpenAPIExamples)$$'

test-integration: ## Run DB-backed Go integration tests against a disposable iroha_test database
	$(TOOL_ENV) uv run python scripts/dev_stack.py test-db
	$(TOOL_ENV) env DATABASE_URL=postgres://iroha:iroha_dev@127.0.0.1:5432/iroha_test?sslmode=disable uv run python scripts/go_tasks.py test-integration

# CI provides an already-created disposable PostGIS service; never start/reset dev DBs.
test-integration-ci: ## Migrate and test the disposable CI PostGIS service
	$(TOOL_ENV) uv run python scripts/db.py apply-test
	$(TOOL_ENV) uv run python scripts/go_tasks.py test-integration

scripts-test: ## Run Python script unit tests and report coverage
	$(TOOL_ENV) uv run coverage run --branch --source=scripts --omit='*_test.py' -m unittest discover -s scripts -p '*_test.py'
	$(TOOL_ENV) uv run coverage report -m

tools-test: ## Run Bun TypeScript checker unit tests
	$(TOOL_ENV) bun test tools/tests

quality-floor-check: ## Block changes that weaken CONSTRAINTS.md or the quality floor
	$(TOOL_ENV) bun tools/quality-floor-guard.ts --base "$(QUALITY_BASE)"

quality-floor-check-py: ## Compare-only Python original for quality-floor-check
	$(TOOL_ENV) uv run python scripts/quality_floor_guard.py --base "$(QUALITY_BASE)"

theme-boundary-check: ## Fail if theme assets escape the shared package boundary
	$(TOOL_ENV) bun tools/check-theme-boundary.ts

theme-boundary-check-py: ## Compare-only Python original for theme-boundary-check
	$(TOOL_ENV) uv run python scripts/check_theme_boundary.py

responsive-check: ## Fail if frontend media queries use non-canonical breakpoints
	$(TOOL_ENV) bun tools/check-responsive-contract.ts

responsive-check-py: ## Compare-only Python original for responsive-check
	$(TOOL_ENV) uv run python scripts/check_responsive_contract.py

motion-tokens-check: ## Fail if a --motion-* token is referenced but never defined
	$(TOOL_ENV) bun tools/check-motion-tokens.ts

motion-tokens-check-py: ## Compare-only Python original for motion-tokens-check
	$(TOOL_ENV) uv run python scripts/check_motion_tokens.py

gate-parity: ## Compare Python and Bun checker exit codes against the current tree
	@set -euo pipefail; \
	pairs=( \
		"quality-floor|uv run python scripts/quality_floor_guard.py --base $(QUALITY_BASE)|bun tools/quality-floor-guard.ts --base $(QUALITY_BASE)" \
		"theme-boundary|uv run python scripts/check_theme_boundary.py|bun tools/check-theme-boundary.ts" \
		"motion-tokens|uv run python scripts/check_motion_tokens.py|bun tools/check-motion-tokens.ts" \
		"responsive-contract|uv run python scripts/check_responsive_contract.py|bun tools/check-responsive-contract.ts" \
		"web-coverage|uv run python scripts/check_web_coverage.py|bun tools/check-web-coverage.ts" \
		"web-bundle-report|uv run python scripts/web_bundle_report.py $(WEB_DIR)/build|bun tools/web-bundle-report.ts $(WEB_DIR)/build" \
	); \
	printf "%-22s %-6s %-6s %s\n" "checker" "py" "bun" "status"; \
	printf "%-22s %-6s %-6s %s\n" "----------------------" "------" "------" "------"; \
	fail=0; \
	for entry in "$${pairs[@]}"; do \
		IFS='|' read -r name py_cmd bun_cmd <<< "$$entry"; \
		set +e; \
		$(TOOL_ENV) $$py_cmd >/dev/null 2>&1; py_rc=$$?; \
		$(TOOL_ENV) $$bun_cmd >/dev/null 2>&1; bun_rc=$$?; \
		set -e; \
		if [ "$$py_rc" -eq "$$bun_rc" ]; then status="match"; else status="MISMATCH"; fail=1; fi; \
		printf "%-22s %-6d %-6d %s\n" "$$name" "$$py_rc" "$$bun_rc" "$$status"; \
	done; \
	broken_diff=$$(printf -- "--- a/example.go\n+++ b/example.go\n@@\n+//""nolint:gosec\n"); \
	set +e; \
	PYTHONPATH=scripts $(TOOL_ENV) uv run python -c 'import sys; from quality_floor_guard import find_floor_violations; sys.exit(1 if find_floor_violations(sys.argv[1]) else 0)' "$$broken_diff" >/dev/null 2>&1; py_broken_rc=$$?; \
	$(TOOL_ENV) bun -e 'import { findFloorViolations } from "./tools/quality-floor-guard.ts"; process.exit(findFloorViolations(process.argv[1]).length > 0 ? 1 : 0);' "$$broken_diff" >/dev/null 2>&1; bun_broken_rc=$$?; \
	set -e; \
	if [ "$$py_broken_rc" -ne 0 ] && [ "$$bun_broken_rc" -ne 0 ] && [ "$$py_broken_rc" -eq "$$bun_broken_rc" ]; then broken_status="match"; else broken_status="MISMATCH"; fail=1; fi; \
	printf "%-22s %-6d %-6d %s\n" "quality-floor-broken" "$$py_broken_rc" "$$bun_broken_rc" "$$broken_status"; \
	exit $$fail

build: ## Build all Go modules
	$(TOOL_ENV) uv run python scripts/go_tasks.py build

run: db-up ## Run the server against the local dev stack (http://127.0.0.1:8080)
	$(TOOL_ENV) go -C $(SERVER_DIR) run ./cmd/iroha-server

run-job: db-up ## Run one iroha-job polling worker against the local dev stack
	$(TOOL_ENV) go -C $(JOB_DIR) run .

export-public: db-up ## Export public data (PRIVACY=1 omits every route trace)
	$(TOOL_ENV) go -C $(SERVER_DIR) run ./cmd/iroha-export-public --out $(abspath $(OUT)) $(if $(filter 1 true yes,$(PRIVACY)),--privacy,)

media-bridge-build: db-up ## Refresh the Bangumi->MAL->AniList bridge in tb_media_ref_bridge
	$(TOOL_ENV) env DATABASE_URL=postgres://iroha:iroha_dev@127.0.0.1:5432/iroha?sslmode=disable uv run python scripts/build_media_bridge.py

## --- Frontend workspace (Bun, Node LTS for compatible tooling) ---
.PHONY: frontend-install
frontend-install: ## Install the complete frontend workspace from its frozen lockfile
	$(TOOL_ENV) bun install --frozen-lockfile

shared-install web-install: frontend-install

# Checks need the project-local formatter/plugins, type checker and test runner.
# Make shares this prerequisite across the three checks, including parallel runs.
web-fmt-check web-check web-test: web-install

web-fmt: ## Format the web app (prettier + prettier-plugin-svelte: spaces, double quotes)
	cd $(WEB_DIR) && $(TOOL_ENV) bun run format

web-fmt-check: ## Fail if any web file is unformatted
	cd $(WEB_DIR) && $(TOOL_ENV) bun run format:check

web-check: ## Type-check the web app (svelte-check)
	cd $(WEB_DIR) && $(TOOL_ENV) bun run check

web-test: ## Run web unit tests, report coverage and verify both source inventories
	cd $(WEB_DIR) && $(TOOL_ENV) bun run test
	$(TOOL_ENV) bun tools/check-web-coverage.ts

web-coverage-check-py: ## Compare-only Python original for web-coverage check
	$(TOOL_ENV) uv run python scripts/check_web_coverage.py

web-build: web-install ## Production build of the web app
	cd $(WEB_DIR) && PUBLIC_IROHA_VERSION=$(VERSION) PUBLIC_IROHA_TIMEZONE=$(PUBLIC_IROHA_TIMEZONE) $(TOOL_ENV) bun run build

web-bundle-report: web-build ## Report total emitted JavaScript and CSS raw/gzip sizes
	$(TOOL_ENV) bun tools/web-bundle-report.ts $(WEB_DIR)/build

web-bundle-report-py: web-build ## Compare-only Python original for web-bundle-report
	$(TOOL_ENV) uv run python scripts/web_bundle_report.py $(WEB_DIR)/build

web-dev: ## Run the web dev server, bound to all interfaces (Tailscale/LAN)
	cd $(WEB_DIR) && PUBLIC_IROHA_VERSION=$(VERSION) PUBLIC_IROHA_TIMEZONE=$(PUBLIC_IROHA_TIMEZONE) $(TOOL_ENV) bun run dev --host 0.0.0.0

# Browser checks from the playwright-verify skill: `make e2e`, `make e2e-probe
# ROUTE=/path`, `make e2e-install`. Specs fake API calls with synthetic data.
E2E_DIR := $(WEB_DIR)
include e2e.mk
e2e e2e-probe e2e-pilot-audit: web-install

.PHONY: e2e-pilot-audit
e2e-pilot-audit: ## Record the bounded Grapher pilot baseline (report-only; no production APIs)
	cd $(WEB_DIR) && PLAYWRIGHT_JSON_OUTPUT_FILE="$(or $(OUT),$(CURDIR)/dist/grapher-pilot-audit.json)" $(TOOL_ENV) bun run playwright test --project=pilot-audit --workers=1 --retries=0 --reporter=list,json $(ARGS)

web-visual-install: ## One-time: install Playwright's Chromium build for visual checks
	cd $(WEB_DIR) && $(TOOL_ENV) bun run playwright install chromium

web-visual-check: ## Screenshot a themed route with Playwright (THEME=field-journal, ROUTE=overview, BASE=..., CANVAS_SELECTOR=...)
	cd $(WEB_DIR) && BASE="$(or $(BASE),http://127.0.0.1:5173)" THEME="$(or $(THEME),field-journal)" ROUTES="$(or $(ROUTE),overview)" OUT="$(or $(OUT),.visual-check)" CANVAS_SELECTOR="$(CANVAS_SELECTOR)" $(TOOL_ENV) bun run scripts/visual-check.mjs

web-mobile-check: ## Audit every private route at compact mobile widths (BASE=..., API_BASE=..., VIEWPORTS=...)
	@command -v agent-browser >/dev/null || (echo "agent-browser is required; install it before running this target" >&2; exit 1)
	BASE="$(or $(BASE),http://127.0.0.1:4173)" API_BASE="$(or $(API_BASE),$(or $(BASE),http://127.0.0.1:4173))" THEMES="$(or $(THEMES),$(MOBILE_DEFAULT_THEMES))" MODES="$(or $(MODES),$(MOBILE_DEFAULT_MODES))" MOTION="$(or $(MOTION),$(MOBILE_DEFAULT_MOTION))" VIEWPORTS="$(VIEWPORTS)" OUT="$(or $(OUT),dist/mobile-route-audit.json)" $(TOOL_ENV) uv run python scripts/mobile_route_check.py

## --- Markdown (rumdl) and docs/config formatting (prettier) ---
fmt-docs fmt-docs-check: frontend-install
fmt-docs: ## Format all Markdown with rumdl; format docs/config YAML and JSON with Prettier
	$(TOOL_ENV) rumdl fmt $(MARKDOWN_FILES)
	$(TOOL_ENV) $(PRETTIER) --write $(DOC_CONFIG_FILES)

fmt-docs-check: ## Check all Markdown with rumdl and docs/config YAML and JSON with Prettier
	$(TOOL_ENV) rumdl check $(MARKDOWN_FILES)
	$(TOOL_ENV) $(PRETTIER) --check $(DOC_CONFIG_FILES)

## --- Aggregate gates ---
.PHONY: local-check
local-check: ## Reuse unchanged local module checks (ARGS='--force' for a fresh run)
	$(TOOL_ENV) uv run python scripts/local_checks.py $(ARGS)

check: quality-floor-check fmt-check vet lint test contract-check scripts-test tools-test theme-boundary-check responsive-check motion-tokens-check web-fmt-check web-check web-test ## Pre-commit gate: quality floor + fmt-check + vet + lint + test + contract route check + script/tool tests + theme/responsive/motion boundaries + web checks
validate: check build web-bundle-report ## Pre-PR gate: check + full server, and web builds

release-candidate: ## Isolated DB integration + seeded production runtime/browser gate
	$(TOOL_ENV) uv run python scripts/release_candidate.py

## --- Dev stack (Podman Compose via uv scripts) ---
dev-up: ## Start the complete local stack and apply migrations
	$(TOOL_ENV) uv run python scripts/dev_stack.py start

dev-watch: ## Rebuild changed Podman Compose application services
	$(TOOL_ENV) uv run python scripts/dev_watch.py

db-up: ## Start only Postgres/PostGIS and Valkey, then apply migrations
	$(TOOL_ENV) uv run python scripts/dev_stack.py deps

db-down: ## Stop the local dev database
	$(TOOL_ENV) uv run python scripts/dev_stack.py stop

db-status: ## Show local dev database stack status
	$(TOOL_ENV) uv run python scripts/dev_stack.py status

db-logs: ## Show local dev database logs
	$(TOOL_ENV) uv run python scripts/dev_stack.py logs

db-reset: ## Reset the local dev database stack and apply migrations
	$(TOOL_ENV) uv run python scripts/dev_stack.py reset

smoke-real-import: ## Upload/import a real local file through the HTTP API (FILE=...)
	@test -n "$(FILE)" || (echo "FILE is required, e.g. make smoke-real-import FILE=.iroha-data/imports/export.zip" >&2; exit 2)
	$(TOOL_ENV) uv run python scripts/real_import_smoke.py "$(FILE)" --api-base "$(or $(API_BASE),http://127.0.0.1:8080)"

smoke-local: ## Run real import smoke against the Podman Compose server and worker
	@test -n "$(FILE)" || (echo "FILE is required, e.g. make smoke-local FILE=.iroha-data/imports/export.zip" >&2; exit 2)
	$(TOOL_ENV) uv run python scripts/real_import_smoke.py "$(FILE)" --assert --allow-owner-setup --api-base "$(or $(API_BASE),http://127.0.0.1:8080)"

soak-local: ## Run non-mutating HTTP soak checks against the Podman Compose stack
	$(TOOL_ENV) uv run python scripts/local_stack_soak.py --allow-owner-setup $(SOAK_ARGS)

smoke-k3s-cache: ## Verify the live k3s Valkey cache (API_BASE=..., MONTH=...)
	@test "$$(kubectl -n harus-core get configmap iroha-config -o jsonpath='{.data.IROHA_CACHE_BACKEND}')" = "valkey" || (echo "harus-core/iroha-config must select valkey" >&2; exit 1)
	$(TOOL_ENV) uv run python scripts/k3s_cache_smoke.py --api-base "$(or $(API_BASE),https://iroha.h.azusachino.com)" --month "$(or $(MONTH),2099-01)"

## --- k3s local images (build with Podman, import straight into containerd; no registry) ---
# Runtime stages build FROM the workstation's local-only shared base
# (azusachino.com/media-base). Build it first -- `make media-base-build` in the
# harus-workstation repository -- and never pass --pull to these targets: the
# base tag is not on any registry. See ops/k8s/README.md.
image-server: ## Build iroha-server and import it into the local k3s containerd store (TAG=$(TAG))
	$(TOOL_ENV) uv run python scripts/dev_stack.py build --build-arg SOURCE_REVISION=$(SOURCE_REVISION) --target server -t $(IMAGE_NS)/iroha-server:$(TAG) -f ops/images/Containerfile.server .
	$(TOOL_ENV) uv run python scripts/dev_stack.py save $(IMAGE_NS)/iroha-server:$(TAG) | sudo k3s ctr images import --all-platforms --digests --skip-digest-for-named -

image-job: ## Build iroha-job and import it into the local k3s containerd store (TAG=$(TAG))
	$(TOOL_ENV) uv run python scripts/dev_stack.py build --build-arg SOURCE_REVISION=$(SOURCE_REVISION) --target job -t $(IMAGE_NS)/iroha-job:$(TAG) -f ops/images/Containerfile.server .
	$(TOOL_ENV) uv run python scripts/dev_stack.py save $(IMAGE_NS)/iroha-job:$(TAG) | sudo k3s ctr images import --all-platforms --digests --skip-digest-for-named -

image-db-migrate: ## Build iroha-db-migrate and import it into the local k3s containerd store (TAG=$(TAG))
	$(TOOL_ENV) uv run python scripts/dev_stack.py build --build-arg SOURCE_REVISION=$(SOURCE_REVISION) --target db-migrate -t $(IMAGE_NS)/iroha-db-migrate:$(TAG) -f ops/images/Containerfile.server .
	$(TOOL_ENV) uv run python scripts/dev_stack.py save $(IMAGE_NS)/iroha-db-migrate:$(TAG) | sudo k3s ctr images import --all-platforms --digests --skip-digest-for-named -

image-web: ## Build iroha-web and import it into the local k3s containerd store (TAG=$(TAG))
	$(TOOL_ENV) uv run python scripts/dev_stack.py build --build-arg SOURCE_REVISION=$(SOURCE_REVISION) -t $(IMAGE_NS)/iroha-web:$(TAG) -f ops/images/Containerfile.web --build-arg PUBLIC_IROHA_API_BASE= --build-arg PUBLIC_IROHA_VERSION=$(VERSION) --build-arg PUBLIC_IROHA_TIMEZONE=$(PUBLIC_IROHA_TIMEZONE) .
	$(TOOL_ENV) uv run python scripts/dev_stack.py save $(IMAGE_NS)/iroha-web:$(TAG) | sudo k3s ctr images import --all-platforms --digests --skip-digest-for-named -

images: image-server image-job image-db-migrate image-web ## Build and import all iroha images into the local k3s containerd store

.PHONY: release-source-check images-local
release-source-check: ## Verify annotated-tag/source and optional local OCI identity (TAG=... ARGS=...)
	$(TOOL_ENV) uv run python scripts/release_source_check.py --tag "$(TAG)" $(ARGS)

images-local: ## Build affected runtime consumers locally, without importing or publishing (TAG=...)
	$(TOOL_ENV) uv run python scripts/dev_stack.py build --build-arg SOURCE_REVISION=$(SOURCE_REVISION) --target server -t $(IMAGE_NS)/iroha-server:$(TAG) -f ops/images/Containerfile.server .
	$(TOOL_ENV) uv run python scripts/dev_stack.py build --build-arg SOURCE_REVISION=$(SOURCE_REVISION) -t $(IMAGE_NS)/iroha-web:$(TAG) -f ops/images/Containerfile.web --build-arg PUBLIC_IROHA_API_BASE= --build-arg PUBLIC_IROHA_VERSION=$(VERSION) --build-arg PUBLIC_IROHA_TIMEZONE=$(PUBLIC_IROHA_TIMEZONE) .
