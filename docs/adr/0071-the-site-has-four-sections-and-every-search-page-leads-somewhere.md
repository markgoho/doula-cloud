# The site has four sections, and every search page leads somewhere

[ADR-0069](0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md) started the search pages before launch, and by 2026-12-12 the site had eleven of them in four kinds: guides, tools, bills ([#3242](https://github.com/markgoho/doula-cloud/issues/3242)) and comparisons. The only route to them from inside the site was one "Resources" link in the footer ([#3082](https://github.com/markgoho/doula-cloud/issues/3082)), which led to a flat list. A reader who landed on one page from a search found no route to the next, and the home page led nowhere but its own form.

On 2026-12-12 the founder asked to think about the hierarchy of the site now that content was being added. He took every recommendation the same day ("love the recomendations, let's proceed"): <!-- spelling:ignore: the founder's words, quoted -->

**The site's search pages sit in four sections named for what a doula came to do: Guides, Tools, Bills and Compare. Every page's footer names all four. URLs stay as they are, and the hierarchy is in the navigation. Each search page ends with links to related pages ("Read next"). The home page carries one line, under the letter and the waitlist card, that points to the bills.**

## The decision

- **A page's section follows from its address** (`sectionOf` in `site/src/lib/searchPage.ts`): `/tools/…` is a tool, `/compare/…` a comparison, `/doula-legislation` and below are bills, and any other top-level search page is a guide. No page can sit in two sections or in none, and no list of pages per section has to be kept in step by hand.
- **Each section has an index:** `/guides` (new), `/tools`, `/compare`, and for bills the hub itself. `/resources` stays, now grouped under the four section headings, and is listed in the sitemap.
- **The footer's first row is the four sections**, a navigation landmark, each shown once it has a page; its second row keeps Terms of Service, Privacy Policy and Support. The footer stops linking "Resources" by name, because the four section links reach every page it listed.
- **URLs do not move.** The pages are already indexed, and the section is visible from the navigation and the cards; moving a guide under `/guides/` would cost redirects and give a reader nothing.
- **"Read next".** A search page names its related pages (`related` in its `search.ts`), and its frame shows them as cards with the kind, the title and the description. The build fails on a related page that does not exist, except a bills page, which exists only once there is a snapshot and is then left out.
- **The home page line** sits below the teaser, after a hairline, so the letter and the form stay the page's purpose. It points to the bills because they are the one section that changes every week. The draft January home page ([#3140](https://github.com/markgoho/doula-cloud/pull/3140)) carries the footer's sections and the line forward.

## Consequences

- ADR-0069's account of how a reader reaches a search page gains the footer's sections and "Read next". Nothing in ADR-0069 is superseded.
- The cards (`PageCards.svelte`) are the site's one way of listing search pages: the indexes, `/resources` and "Read next" all use them.
- A new search page names its related pages when it is written, and a new kind of page needs a section here first.
- Copy: `docs/copy/site-sections.md`, reviewed under [ADR-0068](0068-site-copy-is-reviewed-by-an-agent-that-did-not-write-it-and-read-aloud-by-the-founder.md).

## Amendment, 2026-12-12

The founder renamed the Bills section to **Legislation** and removed the home page line the same day ("maybe we should call that Legislation and remove the 'I also keep track' line it just feels out of place"). The footer's Legislation link is now the home page's only route to the bills. The hub's title still says "Bills about doulas", the word a doula searches for.

## Amendment, 2026-12-24

The Q&A at `/ask` ([ADR-0085](0085-the-qa-answers-a-doula-who-is-deciding-from-published-words-only-and-hello-stays-a-persons.md)) is in none of the four sections. Like `/pricing` and `/support`, it is not a search page: it has no `search.ts`, so `sectionOf` never reads its top-level address as a guide. The footer links to it as "Ask a question" in the second row, beside Pricing and Support. Home, pricing and each comparison page also lead to it, with three questions to press.

## Amendment, 2026-12-25

Help at `/help` ([ADR-0087](0087-help-explains-the-staff-app-to-one-reader-at-a-time-and-a-daily-run-keeps-it-true.md)) is in none of the four sections. Like `/pricing`, `/support` and `/ask`, a Help page has no `search.ts`. The footer links to it as "Help" in the second row, before Support.
