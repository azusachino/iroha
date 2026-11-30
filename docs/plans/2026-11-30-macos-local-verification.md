# macOS Local Verification Plan

Status: Proposed
Date: 2026-11-30

## Two Hosts, One Contract

`harus-mini` (Linux) remains the full-stack development and release host. macOS (Apple Silicon) is a first-class host for the web loop and a supported host for any check that does not require a local database or Linux k3s runtime. **PR CI is the database gate.**

What is **not** verified on macOS and **must** pass on `harus-mini` before a release:

- Full local container stack smoke (`make smoke-local`, `make dev-up`)
- Release candidate isolated DB and seeded runtime gate (`make release-candidate`)
- Local OCI image builds and k3s containerd imports (`make images`, `make image-*`)

What is **not** verified by CI:

- Browser e2e (`make e2e` / Playwright) does not run in CI. A web regression that only a browser can see is caught locally on macOS or `harus-mini`, never by CI.

## Capability Matrix

| Check | Linux (`harus-mini`) | macOS Today | macOS After Plan | Command |
| --- | --- | --- | --- | --- |
| Web format | Yes | Yes | Yes | `make web-fmt-check` |
| Web types | Yes | Yes | Yes | `make web-check` |
| Web unit | Yes | Yes | Yes | `make web-test` |
| Browser e2e | Yes | Yes | Yes | `make e2e` |
| Go unit | Yes | Yes | Yes | `make test` |
| Contract check | Yes | Yes | Yes | `make contract-check` |
| DB integration | Yes | No | via PR CI (PostGIS service on ubuntu-latest) | `make test-integration-ci` (in CI workflow) |
| Import smoke | Yes | No | Interactive dev only | `make smoke-real-import FILE=...` |
| Images / k3s | Yes | No | No (`harus-mini` only) | `make images` |

`make e2e` starts its own Vite server on `127.0.0.1:5183` and stubs `/api` via `page.route`, so the four web targets require neither a container runtime nor Postgres.

## Interactive Development Database Options on macOS

Verification on macOS does not need a database. A local or remote database on macOS exists **only for interactive development** (`make run`, `make smoke-real-import`).

`ops/local-dev/compose.yaml` pins `docker.io/postgis/postgis:18-3.6-alpine`, whose registry index provides `amd64` only (no `arm64` child; `18-3.6` and `17-3.6-alpine` are identical). Interactive-development fallbacks on macOS:

1. **Emulated x86_64 profile (`colima start --arch x86_64`)**
   - *How*: Run `postgis/postgis:18-3.6-alpine` under QEMU emulation for interactive development, not verification. Must use containerd with `--kubernetes=false` (`containerd+k3s` breaks `colima nerdctl` with `error retrieving current runtime: empty value`).
   - *Cost*: Slow startup and query execution, high memory overhead.
   - *Failure mode*: Emulation overhead can mask timing-sensitive or concurrency bugs.
2. **arm64 compose image (`imresamu/postgis:18-3.6`)**
   - *How*: Override the compose image locally for interactive development with `imresamu/postgis:18-3.6`, which publishes both `amd64` and `arm64` manifests. Requires an explicit owner decision.
   - *Cost*: Smallest config change, but relies on a third-party community image rather than upstream `postgis/postgis`.
   - *Failure mode*: Image drift from upstream `18-3.6-alpine` (OS base, PostGIS extensions, or patch level).
3. **Remote database on `harus-mini`**
   - *How*: Connect interactively to a `harus-mini` instance over LAN/Tailscale for manual `make run` or `make smoke-real-import` sessions. Not a verification path.

## Recommendation

- **Default macOS verification level**: the **web loop** (`make web-fmt-check`, `make web-check`, `make web-test`, `make e2e`) plus DB-free Go checks (`make test`, `make contract-check`).
- **Database gate**: **PR CI is the database gate.** `.github/workflows/ci.yml` triggers on `pull_request` to `main`/`develop` (with `concurrency` `cancel-in-progress` and `dorny/paths-filter` skipping heavy work on non-code PRs), runs on `ubuntu-latest` (`amd64`) with a `postgis/postgis:17-3.5` service container, and executes `make quality-floor-check`, `make fmt-docs-check`, `make validate`, `make test-integration-ci`, and `make check`.
- **No Playwright in CI**: browser checks stay local; CI remains a lean backstop.
- **Interactive development only**: use `colima start --arch x86_64` (`--kubernetes=false`) or `imresamu/postgis:18-3.6` (with owner approval) only when running `make run` or `make smoke-real-import` interactively.

## Verification Slices

### 1. Local Web Loop on macOS (No Container Running)

- **Scope**: `apps/iroha-web`, `packages/iroha-shared`

- **Done when**:

  ```bash
  make web-fmt-check && make web-check && make web-test && make e2e
  ```

  exits `0` on macOS with no container runtime running.

### 2. DB-Free Go Loop (Available Today)

- **Scope**: Go workspace unit tests and HTTP route/OpenAPI contracts

- **Done when**:

  ```bash
  make test && make contract-check
  ```

  exits `0` on macOS with no container runtime running.

### 3. PR CI as the Database Gate

- **Scope**: Make the PR CI job (`.github/workflows/ci.yml`, `validate` and `make check`) the named acceptance gate for DB-backed changes, replacing local or remote `make test-integration` on macOS.
- **Done when**:
  - A PR touching DB/Go code runs `make test-integration-ci` against the `postgis/postgis:17-3.5` service container on `ubuntu-latest` and passes `make check`.
  - Evidence of the passing PostGIS service run is recorded as a link in a PR comment.

## Risks

- **PostGIS version skew**: CI's service container runs `postgis/postgis:17-3.5` (`.github/workflows/ci.yml`), while `ops/local-dev/compose.yaml` pins `postgis/postgis:18-3.6-alpine`. Two different PostGIS versions across CI and local/k3s can hide version-specific SQL or extension differences. Cheapest fix: make CI's service image match the local pin, or make both cite one version deliberately.
- **CI minutes quota**: **CI is only as good as the minutes available.** `iroha` is a private repository on the free plan, so the DB job is PR-triggered, cancelled on new pushes, and must not grow a Playwright step. Failure mode: a quota-exhausted month means the DB gate silently does not run, so a release still needs `make release-candidate` on `harus-mini`.
- **Browser regressions invisible to CI**: Because `make e2e` does not run in CI, any regression visible only in a real browser must be caught locally before merge.
- **Third-party image drift**: Using `imresamu/postgis:18-3.6` for interactive dev could diverge from `postgis/postgis:18-3.6-alpine` in k3s.
- **Emulation masking bugs**: `colima --arch x86_64` slows execution and can hide race conditions during interactive dev.
- **Colima + Kubernetes runtime mismatch**: Starting colima with Kubernetes enabled causes mise `kubectl` shim conflicts and breaks `colima nerdctl` (`containerd+k3s` yields `error retrieving current runtime: empty value`). Always pass `--kubernetes=false`.
- **Release substitution**: Neither macOS checks nor PR CI substitute for `harus-mini` verification (`make release-candidate`, `make images`) before a release.
