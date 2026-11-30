# ADR-0013: Tooling language split

- Status: Accepted (owner decided on 2026-11-27; advisor review by claude opus confirmed the order and the parity rule)
- Date: 2026-11-27
- Scope: Non-shipping repository tooling under `scripts/` and `tools/`, `Makefile` gate runners, and container runtime dispatch

## Context

Iroha ships Go (`iroha-server`, `iroha-job`) and TypeScript (`iroha-web`, `iroha-shared`). Nothing else ships, yet `scripts/` holds 47 Python files run through `uv` with their own `unittest` suite and coverage floor.

Measured on 2026-11-27, this creates two recurring costs:

1. Six web-tree checks read TypeScript and Svelte files using only Python stdlib (`pathlib`, `re`, `subprocess`, `json`) and cross three toolchain boundaries (`mise` -> `uv` -> Python) inside every `make` gate.
2. `scripts/dev_stack.py`, `scripts/release_candidate.py`, `scripts/release_source_check.py`, and about twenty `Makefile` targets hardcode `podman` and `podman-compose`, blocking `db-*`, `dev-*`, `test-integration`, and image targets on macOS machines running `colima` + `nerdctl`.

## Decision

Every piece of iroha's non-shipping tooling is written in **Bun TypeScript** under `tools/` when it checks the TypeScript/Svelte tree, and remains in **Python** under `scripts/` only where a library or binary integration earns it.

- **Shipping boundary**: the product is Go (server, job) and TypeScript (web); nothing else ships.
- **Web-tree checks (`tools/*.ts`)**: any check that reads the TypeScript/Svelte tree is written in Bun TypeScript under `tools/` and tested with `bun test`, enforcing web rules in the web language with no third toolchain in the gate. `vite` is the web app's bundler and is not part of this tooling path.
- **Operational glue (`scripts/*.py`)**: Python stays where a library earns it — `psycopg` for Postgres, `requests` for HTTP, and real-binary orchestration for `podman`/`colima`, k3s, and import smoke runs.
- **Migration parity and cutover**: a checker migrates only with its failure cases ported and both versions proven to fail on the same planted violation; each migration names a cutover date after which the Python original is deleted.
- **Container runtime dispatch**: the container runtime is resolved once and used through per-operation builders, because `podman exec -T` and `nerdctl exec -i` differ. `colima` users must start their VM with `colima start --runtime containerd`.

## Alternatives considered

### Rewrite everything in Bun

Rejected. Operational scripts rely on mature Python libraries (`psycopg`, `requests`) and existing cluster/import harnesses; rewriting all 47 files buys no toolchain simplification where a library already earns its keep.

### Keep everything in Python and fix only the container path

Rejected. Leaving TypeScript/Svelte tree checks in Python keeps three toolchain hops (`mise` -> `uv` -> Python) in web gates and forces contributors and agents to maintain web rules outside the web language.

## Consequences

- Two test runners (`bun test` and Python `unittest`) coexist until the last migrated checker passes its cutover date.
- The Python coverage floor must be re-based as migrated files and throwaway explorers are removed from `scripts/`.
- `scripts/local_checks.py` stays in place because `make local-check` depends on it.

## Scope: what CI does not do

The local gate (`make check`, `make validate`) is the acceptance check. PR CI runs only the fast checks (`make check` and `make fmt-docs-check`) on `ubuntu-latest` without booting a database, building container images, or running the full stack. DB-backed integration tests (`make test-integration-ci` with PostGIS) run only on demand via `workflow_dispatch`. Browser checks (`make e2e`, `make web-visual-check`, `make web-mobile-check`) stay local.

## References

- [Issue #238](https://github.com/azusachino/iroha/issues/238)
- [ADR 0009](0009-native-frontend-workspace.md)
