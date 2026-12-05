# The repo runs on Bun alone, and coverage is istanbul

Status: accepted, 2026-12-05. Decided by the founder in conversation, after a spike that ran every package's build, check, lint, unit, coverage and e2e steps on Bun with a `node` on PATH that fails when called. Landed in [#3007](https://github.com/markgoho/doula-cloud/pull/3007), [#3009](https://github.com/markgoho/doula-cloud/pull/3009), [#3010](https://github.com/markgoho/doula-cloud/pull/3010), which added this record, and the PR that moved the Firebase deploys.

Nothing we ship runs on Node: `app/`, `site/` and `ops/` are static files on Firebase Hosting, and `api/` is Go. But Vite, Vitest, Playwright, ESLint, Prettier, tsc, svelte-check, jscpd and firebase-tools all start with `#!/usr/bin/env node`. `bun run` follows that line unless told otherwise, so they ran on whatever Node the machine had: v24 on the founder's, and on CI whichever the runner image shipped, at a version nobody pinned. This records that the repo stops depending on Node, and what that took.

## The decision

- **No Node binary runs anywhere in the repo**: not in development, a hook, a test, or a CI job. `node:` imports stay, since Bun implements them.
- **Each package has a `bunfig.toml` with `[run] bun = true`**, so every `bun run` script runs its tool on Bun. A root bunfig does not reach a package run with `--cwd`, so each package carries its own, and the root has one for its own scripts.
- **Where the bunfig does not reach, the call says `--bun`.** `bunx` ignores the bunfig, and so do install lifecycle scripts such as `prepare`, and so does a binary spawned by path. So `bunx --bun`, `bun --bun <bin>`, and `process.execPath, '--bun', <bin>` in a spawn.
- **CI enforces it.** `.github/actions/forbid-node` puts a `node` first on PATH that fails the step, and each job that runs JavaScript tooling uses it. A tool that falls back to Node fails the job instead of passing on the runner's Node. JavaScript actions are not affected, since the runner starts them with its own Node.

## Coverage is istanbul

- **Vitest's v8 provider needs the V8 engine**, and Bun runs on JavaScriptCore. Bun imitates V8's coverage interface, but on the same tests it counted fewer branches than Node: ops fell from 100% to 96.61%. Vitest's documentation says v8 "does not work on environments that don't use V8, such as Firefox or Bun", and a Vitest maintainer said on Bun's own issue (oven-sh/bun#4145) that it likely never will.
- **Istanbul instruments the code**, so it counts the same on either runtime. It also counts more than v8 did: every default argument and both sides of every condition is a branch. That stricter count is kept, with a test for each, under the same 100% gate.
- **A branch the Svelte compiler writes is not one of ours.** `scripts/svelte-generated-branches.ts` wraps the provider for `app/` and `ops/` and drops those branches by the source text they map to. A logical expression with no operator in the source is the compiler's `?? ''`. A default argument with no `=` is a snippet parameter. An `if` outside any `{#if}` tag or script `if` is a change check. Each rule was checked against every branch in both packages before it was adopted.

## What this changes elsewhere

- [ADR-0064](0064-the-repo-goes-private-on-pro-in-december-2026-and-ci-runs-on-our-own-machines-through-runner-up.md)'s runner image pinned a Node, because without it Vitest ran under Bun and a FormData test failed (#2729). Both reasons are gone: the test now compares the File's contents, not its identity, since Bun's `FormData.get()` returns a copy. The image needs no Node. ADR-0064 carries the amendment.
- `docs/testing/gates.md` names istanbul and its hints.

## Firebase deploys

- **`scripts/firebase-tools.sh` puts a `node` that is Bun first on PATH**, so firebase-tools and anything it spawns run on Bun, and the deploy jobs use `forbid-node`.
- **The root `package.json` trusts no dependency's install scripts** (`"trustedDependencies": []`). firebase-tools reaches `re2` through superstatic, a native addon built against V8's C++ API. superstatic treats it as optional and falls back when the `require` throws, but under Bun the load kills the process instead. Left unbuilt, it throws and the fallback runs. The one other script this blocks is protobufjs's postinstall, a version-mismatch warning that itself ran `node`.

## What stays open

- **Bun's own issue oven-sh/bun#42143**, closed as not planned, reports Vitest workers under Bun on Linux holding memory between files until CI ran out. It was not seen here; the `app` job's memory is the thing to watch.
