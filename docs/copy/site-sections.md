# The site's sections, "Read next", and the home page's bills line

**Draft of 2026-12-12, written on [#3255](https://github.com/markgoho/doula-cloud/issues/3255), under [ADR-0071](../adr/0071-the-site-has-four-sections-and-every-search-page-leads-somewhere.md).** These are the words that frame the search pages: the four section names, what a card calls its page, the indexes' titles, the "Read next" heading, and one line on the home page. Pass one's findings and what was done are in the pull request. The founder's read-aloud (pass two) has not happened.

## The four sections

A section is named for what a doula came to do. The name is a footer link and a heading on `/resources`. The kind sits above a card's title wherever cards from different sections are mixed, as in "Read next".

| Section | Footer and heading | A card's kind | Index title | Address |
|---|---|---|---|---|
| Guides | Guides | Guide | Guides for doulas | `/guides` |
| Tools | Tools | Tool | Free tools for doulas | `/tools` |
| Legislation | Legislation | Legislation | Bills about doulas in Congress and the states (the hub's own title) | `/doula-legislation` |
| Compare | Compare | Comparison | DoulaCloud compared with other tools | `/compare` |

"Tools" and "Compare" and their index titles were written on #3070 and are not changed here. "Legislation" names the section as its address does, and is singular like the other kinds; the hub's title keeps "Bills", the word a doula searches for (founder, 2026-12-12). A guide is any search page at a top-level address.

## The footer

Two rows. The first is a navigation landmark named "Sections": Guides, Tools, Legislation, Compare, each shown once it has a page. The second keeps Terms of Service, Privacy Policy and Support. The footer no longer links "Resources"; `/resources` is still built and listed in the sitemap, and it shows every page under its section's heading.

## "Read next"

The heading over the cards at the end of a search page: two or three pages from other sections, each card with its kind, its title and its description. The descriptions are each page's own meta description, already reviewed with that page.

## The home page

No line. The founder removed it on 2026-12-12 ("it just feels out of place"): the footer's Legislation link already reaches the bills from every page.
