# A site page is a wide column, and only its prose is held to the measure

Every page on the marketing site was one column capped at the reading measure (`--measure`, 65ch, about 650px). `ReadingPage` left its `center-l` at the primitive's default, so the cap meant for paragraphs also applied to the "Read next" cards, the index grids, the comparison tables and the bills hub's table. On a 1280px window those were squeezed into 650px, with the rest of the window empty.

The app had already decided the other way. `app/src/lib/styles/tokens.css` ([#541](https://github.com/markgoho/doula-cloud/issues/541), [#609](https://github.com/markgoho/doula-cloud/issues/609)) caps prose on the element and gives the page column no cap.

On 2026-12-12 the founder said the site had over-constrained the whole horizontal space when only paragraph text should be constrained. He chose a wide page cap with the prose held to the measure over no page cap at all ("yes go with your recommendation"):

**A site page's column is `--page-wide` (72rem). The paragraphs, lists and headings in it stop at `--measure`, centered in the column (amended below). A grid of cards takes the column's width, and a table sizes to its content.**

## The decision

- **The column.** `ReadingPage`'s column is capped at `--page-wide`, with the same gutter (since [#3346](https://github.com/markgoho/doula-cloud/issues/3346) the column is `main` itself, capped by its padding, where it was a `center-l`). The app keeps no page cap: an app screen holds a working table where more room shows more data. A site page is read, and an uncapped 2560px page would spread a four-column table across the window and leave prose stranded at the left edge. The two-width shape follows GOV.UK's page container and its two-thirds column ([ADR-0021](0021-govuk-is-the-reference-for-service-patterns.md)).
- **The prose cap is one rule in `ReadingPage`.** It covers `p`, `ul`, `ol`, `dl`, `blockquote` and `h1` to `h3`, and sits at no specificity (`:where()`). Any rule a component writes for itself therefore wins, and a component that wants the column says `max-inline-size: none`, as `PageCards` does.
- **Prose is centered in the column** (amended 2026-12-12, below). The text inside it stays left-aligned.
- **A table sizes to its content,** never narrower than the measure where there is room. Its column headings do not wrap; where a heading would push the table wider than a 320px screen, the heading is shortened and the line under the table says what it counts. That is how the bills hub's "Became law" became "Law" ([#3272](https://github.com/markgoho/doula-cloud/issues/3272)).
- **Not covered:** the home page's teaser, which sets its own width as a letter beside a card; the signed notes (`SignedNote`), which are one short letter; and the footer.

## Consequences

- A new component on a site page gets the measure on its prose automatically. A wide component has to opt out with `max-inline-size: none`.
- Pages that only show data stay pure HTML. A table is made responsive by its layout and its words, not by JavaScript.
- `--page-wide` is a site token kept in the app's `tokens.css`, because the site imports that stylesheet whole.

## Amendment, 2026-12-12: the prose column is centered

Left-aligned to a 72rem column, the prose sat in the left half of a wide window with the right half empty, and the waitlist card stretched to the full 72rem. The founder asked for the paragraphs and headings to be centered within the content container.

- **The prose column, not its text, is centered.** Paragraphs, lists, headings and disclosures are capped at the measure and centered in the column; their text stays left-aligned. The page title and its mark, the closing line and the waitlist card take the same width, so they share the prose's two edges.
- **A wider element shares the center line.** A table sizes to its content, never narrower than the prose, and is centered. A list of three or more cards takes the column's width in equal columns. One or two cards, such as "Read next", sit in the prose column and share its edges. The site's type is fluid, so a card width in `ch` grows with the window while the 72rem column does not. A centered grid of fixed-width cards therefore fell back to two cards and an orphan on a wide screen.
- **The measure is resolved once per page.** `--measure` is in `ch`, which each element reads in its own font, so a heading's cap came out wider than its paragraph's and the two did not line up. `ReadingPage` registers `--page-measure` as a length and sets it to `--measure` on the page, so it is worked out in the body font and every element inherits that one width.
- **A long table's heading row is sticky,** with CSS alone. Such a table has no scroll box of its own, so it fits from 320px by its words (as above) and its heading row sticks to the page as the reader scrolls: the bills hub's places and the register counts by state.

## Amendment, 2026-12-23: a page about DoulaCloud is drawn as cards

The redesign of 2026-12-15 ([#3515](https://github.com/markgoho/doula-cloud/issues/3515)) gave the home page and `/pricing` a tinted first panel and a card for each section. The other pages kept the plain column, so `/pay-per-birth` and `/pricing` covered one subject in two designs. The founder said that kind of inconsistency hurts the brand, and agreed to one rule:

**A page that explains or sells DoulaCloud is drawn as cards. A page that is read at length, looked up or filled in keeps the plain column.**

- **Cards:** the home page, `/pricing`, `/pay-per-birth`, `/contractor-doulas`, `/doula-on-call-schedule` and the comparison pages. They share `MarketingPage` and `EntrySection`. A search page gets them by passing `SearchPageFrame` a `pitch`.
- **Plain column:** the Terms, the Privacy Policy, `/support`, the legislation pages, the tools, the data pages and a Practice's own page.
- The rules above on centering the prose are for the plain column. In a card the heading is on one side and its text, still held to the measure, is on the other.
