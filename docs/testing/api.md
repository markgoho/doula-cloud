# Testing: `api/` (Go)

## `api/`: lint with golangci-lint, matching CI exactly

CI runs `golangci-lint` (config: `api/.golangci.yml`) as its own gating step, separate from `go vet`/`go build` -- a change can compile and pass `go test` while still failing CI on `golangci-lint` alone (goconst, noctx, unparam, wrapcheck, and the rest of the curated set in that config). `go vet` is not a substitute for it. The local binary must also be the version CI pins; see "Toolchain versions: local must match CI exactly" below. Before considering `api/` work done, run the same command CI runs:

```sh
cd api
GOLANGCI_LINT_CACHE="$(git rev-parse --show-toplevel)/api/.golangci-cache" golangci-lint run
```

**Always set `GOLANGCI_LINT_CACHE` to a path under `--show-toplevel`, never bare `golangci-lint run`.** Without it, golangci-lint's results cache defaults to one location shared by every worktree on the machine (`~/.cache/golangci-lint` / `~/Library/Caches/golangci-lint`), keyed in a way that does not account for a worktree's path being reused or removed -- a session linting after another worktree was pruned can see findings that point at files that no longer exist on disk, or, worse, a stale "clean" entry that masks a real issue in the current worktree's own changed file (#587). `--show-toplevel` resolves to the current worktree's own root, so the cache lives and dies with that worktree and never leaks into another one; `.golangci-cache` is gitignored, and `.claude/hooks/gate-golangci-lint-cache.sh` blocks a bare `golangci-lint run` in a Claude Code session. If you ever see findings in files that don't exist in your working tree, that's this problem: run `golangci-lint cache clean` with the same `GOLANGCI_LINT_CACHE` set, then rerun.

Two linters in this set are package-wide, not per-file, so a change to one file can newly flag lines you didn't touch in other files in the same package -- `goconst` (a literal crosses its repetition threshold once new call sites are added elsewhere) and `unparam` (a return value becomes "never used" once it's whole-package, not just per-caller). Don't skip fixing those on the grounds that "that file isn't part of this change" -- if `golangci-lint run` at the repo's current state reports it, CI will too.

## Toolchain versions: local must match CI exactly

