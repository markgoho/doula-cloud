# Build brief, round 1 of the second Engagement record climb (#2755)

Every builder reads this, then its own cluster in the design call: `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/surfaces/engagement-record-design-call-r5.md` (the "design call"; read your cluster's row in "Build clusters" and every numbered item it names, in full, including each item's **Hold still** list). The rubric the build is graded by: `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/rubrics/engagement-record.md`.

## Where you work

You are in your own git worktree. First command: `git rebase climb/2755-engagement-record-second-climb` (a local branch; it holds the clusters already landed). If that fails, stop and report. Commit your work on your own branch with `TZ=UTC git commit` through the pre-commit gate (never `--no-verify`), explicit pathspecs, one or more commits, each message a plain sentence saying what changed for a person, ending with the line `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. Do not push, do not open a PR, do not touch any other worktree or branch. Leave your worktree clean (`git status --short` empty) and report your branch name and commit SHAs.

## Rules

- Touch only your cluster's files (and their specs and tests). If you need a change in another cluster's file or a new shared helper, do not make it: say so in your report.
- The shell hook takes one plain command per call with absolute paths: no `cd x && y`, no heredocs, no `export`. Put multi-line content in a file with the Write tool. `bun`/`bunx`, never npm.
- Foreground only. No background commands, no agents. If you start a dev stack to look at your work (`bun run --cwd <your worktree>/app dev:full`, with `TESTCONTAINERS_RYUK_DISABLED=true`; your worktree has its own ports, read `.port-offset`), stop it before `bun run check` or a commit (both kill it) and before you finish. Stop only what you started. The demo password for every seeded person on a local stack is in `app/scripts/demo-practice.ts`.
- Browser, if you look: Claude in Chrome only (never chrome-devtools MCP), your own new tab, never resize the window; read a narrow or exact width in a same-origin iframe of that size. Close your tab.
- American English. No third-person pronoun in copy; "you" for the reader; the exact words in the design call are the words. Copy gates: `app/src/lib/copy.*.usage.spec.ts`.
- No comment in code unless a reader could not work without it. No hardcoded color, size or space in a component: tokens only (`app/src/lib/styles/tokens.css`).
- Svelte 5 runes; use the svelte MCP autofixer on each `.svelte` file you change. Layout is intrinsic (container queries, no viewport query without a recorded reason), complete from 320px.
- Go: `clock.Now(ctx)`, never `time.Now()`; `golangci-lint run` in `api/` before you commit; tests use the Podman test infra (`docs/testing.md`; set `DOCKER_HOST` and `TESTCONTAINERS_RYUK_DISABLED=true` on each command that needs them, as that file says).
- The gate holds 100% line coverage with justified exceptions: every line you add is tested. Specs assert `toBeVisible`, not `toBeInTheDocument`. No spec that restates CSS. Grep `app/e2e` for any role, name or copy you change and update the selector.
- A new component or a new option on a shared one: read `docs/adr/0018-templates-are-a-design-system-layer-with-two-named-exits.md` first, and add its story or spec as its siblings have.
- Before you finish: `bun run --cwd <your worktree>/app check`, the specs for your files, `bun run --cwd <your worktree>/app dupes:check` if you added a file, and for Go `go -C <your worktree>/api vet ./...` plus the package tests.
- Time budget: 50 minutes. If you are not done, commit what is whole, and report exactly what is left.

## Corrections to the design call (these win over its text)

1. **The focus rule (item 7).** An in-place form or confirm puts focus on its heading, its first field the next Tab stop. A form that is one typed answer, opened by pressing to write it (a Visit's notes, the reply, one Care Plan answer), puts focus in that field. **A dialog that asks fields puts focus in its first field** (a native `dialog` does this; "Record payment" does it today: keep it), and a dialog with no field (the Doulas dialog) on its heading. So "Offer this work" and "Mark fee paid" open with focus in their first field, and Record payment's review step ("Continue") puts focus on the review step's heading; its "Change"/"Back" returns focus to the first field. No form leaves focus on `body` or on its opener.
2. **Item 1's cause is confirmed by measurement.** With only the `visit-assignees` read held, the strip is 206px tall and draws a fourth act, "Put me on this work"; landed it is 157px with three acts. Holding the Invoices read or the Birth Plan read alone moves nothing. Build item 1's decisions 1 to 5 as written.
3. **Item 2 changes a read's shape.** Before changing it, grep every consumer of the Engagement's Visits read: the app's loaders, the offline store and service worker (ADR-0059 keeps Visits on the device), the portal, `app/e2e`, the demo seed and the scripts under `app/scripts/`. Change each or say why it is untouched.
4. **Item 11's `paid` field** needs a test that another Doula on the same Engagement, and a Doula with no fee, never receive it.
5. **Item 20g makes every `Dialog`'s action row stay in view.** Every dialog consumer in the app and its e2e selectors are in that change's hold-still list: list them in your report with what you checked.
6. **Founder decisions not yet made:** the labels "Care phase" and "Mark care complete" stay; Add a Visit keeps its one date-and-time question. Build the versions the design call marks "Build that does not wait".

## Report (≤ 200 words)

Branch and SHAs; each decision number with built / not built and why; every "Verify at build" you ran and what it showed; anything you needed from another cluster; the checks you ran with their results; anything you are not sure of.
