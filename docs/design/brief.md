# DoulaCloud design brief

**Direction: _Plum Dusk, evolved_.** Chosen by Mark Goho on 2026-08-28 from four candidate directions generated for [#409](https://github.com/markgoho/doula-cloud/issues/409), a sub-ticket of the [Holistic application design](https://github.com/markgoho/doula-cloud/issues/405) map.

> **Amended 2026-12-15 ([ADR-0077](../adr/0077-the-look-is-a-soft-mulberry-world-with-a-left-nav-and-facts-without-labels.md), [#3500](https://github.com/markgoho/doula-cloud/issues/3500)).** The look is now a soft mulberry world, and this note wins over the sections it names. **Color:** a mulberry accent (`primary` `oklch(43.9% 0.144 354)` in light, `oklch(78.8% 0.111 350)` in dark) on a pink-gray ground with a white card; orange for what needs attention and red for money overdue, an error and an act that cannot be undone; a hue per person to tell people apart; the lamp is retired. `tokens.css` holds the values. **Type:** Figtree, self-hosted, at ADR-0060's sizes, replaces Hanken Grotesk. **Shape:** surfaces are tints, not outlines, with generous round corners, so "one corner radius", "containers are declared by an edge, never a fill or a shadow" and the 1px border rule give way as each component is rebuilt; a border stays on a control a person types into, a gap in cover and a drawn document. **Shell:** a fixed left nav with the account at its foot, a bar at the bottom on a phone, replaces the 60px top bar. **Voice rule 10** is narrowed: a value that says what it is gets no label ("Today, 5:30pm"), and a label stays where the value is ambiguous and on every form field. Components and layout not yet rebuilt follow the earlier text until their [#3499](https://github.com/markgoho/doula-cloud/issues/3499) child lands.

> **Amended 2026-11-08 ([ADR-0063](../adr/0063-impeccable-is-adopted-a-screen-is-improved-by-blind-rubric-rounds-and-the-staff-app-looks-like-its-category.md)).** The color in this brief is no longer the build's. The Staff app's visual world is now the category standard, at the craft of Linear, Stripe Dashboard and GOV.UK services, chosen by the founder on 2026-11-08. Since 2026-11-07 `tokens.css` has a cool blue-gray ground at hue `255`–`260` in place of the `~350` neutrals, one blue (`primary` `oklch(40% 0.11 258)` in light, `oklch(79% 0.095 250)` in dark) in place of the plum at `339`, night-blue top bars in both themes, quiet filled badges with one meaning per hue, and a warm `lamp` role used only on the signed-out landing's doors. The light and dark tables under **Color** below are history; `tokens.css` holds the values and [`DESIGN.md`](../../DESIGN.md) names them. The rules under **Rules the palette must obey** and **Dark** still hold with "plum" read as "the one blue": one accent, spent on primary actions and active state; status hues kept apart from it; dark derived by lightness. The lamp is the one exception to "no second accent", and only off the Staff working ground. The Mood's "the plum is a family resemblance" and the Laws of UX rows that name plum read the same way. Typography, Density, Depth and shape, Motion and Voice are unchanged.

This document is the brief. A later ticket must be able to build from it without seeing the images, so everything here is written in words and numbers. The images that produced it are kept at [`directions/`](directions/) and on the [comparison canvas](https://claude.ai/code/artifact/598a8036-be11-4b4a-9561-b5dd92fa5b24).

## Why this direction won

Three reasons were recorded, in the words given:

1. **It looked the best** of the four.
2. **Restraint is right for the job.** A form-heavy tool that a 14-doula agency reads all day should be quiet.
3. **It looks most like a SaaS application — Jakob's Law of UX.** People spend most of their time in other software; DoulaCloud should work the way that software already works.

The third reason governs the other two. A doula opening this product on her first morning should already know where the nav is, what a primary button looks like, and what happens when she clicks the avatar. Novelty in those places is a cost paid by every user, every day.

A fourth thing was stipulated alongside the choice, and it is not a caveat:

4. **DoulaCloud should still have something of its own** — not so radical that a person cannot work out how to use it, but genuinely there. **Smooth UX is a primary goal**, and it is the thing the product should be recognized for.

So the direction's stated weakness — that it was the safest and least memorable of the four — is *not* accepted as it stands. Familiarity is the floor, not the ceiling. What follows is how both are satisfied at once.

## The governing principle

> **Conventional in pattern and behavior. Distinctive in execution.**

Every decision below descends from that sentence. Where a convention exists — a top bar, a flat nav, an avatar menu at the end of the chrome, a primary button on the right of a form — follow it, and follow it exactly. Do not invent a new interaction to be interesting. Spend the whole distinctiveness budget on typography, rhythm and one signature component, described under [Where the character comes from](#where-the-character-comes-from).

This is not a license to be generic. A brief that only said "look like other SaaS" would produce something anonymous, and anonymous is exactly what has been ruled out. The instruction is narrower: **be unsurprising in what the interface does, and unmistakable in how well it does it.**

**Smoothness is where the character lives.** The thing this product should be recognized for is not a shape nobody has seen before — it is that everything answers immediately, nothing jumps, focus always lands where a person expects, a form keeps what was typed through a failed send and a reload (an intake through a closed tab too), and a long list never stutters. That is difficult, it is felt by every user on every visit, and almost nothing in this category does it well. It is a far better place to be distinctive than a novel nav pattern, and it costs the user nothing to learn.

Concretely, smoothness is a requirement and gets checked, not hoped for:

- **Nothing shifts after it paints.** No layout jump when data arrives, no reflow when an image or a font loads. Space is reserved before content arrives; a font is loaded with a metric-compatible fallback.
- **Every action acknowledges itself within 100ms**, even when the work behind it takes longer. A button that has been pressed looks pressed.
- **Loading is skeletal, not spinning**, and only where content will actually appear. A spinner covering a whole page is a failure.
- **Focus is always visible and always predictable.** Closing a dialog returns focus to what opened it; submitting a form moves focus to the result.
- **Keyboard is a first-class path through the whole app**, not a fallback.
- **A dense list stays at 60fps while scrolling** under a real Practice's data, not a fixture's.

These are the standing expectations `CLAUDE.md` already sets — performance and accessibility — restated as an aesthetic commitment, because in this direction they *are* the aesthetic.

Smoothness is also where the brief's second governing reference bites hardest. Jakob's Law is not adopted alone: the thirty laws at [lawsofux.com](https://lawsofux.com/) govern this product's interaction design, and each one's concrete obligation here is set out under [The Laws of UX](#the-laws-of-ux).

## Mood, in words

Quiet, professional, unhurried, and legible at the end of a long shift. The product is used at 3am by somebody who has been awake for twenty hours, and at 9am by an owner reconciling invoices. It should never shout, never decorate, and never make a person hunt.

Warm rather than clinical, but warm by a few degrees only — the plum is a family resemblance, not a theme. Nothing here should read as domestic, therapeutic, or soft. It is a record-keeping tool for a working practice.

## Color

### Does `Plum Dusk` survive?

**It survives, and it changes.** The hue family is kept; the numbers are not. This is a real edit to `app/src/lib/styles/tokens.css`, not a no-op.

| | Today (`tokens.css`) | This brief |
|---|---|---|
| Accent hue | `325` | **`339`** — rosier, less violet |
| Accent lightness | `48%` | **`41%`** — darker, so it carries text at small sizes |
| Accent chroma | `0.13` | `0.12` — effectively unchanged |
| Neutral hue | `320` throughout | **`~350`** — the neutrals lean pink, not violet |
| Neutral steps | one `--color-bg`, one `--color-panel-bg` | **five surface steps**, see below |

The direction that was chosen and rendered used hue `339`. Adopt `339`. Do not quietly keep `325` on the grounds that it is close — it is the difference between the palette that won the comparison and the one that did not.

### Light palette

OKLCH is authoritative; the hex is the value that was rendered and is given so the two can be checked against each other.

> **Amended 2026-08-28 on [#417](https://github.com/markgoho/doula-cloud/issues/417).** The values below are unchanged from the rendered direction. Three *role assignments* changed, because the originals failed this brief's own contrast floors when the arithmetic was actually run, and a fourth changed because pure white is not used anywhere in this product. The reasoning is under [Rules the palette must obey](#rules-the-palette-must-obey); the arithmetic lives in `app/src/lib/styles/tokens.spec.ts` and runs in CI.

| Token role | OKLCH | Hex | Used for |
|---|---|---|---|
| `surface-bright` | `oklch(98.5% 0.008 7)` | `#fff8f9` | **Cards, menus** — the raised surface |
| `surface` | `oklch(96.7% 0.011 357)` | `#fbf1f4` | The page ground |
| `surface-container` | `oklch(94.9% 0.011 357)` | `#f5ebee` | Inset panels, table headers |
| `surface-container-high` | `oklch(93.3% 0.010 2)` | `#efe6e8` | A deeper panel |
| `surface-container-highest` | `oklch(91.5% 0.011 355)` | `#e9e0e3` | The deepest panel |
| `on-surface` | `oklch(22.4% 0.009 352)` | `#1f1a1c` | Body and heading text |
| `on-surface-variant` | `oklch(40.0% 0.023 343)` | `#51434b` | Secondary text, nav items at rest |
| `on-surface-muted` | `oklch(50.8% 0.023 346)` | `#706068` | Metadata, timestamps, help text |
| `outline` | `oklch(57.3% 0.023 346)` | `#83737b` | Form-control borders, icon strokes at rest |
| `outline-variant` | `oklch(83.1% 0.026 346)` | `#d5c1cb` | Hairlines, dividers, card edges, the top-bar rule |
| `primary` | `oklch(41.2% 0.119 339)` | `#722c60` | Primary button fill, active nav, links |
| `primary-hover` | `oklch(49.9% 0.121 339)` | `#8e4479` | The lighter accent tone; hover on primary |
| `on-primary` | `oklch(99% 0.005 339)` | — | Text and icons on the accent |
| `error` | `oklch(50.6% 0.193 28)` | `#ba1a1a` | Validation and destructive |
| `on-error` | `oklch(99% 0.005 28)` | — | Text on an error fill |

Cards sit on the `surface` ground at `surface-bright`, bounded by a one-pixel `outline-variant` border. That pairing is the direction's signature at the surface level: containers are declared by an edge, never by a fill and never by a shadow.

**A card is the top of the surface ladder, not an exception above it.** The original wording made cards pure `#ffffff` — lighter than a ground that every other step descends from, so the card was the one element escaping the ladder, and escaping it into a value this brief forbids by name two sections later. It is now simply the lightest rung. Nothing in this product is pure white or pure black, in either theme: those extremes fatigue the eye over a long shift, which is the wrong trade for a tool read at 3am.

### Rules the palette must obey

- **The accent appears on primary actions and active state, and nowhere else.** Not on card headers, not on icons at rest, not as a decorative rule. If a screen has more than a few plum marks on it, the screen is wrong.
- **Neutrals carry structure.** Grouping, hierarchy and separation are done with the five surface steps and the two outline tones. Reach for a surface step before reaching for color.
- **Status color is not accent color.** `error`, and the status / info / warning family already in `tokens.css`, keep their own hues and are not harmonized toward the plum.
- **Contrast floors are non-negotiable, and are checked rather than claimed.** Body text and its background meet WCAG 2.2 SC 1.4.3 at 4.5:1. The boundary of a **user-interface component** — a form control, a focus ring — meets SC 1.4.11 at 3:1, which is why form borders use `outline` and not the lighter `outline-variant`.

  SC 1.4.11 covers UI components and graphics that carry meaning. It does **not** cover a decorative divider, and this brief does not pretend otherwise: forcing a hairline to 3:1 would drag it to a mid-gray and destroy "containers are declared by an edge". `outline-variant` is exempt, deliberately.

  These roles follow [Material Design 3](https://m3.material.io/styles/color/roles) as M3 defines them: `outline` is a component's border, `outline-variant` is a decorative divider, and `surface-bright` is the surface lighter than the page ground. An earlier draft of this brief swapped the first two and hard-coded the third, which is precisely what produced its failing pairs — a form-control border at **1.62:1** against a 3:1 floor, and metadata text at **3.83:1** against a 4.5:1 floor. Metadata now has its own tone, `on-surface-muted`, because one value cannot serve two floors at once.

### Dark

Renders were light-only, by design, so dark is specified here in words and derived by a later ticket rather than copied from an image.

- **Derive, do not invent.** Dark keeps the same hues — accent at `339`, neutrals at `~350`. Only lightness moves.
- **Invert the surface ladder, do not mirror it.** The darkest surface is the page ground; each container step gets *lighter*, the reverse of light mode. Nothing in dark mode is pure black, and nothing is pure white.
- **The accent must get lighter, not darker.** A `41%` plum on a dark ground fails contrast. Dark's accent sits near `oklch(84% 0.116 341)` — the `inverse-primary` tone the direction already carries — with a dark `on-primary` for text sitting on it.
- **The card convention flips cleanly.** A card in dark mode is one surface step above the page, still bounded by a one-pixel border. Still no shadows.
- **Both themes ship together.** A component is not done in light only.

The mechanism is already correct in `tokens.css` — `prefers-color-scheme` with a `[data-theme]` override — and stays.

## Typography

**One family: Hanken Grotesk.** Headings, body, labels, buttons, tables. There is no second family and no display serif. Hierarchy comes from size, weight and tracking, never from a change of voice.

Hanken Grotesk is the deliberate choice, not a default. It is a humanist grotesque with slightly open apertures and a real italic, so it stays legible in a dense table while having more character than the Inter / Roboto / system-ui field the rest of the category sits in. It is on Google Fonts under the SIL Open Font License; **self-host it** alongside the Phosphor icon pipeline rather than linking to a Google CDN, for the same privacy and performance reasons that decision was made for icons.

Fallback stack, in order, so a face that has not loaded still sets close to the metrics: `"Hanken Grotesk", ui-sans-serif, system-ui, sans-serif`.

### The scale

The scale is one ratio, 1.25, from a 16px floor ([ADR-0060](../adr/0060-the-visual-craft-books-stay-evidence-and-the-type-scale-is-one-ratio-from-16px.md)). The four steps from `body` down are all 16px and differ only by weight, line height and tracking, and each step above `body` is 1.25 times the step below it, so nothing is under 16px. Sizes are `rem`, at a `16px` root. Each size in the table is the step's floor: `tokens.css` grows it to 1.2 times the floor across the ramp ([#531](https://github.com/markgoho/doula-cloud/issues/531)).

| Step | Size | Weight | Line height | Tracking | Used for |
|---|---|---|---|---|---|
| `display` | `2.44140625rem` / 39.06px | 600 | 1.15 | `-0.03em` | The one page title on a hub where its column holds a reading measure (`heading-lg` below that, [#1632](https://github.com/markgoho/doula-cloud/issues/1632)), and the greeting on the signed-out landing ([#1645](https://github.com/markgoho/doula-cloud/issues/1645)) |
| `heading-lg` | `1.953125rem` / 31.25px | 600 | 1.2 | `-0.021em` | Page titles elsewhere, and a hub title in a column narrower than a reading measure |
| `heading` | `1.5625rem` / 25px | 600 | 1.3 | `-0.017em` | Section headings |
| `subheading` | `1.25rem` / 20px | 600 | 1.4 | `-0.0135em` | Card and group titles |
| `body` | `1rem` / 16px | 400 | 1.55 | `0` | Prose, form values, list rows |
| `body-sm` | `1rem` / 16px | 400 | 1.5 | `0` | Table cells, dense rows |
| `label` | `1rem` / 16px | 500 | 1.35 | `0` | Field labels, nav, buttons |
| `meta` | `1rem` / 16px | 400 | 1.4 | `0` | Timestamps, attribution, help text |

Five standing rules:

- **Above `body`, tracking tightens as size grows.** The table above already does this; do not set a heading at `0` tracking. From `body` down the four roles share one size, 16px, and each keeps its own tracking at that size (Figtree reads loose with the positive tracking chosen for Hanken, so `meta` and `label` sit at `0` with `body-sm` and `body`, ADR-0077), as the prototype the founder picked the scale on rendered them (ADR-0060).
- **Tabular figures everywhere a number can be compared** — money, dates, invoice numbers, counts in a table column. `font-variant-numeric: tabular-nums`.
- **Prose gets a measure.** The existing `--measure: 65ch` cap stays and applies to any run of reading text. Form fields are sized to their content, not to the measure.
- **No all-caps text.** Size, weight and tracking already make the hierarchy, and `meta` in `on-surface-muted` already marks a group label, so capitals would be a second signal that needs a tracking token of its own to be set well (ADR-0060, [#1946](https://github.com/markgoho/doula-cloud/issues/1946)). A label is written in sentence case and no CSS sets it in capitals: `tokens.usage.spec.ts` refuses `text-transform: uppercase` and all small caps.
- **Every heading is the `Heading` atom.** The scale reaches a heading only through it, so a raw `<h2>` renders at the browser's own size and off the scale; `h1`-`h6` are restricted outside the atom and the Templates ([#2018](https://github.com/markgoho/doula-cloud/issues/2018)). A heading that must take focus when it appears does it through the atom.

## Every page starts at the left edge

A page's column starts at the page gutter, the same edge as the top bar's name, and the spare room in a wide window is to its right ([#3440](https://github.com/markgoho/doula-cloud/issues/3440)). A cap (`--form-max`, `--measure`, `--portal-column`) narrows a column and never moves it. This holds in the portal ([#2700](https://github.com/markgoho/doula-cloud/issues/2700)), the Staff app ([#2701](https://github.com/markgoho/doula-cloud/issues/2701)) and `ops/`, and `app/src/lib/pageEdge.usage.spec.ts` fails a new page-level centering rule; ADR-0018's 2026-12-14 amendment records the decision. The marketing site's prose column is outside this rule.

## Density

The survey behind [#406](https://github.com/markgoho/doula-cloud/issues/406) landed on one sentence, and this brief adopts it whole: **compact rows, airy forms.**

- **Lists and tables are compact.** A table row is `40px` when every input is fine, and its cells are at `body-sm`, which is 16px like body text, so a row is compact because of its `40px` height and its spacing, not because of a smaller size (ADR-0060). A person scanning fifty clients should see as many as will fit without the page becoming a wall. When any input can tap, the row is as tall as a touch target needs, as the hit-target rule below says.
- **Forms are comfortable.** A form control is `40px` tall with `12px` of horizontal padding; consecutive fields are `20px` apart; a labeled field group is `28px` from the next. Filling in an intake form is careful work and is not the place to save vertical space.
- **The spacing scale stays on a 4px base.** The existing `--space-*` ramp is correct and is kept. Page gutters are `40px` at desktop width; a card's padding is `--space-5` (20px), and a dense one takes `--space-4` (16px) above and below.
- **The rhythm has names.** `tokens.css` carries semantic steps on the ramp for what they separate: a label from its hint and control, a field from the next, a group from the next, a section from the next, and related items (links, badges) from each other: `--space-label` (4px), `--space-field` (20px), `--space-group` (28px), `--space-section` (32px) and `--space-related` (12px), each named at its floor and each a step on the ramp ([#2020](https://github.com/markgoho/doula-cloud/issues/2020)). The Templates and the field molecules apply them, so a page author never picks a step; a route-level gap that differs from the named one is a departure with a reason.
- **The top bar is `60px`.** It carries the product name, the flat nav, the Practice switcher and the avatar menu on one line, and it does not grow.
- **Hit targets never fall below 44px** in any pointer or touch context, whatever the visual height of the control. There are two exceptions. The first is the one WCAG 2.2's 2.5.8 makes ("Inline"): a link inside a sentence is as tall as its line of text, because a 44px box would push the lines of the sentence apart. A link on its own line, as a screen's action, a Back link or an entry in a list, is not inside a sentence and takes the full 44px. In the code the line is the paragraph: `Link` and the `link` variant of `Button` drop the floor inside a `<p>` and keep it everywhere else, so a link that stands alone is not written inside a `<p>` ([#1828](https://github.com/markgoho/doula-cloud/issues/1828)). The second is a target in a table row, which is input-aware ([#1843](https://github.com/markgoho/doula-cloud/issues/1843)). When every input is fine, the row is `40px` and a link or a button in it is the row's height less its `1px` rule. When any input can tap (`@media (any-pointer: coarse)`), the row holds a `44px` target and its `1px` rule, so it is `45px`. The row and its targets are always the same height, and `Skeleton` reserves the same row. The target is the exact number because `44px` is the floor and the row's density is a preference. Why: `44px` is a touch measure, and density is what a person at a desk wants from a table, while a lone `44px` button costs nothing on a desktop. So a link or a button that is not in a table row keeps the `44px` floor on every input. The query is `any-pointer`, not `pointer`, because a touchscreen laptop or an iPad with a trackpad reports a fine primary pointer and a person can still tap it. In the code the switch is the `--row-height` token in `tokens.css`, and `Link` and `Button` take `--row-target-min` as their floor inside a `<td>`.

## Depth and shape

- **No drop shadows, but for an open menu, a list of options, or a drawer beside the page.** Not on cards, not on the top bar. Depth is expressed by the surface ladder and by one-pixel borders. A menu that must float is a `surface-bright` surface with an `outline-variant` border and the one `--shadow-overlay` (amended 2026-12-16, [#3632](https://github.com/markgoho/doula-cloud/issues/3632), to what the built menu and list do). A drawer beside the page has the same border and the larger `--shadow-drawer`, and in dark it is one surface step lighter than the page (amended 2026-12-25).
- **Radius steps with the box** (amended 2026-12-15, ADR-0077): `--radius-panel` 26px, `--radius-card` 20px, `--radius-field` 16px, `--radius-chart` 12px, `--radius-pill` on buttons, pills and chips. The old single `8px` stays as `--radius` on components not yet moved (#3499).
- **Borders are `1px`.** The `--border-thin` token stands. A `2px` rule is reserved for the active-state marker under a nav item and appears nowhere else.

## Motion

Motion is functional. It explains a change of state or a change of place, and it is never decorative.

- **State transitions: 120ms, `ease-out`.** Hover, focus, active, disabled, expanding a disclosure. Anything slower feels sticky in a tool used all day.
- **Entering content: 180ms, `ease-out`,** with a small opacity and 4px translate. Toasts, menus, newly revealed field groups.
- **Navigation gets one view transition, and only one.** Cross-document view transitions are available on the browser target (latest Chrome, Edge and Safari). Use one shared-element transition per navigation at most — typically the page title — at `200ms`. Never animate a whole page.
- **Nothing moves that the user did not cause.** No carousels, no auto-advancing anything, no attention-seeking pulses.
- **`prefers-reduced-motion: reduce` removes movement, not feedback.** Under that query, transforms and view transitions are dropped; color and opacity changes stay, so a control still visibly responds.

## Iconography

Phosphor `regular` and `fill`, self-hosted raw SVG with the sync pipeline of [#96](https://github.com/markgoho/doula-cloud/issues/96). `regular` is every icon at rest, at every size; `fill` is the current place and a status. Amended 2026-12-16 ([#3626](https://github.com/markgoho/doula-cloud/issues/3626), [#3627](https://github.com/markgoho/doula-cloud/issues/3627)): the founder picked it on a page that set five treatments side by side on the app's own components. It replaces `light`, which was thinner than the Figtree 500 beside it, and `duotone`, whose second layer drew a gray slab behind a tick, a plus and the three dots. The same page showed the *Refactoring UI* icons and Heroicons; each lacks several of the icons the app uses, a signature and a handshake among them.

A record's section list (the Engagement, #3022) is `regular` at 20px on every line, and the same icon at 20px before the open section's heading. Each icon is `aria-hidden`, because the section's name sits beside it, and a line's state takes no icon of its own beyond a status Badge's.

Stitch's generated HTML pulls Material Symbols. That is an artifact of the generator and is not adopted.

## Voice

Settled on [#432](https://github.com/markgoho/doula-cloud/issues/432) and written up on [#463](https://github.com/markgoho/doula-cloud/issues/463). GOV.UK has no guidance here at all -- its patterns assume the person filling in a form is the subject of it, and neither the Design System nor the Service Manual addresses a professional entering data about a third party. This is this product's own rule to write, not one to look up.

1. **Product copy never uses a pronoun for a Client, a Staff member or anyone else.** A doula practice serves people who are not all women, so copy that says "her" about a Client the practice has not met is asserting something nobody asked -- and it is a design win besides: naming the mechanism below forces a Client's name to be asked on intake's first question page, so every later page can say "Sarah" rather than reach for the awkward third person a professional gets when entering data about somebody else.
2. **The naming mechanism.** Before a screen knows who a person is, it names them by the domain noun -- the Client, a doula, an owner. From the moment a screen does know -- a name typed at intake, a name loaded from a record -- it uses that person's own first name instead. A pending Request stops a doula from working, not "stops her"; an empty Client list becomes "the Client's birth plan," not "her birth plan"; once a Client is named Sarah, the same copy says "Sarah's birth plan."
3. **This governs rendered copy only** -- markup text and the strings passed as props, anything a Client or Staff member actually reads on screen. It does not reach a code comment, a commit message, or this brief's own prose a few sections up ("a doula opening this product on her first morning"): those are the documented voice `CLAUDE.md` already claims, a separate register from what the product says out loud.

> **Amended 2026-10-02 on [#1641](https://github.com/markgoho/doula-cloud/issues/1641).** Rules 4 to 8 were added after a redesign of the signed-out landing produced lines that obeyed rules 1 to 3 and still read as cold: the writer had avoided "you" and had compressed manifesto sentences into interface copy. The first three rules say what copy must not assert about a third person. These five say how copy speaks to the person who reads it.

4. **Product copy speaks to its reader as "you" and "your".** Rule 1 is about a third person: somebody the screen talks *about*. The person the screen talks *to* is "you". On the Client portal, "Your contract, your birth plan, and your invoices", not "The contract, the birth plan, and what is owed". An impersonal or passive form that hides the reader ("what is owed", "the Client's invoices" on a screen the Client reads) is the failure this rule names. `app/src/lib/copy.secondPerson.usage.spec.ts` ([#1642](https://github.com/markgoho/doula-cloud/issues/1642)) fails the build on the forms a machine can find: "owed" and "Client" on a Client-read screen, "Staff member" on the signed-in person's own account screen, and, on any screen, "Staff" followed by a verb, as in "until Staff issues a new Contract" ([#2221](https://github.com/markgoho/doula-cloud/issues/2221)). Which files are Client-read screens is defined by the `CLIENT_READ` list in `app/src/lib/clientRead.ts`, and nowhere else: that spec and rule 8's both import it ([#2341](https://github.com/markgoho/doula-cloud/issues/2341)). Read it there, and widen it when a new Client-facing file falls outside its globs. A form that has to stay carries `voice:ignore` and its reason on the same line. Everything else under this rule is checked in review.
5. **A clear label gets no sentence under it, or one short line at most.** "Staff sign in" needs no explanation; "For doulas and practice owners." is the most it carries. If a label needs a paragraph to be understood, the label is wrong. The one exception is the help block of a Settings panel, under rule 10.
6. **A line is written the way one person says it to another.** Say it aloud across a table before it ships. "Nothing holds a Practice here but the next family" is a manifesto sentence: it is documented voice, in the same register as rule 3's examples, and it is not product copy. "New here? Your first three births are free." is. This governs the lines that have to be sentences; rule 10 says which lines do not.
7. **When a doula or a Client has said the words, those words replace ours.** A phrase heard on a call or typed on the product outranks a phrase the team wrote ([ADR-0045](../adr/0045-a-doula-is-heard-before-she-is-chosen.md)). Until then, every line is the team's best plain guess and is open to replacement.
8. **A domain noun takes a capital where it names a thing in the interface, and lowercase in a running sentence.** "Set up a Practice" names the thing the button makes. "For doulas and practice owners" is a sentence. A noun after a determiner that points at one of the product's records ("this Practice", "the Engagement it belongs to", "an Invoice") names a thing in the interface, and `app/src/lib/copy.domainNoun.usage.spec.ts` fails the build on its lowercase form outside the screens a Client reads ([#2247](https://github.com/markgoho/doula-cloud/issues/2247)). A screen a Client reads writes contract, invoice and birth plan lowercase, as rule 4's example does ("your contract", not "your Contract"), keeping only a sentence's or a heading's first capital; the same spec fails the build on the capitalized form there ([#2327](https://github.com/markgoho/doula-cloud/issues/2327)). The product's own name is DoulaCloud, one word ([ADR-0050](../adr/0050-the-product-is-named-doulacloud-one-word.md)).
9. **A person signs in and signs out; nobody logs in.** One act gets one word on every screen. GOV.UK's style guide says "sign in" rather than "log in" for the act of entering one's details to reach a service, and the product already said "Sign out". Added 2026-10-26 on [#2008](https://github.com/markgoho/doula-cloud/issues/2008); the reasoning and what it leaves alone are in [`govuk-alignment.md`](govuk-alignment.md), "Sign in, never log in", and `app/src/lib/copy.signIn.usage.spec.ts` fails the build on the other form.
10. **An app screen shows a fact; it does not tell it.** A heading names the thing: a person, a page, a date. A status is one to three words beside it. Everything else is a label and its value. "Millie Boyd" with "4 new messages", not "Millie Boyd is waiting for a reply". "On call: Now, to Jan 18", not "You're on call for Millie until January 18". "Tonight: 1 birth uncovered", not "One birth has nobody on call tonight, and two have gaps ahead". "Sent: Dec 8", not "You sent it on December 8". One complete sentence is already too long. A row of activity is the event, then who and when: "Invoice sent, $750" over "Dee Whitlock, Dec 1". A chart labels its own marks. What stays a sentence: an error, a hint on a form, a warning before something that cannot be undone, what a person typed, and an empty state that says what to do next. A button is still a verb. One help block at the end of a Settings panel, three sentences and 50 words at most, is allowed where the name of the setting can't tell a new Owner what it is. Fix the name first: if a better name does the job, there is no help block. Settings only, added 2026-12-23 on [#4345](https://github.com/markgoho/doula-cloud/issues/4345). The marketing site is written under [`copy-review.md`](../agents/copy-review.md), not this rule. Checked in review. Added 2026-12-15 on [#3496](https://github.com/markgoho/doula-cloud/issues/3496), from the founder's review of the visual prototype; screens built before it are brought to it as they are rebuilt.

11. **Words agree.** A control uses the name of where it goes, and the heading there, the submit button and the words that confirm it carry the same verb and the same noun: "Add due date" opens "Add due date", which saves with "Save due date". One verb per act on every screen: "Add" (never "Give" or "Put on"), "Remove" (never "Take off"), "Reopen care". One fact has one name on every screen: a birth with no Doula is "No Doula", days nobody is on call are "Nobody on call", a time a Doula cannot be reached is "time away". A folded panel's one line has no label beside it, so it reads on its own: "Nobody on call", not "Nobody yet". The shorter wording wins, then the one GLOSSARY.md uses, then the one a person says aloud. Added 2026-12-17 on [#3667](https://github.com/markgoho/doula-cloud/issues/3667); `app/src/lib/copy.agreement.usage.spec.ts` refuses the forms that lost, and `voice:ignore` and a reason on the line is the override.
12. **Copy uses contractions and keeps its small words.** "They'll appear here" and "These keep the old name", not "They will appear here" or "Keeps the old name". Added 2026-12-23 on [#4362](https://github.com/markgoho/doula-cloud/issues/4362), from the founder's screen review. A failure has one voice, with "we": "We couldn't save the note. Try again.", never "Failed to save the note" or "The note could not be saved". A read that failed stops at "We couldn't load the notes." where a "Try again" button stands beside it, and adds "Reload the page to try again." where none does (`orReload` in `app/src/lib/readWords.ts`). Added 2026-12-25; `app/src/lib/copy.agreement.usage.spec.ts` refuses "Failed to", "could not" and "cannot" outside the Medicaid claims screens and legal wording.
13. **A Client reads "your doula", never "your Practice".** Where the Practice has to be told apart, because a payment goes to it or a contract is with it, the copy says its name. Every line on the portal holds for every Client, whatever happened in the pregnancy, so nothing there sums up what a Client has been through: the closed list of past events is "History", not "Everything that has happened". The front of the portal leads with what a Client came for, and never with money owed. Added 2026-12-25, from the founder's approval of the portal copy plan; `app/src/lib/clientRegister.usage.spec.ts` refuses "your Practice" on a portal screen. The disclosure over an electronic signature keeps its legal wording.
14. **A Practice's screens say "care", never "work".** What a Client comes for is "care", or "a birth" and "postpartum care" where one of them is meant: "Add care", "No care yet", "Kind of care". "Work" stays for what a doula does: "Where you work", and the work an Offer brings a contractor. "Start care" is taken: it moves an Engagement from Getting started to Ongoing, so adding one is "Add care". Saying no is "Decline" wherever a person says it. Where the first Credits come up, they are "your first three, birth or postpartum", because a postpartum doula reads "births" as not for that doula. An empty screen says what to do next when there is something to do. Added 2026-12-25, from the founder's approval of the portal copy plan; `app/src/lib/copy.agreement.usage.spec.ts` refuses the old labels.
15. **What a person signs in to is an "account", never a "login".** Bare "account" is enough where it can only be one person's: "your account" for the reader's own, and "Account deleted" in a line that is already about that Doula. Where a reader could take it for somebody else's, it is named: **Client Account** for a Client's or their support person's way into the portal, read on a Staff screen; **Practice Account** for what a Practice holds with DoulaCloud; **operator account** on ops. A Client reads "your account". The routes `/login` and `/portal/login` and the names in code stay, and so do the dated versions of the Privacy Policy before January 1, 2027. Added 2026-12-25 on [#2148](https://github.com/markgoho/doula-cloud/issues/2148); `app/src/lib/copy.signIn.usage.spec.ts` fails the build on the noun.

> **Amended 2026-10-26 on [#2095](https://github.com/markgoho/doula-cloud/issues/2095).** Rule 2's first name is the name on a screen about one person. A line that names one Client among the Practice's others, the Practice-wide activity ledger on the Overview and on the Activity screen, names that Client by the **full name**: the preferred name, then the family name when the record has one. "Visit added for Sarah Lee", not "Visit added for Sarah": a fourteen-doula agency holds more than thirty Clients, and two of them can both be Sarah. The full name is used on every such row, not only when two Clients share a first name. A rule that adds the family name (or its initial) only on a clash would need a Practice-wide check on every row, and an old row would change its words on the day a second Sarah is added; the full name is always clear and never moves. A screen about one Client, the Engagement page and the Client page, keeps rule 2: its heading already names the Client, and its rows say "the Client". The name is spelled once, in the BFF (`personname.Full`), from the Client's record as it stands, so an Erasure (ADR-0027) reaches every row at once. [GLOSSARY.md](../../GLOSSARY.md)'s Client entry names the term.

> **Amended 2026-10-26 on [#2111](https://github.com/markgoho/doula-cloud/issues/2111).** The full name is not the ledger's alone. The test is how many Clients the reader sees at once. Where a screen sets Clients side by side for a reader to scan (a list, a table, the Practice-wide ledger), it names each one by the full name, because only the full name tells two Quinns apart: the Clients list, the Overview's "Clients waiting on a reply" table, and the Practice-wide ledger's Who column when a Client did the thing. Where a screen is about one Client, its heading names her by the full name, so her record and her Engagement carry the same title. A ledger on such a screen, the Engagement page's, the Client page's and the Client's own portal's, names a Client actor by the first name: the heading already says who she is, and in the portal she reads only her own name. The two names share one fallback: with no preferred name on the record, the given name stands in for it, so the first name is the preferred name or else the given name, and the full name is that first name followed by the family name when there is one. It is spelled once per language: `personname.Preferred` and `personname.Full` in the BFF, `firstName` and `fullName` in `app/src/lib/personName.ts`. Each surface reads the name joined from the Client's record as it stands, never a copy, so an Erasure (ADR-0027) reaches all of them. Every Practice-wide list follows the rule: besides the three above, the Invoices screen, Requests awaiting approval, Contracts awaiting signature, void requests awaiting a decision, the Schedule of Visits and On call each name a Client in full ([#2114](https://github.com/markgoho/doula-cloud/issues/2114)). Under a one-Client heading, every line names her by the first name, and so do a button and a link: on the Client page the heading reads "Bex Okafor" and the section under it "Who Bex is"; on the start-work page the heading reads "Start work with Bex Okafor" and the button "Start work with Bex"; the approval page and the link to her details journey do the same ([#2115](https://github.com/markgoho/doula-cloud/issues/2115)). A list of possible duplicates and a search result keep the full name, because there the reader picks one Client among several.

## Where the character comes from

The direction is deliberately conventional in its patterns, so the whole distinctiveness budget is spent in four places. A later ticket should be able to point at these and say the work is done. The first of them is the largest.

1. **Smoothness, as specified under [The governing principle](#the-governing-principle).** It is listed first because it is the one a person actually notices, and the one that separates this product from the category. It is also the only item here that is not a visual decision — it is built, and it is measured.
2. **Typography, executed strictly.** One family with a real scale, tracking that changes with size, tabular figures where numbers line up, and a measure on prose. Most products in this category get this wrong; getting it right is visible even to somebody who could not say why.
3. **Rhythm.** One spacing scale, one card padding, one row height, one gutter, applied without exception. The character of a quiet interface is consistency, and consistency is what a Template layer exists to enforce — see [#410](https://github.com/markgoho/doula-cloud/issues/410).
4. **One signature component: the activity ledger.** Every feature in this repo records who did a thing and when; that is a standing expectation, not a feature. The Recent-activity feed on the hub is the visible face of it, and it appears again on every record. Give it a considered treatment — a fixed date column in `meta` at tabular figures, the event in `body`, the actor in `on-surface-muted`, hairline-separated rows — and reuse that treatment everywhere an audit trail is shown. It is the one component that is recognizably this product rather than any practice-management tool.

   > **Amended 2026-08-29 on [#433](https://github.com/markgoho/doula-cloud/issues/433), in three places.**
   >
   > **The actor's color.** This entry originally read *"the actor in `outline`"*. `outline` is the form-control-border role, chosen for SC 1.4.11's 3:1 boundary floor; as text on `surface-bright` it sits under this brief's own non-negotiable 4.5:1. `on-surface-muted` exists because, in this brief's own words, "one value cannot serve two floors at once".
   >
   > **No vertical column rule.** A fixed-width date column already aligns the dates, so a rule between the columns is decoration, and decoration is ruled out two sections above. Hairlines separate rows and nothing else.
   >
   > **It is built, and it is not what people come for.** Eight journey maps were searched for a moment where anyone — staff or Client — needs to reconstruct who did what and when. Staff: none. The four near misses are all something else (a Visit's *content*, an *agreed fee* recalled, a *current* Contract status, an Offer). Clients: fragments, never a feed — *did I sign that*, *what have I paid*, *when did Maya come*. So the ledger keeps its place on this list, because `CLAUDE.md` requires the record and because the treatment is genuinely this product's own — but the claim that it is *"the one a person actually notices"* is withdrawn. It sits low on every page it appears on, and behind a closed disclosure in the Client portal. What people come for is *who is on this birth*, *has she signed*, and *what do I owe*.
   >
   > Its time format is set by [ADR-0022](../adr/0022-one-activity-log-with-a-subject-and-three-kinds-of-actor.md): relative under seven days, absolute beyond, on a 12-hour clock with a lowercase `am`/`pm`, and the exact instant always carried underneath.

**This is not a license to add a fifth.** If a later ticket wants a signature move that is not on this list, that is a change to the brief and belongs on the map, not in a component.

## The Laws of UX

Jakob's Law decided the direction, and it is not adopted alone. **The thirty laws at [lawsofux.com](https://lawsofux.com/) are this product's standing reference for interaction design**, on the same footing as the palette and the type scale.

They are listed here once each, grouped by what they actually decide, with **what each one demands in DoulaCloud** — not its definition, which the site already gives. A law with no concrete obligation here would be decoration, so every row names a real screen, a real number, or a real prohibition. Where two laws pull against each other, the conflict is named and resolved at the end rather than left for somebody to discover mid-ticket.

### The shell, navigation and controls

| Law | What it demands here |
|---|---|
| **Jakob's Law** | The governing law of this brief. Top bar, flat nav, tenant name and switcher, account behind an avatar at the end of the chrome — the arrangement every product in the [#406](https://github.com/markgoho/doula-cloud/issues/406) survey converged on. No invented navigation pattern, ever. |
| **Mental Model** | The app's nouns are the domain's nouns. A Practice, a Client, an Engagement, an Offer, a Staff member and a Plan mean on screen exactly what `GLOSSARY.md` says they mean. A screen never renames a domain concept for the sake of a nicer label, and never invents a grouping the domain does not have. |
| **Fitts's Law** | Primary actions are large and close to where the work happened — a form's submit button sits at the end of the form, not in a distant toolbar. Destructive actions are deliberately *not* adjacent to their benign neighbors. Hit targets never fall below 44px, as already stated under Density. |
| **Selective Attention** | The plum accent is the attention signal and is spent on primary actions and active state only. Nothing else competes: no colored card headers, no badges used decoratively, no second accent. A screen where the eye cannot find the one thing to do next has failed this law, not the user. |
| **Serial Position Effect** | First and last items in a series are remembered, so put the important ones there. In the top bar, the product identity is first and the account menu is last. In an activity ledger the newest event is first. In a long form, the fields a person came to fill in are not buried in the middle. |
| **Paradox of the Active User** | Nobody reads onboarding. Every screen has to be usable cold, on the first morning, with no tour and no tooltip tour. Help is inline, at the field, at the moment it is needed — never a modal that must be dismissed before work can start. |

### Forms — the hardest surface in this product

[ADR-0017](https://github.com/markgoho/doula-cloud/blob/trunk/docs/adr/0017-twelve-columns-a-practice-defined-layer-and-an-engagement-that-is-asked-for.md) grows a Client from two fields to a twelve-column structural core **plus a Practice-defined layer of arbitrary added fields**. That makes the intake form the screen where these laws bite hardest, and where getting them wrong is most expensive.

| Law | What it demands here |
|---|---|
| **Hick's Law** | Decision time grows with the number and complexity of choices. A form is presented in sequence, not as a wall: one decision at a time where the domain allows it. Applies as hard to Settings as to intake. A question opens with nothing chosen, as GOV.UK's rule asks, and a default is chosen for the person only where the departure records why ([ADR-0055](https://github.com/markgoho/doula-cloud/blob/trunk/docs/adr/0055-form-design-patterns-is-a-rank-three-source-for-forms.md)). |
| **Choice Overload** | A Practice that has defined thirty custom fields must not get thirty inputs on one screen. Practice-defined fields are grouped into Practice-named sections, appended below the structural core — Cliniko's shape, which #406 found is the one that matches ADR-0017. |
| **Miller's Law** and **Working Memory** | No group of fields, nav items or options exceeds roughly seven before it is broken up. Nothing a person must *remember* from an earlier step to complete a later one: if a later field depends on an earlier answer, the earlier answer is still on screen. |
| **Chunking** | The structural core is chunked into meaningful groups with headings — identity, contact, care, billing — not presented as twelve equal rows. Chunk by what the information *is*, never by what fits. |
| **Tesler's Law** | Some complexity is irreducible, and somebody absorbs it. A Practice's intake genuinely has many fields; the design's job is to carry that weight *for the doula*, in the software, rather than hand it to her as a longer form. Where complexity cannot be removed it is moved — to a default, to a template, to a later step — and never simply hidden. |
| **Postel's Law** | Be liberal in what a field accepts, conservative in what it emits. Phone numbers, dates and names are accepted in whatever shape a person types, then normalized on the way to storage. A field that rejects a valid answer over formatting is a defect, not validation. |
| **Goal-Gradient Effect** | Effort rises as the end comes into view, so a multi-step form always shows where the end is — a real step count, real progress, and never a fake one. A saved draft resumes at the step it left, not at the beginning. |
| **Zeigarnik Effect** | An interrupted task is remembered and wants finishing. Nothing in this product loses work, in two tiers ([ADR-0059](../adr/0059-going-offline-is-adopted-for-its-principles-and-the-app-is-offline-maybe-by-launch.md)): an intake form partially filled at 3am survives the tab closing, kept as a server draft ([#1715](https://github.com/markgoho/doula-cloud/issues/1715)); every other form keeps what was typed through a failed send and through a reload in the same tab, or records why it does not. On the Staff side, a Visit, its notes, or a Message written with no signal is kept on the device and sent when the signal returns; a payment or an invoice needs signal. An incomplete Engagement or unsent Invoice is visible somewhere as unfinished rather than silently absent. |
| **Parkinson's Law** | A task with no visible end inflates to fill the time available. Give every long task a stated shape — how many steps, what remains — so it does not become an open-ended sitting. This is the same instruction as Goal-Gradient, arrived at from the other side. |

### Grouping and visual structure

These five Gestalt laws are why this direction can drop shadows and still read as structured. They are the mechanism behind "neutrals carry structure" in the palette rules, and they are what a Template layer ([#410](https://github.com/markgoho/doula-cloud/issues/410)) exists to apply consistently.

| Law | What it demands here |
|---|---|
| **Law of Proximity** | Spacing does the grouping before any border does. A label sits nearer its own field than the next field; a card's title sits nearer its own links than the card edge. If two things are related, close the gap before drawing a line. |
| **Law of Common Region** | A shared bounded area groups its contents. This is what a card *is* in this direction — a `surface-container` tint with `--radius-card` corners and no border (ADR-0077). Use a region when a group genuinely is a unit; do not wrap things in a card to make a page look busy. |
| **Law of Uniform Connectedness** | The strongest grouping cue of the five. A run of rows sharing hairline dividers reads as one list, which is exactly how the activity ledger and every table are built. Never split one logical list across two visual containers. |
| **Law of Similarity** | Things that look the same are assumed to behave the same. One appearance per role, without exception: every link looks like every other link, every primary button like every other primary button. The corollary is stricter — **something that is not a link must never look like one.** |
| **Law of Prägnanz** | People resolve complexity into the simplest reading available. Prefer a plain rectangle, a plain rule, a plain list. Ornament that has to be decoded is a cost with no return, which is the same conclusion the direction reached on shadows. A list is unbulleted unless it is prose: the reset makes it so, and a prose list opts its bullets back in with `.prose-list` ([#2017](https://github.com/markgoho/doula-cloud/issues/2017)), as GOV.UK's own list does. |
| **Von Restorff Effect** | The thing that differs is remembered — and this law is why the restrained accent works rather than being merely timid. Plum is memorable *because* it is almost the only color on the page. Every additional colored element spends that memorability. Applies once per screen. |

### Pace, feedback and how the product feels

These are the same commitments as [the governing principle's smoothness list](#the-governing-principle), stated as the laws they come from. [#418](https://github.com/markgoho/doula-cloud/issues/418) turns them into checks.

| Law | What it demands here |
|---|---|
| **Doherty Threshold** | The interaction budget is **under 400ms**, end to end, for anything a person does routinely — opening a client, saving a field, filtering a list. The brief's stricter "acknowledge within 100ms" is the *feedback* floor and sits inside this budget; 400ms is the completion budget. Over 400ms, the work is done optimistically or with skeletal loading, never with a spinner over the page. |
| **Cognitive Load** | Every element on a screen costs the reader something. This is the standing argument for cutting: if a thing does not help this person do this task now, it is removed. No metric tiles nobody asked for, no decorative icons, no counts that answer no question. |
| **Flow** | A doula working through a caseload is in a state worth protecting. Nothing interrupts it: no modal that was not asked for, no notification that steals focus, no navigation that loses scroll position or unsaved work. |
| **Aesthetic-Usability Effect** | The reason a form-heavy internal tool deserves a real design at all — a considered interface is perceived as more usable and is forgiven more. It carries a warning that this brief accepts: it also **masks usability problems**, so a screen looking good is never evidence that it works. That evidence comes from watching somebody use it. |
| **Peak-End Rule** | An experience is judged by its peak and its end. The peaks here are the moments that matter to a practice — sending an invoice, a client accepting an offer, completing an intake — and each should end in a clear, calm confirmation of what happened and what comes next. A task that ends by dumping the person back on a blank page has wasted its best moment. |

### What gets built, and what gets cut

| Law | What it demands here |
|---|---|
| **Occam's Razor** | Between two designs that serve the task equally, take the one with fewer parts. Applies to components as much as screens: a new atom must justify itself against composing existing ones. |
| **Pareto Principle** | A small share of the work carries most of the value. Design the paths a 14-doula agency walks every day — the client list, intake, the activity ledger, invoicing — to a higher standard than the paths walked once a quarter, and be explicit about which is which rather than spreading effort evenly. |
| **Cognitive Bias** | Our own judgment is the unreliable instrument. Two working rules: a design is not validated by the team liking it, and a default is never neutral — whatever is pre-selected is what most people will accept, so choose defaults as deliberately as any other decision. |

### Where the laws conflict

Three real tensions. Each is resolved here so no ticket has to relitigate it.

- **Hick's Law and Choice Overload against Tesler's Law.** Fewer choices are better, and a Practice's intake genuinely needs many fields. **Tesler wins on what exists; Hick wins on what is shown at once.** No field is deleted to make a form shorter. Fields are sequenced, grouped and deferred so that few decisions are present at any moment — and the irreducible complexity is absorbed by templates rather than passed to the doula. A question's answer is defaulted only under the Hick's Law row's rule: the question opens with nothing chosen, and a chosen answer is a departure that records why ([ADR-0055](https://github.com/markgoho/doula-cloud/blob/trunk/docs/adr/0055-form-design-patterns-is-a-rank-three-source-for-forms.md)).
- **Von Restorff and Selective Attention against the Aesthetic-Usability Effect.** Restraint makes the one accent memorable; a richer surface is perceived as more usable. **Restraint wins, and the aesthetic budget is spent on typography, rhythm and smoothness instead of on color** — which is exactly what [Where the character comes from](#where-the-character-comes-from) already says.
- **Goal-Gradient and Zeigarnik against "nothing moves that the user did not cause".** Progress indicators and unfinished-work cues are motion and attention the user did not ask for. **The Motion rule holds:** progress is *shown*, never animated at somebody; an unfinished Engagement appears in a list, never as a badge that pulses or a banner that follows a person around.

**Standing instruction.** These laws are a checklist for review, not a vocabulary to sprinkle through tickets. The reviewer is the Experience axis of `/code-review` ([#1682](https://github.com/markgoho/doula-cloud/issues/1682)): when a change touches a screen, it drives the rendered page at 320px and at desktop width and checks it against these tables and the GOV.UK table, per [`docs/agents/experience-review.md`](../agents/experience-review.md). Cite a law when it decides something. If a design has to break one, say which and why in the ticket — that is a legitimate outcome, and an undocumented one is not.

## Adopting this in `site/`

The marketing site was out of scope for the map that produced this brief. Since [ADR-0051](../adr/0051-the-marketing-site-is-sveltekit-not-hugo.md) it is a SvelteKit package that imports the app's own `app.css`, so it already spends these tokens rather than a copy of them. What the brief still says about the site:

- **The palette, the type scale and the spacing scale are stated as values, not as app components.** The site takes them from `tokens.css` by import, and `tokens.usage.spec.ts` holds its components to the same no-raw-values rule as the app's.
- **Figtree is self-hosted and open-licensed**, so the same font files serve both properties.
- **Where the two properties should differ, they may.** A marketing page is read once, at a distance, by somebody deciding; the app is read every day by somebody working. The marketing site may use the display step more freely and more generous vertical space. It must not introduce a second accent hue, a second family, or drop shadows.
- Adoption happens through the same process this map established — a ticket, a decision, a written record — as a separate effort.

## What this brief does not decide

Named here so nobody reads silence as permission:

- ~~**The token file itself.**~~ **Settled** on [#417](https://github.com/markgoho/doula-cloud/issues/417): M3 role names under a `--color-` prefix, eight type steps at four properties each, and a closed purpose-named prop on `Text` and `Heading` so a route never names a size. Working through it amended the palette above; this brief gave the values, and the API it did not give now exists in `app/src/lib/styles/tokens.css`.
- **The application shell's implementation.** The top bar described under Density is the shape the chosen direction rendered. Building it for the Staff side and the Client portal is separate work.
- **Templates.** The archetype set, what a Template owns, and its API are [#410](https://github.com/markgoho/doula-cloud/issues/410).
- ~~**The design tool.**~~ **Settled twice.** [#412](https://github.com/markgoho/doula-cloud/issues/412) chose pen.dev as the working surface ([ADR-0019](../adr/0019-pen-dev-is-the-working-surface-and-code-is-the-truth.md)), and [#1993](https://github.com/markgoho/doula-cloud/issues/1993) left it ([ADR-0061](../adr/0061-pen-dev-is-left-and-a-screen-is-designed-on-a-prototype-and-the-rendered-page.md)). A screen is designed on a prototype artifact and reviewed on the rendered page; `tokens.css` and the components are the only source.
- **The Client portal's relationship to the Staff side.** Whether the portal shares this palette exactly or is deliberately distinguished from it is not settled here.
