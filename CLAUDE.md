This is a project called DoulaCloud, one word (ADR-0050). It includes a Svelte application (`app/`), a SvelteKit static marketing site (`site/`, ADR-0051), the Platform operator's SvelteKit app at ops.doula.cloud (`ops/`, ADR-0062), and `gcp-dashboard/`, a local-only GCP spend tool that is never deployed (see its `README.md`).

**The price is per birth, never "per client"** (#4022): a Credit covers one Engagement, however many babies, so a past Client's next baby is another Credit. Postpartum care added for a birth that already has care is not (ADR-0090).

## Status: pre-launch

**DoulaCloud has not launched. It has no users, and no production data.** The target launch is **January 2027**.

This changes how findings are handled:

- **Everything found will be fixed before launch.** A missing capability is work not yet done, not a defect to triage against a live system.
- **Do not rank work by user impact or severity.** There are no users to impact. Where order matters at all, it is because one piece of work depends on another, not because one gap hurts more. Do not spend a session producing a priority ranking unless asked for one directly.
- **There is no backwards compatibility to preserve** and no migration of live data to plan. Schema and API changes are cheap right now, and get expensive in January.
- Nothing is in front of a customer, so a broken or absent path is not an incident.
- **A change to the Terms or the Privacy Policy takes effect when it merges**, until the first Practice that is not for testing signs up, which can be after launch. Never date one ahead. See "Until the first customer" in `docs/adr/0053-a-practice-agrees-through-its-owner-and-a-change-that-matters-asks-again.md`.

## Cross-cutting expectations

Every feature carries these. They are not separate work items, they are not ranked against the feature, and no ticket has to ask for them.

- **Audit trail.** A user must be able to answer "how did this thing come to be?" — who sent the invoice, when a person accepted an invitation, when an employment type changed. Anything that changes state records who did it and when. Design each feature so that question has an answer; the shape of the record is the feature's own choice.
- **Accessibility.** What is built is usable by everyone who has to use it.
- **Performance.** What is built stays quick under a real Practice's data and on a slow connection, not only a fixture's on a fast one. When the signal drops, the app is offline-maybe: the service worker precaches the app shell, a doula reads her Clients and writes Visits and Messages with no signal, and money stays online. See `docs/adr/0059-going-offline-is-adopted-for-its-principles-and-the-app-is-offline-maybe-by-launch.md` for what is kept on the device, the guard on it, and how a slow and an absent connection are checked.
- **Security.** What is built refuses what it should refuse, at the boundary that can actually enforce it.
- **Layout.** What is built adapts intrinsically to the space it is given, never to a device it assumes it is on. Every screen is complete and usable from 320px up, and a component behaves correctly wherever it is placed — full page, narrow column, or embedded in a Practice's own website. **Choosing a component is a layout decision**: whoever picks one owns what it does at 320px with a real Practice's content in it, even on a screen that writes no CSS at all. See `docs/adr/0024-layout-is-intrinsic-and-320px-is-a-conformance-commitment.md` for the mechanism and `docs/adr/0025-layout-is-verified-across-the-continuum.md` for how it is checked.
- **Time.** What is built reads the current instant through `api/internal/clock` (`clock.Now(ctx)`, or an injected `clock.Clock` for a struct that already carries one, such as `outbox.Worker.Now`) rather than calling `time.Now()` directly, so a future simulation run can move it; `api/.golangci.yml`'s `forbidigo` rule fails the build on a new bare `time.Now()` outside a documented exemption. See #773 for the seam and the exemptions it drew.

## Language: American English

Everything in this repository is written in American English — identifiers, comments, test-failure messages, documentation, and copy a person reads on screen. "color", not "colour"; "behavior", "center", "recognize", "offense". <!-- spelling:ignore: the rule has to name the spellings it forbids -->

Exceptions exist only where the word is part of something we do not own: a CSS keyword, an HTML attribute value, a third-party API or identifier, or a verbatim quotation of an outside source. Each one stays on the line it is on with `spelling:ignore` and the reason beside it.

One family is checked the other way round. British English doubles a final `l` before `-ed`/`-ing` whatever the stress, American English only on a stressed final syllable or a base word already ending in `ll`, so the gate treats every `-alled`/`-elled`/`-alling`/`-elling` word as British unless it is named in the spec's `KEEPS_ITS_DOUBLE_L` allowlist. An American word the allowlist has not met yet — "preinstalling", "rappelled" — is a missing allowlist entry, not an exception: add it there beside the words it belongs with, rather than reaching for `spelling:ignore`, which would silence every other rule on that line too.

`app/src/lib/spelling.usage.spec.ts` enforces this over `app/src`, `app/e2e`, `site/src`, `ops/src`, `ops/e2e`, `api/`'s Go source, and the hand-written documents — every Markdown file under `docs/` and every one at the repo root — with one word list for all of them, and fails the build on a new British spelling; it reads the `spelling:ignore` marker as the deliberate override. In a Markdown document the marker is an HTML comment on the same line, `<!-- spelling:ignore: the reason -->`, and the reason names whose words they are: a verbatim quotation of a book, a statute or a GOV.UK page, a third party's title, a proper noun. A blockquote is not exempt because it is a blockquote, and neither is a dated Run log entry in a test plan: an old entry keeps the words it was written with and takes the marker, and a new one is written in American English. CI's `docs` job runs the spec, so a docs-only PR is held to it too. A few things are outside the sweep because none of them can carry a marker: `bun.lock`, which is generated; everything under `docs/research/transcripts/`, which is verbatim auto-generated captions; and `api/db/migrations/`, whose already-applied files goose never re-runs once a version is recorded as applied — so an edited SQL statement would silently disagree with what already ran against the database for anyone who has already run it, while an edited comment is harmless, since goose never reads or stores one.

## Agent skills

### Git flow: worktree + PR, not a direct push to trunk

Default to one worktree per unit of work, landed via a PR with squash auto-merge — not a direct push to `trunk`. See `docs/agents/worktree-flow.md` for the exact commands, and its sibling `docs/agents/worktree-flow-reference.md` for what gets provisioned automatically, what enforces the flow, and the cleanup pruner. Rollout note: the local edit-block hook and the GitHub ruleset that make this a hard requirement are rolling out in stages — until both are confirmed active, treat this as the default to follow by choice, not yet as something that will refuse a direct trunk push.

### Issue tracker

Issues live in GitHub Issues for markgoho/doula-cloud, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage state

Triage state lives on the Status field of the [DoulaCloud Project](https://github.com/users/markgoho/projects/5), not on a label. See `docs/agents/triage-labels.md` for the role-to-value mapping and `docs/agents/issue-tracker.md` for how to read and write it.

### Domain docs

Single-context — `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Literature

A book is evidence, and only the founder's recorded decision turns it into a rule. Until a book's read-back is on trunk, nothing cites it; until a value ADR or an adopt-or-not ADR names it, no book is the reason for anything. See `docs/adr/0041-a-book-enters-the-repo-as-evidence-and-becomes-a-rule-only-through-a-decision.md` for the decision and `docs/agents/literature.md` for the book table, the read-back template, and the review.

### Personas as agents

Asking a persona: `/ask-persona <name> "<question>"`, or one of her named agents (`@agent-hannah`, `@agent-renata`, any of the ten first names), answers in her voice from the records and cites each claim. Walking the app as a persona: `persona-walker`, which is blind, walks the screen, and `walk-evaluator`, which can see the repo, writes the friction log. See `docs/agents/persona-walk.md` for the brief that keeps the walker blind, the conditions profile, and the order.

### Prototypes

A throwaway UI prototype for the founder to review: where its route lives, the single-file hash build that makes it an artifact, and the gates it trips with their overrides. See `docs/agents/prototype.md`.

### Service patterns

The GOV.UK Design System is the default reference for any screen that asks a person for something or reports a failure — the decision, never the markup or the look. See `docs/adr/0021-govuk-is-the-reference-for-service-patterns.md` for the rule and `docs/design/govuk-alignment.md` for the pattern-by-pattern table. Check the table before building such a screen; a departure needs a recorded reason.

### Navigation

Which control a screen uses to get around: side nav, list with a panel, filter, view switch, tabs or overview page. Each has a test, and a page has two levels at most. Read before adding any of them or a new screen. See `docs/adr/0089-what-a-press-changes-decides-how-a-screen-is-navigated.md`.

### Components

Read before adding a component, a variant, or a Template to `app/src/lib/components/`. `docs/adr/0018-templates-are-a-design-system-layer-with-two-named-exits.md` holds the four tiers, the naming rule and the bar for when a new component or variant is made (its 2026-10-25 amendments). `docs/design/workflow.md`, "Carrying a design into code", is the procedure.

### Copy

The Voice section of `docs/design/brief.md` is the rule for every line a person reads on screen. Read it before writing or changing one. In short: no third-person pronoun for anyone, "you" and "your" for the reader, a clear label with at most one short line under it, a line a person would say aloud, and the words a doula or a Client has said in place of ours. **On an app screen, no narrative: a fact is a name, a short status, or a label and its value, never a sentence** ("Millie Boyd" with "4 new messages", not "Millie Boyd is waiting for a reply"; Voice rule 10). `app/src/lib/copy.pronoun.usage.spec.ts` enforces the pronoun rule; `app/src/lib/copy.secondPerson.usage.spec.ts` enforces the narrow set of impersonal forms it can find ("owed" and "the Client" on a screen the Client reads, "Staff member" on the signed-in person's own account screen, "Staff" followed by a verb on any screen); `app/src/lib/copy.domainNoun.usage.spec.ts` enforces a record's capital ("this Practice") on Staff and signed-out screens, and lowercase contract, invoice and birth plan on a screen a Client reads; `voice:ignore` and a reason on the line is the deliberate override; the remainder is checked in review.

### Copy review

How a site page is written, before any line of it: one reader, that reader's problem first, and what the product does last. The rule is `docs/adr/0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md`, and "How a page is written now" in `docs/marketing/message.md` is the working version, for ads, emails, captions and listings too. Every line a person reads on the marketing site, and the copy documents it is transcribed from, goes through two passes: a reviewer agent that did not write it, before it merges, then the founder reading it aloud, after. The pull request auto-merges like any other and never waits for the read-aloud. Four invented doulas who haven't signed up also read a changed page cold, which never holds up a merge (`docs/readers/README.md`). See `docs/agents/copy-review.md` for what is covered, the checks, the list of tells, and the record a pull request carries.

### Help

The public guide to the Staff app at `doula.cloud/help`. A daily run brings Help in line with trunk, so do not edit Help in the pull request that changes the app; but a new Staff screen names its Help page in the app's one table of them, `app/src/lib/helpPage.ts`, and a test fails until it does. What the daily run does, step by step: `docs/agents/help-daily-run.md`. To write, review or correct a page of Help, a line the founder struck included, follow `docs/agents/help-writing.md`. See `docs/adr/0087-help-explains-the-staff-app-to-one-reader-at-a-time-and-a-daily-run-keeps-it-true.md`.

### The Q&A's answers

A change to what the Q&A at `/ask` is told, the models it asks, its Facts file or its test set runs the answer check before it merges. See `docs/agents/answer-check.md`, and `docs/agents/qa-daily-check.md` for the scheduled task that keeps the Facts file true.

### Testing

100% line coverage gate (with justified inline exceptions), the Podman-based test infra for `api/` and `app/`, and goose migrations. See `docs/testing.md`.

### Environment variables

Every variable the BFF reads, and what it holds locally, in CI, and on Cloud Run — including the Stripe test-mode setup and its two webhook surfaces. See `docs/environment.md`.

### Flags

Turning work on or off in production for everyone, one Practice, or a Segment, from ops. Read before adding or removing a Flag, or gating anything behind one. See `docs/flags.md`.

### API design

Go BFF HTTP endpoint standards (DTOs, contract stability, idempotency, cursor pagination, rate limits, error structures). See `docs/api-design.md`.

