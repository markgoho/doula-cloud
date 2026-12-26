# The product's look is a soft mulberry world with a left nav, and an app screen shows facts without labels

Status: accepted, 2026-12-15. Decided by the founder from a clickable prototype, over three dealt directions and two rounds of changes.

The founder judged the Staff app and the marketing site to look amateurish. Three directions were drawn from scratch with every recorded visual rule suspended. The founder picked the layout of the first with the look of the second, reviewed the combined prototype twice, and chose its typeface and the home page. The prototype is sample data at [the chosen direction](https://claude.ai/artifact/7MkC3gQWc1AJX12DPKvyRi), private to the founder; what it decided is written here, and the code is the record from the moment it is built.

**DoulaCloud has one look across the app, the site and ops: Figtree, a mulberry accent, tinted surfaces without borders, and generous round corners. The Staff app has a fixed left nav. A list that is picked from sits beside its panel; a Client has a page of their own. Each fact is shown without a label where the value says what it is. The interface adds a control only when there is enough data to need it. A dialog never scrolls.**

## What it supersedes

- **[ADR-0063](0063-impeccable-is-adopted-a-screen-is-improved-by-blind-rubric-rounds-and-the-staff-app-looks-like-its-category.md), "The visual world"**: the blue primary, the night-blue shell, the near-white ground with neutral hairlines, and the lamp. Its method, and everything else in it, stands.
- **The design brief**: Hanken Grotesk; one corner radius; "containers are declared by an edge, never a fill or a shadow"; the 60px top bar as the Staff shell.
- **[#2741](https://github.com/markgoho/doula-cloud/issues/2741)'s open question**: the brand's color is the product's primary. There is one mulberry, on the app, the site, the mark and the icons.

ADR-0060's 16px floor and 1.25 scale, ADR-0024 and ADR-0025 on layout, ADR-0021 on service patterns, and the brief's Voice section all stand.

## Color

- **Mulberry is for what a person can press and where they are**: the primary action, a link, the current place, the focus ring.
- **Orange is for what needs attention**: nobody on call, an unsigned contract, a message not answered. **Red is for money that is overdue, an error, and an act that cannot be undone.** Neither is the accent. With a mulberry alert, a gap in cover and the selected nav item look the same.
- **A hue per person is for telling people apart**, never for status. With one doula the Clients carry the hues; with many, the Doulas do and the Clients are neutral.
- **A surface is a tint, not an outline.** A border is kept for a control a person types into, for a gap in cover (dashed), and for a drawn document.

## Type

Figtree, self-hosted, at ADR-0060's sizes.

## Icons

Added 2026-12-16 ([#3626](https://github.com/markgoho/doula-cloud/issues/3626)). Phosphor `regular` at rest and `fill` for the current place and for a status, in place of [#96](https://github.com/markgoho/doula-cloud/issues/96)'s `light` and `duotone` and its 20px threshold. The delivery in #96 stands.

## Layout

- **The left nav is fixed**, with the account at its foot. On a phone it is a bar at the bottom. There is no back link: the nav says where the person is. **Amended, 2026-12-25 ([#3759](https://github.com/markgoho/doula-cloud/issues/3759)):** on a phone the nav did not say which Practice, so a person in several gets a row above the page that names the current one and switches from there. A person in one Practice sees no row. **Amended, 2026-12-26:** the nav stays on a screen whose address has no Practice, Your account and two-factor setup, and is the nav of the Practice the person came from. Only a person with no Practice to go to sees none.
- **The Staff nav sits on its own tint and folds to icons** (decided 2026-12-16 on the round 3 drawings, #3612). `--color-surface-dim` is one step from the ground beside it, in both themes (a step deeper in light, a step below the ground in dark), and the nav draws on it with no border. "Collapse" at the nav's foot folds it to its icons and "Expand" opens it again; no icon moves, the choice is remembered on that device, and the Practice's name gives way to a rule while folded. A folded item keeps its name, shows it in a tip on hover and keyboard focus, and keeps its count at the icon. The phone's bar is unchanged.
- **The Practice's activity is not on the Overview.** It is one row on Settings, open to the same people, and each Client's own activity stays on the Client's record.
- **Two layers where a person works through a list**: Overview, Schedule and Invoices show the list beside the panel. **One full page where a person goes to a thing**: Clients is a page of its own, and so is each Client's record. **Amended, 2026-12-25 ([ADR-0089](0089-what-a-press-changes-decides-how-a-screen-is-navigated.md)):** a list has a panel only when it passes three tests, a page has two levels of navigation at most, and a page opened from a list or an overview page links up to it by name.
- **A page's heading starts at one place on every page**, full or two-layer, so nothing moves as a person goes from one nav item to the next. The main action sits beside the heading. On a wide screen the logo over the nav (in the Client portal, the Practice's name), the heading and the panel's header are centered on one line, in a first row whose height the shell sets (`--shell-first-row`).

## Facts without labels

A value that says what it is gets no label: "Today, 5:30pm", "Prenatal visit", "418 Meigs Street, Rochester". An icon may separate one fact from the next. A label stays where the value alone is ambiguous: two dates, two amounts, a bare number, and every form field. The accessible name still says what a fact is where sight would rely on the icon.

This narrows Voice rule 10's "a label and its value" to the facts that need one.

**Amended 2026-12-23 ([#4352](https://github.com/markgoho/doula-cloud/issues/4352)), decided by the founder.** Two people in one row are such a case. Where a row names both a Client and a Doula, the Client comes first in bold, and the Doula goes under the Client, after a word that says why ("On call"), with the Doula's own circle directly before the Doula's name. A circle never stands beside another person's name. A Practice of one Doula names no Doula there. Tonight on the Overview and on On call is the first screen built to this, and replaces [#3681](https://github.com/markgoho/doula-cloud/issues/3681)'s line for each Doula.

## The interface answers the data

A control appears when the data is large enough to need it. A list gains a search box past ten items, so a doula with three invoices never sees one, and a filter by Doula exists only in a Practice with more than one. Each threshold is a named constant beside the list that uses it.

## Dialogs and drawers

**A dialog holds one quick act or one short fact, and never scrolls, at 320px included.** Picking from a list, or a form of more than two fields, is a drawer from the side, or a page. The drawer may scroll.

## A native select, styled

A select stays a `<select>`. `appearance: base-select` styles its list where the browser supports it, and the browser's own list is the fallback. It is never rebuilt from script.

## Activity

**Decided on #3616 and built in #3624 (2026-12-16).** Activity is drawn two ways. On a Client's record and on a piece of care it is **Moments**: what matters large, with its value, a small edit small, and a run of small edits folded. On the Practice's Activity page it is **Stacked**: one list in order under its days, every entry the same size. An entry is never a sentence: a short title, whom it concerns, its value, then who and when directly under it, never across a gap at the right. A title that opens something is **underlined** and its icon sits in a filled circle; an entry that only happened is plain. Neither difference rests on color or on hover. DESIGN.md's "Activity entries" holds the detail.

## Consequences

- `tokens.css`, `fonts.css` and `DESIGN.md` change first, and the components follow, then the screens.
- Until a screen is rebuilt it carries the new color and type on its old layout. Nothing has launched, so a half-changed app is acceptable for that time.
- The site's home page is the receipt version (PR [#3140](https://github.com/markgoho/doula-cloud/pull/3140)), in this look.
