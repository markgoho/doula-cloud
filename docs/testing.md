# Testing infrastructure

Testing is split by branch. Read the part for the tree you are changing; each section named below lives only in that part.

- **[Walk a screen locally](testing/walk-a-screen-locally.md)**: the Podman socket, the inline `DOCKER_HOST` form, one `app/` spec, `TZ=UTC`, the dev origin under a port offset, a seeded Staff member, Client and Engagement, signing in and landing on a Staff screen with a browser tool, and looking at it at 320px.
- **[The standing test Practice on the deployed stack](testing/test-practice.md)**: the made-up Practice and its three Staff addresses, where the password and the Owner's authenticator secret are kept in Secret Manager, how to sign in, and the leftover walk accounts.
- **[The pre-commit hook and the CI gates](testing/gates.md)**: "Pre-commit hook", "Formatting: which trees are gated, and by what", "Typecheck: which trees are gated, and by what", "`docs/`: the specs that read it run in their own CI job", "The memory the `app/` unit suite costs, and why its browser pool is capped" (with "Two runs at once" and "When a run is killed for memory"), "Coverage: 100% line coverage, with justified exceptions", and "Reading a failed CI run".
- **[`api/` (Go)](testing/api.md)**: "lint with golangci-lint, matching CI exactly", "Toolchain versions: local must match CI exactly", "real Postgres for tests, container-engine-agnostic" (with "A due-time fixture must not compare two clocks"), "Reaping orphaned testcontainers", and "migrations via goose" (with "Naming a migration"). Ryuk, testcontainers' own reaper, stays disabled locally because it is unreliable under rootless Podman; in its place every container a Go test starts carries the pid of its test process, and the `SessionStart` hook `.claude/hooks/testdb-reap.ts` removes one whose process is gone. "Reaping orphaned testcontainers" has the rule.
- **[The `app/` unit suite](testing/app-unit.md)**: "Smoothness: gated on causes, not on frame rate" and "Layout: the continuum check, and what a fixture owes it".
- **[The `app/` e2e suite](testing/e2e.md)**: "What the e2e suite costs, and why its workers are capped", "Accessibility: axe on every archetype, and a keyboard walk beside it", "e2e stack" (with "Confirming a flake fixed"), "Reaping orphaned e2e stacks", "Stripe: fakes in CI, the Sandbox by hand", and "Logging in as Staff locally".

## Naming a migration

A new migration is `api/db/migrations/<version>_<name>.sql`, where `<version>` is the UTC time now, 14 digits, from this command:

```sh
date -u +%Y%m%d%H%M%S
```

Never take the number after the highest one. A migration that drops or renames something waits until no running revision uses it: [`testing/api.md`](testing/api.md), "What the running revision still uses". The full naming rule, and what it gives up, is in [`testing/api.md`](testing/api.md), "Naming a migration".

## The test database lives in memory

Every Postgres container a Go test starts (`testdb.InMemory()` in `api/internal/testdb`) keeps its data directory on tmpfs and runs with `fsync=off`, `synchronous_commit=off` and `full_page_writes=off`. Test data never has to survive a crash, and on a machine where several sessions run gates at once, disk I/O is the bottleneck while RAM sits free. The e2e stack's Postgres (`app/compose.e2e.yaml`) keeps its data on a named volume, because a simulation run resumes from it after `down` ([#779](https://github.com/markgoho/doula-cloud/issues/779)). So it turns off only `synchronous_commit`, which at worst loses the last few writes. `fsync` and `full_page_writes` stay on, since an OS or WSL crash with either off can corrupt an on-disk cluster. Nothing here touches production or Cloud SQL.

Measured on 2026-12-12 on the WSL2 machine, `go -C api test -count=1 ./...`, nothing else of ours running: with the containers in memory the module passed in 202 s with `/proc/pressure/io` `full` stalled 4 s in all; with them on disk it took 669 s, `full avg60` averaged 52 and peaked at 64, and the run failed: `TestRoutes_*` and `TestSignupAddressAdd_*` failed with the container-start wait timing out at about 73 s. A second in-memory run that began while the disk run's I/O was still draining took 260 s.

## Measuring duplication