A local run is evidence of what CI will do only when both run the same Go and the same golangci-lint. They drifted once without anyone noticing: Homebrew moved this machine to Go 1.27.1 and golangci-lint 2.13.2 while CI ran 1.26.5 and v2.12.2. A local covcheck then reported 279 lines that CI passed, and local lint reported findings that CI did not ([#1409](https://github.com/markgoho/doula-cloud/issues/1409)).

- **Go**: `api/go.mod`'s `go` line is the only place the version is named. CI reads it through setup-go's `go-version-file`. `api/Dockerfile`'s `FROM golang:` tag must be the same exact version, not a floating minor. `api/toolchain_guardrail_test.go` fails when the Go running `go test` is not the version go.mod declares, or when the Dockerfile tag differs. A local Go that is *older* fixes itself, because `GOTOOLCHAIN=auto` downloads the declared one. A *newer* one just runs, and that is the case this test catches. To keep the newer Go, move go.mod and the Dockerfile to it in one commit, and CI follows. To stay on the declared Go, run with `GOTOOLCHAIN=go<version>`.
- **golangci-lint**: the `version:` under `golangci/golangci-lint-action` in `.github/workflows/ci.yml` is the pin. `.claude/hooks/gate-golangci-lint-cache.sh` refuses a `golangci-lint run` from a Claude Code session when `golangci-lint version --short` differs from it. To keep the newer version, change the pin and fix what it reports in the same PR. To stay on the pinned version, install it. If either version cannot be read, the hook lets the run through: no binary on `PATH` fails on its own, and a moved ci.yml step is the repo's problem to fix, not a reason to block every lint.

Moving either one usually means fixing what the new version reports in the same PR. A new Go language version turns on new `modernize` analyzers. `api/.golangci.yml` sets both of golangci-lint's per-linter output caps to 0, so CI and a local run show the whole list, not the first page of it. `golangci-lint run --fix` applies the findings that have an automatic fix.

## `api/`: real Postgres for tests, container-engine-agnostic

`api/internal/testdb` uses testcontainers-go to start **one** real, disposable Postgres container per test *process* (`go test` forks one process per package), applies the goose migrations (`api/db/migrations`) once into a template database, and then hands each call to `testdb.New(t)` a fresh database cloned from that template — a file copy, not a migration replay. It hands back a `*testdb.DB` with three connections: `Admin` (the superuser the migrations ran as, for fixture setup), `App` (a low-privilege `app_runtime`-derived role, the one the running application actually connects as) and `Ops` (an `ops_runtime`-derived role, the one `doula-ops` connects as, ADR-0062). Postgres superusers and table owners always bypass Row-Level Security, so tests that need to observe RLS in effect — not just assume it — must query through `App`, not `Admin`.

`App` is capped at **one** connection, because production holds one pool connection per request and a request that takes a second while holding the first hangs ([#2491](https://github.com/markgoho/doula-cloud/issues/2491)). A test or helper that opens a second transaction or query on `App` while one is still open hangs until the test timeout: read through the open transaction, use `Admin` for assertions made while a request transaction is held, or run the steps in sequence. A test that needs two connections on purpose calls `db.OptOutOfOneConnectionPool("<reason>")`, and the reason goes in that call.

Every package that calls `testdb.New` must define a `TestMain` that hands off to `testdb.Main`, so the shared container is terminated once at process exit rather than leaked or torn down mid-run:

```go
func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}
```

CI runs this against Docker (preinstalled on the runner, no setup needed). Locally, testcontainers-go reads `DOCKER_HOST` from the environment, so pointing that at a Podman socket runs the same tests against Podman instead, with no code change:

```sh
# macOS: podman machine start; the socket path comes from step 1 of
# walk-a-screen-locally.md. Linux: unix:///run/user/$(id -u)/podman/podman.sock.
# Ryuk is unreliable under rootless Podman, hence TESTCONTAINERS_RYUK_DISABLED.
DOCKER_HOST="unix://<socket>" TESTCONTAINERS_RYUK_DISABLED=true go -C api test ./...
```

Why the variables go on the command rather than through `export`, and which socket value to use, is in [`walk-a-screen-locally.md`](walk-a-screen-locally.md), steps 1 and 2.

Ryuk being disabled locally is why `testdb.Main` exists: without an explicit `container.Terminate` at process exit, a full local `go test ./...` would leave one Postgres container running per package that calls `testdb.New`. CI's `api-test` disables Ryuk too and relies on `testdb.Main` the same way.

Every package that calls `testdb.New` must wire up its own `TestMain` -- four didn't (`internal/mfarecoverymail`, `internal/outbox`, `internal/sessionmint`, `internal/sessionnotice`), which meant those packages leaked their container on every run, clean or not, until #889 gave each one the same three-line `TestMain` every other package already had.

### Seeding a Practice, Staff, Client or Engagement: `api/internal/fixture`

A test starts from builders, not from a per-package seeder. Each takes the test and the `*testdb.DB`, returns a record carrying the IDs, and takes options for only the state the test is about (#2743):

```go
p := fixture.Practice(t, db, fixture.Credits(3))
owner := fixture.Staff(t, db, p, fixture.Owner())
doula := fixture.Staff(t, db, p, fixture.StaffName("Hana Kim"), fixture.Contractor())
e := fixture.Engagement(t, db, p, fixture.Status(fixture.StatusActive), fixture.WithDoula(doula))
resp := reqtest.Get(t, url, reqtest.Session(fixture.Session(t, db, owner)))
```

Defaults are an employee Doula, a Client named "Test Client" with a unique address, and an intake birth Engagement for a new Client. `fixture.WithPortalLogin()` gives a Client an accepted Portal Account so `fixture.Session` can sign her in. The builders write through the Admin connection, as the `testdb.Seed*` functions do, and write no activity row; a test that asserts on activity seeds its own. A test that needs an exact identity (a shared Staff and Client uid, an RLS session variable) passes `fixture.StaffUID`. A new option goes in `fixture` when a second package needs it.

### Sending a request in a test

Send through `reqtest`, or `srv.Client()` when a test builds its own request, never `http.DefaultClient`, `http.Get` or `http.Post`. Every `httptest.Server.Close` closes the idle connections of `http.DefaultTransport`, and Go parks a connection as idle just before it hands over a response with no body, so a parallel test closing its own server can fail your request with `http: CloseIdleConnections called` ([#4558](https://github.com/markgoho/doula-cloud/issues/4558)). `forbidigo` refuses the package-level names in tests and in production code. It cannot see an `http.Client{}` with no `Transport`, which sends through the default one: in a test, give it `srv.Client().Transport`.

### Transactions, workers and the clock in a test

`testdb.BeginAs(t, vars...)` opens a transaction on `App` scoped like a request and rolls it back when the test ends. **`App` holds one connection, and `BeginAs` holds it until the transaction commits, rolls back or the test ends.** A second `BeginAs`, or any `db.App` query, while one is open waits for that connection and hangs the test with no error. Three habits keep it safe: commit or roll back before the next `App` use; in a closure or loop that calls `BeginAs` once per pass, `defer func() { _ = tx.Rollback() }()` inside the closure; and read through `db.Admin`, which has its own connections, when a test only needs to look. `testdb.ReadAs` already rolls back for you.

`testdb.BeginAdmin(t)` is the same on the superuser `Admin` connection, outside every RLS policy, for a test of a package's own SQL. Commit it when the write must outlive the test's next statement; whatever is left open rolls back when the test ends. Do not write `db.Admin.BeginTx` with its own rollback in a test.

`db.RunAsWorker(t, w.ProcessPending)` runs one outbox worker pass behind the trusted-worker door and commits. `testdb.RequireSentOnceTo` and `testdb.RequireSentAndTokenCleared` assert what a mail worker pass left behind. `fixture.OwnerCase`, `AdminCase`, `EmployeeDoulaCase`, `ContractorDoulaCase`, `NoRoleCase` and `OwnerAndDoulaCase` are the rows of ADR-0015's role table for a test that ranges over who may do a thing. `fixture.ServeStaff` and `ServeStaffAt` mount a package's routes for a test that seeds its own people and keeps a literal uid. A `fixture.Scene` built with `fixture.At(t)` serves every request at that instant, and `scene.MoveClockTo(t)` moves it for a test that crosses a date; sign in again with `scene.As(who)` once the move outlasts the session.

### No test reaches a real vendor

A test under `api/` sends nothing to a service outside this repository: not Mailgun, Google Cloud Storage, a browser's push service, Stripe, Stedi, OpenRouter, the NPI registry, GitHub, Cloud Tasks or Firebase. It would fail when the vendor is down, need a secret on every machine, and could mail or charge someone. Each vendor sits behind an interface, and a test injects the fake beside it:

| Vendor | Fake |
| --- | --- |
| Mailgun | `mail.FakeSender` |
| Google Cloud Storage | `objectstore.MemoryStore` |
| Web Push | `push.FakePusher` |
| Stripe, Practices' Invoices | `payments.FakeClient` |
| Stripe, Credits | `billing.FakeStripeClient` |
| Stedi | `clearinghouse.Fake` |
| OpenRouter | `question.FakeModel` |
| NPI registry | `npiregistry.Fake` |
| GitHub | `feedback.FakeIssueCreator` |
| Cloud Tasks | `tasknudge.FakeEnqueuer` |
| Firebase Auth | `authntest.FakeAccountManager` |

The real client behind each interface is tested too, against an `httptest` server that plays the vendor (`api/internal/mail/mailgun_test.go`). The database is not a vendor: it is a real Postgres in a container, as above. The one check that calls a vendor on purpose is not a test in this suite: `.github/workflows/stedi-test-claims.yml` files test Claims in Stedi's test mode on a schedule.

### A due-time fixture must not compare two clocks

The host and the database run on different clocks whenever the container engine is VM-backed — Podman on macOS, Docker Desktop on macOS. The VM keeps its own time, drifts against the host's, and does not resync when the Mac wakes. CI never sees this: on `ubuntu-latest` the container shares the runner's kernel clock, so the skew is structurally zero.

That makes a coin flip out of any fixture that inserts `next_attempt_at` from a host-side `time.Now()` and then claims the row back through a predicate like `WHERE next_attempt_at <= now()` — a coin flip on the sign of the drift. With the VM's clock even milliseconds behind the host's, the row is not yet due, the worker claims nothing, and the assertion reads the row back exactly as inserted — which looks like the worker silently did nothing rather than like a clock problem. [#987](https://github.com/markgoho/doula-cloud/issues/987) was eight `internal/outbox` tests failing this way.

Seed a due-time from the database's own clock, never the host's. `insertTestRow` in `api/internal/outbox/outbox_test.go` is the pattern: it takes an offset (`0` for "due now", `-time.Minute` for "overdue", `time.Hour` for "not yet due") and computes the timestamp in SQL as `now() + $3 * interval '1 microsecond'`, so one clock decides. Where a fixture must pass a host-side `time.Time`, give it a margin far larger than any plausible skew, and say in a comment that the margin is what absorbs it.

A due date has a second way to compare two clocks: the Practice's own day. A read counts a Practice day in the Practice's zone ([#1965](https://github.com/markgoho/doula-cloud/issues/1965)), so a fixture that seeds "due `time.Now()` minus a day" and expects "late" gives a different answer at some hours. `TestGetPracticeInvoicesHandler_OverdueBeatsUnpaid` failed at 04:22 UTC on 2026-11-02 ([#2639](https://github.com/markgoho/doula-cloud/issues/2639)): that instant is 11:22pm on Nov 1 in New York, the 25-hour day the clocks went back, so 24 hours earlier was still Nov 1 there and the invoice was due on the Practice's today. Padding the offset hides it for a while. Pin the request's instant with `newPracticeInvoiceServerAt` (which seeds `clock.Now(ctx)`), and build due dates with `dueOnPracticeDay` (`overdue_test.go`) from the same instant; `overdueInstants` holds the hours and days that have disagreed.

## Reaping orphaned testcontainers

`testdb.Main`'s teardown above only runs on a clean process exit. A killed test process -- an interrupted agent, a timeout, a cut-short TDD loop -- never reaches it, and Ryuk being disabled locally ("`api/`: real Postgres for tests" above) means nothing else reaps that container either. With several parallel Claude Code agent sessions on one machine, these orphans accumulate without bound: 116 running `postgres:16-alpine` containers, 146 total, 133MB free of a 4GB Podman machine, observed live (#889). That starvation made `podman compose up` for `dev:full` time out with `ETIMEDOUT` and made unrelated `api/internal/visit` tests flake locally while staying green in CI.

**Why Ryuk stays disabled, and what does its job.** Ryuk is testcontainers' own reaper: a sidecar container that removes a test's containers when the test process's connection to it drops. It is unreliable under rootless Podman, so local runs set `TESTCONTAINERS_RYUK_DISABLED=true`, and so does CI's `api-test`: its machine is thrown away after the job, and a slow Ryuk start failed whole packages there with "wait for reaper". Locally its job is done by an owner label instead ([#2096](https://github.com/markgoho/doula-cloud/issues/2096)). `testdb.OwnerLabels()` (`api/internal/testdb/labels.go`) writes two labels on every container a Go test starts — `testdb.New`'s and `internal/simclock`'s own `TestMain`, the only two `postgres.Run` calls in `api/`; a new testcontainers start passes it too:

- `cloud.doula.test-container=true`, the marker: this container is a Go test's.
- `cloud.doula.test-container.pid=<pid>`, the pid of the test binary that started it (`os.Getpid()`, for example the `simclock.test` process `go test` runs).

`.claude/hooks/testdb-reap.ts` is a `SessionStart` hook (registered in `.claude/settings.json`, beside `e2e-stack-reap.ts`) that removes a container **when, and only when, it carries the marker and its pid is gone.** It reads liveness with `isProcessAlive` from `e2e-stack-reap.ts` (the pidfile sweep's own test: `kill(pid, 0)`, where only `ESRCH` means gone). There is no age rule: a live run keeps its container for as long as it takes, however loaded the machine, and an orphan is removable the moment its process is gone. Everything else is kept: a container with no marker (which includes every container from before #2096, though each carries `org.testcontainers=true`), a marker with a missing or malformed pid, a container with a `com.docker.compose.project` label (an e2e stack, which `e2e-stack-reap.ts` owns), and a container whose pid the OS has handed to another process since — that one reads as alive and waits until the pid is free. The pid is a pid on the host that ran `go test`, which is the Mac the reaper runs on; CI's containers live on its own runner and never meet this hook.

`bun .claude/hooks/testdb-reap.ts --dry-run` prints what a run would remove and removes nothing.

The hook points the engine at `DOCKER_HOST` when the variable is set, the same way `testdb.go` does ("`api/`: real Postgres for tests" above) — but **an unset `DOCKER_HOST` is not a reason to skip the run**, and treating it as one made this hook inert for months. The variable is set by hand on the command that runs the tests, as the block above shows; the repo never sets it in a login profile, and a `SessionStart` hook inherits the login environment rather than that shell's. So the hook never saw it and always returned early: 55 containers, the oldest 38 hours old, on a machine that had started dozens of sessions since ([#1066](https://github.com/markgoho/doula-cloud/issues/1066)). `podman ps` with no `--url` reaches the same engine through its default `podman machine` connection, so `.claude/hooks/container-engine.ts` — the seam both reapers share — adds `--url` only when there is a socket to name, and otherwise just invokes the engine. A set `DOCKER_HOST` can be just as wrong: a login profile can export one for another engine (on the founder's Mac, a Colima Docker socket), `podman --url` at it fails with `ping response was 404`, and the reaper failed open on that for weeks — 91 `org.testcontainers=true` containers, the oldest 23 hours old, on 2026-10-26 ([#1687](https://github.com/markgoho/doula-cloud/issues/1687)). So `testdb-reap.ts` calls the engine through `execEngine`, in the same file, which tries the `--url` form first and, if it fails, the bare form once more. `e2e-stack-reap.ts` reaches the engine the same way ([`e2e.md`](e2e.md), "Reaping orphaned e2e stacks"). Both reapers also run at the start of every `startStack` in `app/e2e/stack.ts` (every `bun run dev:full` and `bun run test:e2e`, skipped in CI), because a long-lived session starts seldom. If the engine isn't reachable at all, the hook does nothing and exits 0. It **fails open on every error path** -- unlike `gate-worktree-edit.ts`/`gate-bash-write.ts`, which fail closed because they're `PreToolUse` gates deciding whether to allow a tool call. This hook runs on `SessionStart`, makes no such decision, and exists purely to tidy up; a reaper that errors must never block or slow a session from starting. `gate-shared-index.sh` is the existing fail-open precedent, for the same class of reason. It's quiet when there's nothing to reap; when it does reap, it logs the count and the reason.

Containers from before #2096 carry no marker, so no reaper can tell a live one from an orphan, and none removes them. Remove them by hand at a quiet moment — the command also stops a live run from a worktree still on code older than #2096:

```sh
podman rm -f -t 2 $(podman ps -aq --filter 'label=org.testcontainers=true' --filter 'label!=cloud.doula.test-container')
```

## `api/`: migrations via goose

Migrations live in `api/db/migrations`. `internal/migrateup` applies them for `internal/testdb` (see above), `internal/simclock`'s tests and `cmd/migrate` (the e2e stack). On a push to trunk, `ci.yml`'s `migrate` job runs `scripts/migrate.sh`, which applies them to `doula-cloud-pg` with the goose command line through the Cloud SQL Auth Proxy. If it fails, it exits non-zero and the deploys do not run. `schema-drift` then compares the result with what the migrations build from empty (["When the deployed schema differs"](#when-the-deployed-schema-differs)).

### Naming a migration

Name a new migration `<version>_<name>.sql`, where `<version>` is the UTC time now, 14 digits ([#3946](https://github.com/markgoho/doula-cloud/issues/3946)):

```sh
date -u +%Y%m%d%H%M%S
```

Run the command; do not invent or round the time, because two rounded times can be the same. A safety note takes the migration's whole name, so it changes with it.

- **Five-digit versions stop at `00293`,** the highest one on trunk. The files that have one keep it. `00294` and later are refused, and the bound does not go up. `TestEveryNewMigrationIsVersionedByTimestamp` in `guardrail_test.go` checks this, and also refuses a time more than an hour in the future, which is usually local time from a zone ahead of UTC.
- **A version lower than one already applied still runs.** Pull requests do not merge in the order their migrations were named. goose refuses such a migration by default, so `internal/migrateup` passes `goose.WithAllowMissing()` and `scripts/migrate.sh` passes `-allow-missing`. A new place that applies migrations must do the same.
- **Take a new version when your migration depends on one that landed after you named yours.** An empty database runs migrations in version order, so yours would run first there. Before the merge, rename the file (and its safety note) with a new time. Do the same when both change the same function, view, policy or constraint, for the reason below. Never rename a migration that is on trunk: goose would run it a second time. For the same reason never run `goose fix`, which renames every timestamped file to the next five-digit number.

**What this gives up.** A migration is no longer guaranteed to be tested on top of every migration applied before it. An empty database (every test, every e2e run) applies migrations in version order; `doula-cloud-pg` applies them in the order they reached trunk. Three checks remain after the merge. Trunk's `api-test` job applies the full set from empty, and trunk's `migrate` job applies the new ones to the real database: a pair that cannot run in one of those orders fails there. If two pull requests each replace the same function and merge in the opposite order to their versions, both jobs pass, and the real database keeps a different definition from the one the tests use. The rename above avoids that when you see the other migration before you merge. When you do not, trunk's `schema-drift` job finds it.

### When the deployed schema differs

After every `migrate` that passes on trunk, the `schema-drift` job runs `scripts/schema-drift.sh` ([#4105](https://github.com/markgoho/doula-cloud/issues/4105)). It builds the schema from empty in version order in a throwaway Postgres, reads the deployed one with `pg_dump --schema-only` through the same proxy and login as `migrate`, and compares the two object by object (`api/internal/schemadrift`). It writes nothing to the real database. A difference fails the run, and `trunk-red.yml` opens the issue. The deploys do not wait for it.

The log names each object that differs, with `-` for a line only the deployed schema has and `+` for a line only the schema from empty has. **Fix it with a new migration, never by hand in the database.** The new one gives the object the definition it must have, so both orders end the same. If the object is only in the deployed schema, somebody made it by hand: put it in a migration written to pass where it exists already, or drop it in one with `IF EXISTS`. If the log also says that the database has applied migrations this commit does not hold, a later run has migrated since: read that run instead.

These are not differences, because each follows from the order the migrations ran in: the order of a table's columns, of an enum's labels, of the grants on one object, and of the objects themselves. For columns and labels, no later migration can put the order right. So do not write code that depends on either order: name the columns, and sort by an enum's text. The job also does not see the grants on the `public` schema itself (Cloud SQL adds one of its own, and a test fails if a migration ever adds one), the owner of an object, a role's own attributes and memberships, or rows that a migration wrote.

### What the running revision still uses

`ci.yml` runs `migrate` before `deploy-api` and `deploy-ops`. For the minutes between them, the revision already running meets the new schema. On 2026-12-23 a migration dropped a function that the running revision's file sweep called, and one drain answered `500` ([#4396](https://github.com/markgoho/doula-cloud/issues/4396)).

**A migration never takes away, renames or narrows something the running revision uses.** Do it in two pull requests:

1. **Add, and move the code over.** The migration adds the new column, function or table beside the old one. The code stops using the old one.
2. **Take the old one away.** When the first is merged and `deploy-api` and `deploy-ops` have run, a second migration drops it.

`TestAMigrationSaysWhyTheRunningRevisionDoesNotUseWhatItRemoves` in `removal_test.go` checks the second step before the merge. It fails a migration whose Up section drops or renames a table, column, view, type or function, or revokes a grant from a runtime role, unless a line in that section names it and gives an issue or pull request number:

```sql
-- previous revision: visits.old_place unused since #1234
ALTER TABLE visits DROP COLUMN old_place;
```

The number is the pull request that stopped the use, and it must be deployed before this one merges. The test cannot check that, or that the line is true. To give a function another result, make it under a new name, move the code over, then drop the old one: dropped and made again under the same name, it breaks the revision that reads the old result.

The test does not see everything that can break the running revision. A new `NOT NULL` column that its `INSERT` leaves out, a tighter `CHECK`, a changed function body and a statement inside a `DO` block all pass it. The rule holds for them, and the review looks for them.

### The row-safety guardrail

`migrate`, `deploy-api` and `deploy-ops` run only on a push to trunk, and every pull request builds an empty Postgres, so a statement that only *existing rows* can refuse is green on the PR and red on the first trunk push — with both deploys stuck behind it. That is [#1021](https://github.com/markgoho/doula-cloud/issues/1021). `api/db/migrations/rowsafety.go` classifies every statement in a migration's Up section against the family of shapes that can fail that way — `ADD COLUMN … NOT NULL` with no `DEFAULT`, `ADD COLUMN … DEFAULT` carrying an inline `REFERENCES`/`CHECK`/`UNIQUE`, `ALTER COLUMN … SET NOT NULL`, `ALTER COLUMN … TYPE`, `ADD CONSTRAINT … UNIQUE`/`PRIMARY KEY`/`EXCLUDE`, `ADD CONSTRAINT … CHECK`, `ADD CONSTRAINT … FOREIGN KEY`, `VALIDATE CONSTRAINT`, `CREATE UNIQUE INDEX`, a generated column, DML, and a `DO` block — and `guardrail_test.go`, a required PR check, fails any it finds. Each class is proved against a real populated Postgres in `rowsafety_pg_test.go`, not asserted from the documentation: the statement must succeed on an empty database and fail on one holding a row. A statement that is genuinely safe gets a note in `api/db/migrations/safety/` saying why, headed by the class it answers; `safety/README.md` describes the shape. Two things are never reported: a statement on a table the same migration creates, which has no rows yet, and an `ALTER TABLE` action carrying its own `DEFAULT` or `NOT VALID` — the classifier reads each action of a multi-action `ALTER TABLE` on its own, so one action's marker never covers the action beside it.
