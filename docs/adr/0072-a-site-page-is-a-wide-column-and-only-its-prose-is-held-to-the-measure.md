# A site page is a wide column, and only its prose is held to the measure

Every page on the marketing site was one column capped at the reading measure (`--measure`, 65ch, about 650px). `ReadingPage` left its `center-l` at the primitive's default, so the cap meant for paragraphs also applied to the "Read next" cards, the index grids, the comparison tables and the bills hub's table. On a 1280px window those were squeezed into 650px, with the rest of the window empty.

The app had already decided the other way. `app/src/lib/styles/tokens.css` ([#541](https://github.com/markgoho/doula-cloud/issues/541), [#609](https://github.com/markgoho/doula-cloud/issues/609)) caps prose on the element and gives the page column no cap.

On 2026-12-12 the founder said the site had over-constrained the whole horizontal space when only paragraph text should be constrained. He chose a wide page cap with the prose held to the measure over no page cap at all ("yes go with your recommendation"):

**A site page's column is `--page-wide` (72rem). The paragraphs, lists and headings in it stop at `--measure`, left-aligned to the column. A grid of cards takes the column's width, and a table sizes to its content.**

## The decision

- **The column.** `ReadingPage`'s `center-l` is capped at `--page-wide`, with the same gutter. The app keeps no page cap: an app screen holds a working table where more room shows more data. A site page is read, and an uncapped 2560px page would spread a four-column table across the window and leave prose stranded at the left edge. The two-width shape follows GOV.UK's page container and its two-thirds column ([ADR-0021](0021-govuk-is-the-reference-for-service-patterns.md)).
- **The prose cap is one rule in `ReadingPage`.** It covers `p`, `ul`, `ol`, `dl`, `blockquote` and `h1` to `h3`, and sits at no specificity (`:where()`). Any rule a component writes for itself therefore wins, and a component that wants the column says `max-inline-size: none`, as `PageCards` does.
- **Prose is left-aligned, not centered,** so the heading, the text and a wide table beside them share one left edge.
- **A table sizes to its content,** never narrower than the measure where there is room. Its column headings do not wrap; where a heading would push the table wider than a 320px screen, the heading is shortened and the line under the table says what it counts. That is how the bills hub's "Became law" became "Law" ([#3272](https://github.com/markgoho/doula-cloud/issues/3272)).
- **Not covered:** the home page's teaser, which sets its own width as a letter beside a card; the signed notes (`SignedNote`), which are one short letter; and the footer.

## Consequences

- A new component on a site page gets the measure on its prose automatically. A wide component has to opt out with `max-inline-size: none`.
- Pages that only show data stay pure HTML. A table is made responsive by its layout and its words, not by JavaScript.
- `--page-wide` is a site token kept in the app's `tokens.css`, because the site imports that stylesheet whole.
