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

## Type checking runs on TypeScript 7

**Amended 2026-12-05.** Under Bun, `app`'s svelte-check peaked at 2.2 GB, against 1.6 GB on Node, and took about 35s. Plain `tsc` shows the same gap on a public project with the same live heap, which is Bun's own issue oven-sh/bun#39424. Neither `--smol` nor `BUN_JSC_forceRAMSize` closes it.

- **`app`, `site` and `gcp-dashboard` run `svelte-check --tsgo --incremental`.** The type check runs in TypeScript 7's native compiler, so no JavaScript engine holds the program. It is installed beside TypeScript 6 as `@typescript/native` (an npm alias of `typescript@7`), the setup svelte-check documents. `app`'s check went to about 7s and 1 GB from cold, as in CI, and about 3s and 0.36 GB warm. It reported the same errors as the TypeScript 6 checker, including ones planted in a `.ts` file, in a type imported from a `.svelte` file, in a component prop, and in markup.
- **TypeScript 6 stays** for everything that uses TypeScript's JavaScript API: ESLint, svelte2tsx, the editor, and the root `tsc` over `scripts/` and `.claude/hooks/`. The alias also takes the package's `tsc` binary, so `app`'s service-worker check runs on 7 too.
- **svelte-check is 4.7.9 or later.** 4.7.5 lost the types behind every `.svelte` import through `#lib`, and reported 778 false errors.
- **`ops` keeps the TypeScript 6 checker.** Its `$ui` alias reaches into `app/src`, outside the files `--tsgo` compiles to disk, so those components lose their types. At ops's size Bun and Node are level, at 8–9s and about 0.85 GB.

## What this changes elsewhere

- [ADR-0064](0064-the-repo-goes-private-on-pro-in-december-2026-and-ci-runs-on-our-own-machines-through-runner-up.md)'s runner image pinned a Node, because without it Vitest ran under Bun and a FormData test failed (#2729). Both reasons are gone: the test now compares the File's contents, not its identity, since Bun's `FormData.get()` returns a copy. The image needs no Node. ADR-0064 carries the amendment.
- `docs/testing/gates.md` names istanbul and its hints.

## Firebase deploys

- **`scripts/firebase-tools.sh` puts a `node` that is Bun first on PATH**, so firebase-tools and anything it spawns run on Bun, and the deploy jobs use `forbid-node`.
- **The root and `app/` `package.json` trust no dependency's install scripts** (`"trustedDependencies": []`; `app/` installs firebase-tools too, for the e2e and dev emulator, and Bun's default trusted list includes `re2`, so an `app/` install without the empty list builds it, #3487). firebase-tools reaches `re2` through superstatic, a native addon built against V8's C++ API. superstatic treats it as optional and falls back when the `require` throws, but under Bun the load kills the process instead. Left unbuilt, it throws and the fallback runs. The one other script this blocks is protobufjs's postinstall, a version-mismatch warning that itself ran `node`.

## What stays open

- **Bun's own issue oven-sh/bun#42143**, closed as not planned, reports Vitest workers under Bun on Linux holding memory between files until CI ran out. It was not seen here; the `app` job's memory is the thing to watch.
