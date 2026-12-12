# `/doula-legislation`: the bills that mention doulas

**Draft of 2026-12-12, written on [#3242](https://github.com/markgoho/doula-cloud/issues/3242), under [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md)'s 2026-12-12 amendment.** A data page, one of the search pages: a doula who searches for a bill, or for the doula bills in her state, lands here and sees what each bill is, where it stands, and the legislature's own page for it. Pass one ran on 2026-12-12; its findings and what was done are in the pull request. The founder's read-aloud (pass two) has not happened.

The page is a record, not a sales page. It takes no stance on any bill, carries one short line about DoulaCloud, and has no waitlist card.

## Why these addresses

`/doula-legislation` for the hub, and `/doula-legislation/<place>` for each place with a bill: `/doula-legislation/federal` for Congress, and the state's name in lowercase with hyphens for a state (`/doula-legislation/new-york`). A person searches "doula legislation" or "doula bill" with a state's name, so the address carries both words and the place. A page per place is how the list is filtered by state and federal with no JavaScript, and each is a page a search engine can send that state's doulas to. A place with no bill has no page; the hub names those places in one line. A place whose bills only mention doulas, such as in a budget, has a page that is noindexed and left out of the sitemap, so no indexed page is titled "Bills about doulas" with none on it.

## Where the bills come from

`scripts/legislation.ts` searches LegiScan's full text of every bill for "doula", in the current and the prior sessions, across every state and Congress, once a week (`.github/workflows/legislation.yml`). It reads each new or changed bill in full, and keeps reading a tracked bill until it reaches a final stage. The snapshot is committed to the `data/legislation` branch, and the site deploy copies it in. `docs/environment.md` has the key and the branch.

What each bill shows, and whose words they are:

| On the page | Whose words |
|---|---|
| The bill's number and title | The legislature's, as LegiScan carries them |
| Stage | Ours, a label for LegiScan's status value (table below) |
| Last action | The legislature's, quoted, with its date |
| Sponsor or Sponsors | The legislature's names, the primary sponsors only, up to three |
| A note under the title | Ours, written in `site/src/lib/legislationNotes.ts` and reviewed here |
| The link | The legislature's own page, or LegiScan's when LegiScan has no link to it |

### Stage labels

| LegiScan status | Label |
|---|---|
| 0, N/A (pre-filed) | Filed before the session |
| 1, Introduced | Introduced |
| 2, Engrossed | Passed one chamber |
| 3, Enrolled | Passed both chambers, not yet law |
| 4, Passed | Became law |
| 4, Passed, for a resolution, memorial or amendment rather than a bill | Adopted |
| 5, Vetoed | Vetoed |
| 6, Failed | Failed |

From the LegiScan API User Manual, v1.91, "Status / Progress", read 2026-12-12. An enrolled bill has passed both chambers and is not law yet; for New York's S8622 it is the stage before the Governor signs or vetoes, and the label says "not yet law" so the reader does not take it as done. LegiScan marks Failed for some states only, so a bill that died at the end of a session can still read "Introduced". That is why the session heading says when a session has adjourned, and why the last action is the legislature's own words.

### Bills that name doulas and bills that only mention them

A full-text search finds budgets and other long bills that mention doulas once. A bill whose title or summary names doulas is listed in full; the others are folded under "N more bills mention doulas only in their text", in the same session. The latest actions on the hub come only from bills that name doulas.

## The strings

### The hub, `/doula-legislation`

| Where | Words |
|---|---|
| `<title>` | Bills about doulas in Congress and the states \| DoulaCloud |
| `h1` | Bills about doulas in Congress and the states |
| Meta description | The bills in Congress and every state legislature that mention doulas, where each one stands, and a link to the legislature's own page. Checked every week. |
| Opening | The bills in Congress and the state legislatures that mention doulas, and where each one stands. The list is checked every week, most recently on {date}. |
| | Pick Congress or a state to see its bills. Each bill links to the legislature's own page, which has the full text. |
| `h2` | Congress and the states |
| Each place | {Place}: {n} bill(s) about doulas, {m} more that only mention(s) them; or, with none about doulas, {m} bill(s) that only mention(s) doulas |
| Places with none | No bill that mentions doulas has been found in {list}. |
| `h2` | The latest actions |
| Each action | {Place} {number}, {title}: "{action}" on {date}. |
| `h2` | How the list is made |
| | Every week I search the full text of every bill for the word doula, in the current sessions and the ones just before them. A bill stays on the list after its session ends, so you can see how it ended. |
| | Some bills name doulas in their title or summary. Others, such as a budget, mention doulas only in their text. Each state's page lists those separately. |
| | The last action comes from the legislature's own record. If something here disagrees with the legislature's page, the legislature's page is right. Please email me when you see that. |
| Credit | Bill data comes from LegiScan, under the Creative Commons Attribution 4.0 license. The stage labels are mine, and so is any note under a bill. |
| `h2` | About DoulaCloud |
| | I'm Mark, and I'm building DoulaCloud, software for running a doula practice. DoulaCloud opens in January 2027. |
| Before the first check | The first weekly check hasn't run yet, so there are no bills to show. (noindexed) |

### A place's page, `/doula-legislation/<place>`

| Where | Words |
|---|---|
| `<title>` and `h1` | Bills about doulas in {Place} ("Congress" for federal) |
| Meta description | The bills in {the New York legislature \| Congress \| the DC Council} that mention doulas, where each one stands, and a link to the legislature's own page. Checked every week. |
| Opening | The bills in {legislature} that mention doulas, and where each one stands. The list is checked every week, most recently on {date}. |
| Link | See Congress and the other states |
| `h2` | {The session's own title, from LegiScan} |
| Adjourned session | This session has adjourned. |
| A session with none named | No bill in this session has doulas in its title or summary. |
| Folded | 1 more bill mentions doulas only in its text / {n} more bills mention doulas only in their text |
| A bill's `h3` | {number}: {title} |
| Labels | Stage, Last action, Sponsor or Sponsors |
| Link | Read {number} on the legislature's site / Read {number} on LegiScan |
| `h2` | Where this comes from (the last-action paragraph and the credit, as on the hub) |
| `h2` | About DoulaCloud (as on the hub) |

### Notes on bills

| Bill | Note | Read from |
|---|---|---|
| NY S8622, 2025 | Asks the state Department of Health to study how hospitals and birth centers work with doulas, and recommend how the state could designate doula-friendly places. The report is due by December 31, 2027. The bill sets no new rule for hospitals. | The bill's text, <https://legislation.nysenate.gov/pdf/bills/2025/S8622>, read 2026-12-12: § 2803-j-1 subdivisions 1 to 3, and no section that binds a facility |

## Sources

| Fact | Source | Checked |
|---|---|---|
| Bills, status, history, sponsors | LegiScan Pull API, `getSearchRaw` and `getBill`, run by the script | Each week; the page prints the date |
| Status values and their meaning | LegiScan API User Manual v1.91 (revision 20250317), <https://api.legiscan.com/dl/LegiScan_API_User_Manual.pdf> | 2026-12-12 |
| Public API data is CC BY 4.0 and attribution is required | LegiScan's API and datasets pages, as quoted in search results; the pages themselves refuse automated fetches | 2026-12-12, to be confirmed in a browser before launch |

## Claims to check in review

- "Checked every week": `legislation.yml`'s cron, Mondays 10:37 UTC.
- "In the current sessions and the ones just before them": LegiScan's `year=3`, "recent". Confirm against the first real run's sessions.
- "The legislature's page is right": the page's own position, not a claim about LegiScan's accuracy.
- No claim is made that the list is complete, and none about what any bill will do.
