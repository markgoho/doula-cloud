# The 404 page and the two index titles

**Draft of 2026-12-11, written on [#3070](https://github.com/markgoho/doula-cloud/issues/3070).** The page is `site/src/routes/404/+page.svelte`, prerendered to `404.html`, which Firebase Hosting serves with a 404 status for a path that has no file. The index titles are in `SEARCH_PAGE_SECTIONS` in `site/src/lib/searchPage.ts`.

**Pass two, the founder's read-aloud, is deferred by the founder on 2026-12-11 to after deploy ([#3159](https://github.com/markgoho/doula-cloud/issues/3159)) and is not yet done.**

Both live in `docs/copy/` because they are lines a person reads. The page is noindexed and has no canonical. It is also reachable at `/404`, a 200 for a reader who types it, and the noindex covers that.

---

## The 404 page

> # Page not found
>
> You can go to the [home page](/) or to [resources](/resources).
>
> You can also [ask a question about DoulaCloud](/ask), or email me at [hello@doula.cloud](mailto:hello@doula.cloud).

Why each line is there:

| Line | Reason |
|---|---|
| "Page not found" | Says what happened, in the words a browser's own error uses. |
| Links to the home page and resources | The two places a lost reader can start from. Resources lists every tool and comparison. |
| "You can also ask a question about DoulaCloud, or email me at hello@doula.cloud." | The Q&A ([`ask-page.md`](ask-page.md)) answers at once. Then the site's contact address ([`support-page.md`](support-page.md)), in the founder's first person. |

## The two index titles

| Page | Title (`h1` and document title) | Reason |
|---|---|---|
| `/tools` | Free tools for doulas | Says what the pages under it are. |
| `/compare` | DoulaCloud compared with other tools | Says what the pages under it are, with no tool's name in it ([ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md)). |

Each index lists the search pages under its prefix, each with the page's own title as the link and its description under it, the same shape as `/resources`.
