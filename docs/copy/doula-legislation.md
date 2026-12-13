# `/doula-legislation`: the bills that mention doulas

**Draft of 2026-12-12, written on [#3242](https://github.com/markgoho/doula-cloud/issues/3242), under [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md)'s 2026-12-12 amendment.** A data page, one of the search pages: a doula who searches for a bill, or for the doula bills in her state, lands here and sees what each bill is, where it stands, and the legislature's own page for it. Pass one ran on 2026-12-12; its findings and what was done are in the pull request. The place groups and the bill pages ([#3256](https://github.com/markgoho/doula-cloud/issues/3256)) had their pass one on 2026-12-12 too, recorded in that pull request. The founder's read-aloud (pass two) has not happened.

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
| A summary under the title, where there is no note | Software's: a short summary and an impact line DeepSeek writes from the bill's own text (`scripts/legislationSummaries.ts`, [#3304](https://github.com/markgoho/doula-cloud/issues/3304)), labeled as such on the bill's page; see "Summaries" below |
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

A full-text search finds budgets and other long bills that mention doulas once. A bill whose title or summary names doulas is listed in its group; the others are folded under "N more bills mention doulas only in their text". The latest actions on the hub come only from bills that name doulas.

## The strings

### The hub, `/doula-legislation`

| Where | Words |
|---|---|
| `<title>` | Bills about doulas in Congress and the states \| DoulaCloud |
| `h1` | Bills about doulas in Congress and the states |
| Meta description | The bills in Congress and every state legislature that mention doulas, where each one stands, and a link to the legislature's own page. Checked every week. |
| Opening | The bills in Congress and the state legislatures that mention doulas, and where each one stands. The list is checked every week, most recently on {date}. |
| | Pick Congress or a state to see its bills. Each bill has its own page, with a link to the legislature's page for the full text. |
| `h2` | Congress and the states |
| Table columns | Place, Open, Law, Ended (a heading never wraps, and "Became law" made the table wider than a 320px screen); one row per place, its name the link, each count a plain number (a zero is muted). The bills that only mention doulas are left out of the table, since a fifth column does not fit at 320px |
| Under the table | Law counts the bills that became law and the resolutions that were adopted. A state's page also lists the bills that mention doulas only in their text, such as a budget. |
| Places with none | No bill that mentions doulas has been found in {list}. |
| `h2` | The latest actions |
| Each action | {Place} {number}, {title}: "{action}" on {date}. |
| `h2` | How the list is made |
| | Every week I search the full text of every bill for the word doula, in the current sessions and the ones just before them. A bill stays on the list after its session ends, so you can see how it ended. |
| | Some bills name doulas in their title or summary. Others, such as a budget, mention doulas only in their text. Each state's page lists those separately. |
| | The last action comes from the legislature's own record. If something here disagrees with the legislature's page, the legislature's page is right. Please email me when you see that. |
| Credit | Bill data comes from LegiScan, under the Creative Commons Attribution 4.0 license. The stage labels are mine. Software writes the line under each bill from the bill's text, unless I've written one. |
| `h2` | About DoulaCloud |
| | I'm Mark, and I'm building DoulaCloud, software for running a doula practice. DoulaCloud opens in January 2027. |
| Before the first check | The first weekly check hasn't run yet, so there are no bills to show. (noindexed) |

### A place's page, `/doula-legislation/<place>`

| Where | Words |
|---|---|
| `<title>` and `h1` | Bills about doulas in {Place} ("Congress" for federal) |
| Meta description | The bills in {the New York legislature \| Congress \| the DC Council} that mention doulas, where each one stands, and a link to the legislature's own page. Checked every week. |
| Opening | The bills in {legislature} that mention doulas, and where each one stands. The list is checked every week, most recently on {date}. |
| Counts strip | Open, Became law, Adopted, Ended, each a label over its count and a link to its group on the page; a group with none is left out |
| Link | See Congress and the other states |
| `h2` | Open, Became law, Adopted (each left out when empty) |
| Under Adopted | Resolutions that passed. They are not laws. |
| Folded, closed | Ended · 1 bill / Ended · {n} bills |
| Folded, closed | Bills that mention doulas only in their text · {n} |
| No bill names doulas | No bill here has doulas in its title or summary. |
| Each bill, one row | {number} in its own column; {title}, a link to the bill's page, cut at three lines; the note or summary under it, when there is one; four short bars for how far it has got (hidden from a screen reader, which reads the words); {stage label}, {date}, and in a group that mixes sessions, ({years} session). The link's accessible name is {number}: {title} |
| Under a bill with a live same-as companion | {The Assembly's \| The House's \| The Senate's} version is {number}. ({number} a link to its page; the chamber is the other bill's, from its number's letters; when they do not say a chamber: Same as {number}. The companion has no row of its own) |
| Under a bill that replaced another | This bill replaced {number}, {the Assembly's \| the House's \| the Senate's} version, on {date}. When the number's letters do not say a chamber: This bill replaced {number} on {date}. With no date: "on {date}" is left out. The replaced bill has no row of its own, and no place in the hub's latest actions; its page stays |
| `h2` | Where this comes from (the last-action paragraph and the credit, as on the hub) |
| `h2` | About DoulaCloud (as on the hub) |

Bills are related by LegiScan's same-as and replaced-by links, never by title (#3315).

Groups, for a bill that names doulas in its title or summary: **Open** is every bill LegiScan has not marked final, furthest along first (passed both chambers, passed one, introduced, filed before the session), then newest stage date. **Became law** and **Adopted** hold a bill that became law and a resolution, memorial or amendment that passed, whatever the session. Adopted is its own group, with a line under it, because a resolution that passed is not a law and "Became law" would say it is. **Ended** is everything else that is final: failed, vetoed, or left at a stage in a session LegiScan has archived. LegiScan's "adjourned" flag is not used for any of this: New York's is set when the legislature leaves for the year, with bills still waiting on the governor.

### A bill's page, `/doula-legislation/<place>/<bill>`

The address is the bill's number in lowercase and the session's first year (`s8622-2025`). A bill in a special session also carries `-special` and the session's ordinal (`s2500-2026-special-5`), because a state can file the same number there. A bill that only mentions doulas has a page too, noindexed and left out of the sitemap.

| Where | Words |
|---|---|
| `<title>` and `h1` | {Place} {number}: {title} |
| Meta description | {Stage label}, {date}. History, sponsors, and a link to {number} on the legislature's site. |
| Note, a card | `h2` In plain words, then the note, when there is one (ours; see below) |
| Summary, the same card, when there is no note | `h2` In plain words, then the summary, then **Impact:** and the impact line when the text made it clear, then: Software wrote this from the bill's text, and I haven't checked it. Read the bill to be sure. |
| Only mentions | This bill mentions doulas only in its text, not in its title. (Not "title or summary", since software's summary sits just above it and does mention doulas.) |
| `h2` | Where it stands: {stage label} |
| Steps | Introduced, Passed one chamber, Passed both chambers, Law (Adopted for a resolution); the reached ones in full ink, the current one bold with its date. A vetoed or failed bill has no steps, only Since {date}. |
| Labels | Last action, Sponsor or Sponsors, Session |
| Session | {session title}, or {session title}, adjourned |
| Links | Read {number} on the legislature's site / Read {number} on LegiScan; All the bills in {place} |
| `h2` | History |
| Each step | {date} "{what the legislature recorded}", a ruled row, newest first |
| Part kept | These are the latest {n} of {total} actions. The legislature's page has the rest. |
| `h2`s | Where this comes from; About DoulaCloud (as on a place's page) |

### Notes on bills

| Bill | Note | Read from |
|---|---|---|
| NY S8622, 2025 | Asks the state Department of Health to study how hospitals and birth centers work with doulas, and recommend how the state could designate doula-friendly places. The report is due by December 31, 2027. The bill sets no new rule for hospitals. | The bill's text, <https://legislation.nysenate.gov/pdf/bills/2025/S8622>, read 2026-12-12: § 2803-j-1 subdivisions 1 to 3, and no section that binds a facility |

### Summaries

A note is ours and is read line by line here. A summary is not: there are hundreds of bills, a new text every week, and a title alone often says nothing about what a bill does for doulas, so on 2026-12-12 the founder chose a labeled machine summary over a bare title. That is the one exception to reviewing every line, and the label is what makes it honest. The rules the summary is held to are in `SYSTEM_PROMPT` in `scripts/legislationSummaries.ts`; the code refuses a summary over 26 words or an impact line over 32, one with a link or markup, and one with a third-person pronoun, and then nothing is shown.

- The summary is one sentence on what the bill does about doulas, not the whole bill: a budget's summary is its doula line. Words a 12-year-old knows, no office names, section numbers or dates.
- The impact line starts "Doulas in" and the place, and says only what follows from the text: what a doula could do, must do, or be paid for. A study or a resolution says plainly that nothing changes for doulas yet. When the text does not make the effect clear, there is no impact line. On 2026-12-12 the founder asked for this line after reading the first round, and picked the model in a blind test of seven.
- "Would" for a bill that is not law, "would have" for one that failed or was vetoed, the present tense for a law or an adopted resolution.
- Only what the text says: no opinion, no guess at results such as better health or more work.
- When the text has no passage about doulas the summarizer could read, such as a scanned PDF, the bill shows only its title.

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
