# The design workflow

How a screen goes from a ticket to Svelte on trunk, and how a visual decision gets made along the way.

The decisions behind this are [ADR-0019](../adr/0019-pen-dev-is-the-working-surface-and-code-is-the-truth.md), which made the code the truth, and [ADR-0061](../adr/0061-pen-dev-is-left-and-a-screen-is-designed-on-a-prototype-and-the-rendered-page.md), which left the pen.dev canvas, and [ADR-0063](../adr/0063-impeccable-is-adopted-a-screen-is-improved-by-blind-rubric-rounds-and-the-staff-app-looks-like-its-category.md), which adopted the Impeccable design skill and the rubric rounds. This document is the procedure, and it is expected to change as we learn. The ADRs are not.

Everything obeys [the design brief](brief.md). A screen that wants to depart from the brief changes the brief first.

## The pieces

| | What it is | Where it lives |
|---|---|---|
| `app/src/lib/styles/tokens.css` | Every color, type, space and radius value the app uses. The machine-readable truth. | Trunk. |
| `app/src/lib/components/**` | Atoms, molecules, organisms and Templates. The definition of every piece of UI. | Trunk. |
| The style guide, `app/src/routes/style-guide/` | One page per component, mounted with hostile content. What the continuum check sweeps. | Trunk, DEV only. |
| `PRODUCT.md` and `DESIGN.md` | The design context the Impeccable skill reads: the product truth, and the built system described from the code. Canonical records and `tokens.css` win where they disagree. | The repo root. |
| `.impeccable/` | Impeccable's project state: surface briefs, the direction-round sketches, every critique round, and the rubrics. | Trunk. |
| A prototype | A throwaway route on a `prototype/<issue>-<slug>` branch, built as one HTML file and published as a claude.ai artifact. | The branch, never merged. See [`docs/agents/prototype.md`](../agents/prototype.md). |

There is no design file. A drawing of a screen that the Svelte already renders is a second description of it, and the two drift. When a question is about how something looks, the answer is a rendered page, not a picture of one.

## Designing a screen

1. **Pick the Template.** A screen that instantiates `OverviewHub`, `RecordDetail`, `FormPage`, `QuestionPage`, `CheckAnswers`, `ListPage`, `DocumentPage`, `EntryPage`, `LandingPage` or `ErrorPage` is arranging regions, not inventing a page. [ADR-0018](../adr/0018-templates-are-a-design-system-layer-with-two-named-exits.md) holds the tiers and the bar for a new component or variant; [`govuk-alignment.md`](govuk-alignment.md) holds the pattern for a screen that asks for something or reports a failure. Most screens stop here and go to code.
2. **Design through Impeccable.** It is a user-level install, not part of the repo: on a fresh machine run `bunx impeccable install --user` before any design work, and to update, `bunx impeccable check`, then `bunx impeccable update --user`, then `/impeccable doctor` in this repo (ADR-0063). The `impeccable` skill reads `PRODUCT.md` and `DESIGN.md` first; keep both true, and correct `DESIGN.md` in the same PR when a token or component it names moves. Where a screen's look is open, its direction round deals the screen in several worlds as HTML sketches (`.impeccable/mocks/decision/`) and the founder picks on the rendered sketches. The Staff app's world is already chosen (the category standard, ADR-0063), so most Staff screens skip this and use the skill's shaping and finishing commands against it.
3. **Improve a screen by rubric rounds** when it is worth the cost. Write the screen's usability rubric under `.impeccable/rubrics/` from the personas' jobs before the first round (`clients-list.md` and `invoices-list.md` are the models); the craft rubric is shared. Then follow `.impeccable/rubrics/grading-round.md` from its first heading, which starts before the baseline: the demo data seeded, the climbed sibling screens read, walks, three blind graders briefed from the `grader-brief.md` template, the median per item, each fix naming the check it makes pass, and a rubric changed only when a check is wrong about the job or contradicts a recorded decision, dated at its foot. A rubric's widths are a grader's sample; ADR-0025's continuum sweep is still the gate.
4. **When one visual choice has to be made on a real screen, or a state model needs a sanity check, build a prototype.** The `/prototype` skill decides what to build. [`docs/agents/prototype.md`](../agents/prototype.md) says where it lives, how the single-file hash build makes it an artifact, and which gates it trips. Publish the artifact before asking the first question; a choice made without seeing the prototype is not a review. Show a visual choice in context, on a real screen with real content, never as a swatch or a paragraph.
5. **Record the choice** where it belongs: a token in `tokens.css`, a component or variant, a line in the brief or `DESIGN.md`, a round in `.impeccable/critique/`, or an ADR when the choice is hard to reverse and would surprise a later reader. The prototype branch stays as the record of what was compared.

