# The site's sections, "Read next", and the home page's bills line

**Draft of 2026-12-12, written on [#3255](https://github.com/markgoho/doula-cloud/issues/3255), under [ADR-0071](../adr/0071-the-site-has-four-sections-and-every-search-page-leads-somewhere.md).** These are the words that frame the search pages: the four section names, what a card calls its page, the indexes' titles, the "Read next" heading, and one line on the home page. Pass one's findings and what was done are in the pull request. The founder's read-aloud (pass two) has not happened.

## The four sections

A section is named for what a doula came to do. The name is a footer link and a heading on `/resources`. The kind sits above a card's title wherever cards from different sections are mixed, as in "Read next".

| Section | Footer and heading | A card's kind | Index title | Address |
|---|---|---|---|---|
| Guides | Guides | Guide | Guides for doulas | `/guides` |
| Tools | Tools | Tool | Free tools for doulas | `/tools` |
| Bills | Bills | Bills | Bills about doulas in Congress and the states (the hub's own title) | `/doula-legislation` |
| Compare | Compare | Comparison | DoulaCloud compared with other tools | `/compare` |

"Tools" and "Compare" and their index titles were written on #3070 and are not changed here. "Bills" names the record by the word a doula searches for. A guide is any search page at a top-level address.

## The footer

Two rows. The first is a navigation landmark named "Sections": Guides, Tools, Bills, Compare, each shown once it has a page. The second keeps Terms of Service, Privacy Policy and Support. The footer no longer links "Resources"; `/resources` is still built and listed in the sitemap, and it shows every page under its section's heading.

## "Read next"

The heading over the cards at the end of a search page: two or three pages from other sections, each card with its kind, its title and its description. The descriptions are each page's own meta description, already reviewed with that page.

## The home page

One line under the letter and the waitlist card, after a hairline, shown only once the bills hub exists:

> I also keep track of the bills about doulas in Congress and every state. I check them every week.

"the bills about doulas in Congress and every state" is the link, to `/doula-legislation`. The letter and the card stay first, so the form is still the page's purpose; this line is the one thing on the site that changes every week, and so the one reason to come back before January.