`bun run dupes` runs jscpd (pinned in the root `package.json`) with `.jscpd.json` and prints one table: production and test rows, and for each format the clones and duplicated lines, plus totals. It also writes the same numbers to `.jscpd-report/dupes.json` (git-ignored), by kind and format. Measure with this command and no other, so every number comes from the same scope (#2743).

The scope is `app/src` and `api/`, in `typescript`, `svelte`, `css` and `go`, at 50 tokens minimum. It leaves out `api/internal/pdffont/fonts/` (third-party license texts), `api/db/migrations/` (applied migrations are never edited, so their clones cannot be removed) and `app/src/lib/components/atoms/Icon/generated/` (written by `bun run sync-icons`) and `app/src/lib/bff.generated.ts` (written by `tsgen`, which inlines an embedded Go struct into each type that embeds it, so the clones are the Go types' own). The Svelte column counts markup only; the script block of a `.svelte` file counts under `typescript`, and its `<style>` under `css`.

A clone counts as test when either side is a test file: `*_test.go`, `*.spec.ts`, `*.test.ts`, a file under an `e2e/`, `testdata/`, `testing/`, `fixtures/`, `harness/` or `vitest-examples/` directory, a fixture or test helper (`*.fixture.ts`, `*Fixture.ts`, `*.testing.ts`, `test[A-Z]*` and `Test[A-Z]*` files, `vitest.*.setup.ts`), a Go fake (`fake.go`, `*_fake.go`), or a file in the Go test-helper packages `testdb`, `authntest`, `apierrtest`, `reqtest` and `fixture`. Every other clone is production. The rules are `isTestFile` in `scripts/dupes.ts`.

### The new-code check

`bun run dupes:check` (the "Check for new duplicated code" step of CI's `format` job, pull requests only) fails a PR when its new or changed code duplicates code that is already there. There is no baseline: the clones already in the tree are not a PR's to fix, only the ones it touches (#2743).

It finds the lines the change adds or changes with `git diff --unified=0` against the merge base with `origin/trunk`, runs the same scan as `bun run dupes` (the same `.jscpd.json` scope), and fails on every clone where either fragment's line range overlaps a changed line, in production and test code alike. Each failure prints both locations and line ranges. A change that touches no scanned file skips the scan and passes. A trunk push has no PR diff, so the step does not run there. Locally, commit or stage your work first (an untracked file is not in the diff), and pass another base as the argument if `origin/trunk` is not the one: `bun run dupes:check origin/some-branch`.

To fix a failure, extract the shared piece so the second copy is a call: `fixture.Scene` for Go test setup, `reqtest.Expect` for request assertions, `pagecursor` for cursor pages, `app/src/testing/routePage.ts` for a route spec's harness, `app/src/testing/apiMock.ts` and `firebaseMock.ts` for the module a spec replaces (`vi.mock('#lib/api.js', () => import('#testing/apiMock.js'))`: the call stays in each file because `vi.mock` is hoisted, the factory is shared), or a new helper beside them. `.jscpd.json` ignores import statements and those one-line `vi.mock(..., () => import('#testing/...'))` installs, because neither can be factored out; it also ignores the opening line of a `staffauth.HandlerOf` or `clientauth.HandlerOf` handler and the signature of the two `HandlerOf` definitions, which every route-bound handler shares by design (ADR-0081). When the two blocks must stay apart, wrap one in jscpd's own markers with the reason on the start line:

```go
// jscpd:ignore-start -- Staff and Client reply differently on purpose
...
// jscpd:ignore-end
```

In Svelte markup write `<!-- jscpd:ignore-start -- reason -->`, in CSS `/* jscpd:ignore-start -- reason */`, and in TypeScript or a Svelte script `//` as in Go. jscpd drops every token from the start line through the end line, so the fragment no longer matches anything. A start with no reason after `--`, or with no end marker after it, fails the check wherever it is in the scanned tree, changed line or not, so a marker cannot be left bare. The reason follows the same rule as `spelling:ignore`: it says why, not that. The rules are `markerProblems`, `parseDiff` and `newClones` in `scripts/dupes-check.ts`.

## What CI heals by itself, and what it does not (#2819)

A run that goes red because GitHub Releases, a registry or a runner had a bad minute is not a failure of the code. It heals without a person. A failure of the code reaches a person and nothing else does.

**Prevented.** Every workflow gets Bun from `.github/actions/setup-bun`, which installs the version in `.bun-version` from a cache keyed on that version. A cache miss downloads with five attempts and a backoff of 150 seconds in all (`scripts/install-bun.sh`); `oven-sh/setup-bun` gave up after about 35 seconds. Every `terraform init` in `terraform-plan.yml` goes through `scripts/retry.sh`, three attempts. Bump Bun by editing `.bun-version`. Earlier per-step retries (#2681): Cloud Run deploys, Firebase, the Postgres pull.

**Healed.** `.github/workflows/ci-heal.yml` runs when `CI`, the site deploy, `Hosting edge check` or `Terraform Plan` completes with `failure`, on trunk or on a pull request. `scripts/ci-transient.ts` reads each failed job. The run is transient only when every failed job failed in a setup or download step (a step name on its allowlist) and the log lines before the `##[error]` hold a signature: an HTTP 5xx from a host, `ETIMEDOUT`, `ECONNRESET`, `RemoteDisconnected`, a TLS or I/O timeout. A failed `Set up job` is transient with no signature. A job that only reports on the jobs it needs (`api`, for `api-lint` and `api-test`) is left out of that verdict. Then the failed jobs run once more (`gh run rerun --failed`), on the first attempt only.

**Not healed.** A test, lint, format, build or coverage step, whatever its log says: it is not on the allowlist. A run on its second attempt. A run with one real failure among transient ones. A setup step whose log has no signature. Those go to a person: a flaky test is fixed (#2682), not hidden.

**The alarm.** `scripts/trunk-red.ts` runs the same classifier and opens no issue for a first-attempt run that is being rerun. The rerun's own completion is what it acts on: red on attempt 2 opens the alarm, green closes an open one of the same commit. If the classifier cannot read the logs, the alarm opens. A run in which a job ran out of time concludes as canceled and is never rerun; the alarm opens for it too (`scripts/ci-canceled.ts`, [#3900](https://github.com/markgoho/doula-cloud/issues/3900)). If the rerun itself is refused (a token problem, an API 5xx) on a trunk run, `ci-heal.ts` runs `trunk-red.ts` with `TRUNK_RED_FORCE=1` and the alarm opens for the original run (#2822); a pull request run has no alarm.

**Replay.** `workflow_run` runs from trunk only, so a pull request cannot prove it. `gh workflow run ci-heal.yml -f run_id=<id>` reads that run's first attempt and prints the verdict and the rerun it would make, without making it.