## Carrying a design into code

1. **Write Svelte against the repo's own rules.** Atoms, molecules, organisms and Templates come first. Raw `<a>` and `<button>` are forbidden outside the atoms by `svelte/no-restricted-html-elements`.
2. **When the design needs something an atom cannot do, grow the atom.** Do not bypass the rule and do not hand-roll the markup. On [#411](https://github.com/markgoho/doula-cloud/issues/411) this produced a real improvement: `Link.svelte` gained an icon slot, a `current` state and a `card` variant, and landed on trunk on its own merit.
3. **When two screens draw the same arrangement of atoms, the second one makes it a component** ([#3055](https://github.com/markgoho/doula-cloud/issues/3055)). A row of acts, or short fields on one line, is a decision about layout as much as a control is, so it is not built again by hand from `cluster-l`. A form's submit and Cancel go in `FormActions`; short answers that belong together (two dates, a date beside a length, a first and last name) go in `FieldRow`. `stackedForm.usage.spec.ts` refuses a `StackedForm` whose acts are anywhere else, unless `form-actions:ignore` and a reason sit above the Button. The bar for whether two arrangements are one is ADR-0018's.
4. **Tokens come from `tokens.css`, never from a component.** A component names a semantic token; it never holds a value of its own. A new value is a new token first, and the brief says why it exists.
5. **Verify**: `bun run check`, `bun run lint`, `bun run test` in `app/`, with the coverage gate intact.
6. **Then open it in a browser**, at a desktop and a narrow width, on the real route and not only the style guide. Every ticket that skipped this missed something the whole suite passed over: `LabeledField`'s stacked orientation did not stack ([#425](https://github.com/markgoho/doula-cloud/issues/425)), and `GET /clients` did not mean what the empty state assumed ([#423](https://github.com/markgoho/doula-cloud/issues/423)). `bun run dev:full` brings up the stack; seed a fixture the way `e2e/stack.ts` does and log in as a real person. [`docs/testing/walk-a-screen-locally.md`](../testing/walk-a-screen-locally.md) has the steps.

   **This machine's Chrome inverts page colors** with an extension, so a screenshot taken through it is evidence about layout and never about the palette. For color, use a clean browser or read the computed value rather than the picture.

## What a new component needs

A component is a `.svelte` file directly under `app/src/lib/components/<tier>/` (`atoms`, `molecules`, `organisms`, `templates`). Each piece below is checked, and the failure names the missing file and where it goes.

| Piece | Where it goes | Checked by |
| --- | --- | --- |
| A spec | `<Name>.svelte.spec.ts` beside the component | `app/src/routes/style-guide/components.spec.ts`, "a component has a spec beside it". There are no exceptions: a component is placed anywhere, so its states are checked on its own. The 100% coverage gate (`docs/testing.md`) holds the lines either way. |
| A style-guide page | `app/src/routes/style-guide/<kebab-case-slug>/+page.svelte`, the name split at each capital (`CloudMark` is `cloud-mark`) | `app/src/routes/style-guide/style-guide.spec.ts`. The index lists the page by itself: `components.ts` reads it off the files on disk. |
| A page with no switch of its own | Other states are `variants` exported from the page's `<script module>` | `app/src/routes/style-guide/demoStates.spec.ts` |
| An `eslint.config.js` entry, only if it renders a raw `<fieldset>` or `<label>` | `fieldOwners` in `app/eslint.config.js` (a raw control element goes in `controlOwners`, a raw heading in `headingOwners`) | `bun run lint`, the `svelte/no-restricted-html-elements` message |

The component's tier follows ADR-0018.

### A shell that owns `<main>` is not a component

A page-level shell renders `<main>` and the site chrome around it. A style-guide page lives inside the guide's own `<main>`, so it cannot host one, and ADR-0018 keeps `banner` and `main` out of every Template. Such a shell lives beside the routes it frames, as `app/src/routes/SignedOutShell.svelte` does, or in a `+layout.svelte`. Put the parts of it that are not landmarks (a top bar, a footer) in `organisms/` and give those their style-guide pages.

## Committing

The Svelte change and its style-guide page go in the same PR. A prototype branch never merges; what it decided lands as a token, a component or a brief line, and the PR body names the prototype's issue and artifact.
