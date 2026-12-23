# Testing: the pre-commit hook and the CI gates

## Pre-commit hook: `gofmt`, `app/` typecheck/lint, and `bun fmt` plus `bun check` over the tooling trees (enabled repo-wide, enforced in CI)

`core.hooksPath` is set to an absolute path (`scripts/hooks`) in this repo's shared `.git/config`, so the hook below is already active for the main checkout and every `.claude/worktrees/*` worktree — there is nothing to opt into per clone. Because the path is absolute, every worktree runs the *main* checkout's `scripts/hooks/pre-commit`, not its own branch's copy; a worktree mid-refactor of the hook script itself won't see its own changes take effect until they land on the branch checked out in main. Re-run `git config core.hooksPath scripts/hooks` only if setting up a fresh clone.

`scripts/hooks/pre-commit` runs:
1. **`api/` (Go)**: blocks any commit that stages an unformatted `.go` file, prompting to run `gofmt -w <file>` on it.
2. **`app/` (SvelteKit)**: if any `app/*` files are staged, runs `bun run --cwd app check` (`svelte-check`) and `bun run --cwd app lint:staged`, blocking commits with broken imports, type errors, or lint failures -- including `@stylistic/quotes`, #1232's single-quote rule, since app/'s formatting gate rides this same step rather than a step of its own. See "Formatting: which trees are gated, and by what" below, and "App lint: three passes" for what each pass runs. `bun lint` keeps no cache, so the hook lints only the staged files (under a second for a typical commit); `bun run --cwd app lint` is the whole tree, about 10 seconds, and is what CI's `app-lint` job runs.
2b. **`site/` and `ops/` (SvelteKit)**: if any `site/*` or `ops/*` files are staged, runs `env -u GIT_DIR bun run --cwd <project> lint:staged` for that project, which runs both lint passes over the staged files only (#3779). No typecheck step: a type error here is `bun run check`'s, in CI. See "Site and ops lint" below.
3. **`app/` unit suite and coverage gate** is not a commit step: it runs at push (see below). Until #3189 it ran here and cost a commit about three minutes, once per commit, for a result only a branch's last commit needs.

4. **`.claude/hooks/` and `scripts/` (the repo's own tooling), formatting**: if any `.ts` file in either tree is staged, runs `bun fmt --check` (Bun's Prettier-compatible formatter, which reads `.prettierrc`) over exactly those staged files, blocking a commit that stages one which is not formatted. See "Formatting: which trees are gated, and by what" below for what the rule is and why these two trees needed a gate of their own.
4b. **`.claude/hooks/` and `scripts/`, lint**: under the same condition, runs `bun run lint:staged` at the repo root, which lints the staged files of both trees with `scripts/lint/oxlint.config.ts` (#3736). See "Tooling lint" below.
5. **`.claude/hooks/` and `scripts/`, typecheck**: still only when a `.ts` file in either tree is staged, runs `bun check --no-script -p tsconfig.tooling.json` (Bun's port of the TypeScript 7 checker, #3729) over the whole tooling program, blocking a commit that leaves a type error anywhere in either tree. Unlike step 4, this cannot be scoped to the staged files alone — a type error can live in a file the staged one only imports — so it always typechecks both trees in full rather than a per-file diff. See "Typecheck: which trees are gated, and by what" below for the gate itself and why it is scoped narrower than the repo.
6. **`.claude/hooks/` and `scripts/`, no `node:` imports**: under the same condition as step 5, runs `bun test ./scripts/node-imports.test.ts`, blocking a commit that leaves a `node:` import in either tree without an override. See "Bun APIs in the tooling trees" below.

`scripts/hooks/pre-push` runs on every `git push`, from the same absolute `core.hooksPath`:
1. **Duplication**: `bun run dupes:check`, the CI `format` job's "Check for new duplicated code" step. It reads only the branch's changed files and takes well under a second when none is scanned code.
2. **The API message gate**: when the branch changes a `.go` file under `api/` against `origin/trunk`, `go -C api test ./internal/apierr/`, which holds `TestMessagesOpenWithACapital` and its ceiling. It needs no database. The rest of the Go suite starts Postgres and stays with CI and with whoever is about to open the PR.

3. **`app/` unit suite and coverage gate**: when the branch changes anything under `app/` against `origin/trunk`, `bun run --cwd app test:unit:coverage`, under `scripts/gate-lock.ts` (see "Only one session runs this step at a time" below). This is where the design brief's smoothness gates live (see [`app-unit.md`](app-unit.md)) and where `indent.usage.spec.ts` checks app/'s tab-indentation rule -- the brief's own argument is that a commitment nobody measures decays, and a push is still before CI. It takes 120 to 190s alone and has measured 418s under a second session's load, so give the `git push` call a long timeout. The Playwright e2e suite deliberately stays out: it builds the app and starts Postgres, the object store, the BFF and the Auth emulator — it is costed in [`e2e.md`](e2e.md)'s "What the e2e suite costs, and why its workers are capped", which is where to look before running it beside anything else. See "The memory this gate costs, and why the browser pool is capped" below for where its memory goes.

Steps 1 and 2 are here because PR #2850 passed the pre-commit hook and then failed CI on exactly these two.

The CI jobs are the actual enforcement backstop regardless of whether the local hook is enabled — required PR status checks reject a push that would have failed it (see [`docs/agents/worktree-flow-reference.md`](../agents/worktree-flow-reference.md), "Enforcement").

## App lint: three passes

`app/` is linted by `bun lint` in three passes, each with its own config (#3732). One `eslint.config.js` sent every `.svelte` file to ESLint on a single thread and built a TypeScript program for 480 components, so a full run took about 70 seconds locally and 83 in CI; the three passes take about 10 seconds together, and the typed one, most of a minute more, runs in CI only.

| Pass | Config | Reads | Rules | Run by |
|---|---|---|---|---|
| A | `app/oxlint.config.ts` | every `.ts` and `.js` file, and each component's `<script>` | ESLint's and typescript-eslint's recommended, eslint-plugin-unicorn's recommended, the double cast, `scripts/`'s `node:` imports, `@stylistic/quotes` | `lint`, `lint:staged` |
| B | `app/eslint.config.js` | every file, through ESLint's Svelte parser, without types | the `svelte/*` rules (recommended, plus `no-top-level-browser-globals`, `no-add-event-listener`, `no-unused-class-name`, `prefer-const`, `shorthand-attribute`, `no-inline-styles`, `block-lang` requiring `lang="ts"` on a `<script>`; #3743), the ownership restrictions, and the double cast and quotes over a template's expressions | `lint`, `lint:staged` |
| C | `app/eslint.typed.config.js` | every component, with types | `svelte/no-unused-props`, which does nothing without them | `lint:types`, in the `app-lint` CI job |

Pass A's rules are built by `scripts/lint/oxlint-base.ts`, which `scripts/lint/oxlint.config.ts`, kept out of the repo root because `bun lint` finds a config by walking up from the directory it runs in and `site/` and `ops/` would pick it up, shares (see "Tooling lint" below). Pass A is an oxlint-style config because only under one does `bun lint` read a component's script with its own parser. Under it Bun's built-in rules follow oxlint's behavior, not ESLint's, so a unicorn rule runs natively only when it reported what the installed plugin reported on this codebase; `nativeUnicorn` in the shared module lists them, and every other unicorn rule runs from `eslint-plugin-unicorn` under the name `unicorn-js`, because Bun keeps `unicorn` for its own. A disable comment names a rule as it runs: `unicorn/no-null`, `unicorn-js/no-top-level-side-effects`. A JavaScript rule gets its globals from the config's `globals`, which is why the config spreads the `globals` package rather than setting `env`.

Two of pass B's rules are narrowed, each with its reason beside it in `app/eslint.config.js`. `svelte/no-unused-class-name` reads only a component's own `<style>`, so it allows `visually-hidden`, `stack-l` and `prose-list` (global, in `lib/styles/`), `rp-panels` (two specs select by it) and the empty name an all-interpolation `class="circle {tone} {size}"` produces. `svelte/no-inline-styles` flags `style:--x={value}` too, and has no option to allow a custom property, so it is off for the nine components that hand CSS a value only the data holds (a width in characters, an anchor name, a bar's position, a person's hue), for `atoms/harness/` and for the style guide; it stays on everywhere else.

Pass A runs with `--type-aware` (#3743), so typescript-eslint's typed rules run natively over every `.ts` file; a component's `<script>` gets no types under Bun, so the typed rules do not reach it. Bun type-checks each file with the `tsconfig.json` an editor would pick for it, which means the nearest one whose `include` covers the file. `app/tsconfig.json` includes `src` only, so `app/e2e/` and `app/scripts/` fell through to the repo-root tsconfig (no DOM lib, `types: bun`) and a `document.activeElement` in a `page.evaluate` read as `any`; each now has its own `tsconfig.json` extending app's (DOM lib, and `node` and `bun` types for `e2e/`; `bun`, `@sveltejs/kit` and `vite/client` for `scripts/`, which imports app's source). `noUncheckedIndexedAccess` is off there as it is in `src/`, so an index read types as its element: where a value can be absent (an `argv` entry, a record read by a user-given key), the type says so with `.at()` or `Partial<Record<...>>`, not a deleted check. `bun check --no-script -p e2e` and `-p scripts` type-check both trees in app's `check` script, beside `src/service-worker`, so pre-commit step 2 and CI's `app-lint` job run them; a `types` entry has to resolve from `app/`, the only `node_modules` CI installs. `.claude/hooks/` is a dot directory, which a tsconfig without an explicit `include` never reaches, so it has one too. `bun lint --type-check` lists the type errors a tree has under the tsconfig it is given; run it after adding a tree.

The typed bug rules, from `scripts/lint/oxlint-base.ts` for app and the tooling trees: `no-floating-promises`, `await-thenable`, `no-misused-promises`, `switch-exhaustiveness-check` (a `default` counts as exhaustive: it names the fallback), `no-base-to-string`, `only-throw-error`, `prefer-promise-reject-errors`, `return-await`, `no-deprecated`, `no-unnecessary-condition`, `unbound-method`, and the untyped `no-promise-executor-return`, `promise/always-return` (the last callback of a chain is exempt, for `void promise.then(...)`), `no-shadow`, `no-loop-func`, `no-unmodified-loop-condition`.

Batch 2 (#3743) adds the typed consistency rules, same files: `no-unnecessary-type-assertion` (autofixed), `prefer-nullish-coalescing` (`||` stays for a string, because an empty string is as absent as `undefined` for a label or a name; a number or boolean still has to use `??`, and the rule's `ignorePrimitives: { string: true }` says so), `prefer-optional-chain`, `prefer-includes` and `no-redundant-type-constituents`. Two disables name their reason: `readWords.ts` keeps `typeof navigator !== 'undefined' && navigator.onLine`, because `navigator?.` throws where `navigator` is not declared, and `threadSummary.ts` imports a type from a `.svelte` file, which Bun reads as an error type. `--fix` rewrites a regex `.test()` into `.includes()` with escapes kept inside the string, and drops an assertion svelte-check still needs (`as unknown` on a mock's return), so read the diff and run `check` after it. For app's `*.spec.ts` files: vitest's `valid-expect`, `expect-expect`, `no-conditional-expect`, `require-to-throw-message`, `valid-title`, `no-disabled-tests`, `no-commented-out-tests`. A `render(...)` in a component spec is a promise, so one left unawaited fails `no-floating-promises`. Turned off for a file group: `no-loop-func` under `app/e2e/` (Playwright registers a test per row in a loop, each reading the `seed` its `beforeAll` assigns), and `await-thenable` for the tooling trees' `*.test.ts` (bun-types types `await expect(p).rejects.toThrow()` as `void`).

`bun run --cwd app lint` took about 10.6s before the typed pass and the rules above, and about 10.4s after (pass A 5.3s untyped, 5.1s typed). A disable comment for a typed rule names it the way both passes read it: `@typescript-eslint/only-throw-error`, not `typescript/...`.

Batch 3 (#3780) types the `any` boundaries and turns on `no-unsafe-assignment`, `no-unsafe-member-access`, `no-unsafe-call`, `no-unsafe-return` and `no-unsafe-argument`, and `strict-boolean-expressions`, for every tree (`app/`, `site/`, `ops/`, root `scripts/` and `.claude/hooks/`). Bun counted 905 `no-unsafe-*` findings before the work (the issue's 3,736 was typescript-eslint's count, before `noUncheckedIndexedAccess` and the tsconfigs above): 771 in `app/` (596 in `src/`, 165 in `e2e/`, 10 in `scripts/`), 92 in `ops/`, 5 in `site/` and 37 in the tooling trees. Each `any` came from a boundary, so the boundary is typed rather than each use cast: `readJson<T>(response)` and `parseJson<T>(text)` (`app/src/lib/readJson.ts`, `ops/src/lib/readJson.ts`, `scripts/parseJson.ts`) are the one place a `Response.json()` or `JSON.parse` result takes its type. They are typed casts, not validators: the BFF's DTOs are the contract, and a response that does not match one is a BFF bug the type cannot catch. A spec reads a `vi.fn()` fetcher's calls through `sentRequests(fetcher)` and `sentJson(init)` (`app/src/testing/sentRequests.ts`), and a refusal that is already a `FormError[]` is told from any other through `isFormErrors` (`formErrors.ts`), not `Array.isArray`, which narrows an `unknown` to `any[]`. A type or value a `.ts` file imported from a `.svelte` file read as an error type, so those declarations moved to a `.ts` beside the component (`MessageThread.types.ts`, `CheckAnswers.types.ts`, `StepRail.types.ts`, `RecordFacts.types.ts`, `RecordPanels.types.ts`, `ActivityLog.types.ts`, `ErrorSummary.types.ts`, `practiceQuestionIds.ts`) and the component re-exports them; that also retired two `no-redundant-type-constituents` disables.

Component specs (`*.svelte.spec.ts`) are linted with the same rules (#3795). A spec's `.svelte` import reads as an error type, and no route types it: Pass C's `bun lint -c eslint.typed.config.js` is Bun's own engine, not typescript-eslint's `projectService`, so it gives the same 288 findings as pass A; Bun 1.5.0 is the latest release and an ambient `declare module '*.svelte'` is ignored. So the boundary is typed from `.ts`. A component's `Properties` interface lives in `X.types.ts` beside it (the component imports it), and a spec renders `componentOf<Properties>(X)` (`app/src/testing/componentOf.ts`, the one cast, with a second generic for what the component exports, such as `focusStatus`). Types, constants and functions a spec reads from a `<script module>` moved to a `.ts` and are re-exported. A fetch mock is `vi.fn<ApiFetchWithSession>()` (`#testing/apiMock.js`), never a bare `vi.fn()`, whose `mock.calls` read as `any`; a request body is read with `sentJson(init)`. The route adds no pass and no CI time: `bun run --cwd app lint` reports 8.7s for passes A and B with the 288 findings fixed, and pass C stays 43.7s (it was 43.6s). The spec preambles the dupes gate then found identical across files were fixed where they came from: `#testing/apiMock.js` and `#testing/firebaseMock.js` hold the mocked modules, and a spec installs one with `vi.mock('#lib/api.js', () => import('#testing/apiMock.js'))`; `.jscpd.json` ignores import statements and those install lines.

`strict-boolean-expressions` is on with `allowString`, `allowNullableString` and `allowNullableBoolean`, the same call `prefer-nullish-coalescing` makes about strings and an optional flag. With its defaults it found 314 in `app/src` alone, mostly `if (name)` on a string. With those three it found 26 in `app/src`, 22 in `app/e2e` and `app/scripts`, 8 in the tooling trees and none in `site/` or `ops/`, and what remained was a number or an `unknown` where `0` or `null` mattered (`daysWaiting`, `owedCents`, `.length`), now written out. A `.length` or a nullable read that was falsy for `null` stays null-safe (`x ?? []`).

`bun run --cwd app lint` over three runs took 12.1 to 13.3s before and 11.7 to 12.3s after: the rules add nothing measurable.

Pass C reads every component, not only the changed ones, because a props type can come from a `.ts` file. It runs beside `app` in CI, where it adds no time to the run; locally, `bun run --cwd app lint:types` takes about 40 seconds.

When the three passes replaced `eslint.config.js`, every finding it reported with inline config off, suppressed ones included, was compared by file, line and rule. Two differences remain, both Bun's: it lets a name that starts with `_` go unused, and it reports typescript-eslint's `no-unused-vars` under the core rule's name (a disable comment for either name still works).

## Tooling lint

`.claude/hooks/` and `scripts/` are linted by `bun lint` with `scripts/lint/oxlint.config.ts`, kept out of the repo root because `bun lint` finds a config by walking up from the directory it runs in and `site/` and `ops/` would pick it up, (#3736), the same rules as app's pass A. Both configs call `oxlintBase` in `scripts/lint/oxlint-base.ts`, which builds the rules from the presets and holds the `nativeUnicorn` list; each config passes in the presets from its own `node_modules`, so the root declares the same lint packages as `app/`. Quotes and indentation are `bun fmt`'s in these trees, so the config has no `@stylistic/quotes`; `node:` imports are `scripts/node-imports.test.ts`'s, because the `node-import:ignore` marker is something a lint rule cannot read.

Three rules are off for these trees, each with its reason beside it in `scripts/lint/oxlint.config.ts`:

| Rule | Why it does not fit |
|---|---|
| `unicorn-js/no-exports-in-scripts` | A script exports what its `*.test.ts` imports. |
| `unicorn/no-null` | JSON, a hook's payload and git's output carry `null`, and the specs assert on it. |
| `unicorn-js/no-top-level-assignment-in-function` | A spec declares its fixture in a `let` that `beforeEach` assigns. |

`bun run lint` at the repo root is the whole of both trees and is what the CI `format` job runs; `bun run lint:staged` is the staged files only, run by step 4b of pre-commit. Neither runs a `package.json` script of its own name (`--no-script`).

## Site and ops lint

`site/` and `ops/` lint with the same two passes as `app/`, minus the typed Svelte pass (#3779). Before, each ran one `eslint.config.js` (ESLint, typescript-eslint, svelte and unicorn recommended, the double cast and the `$ui` restrictions) and none of what #3743 and #3744 gave `app/` reached them.

| Pass | Config | Reads | Rules |
|---|---|---|---|
| A | `oxlint.config.ts` in each project, built by `oxlintBase` in `scripts/lint/oxlint-base.ts`, run with `--type-aware` | every `.ts` and `.js` file, and each component's `<script>` | the same rules as `app/`'s pass A: the recommended sets, the typed bug and consistency rules, vitest's rules for `*.spec.ts`, `promise/always-return`, the double cast, `@stylistic/quotes` |
| B | `eslint.config.js` in each project, with `app/eslint.directive-plugins.js` | every file, through ESLint's Svelte parser, without types | the `svelte/*` rules (recommended, plus `no-top-level-browser-globals`, `no-add-event-listener`, `no-unused-class-name`, `prefer-const`, `shorthand-attribute`, `no-inline-styles`, `block-lang`), the `$ui` restrictions from `app/eslint.restrictions.js`, and the double cast and quotes over a template's expressions |

`lint` runs A then B; `lint:staged` is the same two over staged files, run by pre-commit step 2b, and CI's `site` and `ops` jobs run `bun run lint`. Both projects declare `@stylistic/eslint-plugin` and `@types/bun`, since the shared config loads the first and `site/scripts/` and `ops/e2e/` use Bun's types.

Typed rules need real types, so every `.ts` file sits under a tsconfig that includes it: `tsconfig.json` in each project now includes `*.ts` beside `src` (`vite.config.ts`, `vitest.coverage.ts`, `playwright.config.ts`), and `site/scripts/tsconfig.json` and `ops/e2e/tsconfig.json` cover those trees with Bun's types. Neither project turns on `noUncheckedIndexedAccess`: where a value can be absent the type says so (`.at()`, `Partial<Record<...>>`), as in `app/`. A `.ts` file that imports a type from a `.svelte` file reads it as an error type, so a type a `.ts` file needs lives in a `.ts` file (`app/` batch 3 above).

What each project turns off, with the reason beside it in its config:

| Where | Rule | Why |
|---|---|---|
| both, `src/routes/**` | `unicorn/filename-case` | SvelteKit's file names (`+page.svelte`, `[param]/`). |
| both, `*.svelte` | the same set `app/` turns off | A component's script gets no types under Bun, and the double cast and quotes run in pass B over the whole component. |
| site, `src/routes/+page.svelte` | `unicorn-js/no-empty-file` | Pirsch's `<script defer src>` in `<svelte:head>` reads as an empty script block. |
| site, `*.spec.ts` | `vitest/expect-expect` takes `expectTheSiteFooter` as an assertion | `routes/siteFooter.expect.ts` is the one footer assertion every page's spec shares. |
| site, pass B | `svelte/no-unused-class-name` allows `visually-hidden`, `stack-l`, `prose-list`, `first`, `pitch`, `bill`, `lead`, `start`, `entry` | The first three are global (`app/src/lib/styles/`); `MarketingPage.svelte` styles the next five through `:global()`; a spec selects `entry`. |
| ops, pass B | `svelte/no-unused-class-name` allows `prose-list`, `sub`, `rows` | `prose-list` is global; `routes/+layout.svelte` styles the other two through `:global()`. |

`vite.config.ts` in both carries one disable, `@typescript-eslint/no-deprecated` on `alias`: SvelteKit deprecates it for subpath imports, a move across `app/`, `site/` and `ops/` together.

The typed pass (`svelte/no-unused-props`, `app/`'s pass C) found nothing in either project (4.2s for `site/`, 4.6s for `ops/`), so neither has one and there is no CI job for it. It is a copy of `app/eslint.typed.config.js` away if a props type starts to drift.

`bun run lint` took, over three runs: `site/` 5.3 to 5.6s before and 3.9s after; `ops/` 5.8 to 6.2s before and 3.5s after. Pass A with types is faster than the one ESLint pass it replaces, because ESLint no longer builds a TypeScript program for every component.

## Formatting: which trees are gated, and by what

Formatting is gated per tree, not repo-wide, and each tree's gate is the tool that tree is written with.

| Tree | Rule | Gate |
| --- | --- | --- |
| `api/` | `gofmt`, and `.editorconfig`'s `[*.go]` override (#1232) says so | `gofmt -l .` as a CI step, plus step 1 of the pre-commit hook |
| `.claude/hooks/`, `scripts/` | `.editorconfig` (2-space indent) + `.prettierrc` (single quotes) | `bun run format:check` as the CI `format` job, plus step 4 of the pre-commit hook |
| `app/` | `.editorconfig`'s `[app/**]` override (tab indent) + `@stylistic/quotes` in `app/oxlint.config.ts` and, for components, `app/eslint.config.js` (single quotes) | `bun run --cwd app lint` (quotes) + `indent.usage.spec.ts` (indentation) — both already required by the `app` CI job and pre-commit steps 2-3 |

The two tooling trees are the decision #1120 asked for, so it is recorded here: **they follow `.editorconfig` and `.prettierrc` rather than being an exception to them.** They had drifted to 22 tab-indented files out of 29, and quoting was split inside a single feature, because nothing measured either rule — `gofmt` is Go-only, the pre-commit hook's `app/` steps are scoped to staged `app/*` paths, and Prettier appeared in no `package.json` and no workflow in this repository at all. Conforming rather than excepting was chosen because it needs no config change (7 of the 29 files already matched) and because `.editorconfig` is what a contributor's editor applies on save, so conforming makes the editor and the file agree instead of making the file win an argument with the editor.

`bun run format` at the repo root rewrites the two trees; `bun run format:check` is the same pass as an assertion. Both are scoped to `.claude/hooks/**/*.ts` and `scripts/**/*.ts` and reach nothing else. `bun fmt`, like Prettier, reads `.editorconfig` for indentation by default, so a single `--check` enforces both of the configs above and there is no second copy of the indent rule to drift.

`app/` is the decision #1232 asked for, and it went the other way from the tooling trees: `.editorconfig` gained an `[app/**]` override (tab indent) rather than app/ conforming to the bare `[*]` block, because every file in the tree already matched tabs and none matched the 2-space rule — the opposite of the tooling trees' 7-of-29 split that made conforming the cheap option there. `api/` got the same shape of override, `[*.go]`, with `gofmt` named as the reason beside it, so `.editorconfig` finally says what `gofmt -l .` already enforces.

Enforcement is two separate mechanisms rather than one Prettier pass, because app/ has no Prettier of its own. `@stylistic/eslint-plugin`'s `quotes` rule in `app/oxlint.config.ts` (and `app/eslint.config.js` for a component's template) covers single-quoting — reached through `bun run --cwd app lint`, already a required step everywhere formatting needed a check — and a narrow `app/src/lib/indent.usage.spec.ts` covers the tab requirement, riding the same `bun run --cwd app test:unit:coverage` gate the design brief's smoothness rules already live behind. `@stylistic/eslint-plugin`'s own `indent` rule was tried first and rejected: it disagreed with several already-tab-indented lines that hand-align a wrapped union type or object literal under an opening brace, rather than finding any real space-indented file, so adopting it would have meant reformatting deliberate code to match an opinion nobody asked for. The usage spec instead encodes exactly `.editorconfig`'s own rule — a line's indentation may not start with a space — and exempts the one legitimate case already in the tree: a continuation line inside an open `/* */` or `<!-- -->` block comment, the same wrinkle #1120's own reformat commit found and hand-fixed in two tooling-tree files. `src/lib/components/atoms/Icon/generated/` is excepted from the quotes rule for a different reason: `scripts/sync-icons.ts` writes it from raw SVG markup and says not to edit it by hand, so its double-quoted strings (escaping the SVG's own double-quoted attributes) are the generator's choice, not a drift to fix.

No app/ file needed a reformat for indentation — it was already uniformly tab-indented. A small number of files were still double-quoted; those were fixed with an ordinary `eslint --fix`, landed as its own pull request ahead of this gate (#1232's history has both).

## Typecheck: which trees are gated, and by what

`.claude/hooks/` and `scripts/` had no typecheck gate at all until #1335 — `app/`'s `svelte-check` and `api/`'s `go build`/`go vet` each typecheck their own tree, but nothing ran `tsc` over these two. The root `tsconfig.json` has no `include`, so `tsc -p tsconfig.json` walks the whole repo: it typechecks `app/` and `gcp-dashboard/` a second time under settings neither tree's own `tsconfig.json` uses, and it fails on unrelated `app/e2e/*.ts` Playwright/DOM-lib errors that are someone else's tree's problem. `tsconfig.tooling.json` at the repo root extends the root config's strict settings (including `noUncheckedIndexedAccess`, which is what caught #1335's type errors — sixteen of them across four files once the scope was narrowed and actually run, not only the three the issue named) but replaces `include` with exactly `.claude/hooks/**/*.ts` and `scripts/**/*.ts` — the two trees with no gate of their own, plus whatever files they import (`tsc` follows imports, so a shared helper like `app/e2e/ports.ts` enters the program too).

`bun run typecheck` runs it (`bun check --no-script -p tsconfig.tooling.json`; `tsc` until #3729); the CI `format` job runs the same command as its `Typecheck` step, and step 5 of the pre-commit hook above runs it locally whenever a file in either tree is staged.

## Bun APIs in the tooling trees

Bun runs every `.ts` file under `scripts/` and `.claude/hooks/`: `.claude/settings.json` starts each TypeScript hook with `bun`, and the `scripts` CI job runs `bun test scripts/`. So these files use Bun's own APIs (`Bun.file`, `Bun.write`, `Bun.spawn`, `Bun.spawnSync`, `Bun.$`, `Bun.env`, `import.meta.dir`), the same rule `app/eslint.config.js` sets for `app/scripts/` (#452). The repo root has no ESLint, so `scripts/node-imports.test.ts` enforces it (#3354). It reads every import form, including type-only, re-exports, `import()` and `require()`, and fails on each `node:` import it finds, naming the file and line. It runs in the `scripts` CI job with the rest of `bun test scripts/`, and as step 6 of the pre-commit hook.

Where Bun has no equivalent, the import stays and its specifier line ends with the override and the call Bun lacks:

```ts
import path from 'node:path'; // node-import:ignore: path.join/resolve; Bun has no path API
```

A marker with no reason fails like no marker. "Not converted yet" is not a reason. The usual ones are `node:path`, `node:os` (`tmpdir`, `homedir`), and `node:fs` for what `Bun.file` does not do: `mkdtemp`, `rm`, `utimes`, `symlink`, `stat`, `readdir`, and sync reads inside a function that has to stay sync.

## `docs/`: the specs that read it run in their own CI job

A PR that changes only `docs/` or a root `*.md` file skips CI's `api` and `app` jobs ([#1466](https://github.com/markgoho/doula-cloud/issues/1466)), so the specs that read `docs/` cannot live only inside `app`'s suite. CI's `docs` job runs them on every PR: `app/src/lib/prose.usage.spec.ts`, `adrNumbers.usage.spec.ts`, `testPlans.usage.spec.ts` and `spelling.usage.spec.ts`. To run the same set locally, from `app/`: `bunx vitest --run --project server src/lib/prose.usage.spec.ts src/lib/adrNumbers.usage.spec.ts src/lib/testPlans.usage.spec.ts src/lib/spelling.usage.spec.ts`. A new spec that reads `docs/` goes on that job's list in `.github/workflows/ci.yml`; the rules for the skip itself are in [`docs/agents/worktree-flow-reference.md`](../agents/worktree-flow-reference.md), "Enforcement".

## The memory this gate costs, and why the browser pool is capped

The gate above is the heaviest thing this repo runs locally, and the reason is not obvious from its name: `app/vite.config.ts` runs its `client` project in **browser mode**, so `test:unit:coverage` starts headless Chromium. The browsers belong to the pre-push gate, not to the e2e suite the gate deliberately excludes.

Vitest sizes that pool as `Math.min(12, ncpu - 1)` — a guard against the main thread choking, with nothing in it that asks what memory is free, and nothing that knows how many other sessions are doing the same thing. Several Claude sessions run against this repo at once ([`docs/agents/worktree-flow.md`](../agents/worktree-flow.md)), each free to commit whenever it likes. On a 24 GB machine whose non-repo residents (a browser, the `claude` processes, the Podman VM) already come to ~10 GB, two uncapped gates at ~7 GB each do not fit, and the harness kills the commit with "system is running low on memory". That was [#935](https://github.com/markgoho/doula-cloud/issues/935).

So the `client` project pins `maxWorkers` to `Math.min(6, availableParallelism() - 1)`. Measured on an idle 14-CPU machine:

| Renderers | Peak (browsers + Vitest) | Wall time |
| --- | --- | --- |
| 12 (Vitest's default here) | ~7.0 GB | 17.4s |
| **6 (what we pin)** | **4.9 GB** | **16.3s** |
| 4 | 4.5 GB | 18.0s |

Compare warm runs only. The first run of a session pays a cold Vite transform (`transform 38s, import 87s` against ~4s and ~22s once warm) and takes about 20s at any worker count; a cold run measured against a warm one will credit the cap with roughly 4s it did not earn.

Memory is the reason for the cap, and it is the column that moves: browser RSS falls from ~6.0 GB to ~4.0 GB. Wall time is roughly a wash — about a second, plus a real drop in CPU time (111s to 78s) from no longer oversubscribing 14 cores. Six is chosen because it costs nothing in speed, not because it buys any.

It is clamped rather than a bare constant so CI's worker count is untouched: a 4-vCPU `ubuntu-latest` runner already resolves to 3, and a constant 6 would have raised the parallelism there. The `groupOrder` split below *does* apply in CI, where the two projects previously overlapped — measured at no cost, with the `app` job at 4m20s against 4m11s and 4m39s for the two preceding trunk runs.

Two things to know before you change it:

- **`--maxWorkers` on the command line will not override this.** The browser pool reads the project's own `maxWorkers`, not the root config's. A run with `--maxWorkers=4` still spawns 12 renderers. Edit the `client` project in `app/vite.config.ts`.
- **The `server` project carries `sequence: { groupOrder: 1 }` because of this cap.** Vitest refuses two projects that share a `groupOrder` but disagree on `maxWorkers`. Splitting them is a second memory win, not a formality: the Node forks no longer overlap the Chromium renderers, so the run has one peak instead of two stacked together.

### Only one session runs this step at a time

Capping one run does not coordinate several. Two concurrent gates fit (~10 GB of headroom used); three do not, because roughly 3.5 GB per gate is fixed cost that no worker count removes — so lowering the cap further buys no third run, and only admission control does. Up to 19 worktrees run at once ([`docs/agents/worktree-flow-reference.md`](../agents/worktree-flow-reference.md)), each free to commit whenever it likes, so three at once is the ordinary case rather than the edge one. That was [#936](https://github.com/markgoho/doula-cloud/issues/936).

`scripts/gate-lock.ts` wraps the `test:unit:coverage` step in a machine-wide exclusive lock: `bun scripts/gate-lock.ts -- <command>`. A second session waits and says so — one line naming the holding worktree, its pid, how long it has been running, and how many pushes are ahead in the queue, repeated every 15 seconds so the push reads as queued rather than hung. `gofmt`, `check` and `lint` are cheap and stay unlocked. The wrapped command runs from `scripts/hooks/pre-push` since #3189.

The lock is a directory created with a non-recursive `mkdir`, which is the atomic test-and-set; macOS ships no `flock` binary, which is why this is a bun script and not a shell one-liner. It lives in the **git common directory** (`$(git rev-parse --git-common-dir)/pre-commit-gate.lock`), which every worktree of this checkout resolves to the same path — a per-worktree `.git` would give each session a private lock and coordinate nothing.

**Waiters are served in the order they arrived** ([#4042](https://github.com/markgoho/doula-cloud/issues/4042)). Each one creates an empty file in `pre-commit-gate.lock.queue`, beside the lock, named `<number>-<pid>` and numbered one past the highest there. Only the waiter with no live ticket ahead of it tries for the lock. The order comes from the number, never from a clock. A ticket goes when its waiter takes the lock or is interrupted (`SIGINT`, `SIGTERM`, `SIGHUP`), and the next waiter to poll removes the ticket of a process that is gone. A ticket whose pid was reused, or whose process is suspended, looks alive, so the waiter behind it removes it after the lock has stood free for 30 seconds with that ticket at the head. The queue decides only who may try: the lock's `mkdir` still decides who runs, so a wrong queue can cost a push its turn but cannot start a second run.

The number of runs allowed at once is `MAX_CONCURRENT_RUNS` in the script, which is one ("Two at once, measured" below says why). `GATE_LOCK_LIMIT` in a push's environment overrides it for that push, which still waits for its turn in the queue. With a limit of two, the second run holds `pre-commit-gate.lock-2`, and the waiter at the head takes whichever is free.

**Every path through it fails open**, because a gate that wedges every commit is worse than the memory pressure it prevents:

- **The owner is gone.** The holder's pid is checked with signal 0 on every poll; a killed session's lock is reclaimed at once, with no waiting on any threshold. `EPERM` counts as alive — only `ESRCH` proves a process dead.
- **The lock has gone quiet.** A holder touches the lock directory every 5 seconds for as long as its command runs, so `STALE_LOCK_MS` (5 minutes) measures *abandonment*, not duration — 60 consecutive missed beats. Without the heartbeat this would be a run-time limit, and a gate queued behind two others on a pressured machine would have its lock taken while it was demonstrably still working. It only ever fires on a lock this script did not finish writing; a holder that was killed is caught by the liveness check above, which needs no threshold.
- **Reclaiming is single-winner.** A stale lock is taken by `rename`, not `rm -rf`. Two waiters that both judge the same lock stale would otherwise both end up running — the first removes it and takes a fresh one, the second deletes *that* and takes one too. Only one rename can succeed; the loser gets `ENOENT` and goes round the loop. For the same reason a holder releases its lock only on positive proof that the lock is still the one it took (an owner file naming its own pid), never on the absence of proof. The directory's inode is the obvious cheaper receipt and does not work: APFS reuses the inode a removed directory just gave up.
- **The queue is unusable.** A queue directory that cannot be created, read or written: the waiter prints `gate-lock: waiting without a place in the queue (…)` and polls for the lock in no order, which is what every waiter did before #4042. A name in there that is not a ticket is ignored, and a waiter whose own ticket was removed puts it back under the same number.
- **The wrapper itself is optional.** `scripts/hooks/pre-push` resolves it from `$0` (the hook's absolute path in the main checkout, since `core.hooksPath` is absolute) rather than the committing worktree's cwd, and runs the step unwrapped if the file is not there. A worktree branched before this landed still commits.
- **Anything unexpected.** No git directory, an unwritable parent, a lock that cannot be reasoned about: the wrapper prints `gate-lock: running without the lock (…)` and runs the command.

**Landing this is not the same as switching it on.** `core.hooksPath` is absolute into the main checkout, so every worktree runs *main's* `scripts/hooks/pre-commit` and therefore *main's* `scripts/gate-lock.ts`. Until main's own tree carries both, the hook's `-f` fallback runs the step unwrapped everywhere — by design, but it means the lock starts working only once main's `trunk` has fast-forwarded past the merge. `.claude/hooks/sync-trunk.ts` does that on `SessionStart`, so in practice it is live from each session's next start.

Two escape hatches, for when you do not want to wait:

```sh
# Run this push's gate with no lock at all.
SKIP_GATE_LOCK=1 git push

# Clear a lock by hand. Almost never needed -- a dead owner is reclaimed
# on the next poll and a stale one after 5 minutes -- but this is the
# command if you want it gone now.
rm -rf "$(git rev-parse --git-common-dir)/pre-commit-gate.lock"
```

The queue needs no clearing by hand. Deleting its directory is harmless: each live waiter puts its ticket back.

Measured on the same 14-CPU / 24 GB machine as the table above, warm, sampling every 500 ms. The full record, including how the run was driven, is on [#936](https://github.com/markgoho/doula-cloud/issues/936).

| | Peak whole gate | Peak Chromium | Renderer processes | Free-memory floor |
| --- | --- | --- | --- | --- |
| One gate | 6.00 GB | 4.78 GB | 12 | 34% |
| **Three concurrent gates, locked** | **7.33 GB** | **6.22 GB** | **12** | **34%** |
| Three concurrent gates, unlocked | ~18 GB (projected) | ~14 GB | 36 | — |

Three sessions committing at once cost about a fifth more than one, not three times — they run one after another, finishing at +21s, +43s and +78s, each waiting on the previous one's lock. The overshoot above a single gate is the tail of one run's browsers exiting while the next starts, and the number that matters is the free-memory floor: identical at one gate and three.

The unlocked row was deliberately **not** reproduced. Doing so means intentionally exhausting memory on a machine with other live agent sessions mid-commit, and the figure is already known from the per-gate one: ~18 GB against the ~10.5 GB of non-repo residents #936 measured is well past 24 GB, the same arithmetic that killed a commit at two *uncapped* gates in #935.

**Do not read the renderer count as a worker count.** A single capped gate was observed at both 6 and 12 `--type=renderer` processes across runs of the same command, so the number does not map one-to-one onto the `maxWorkers` cap of 6 and the reason for the spread was not chased down. Compare it against the one-gate row above, never against the cap. [#937](https://github.com/markgoho/doula-cloud/issues/937) sized Playwright's workers without it for exactly this reason — it took the worker count from Playwright's own `Running N tests using M workers` line and the cost from sampled RSS, and [`e2e.md`](e2e.md)'s "What the e2e suite costs, and why its workers are capped" is what that measured.

### Two at once, measured: the limit stays at one

The table above is from a 24 GB machine. Work has since moved to one with 16 CPUs and 47 GB for WSL, so two gates at once was measured there on 2026-12-22 ([#4042](https://github.com/markgoho/doula-cloud/issues/4042)). Other sessions were working throughout, so the load average is part of each row. Each pair is one run started with `SKIP_GATE_LOCK=1` beside the real push that held the lock, and the two did not start together.

| | Run time | Peak memory of one gate | Load average | Failed tests |
| --- | --- | --- | --- | --- |
| One alone, first | 242s | 6.4 GB | 16 | 0 |
| One alone, second | 244s | 7.0 GB | 14 | 0 |
| Pair 1 | 475s, and 334s for the push it overlapped for 68% of its run | 6.6 GB and 7.9 GB | 32 to 38 | 0 |
| Pair 2 | 396s, and 372s for the push it overlapped for 81% of its run | 7.6 GB and 7.0 GB | 19 to 30 | 0 |

- **Memory is no longer the limit.** At least 21 GB stayed available through both pairs.
- **CPU is.** One gate alone already keeps the load average near the 16 CPUs. Counting only the time they overlapped, the two pairs did 1.11 and 1.19 times the work of one gate alone, and each run took 1.4 to 2 times as long.
- **Reliability is not shown.** No test failed, but four runs cannot show that failures stay as rare. The failures seen under load are spec timeouts, and a run at half speed is closer to every timeout. One failed push costs a whole extra run, so about one more failure in seven would cancel the gain. #4118 later traced the bursts of these timeouts to the disk, not the CPU: Chromium kept its shared memory in files under `/tmp`, and a busy disk stopped every page's frames for seconds at a time. `app/vite.config.ts` now keeps it in `/dev/shm`, except on CI, where the runner caps `/dev/shm` for each user (#2190). This table was measured before that change.

A gain that small also makes the wait longer for a pair of pushes: they finish at about 243s and 486s one after the other, and both at about 400s together. So `MAX_CONCURRENT_RUNS` stays at one. Measure again if the gate gets lighter on CPU or the machine gets more of them.

The memory columns come from two instruments: the run started for the measurement was in its own cgroup (anonymous and shared memory), and the real pushes were sampled every 3 seconds as the proportional set size of their process tree. A real push counts as having no failed test because its `git push` went through.

### When a commit is killed for memory

The failure looks like a hung or killed commit, not a test failure, so check the machine rather than the diff:

```sh
# What the test browsers are costing right now. `grep -i chrome` is no use
# here -- it also matches your own browser. ms-playwright is the giveaway.
ps -Ao pid,rss,command | grep ms-playwright | grep -v grep

# How many renderers are live -- this is the number the cap controls.
ps -Ao command= | grep ms-playwright | grep -v grep | grep -c -- --type=renderer

# Current pressure. Prefer this to `sysctl vm.swapusage`: macOS never
# shrinks its swap-used counter, so a high figure there is a record of the
# worst moment since boot, not a reading of now.
memory_pressure | tail -3
```

If renderers from another session are live, wait rather than kill them — they exit on their own and the memory comes back. A fix that races another session is worse than the wait.

## Coverage: 100% line coverage, with justified exceptions

Both `api/` and `app/` are gated at 100% line coverage in CI. A line that genuinely can't be exercised by a test (e.g. `log.Fatal` on listener startup failure) needs an inline comment justifying the exception — it is not left to ad-hoc PR discussion.

**`api/` (Go):** mark the line, or the `if` guarding it, with a comment containing `coverage:ignore`:

```go
// coverage:ignore reason: listener startup, not exercised by unit tests
if err := http.ListenAndServe(":"+port, nil); err != nil {
	log.Fatal(err)
}
```

`api/tools/covcheck` parses the `go test -coverprofile` output and fails the build on any zero-coverage line that has no `coverage:ignore` comment directly above it or within the uncovered block. Run it locally:

```sh
cd api
go test ./... -coverprofile=coverage.out
go run ./tools/covcheck -profile=coverage.out -module=doula-cloud/api -skip=doula-cloud/api/tools/
```

CI runs the same two commands in the shards of its `api-test` job ([#3899](https://github.com/markgoho/doula-cloud/issues/3899)). `tools/testshard` deals out the packages `go list ./...` names, balanced by how many `Test` functions each one has, and covcheck judges each shard's own profile. That is the same gate as one run: a package's lines are counted only by its own tests, so no shard can cover a line for another. To add a shard, add a number to `api-test`'s matrix.

`tools/covcheck` itself is still tested (`go test ./...` runs its unit tests same as any other package) but excluded from the coverage *requirement* via `-skip` — it's dev tooling, not shipped application code.

"Directly above" means above the block as Go 1.26 reported it, which is how every marker in the repo is placed. Go 1.27 reports the same code in different shapes: an `if` body's block starts at its first statement rather than on the brace line, and a straight-line block is cut into pieces at each comment line. covcheck maps a 1.27 profile back onto the 1.26 blocks before judging it, so the marker above the `if` keeps working and nothing moves ([#1409](https://github.com/markgoho/doula-cloud/issues/1409)). One real difference remains: 1.27 counts some lines on their own that 1.26 folded into a neighboring covered block, so a genuinely unreachable line can appear for the first time. That one needs its own marker.

**`app/` (SvelteKit + Vitest):** Vitest's `istanbul` coverage provider has this built in — use `/* istanbul ignore next */` (or `/* istanbul ignore start */` / `/* istanbul ignore stop */` for a range), with a trailing reason comment. Istanbul rather than v8, because v8 coverage needs the V8 engine and Bun runs on JavaScriptCore; istanbul instruments the code, so it counts the same on either runtime. It counts more than v8 did: every default argument and both sides of every `&&` are branches, and a test takes each one. A branch the Svelte compiler wrote is not one of ours, though: `{text}` compiles to `text ?? ''`, a snippet parameter to a default argument, `<select value={x}>` to a change check. `app/vitest.coverage.ts` and `ops/vitest.coverage.ts` wrap the provider with `scripts/svelte-generated-branches.ts`, which drops those by the source text they map to, so a component needs no hint for them; a hint in a `.svelte` file is for a branch its own source writes. The 100% threshold is set in `app/vite.config.ts` under `test.coverage`, scoped to `src/lib/**` — the code Vitest unit-tests. `src/routes/**` is exercised by the Playwright e2e suite instead, but that suite does not currently collect coverage, so route code has no coverage gate yet. As route code accumulates real logic (beyond markup), instrumenting the e2e run's coverage and merging it into the same threshold is the follow-up; until then the 100% gate is honest about covering `src/lib/**` only, not all of `app/`.

### The `app/` gate over CI's shards

CI splits the unit suite over the shards of its `app-unit` job and judges coverage once, in `app-coverage` ([#4091](https://github.com/markgoho/doula-cloud/issues/4091)). Each shard runs `bun run test:unit:coverage --shard=<n>/<of> --reporter=blob` and uploads what it covered; `app-coverage` runs `bun run test:unit:coverage --merge-reports` over the blobs. The wrapper in `scripts/svelte-generated-branches.ts` makes that the same gate as one run. A shard neither fails a threshold nor reports the files it did not load. The merge adds every file no shard loaded as uncovered, which Vitest's own merge does not do, so a file with no spec still fails. Locally the suite is one run, as before. To add a shard, add a number to `app-unit`'s matrix.

### What the shared CI caches hold, and who writes them

A repository has 10 GB of Actions cache, and the oldest entry goes when it is full. Only trunk writes the two large kinds: Go's module and build caches (`.github/actions/setup-go`, a new one each UTC day) and `api/`'s image layers. A pull request reads trunk's and writes neither, because no other pull request could read what it wrote. The Go tests run with `-count=1`, so a restored build cache never answers for a test.

## Reading a failed CI run

Find the failed job, then read its log through the API. `gh run view --log-failed` serves the latest attempt of each job, so after a re-run it can show a log that is not the one that failed; the job's own log by id does not have that problem. The log holds terminal escape sequences, and `gh api` refuses to print it until you pass `--allow-escape-sequences`:

```sh
gh api repos/markgoho/doula-cloud/actions/runs/<run id>/jobs --jq '.jobs[] | select(.conclusion == "failure") | .id'
gh api repos/markgoho/doula-cloud/actions/jobs/<job id> --jq '.steps[] | select(.conclusion == "failure") | .name'
gh api repos/markgoho/doula-cloud/actions/jobs/<job id>/logs --allow-escape-sequences
```

A job that hits its `timeout-minutes` reads as canceled, not failed, so the first two filters find nothing. Put `"cancelled"` in place of `"failure"`, and read who stopped it: <!-- spelling:ignore: the value GitHub's API sends -->

```sh
gh api repos/markgoho/doula-cloud/check-runs/<job id>/annotations --jq '.[].message'
```

A run that is red once and green on a re-run of the same commit is a flake, and the fix is to the test or the job's resilience, not another re-run. Whether a trunk run proves a merge's `migrate` and deploys is in [`docs/agents/worktree-flow-reference.md`](../agents/worktree-flow-reference.md), "What a green PR does not prove".
