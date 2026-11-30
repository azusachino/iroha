# macOS Local Verification Plan

Status: Proposed
Date: 2026-11-30

## Two Hosts, One Contract

`harus-mini` (Linux) remains the full-stack development and release host. macOS (Apple Silicon) is a first-class host for the web loop and a supported host for any check that does not require a local database or Linux k3s runtime.

What is **not** verified on macOS and **must** pass on `harus-mini` before a release:

- Full local container stack smoke (`make smoke-local`, `make dev-up`)
- Release candidate isolated DB and seeded runtime gate (`make release-candidate`)
- Local OCI image builds and k3s containerd imports (`make images`, `make image-*`)

## Capability Matrix

| Check | Linux (`harus-mini`) | macOS Today | macOS After Plan | Command |
| --- | --- | --- | --- | --- |
| Web format | Yes | Yes | Yes | `make web-fmt-check` |
| Web types | Yes | Yes | Yes | `make web-check` |
| Web unit | Yes | Yes | Yes | `make web-test` |
| Browser e2e | Yes | Yes | Yes | `make e2e` |
| Go unit | Yes | Yes | Yes | `make test` |
| Contract check | Yes | Yes | Yes | `make contract-check` |
| DB integration | Yes | No | Yes (remote DB) | `make test-integration` |
| Import smoke | Yes | No | Remote/emulated only | `make smoke-real-import FILE=...` |
| Images / k3s | Yes | No | No (`harus-mini` only) | `make images` |

`make e2e` starts its own Vite server on `127.0.0.1:5183` and stubs `/api` via `page.route`, so the four web targets require neither a container runtime nor Postgres.

## Database Options on macOS

`ops/local-dev/compose.yaml` pins `docker.io/postgis/postgis:18-3.6-alpine`, whose registry index provides `amd64` only (no `arm64` child; `18-3.6` and `17-3.6-alpine` are identical). Additionally, `Makefile` overwrites `DATABASE_URL` in `test-integration` and `media-bridge-build` and invokes `scripts/dev_stack.py test-db`.

1. **Remote database on `harus-mini`**
   - *How*: Point `DATABASE_URL` at a dedicated `iroha_test` database on `harus-mini` over LAN/Tailscale. `Makefile` must honour an outer `DATABASE_URL` and skip `scripts/dev_stack.py test-db` when one is set, while keeping the `iroha_test*` guard in `apps/iroha-runtime/testdb` untouched.
   - *Cost*: Requires network reachability to `harus-mini` and a small `Makefile` + test change.
   - *Failure mode*: Offline work cannot run DB tests; concurrent runs against the same `iroha_test` database collide.
2. **Emulated x86_64 profile (`colima start --arch x86_64`)**
   - *How*: Run the unchanged upstream `postgis/postgis:18-3.6-alpine` image under QEMU emulation. Must use containerd with `--kubernetes=false` (`containerd+k3s` breaks `colima nerdctl` with `error retrieving current runtime: empty value`).
   - *Cost*: Slow startup and query execution, high memory overhead.
   - *Failure mode*: Emulation overhead can mask timing-sensitive or concurrency bugs.
3. **arm64 compose image (`imresamu/postgis:18-3.6`)**
   - *How*: Swap or override the compose image to `imresamu/postgis:18-3.6`, which publishes both `amd64` and `arm64` manifests.
   - *Cost*: Smallest config change, but relies on a third-party community image rather than upstream `postgis/postgis`. Requires an explicit owner decision.
   - *Failure mode*: Image drift from upstream `18-3.6-alpine` (OS base, PostGIS extensions, or patch level).

## Recommendation

- **Default macOS verification level**: the **web loop** (`make web-fmt-check`, `make web-check`, `make web-test`, `make e2e`) plus DB-free Go checks (`make test`, `make contract-check`).
- **Database path**: **Remote database on `harus-mini`**. It tests against the exact PostGIS build and schema the cluster runs and eliminates the `arm64` image problem instead of working around it.
- **Offline fallback**: Emulated `colima start --arch x86_64` with `--kubernetes=false`.
- **Last resort**: `imresamu/postgis:18-3.6`, only with explicit owner approval.

## Verification Slices

### 1. Web Loop (Available Today)

- **Scope**: `apps/iroha-web`, `apps/iroha-public-site`, `packages/iroha-shared`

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

### 3. Remote DB Integration (Next Slice)

- **Scope**: Update `Makefile` (`test-integration` and `media-bridge-build`) to honour an outer `DATABASE_URL` and skip `scripts/dev_stack.py test-db` when `DATABASE_URL` is set, keeping the `iroha_test*` safety guard intact, with a regression test covering `DATABASE_URL` passthrough.

- **Done when**:

  ```bash
  DATABASE_URL=postgres://iroha:iroha_dev@<harus-mini>:5432/iroha_test?sslmode=disable make test-integration
  ```

  exits `0` on macOS with no `colima` running.

## Risks

- **Third-party image drift**: Using `imresamu/postgis:18-3.6` could diverge from `postgis/postgis:18-3.6-alpine` in k3s.
- **Emulation masking bugs**: `colima --arch x86_64` slows execution and can hide race conditions.
- **Careless truncation of a remote DB**: `make test-integration` truncates tables and deletes the owner; the `iroha_test*` guard in `apps/iroha-runtime/testdb` must never be weakened.
- **Colima + Kubernetes runtime mismatch**: Starting colima with Kubernetes enabled causes mise `kubectl` shim conflicts and breaks `colima nerdctl` (`containerd+k3s` yields `error retrieving current runtime: empty value`). Always pass `--kubernetes=false`.
- **Release substitution**: No macOS test run substitutes for `harus-mini` verification (`make release-candidate`, `make images`) before a release.
