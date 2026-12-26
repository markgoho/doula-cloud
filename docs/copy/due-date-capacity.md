# `/tools/due-date-capacity`: which months are full

**Draft of 2026-12-11, pass one applied the same day, written on [#3092](https://github.com/markgoho/doula-cloud/issues/3092).** A free tool under [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md): nothing stands between a doula and the result. The page has no form. Its one ask, signup, is at the end, after the planner. It is written in our words until a doula's replace them. The founder's read-aloud (pass two) is deferred to after deploy and is not done.

The page sits in the search-page frame (#3082). The frame writes the one `h1`, the "Sources" section with each source's check date, and the "Last updated" line. The code is `site/src/routes/tools/due-date-capacity/`: `capacity.ts` is the arithmetic, `MonthTable.svelte` the table the example and the planner share, `Planner.svelte` the script-only part.

## The facts, and where each was read

All three were read on **2026-12-11**.

| Fact | Source |
|---|---|
| Early term is 37 0/7 through 38 6/7 weeks, full term 39 0/7 through 40 6/7, late term 41 0/7 through 41 6/7, postterm 42 0/7 and beyond | ACOG Committee Opinion No 579, Obstetrics and Gynecology 2013;122(5):1139-40, abstract on PubMed (read through NCBI's E-utilities, since the page itself is behind a cookie wall); the same four ranges on the SMFM publication page |
| Before that, the period from 3 weeks before until 2 weeks after the estimated date of delivery was considered "term" | The same abstract, first sentence |
| 10.41% of births in the United States in 2023 were preterm, meaning before 37 weeks | NCHS Data Brief No. 507, "Births in the United States, 2023", August 2024: "The preterm birth rate was essentially unchanged at 10.41% in 2023", and its notes say "Preterm is less than 37 weeks of gestation" |
| The default window is 3 weeks before the due date through the day before 2 weeks after it | Our choice, from the 37 0/7 through 41 6/7 span above: a due date is 40 0/7, 3 weeks before is 37 0/7, and 2 weeks after would be 42 0/7, which is postterm, so the window stops the day before |
| A client counts in every calendar month her window touches | Our rule, stated on the page and unit-tested in `capacity.spec.ts` |
| Not used: the 4.82% born at 41 weeks or later in 2023. The brief counts 41 0/7 and later together with postterm, which does not match the window's end at 41 6/7, so it would mislead | NCHS Data Brief No. 507 |

## The page

**`<title>` and `h1`:** A due date planner that shows which months are full

**Meta description:** Enter your clients' due dates and how many births you take a month, and see which months are full. You can use it without signing up.

**Opening**

> Put in your clients' due dates and how many births you take a month. You'll see which months could be full. The planner can't say when any one baby will come.

**A notice**

> Nothing you type in the planner leaves your browser.

The page keeps no storage and makes no request with the dates (`page.svelte.spec.ts` checks `fetch`, `localStorage` and `sessionStorage`).

**Section: An example.** Built from `capacity.ts`, with the script off. The four due dates are made up.

> Say you take 3 births a month and have four clients due in the spring of 2027. Each client could give birth from 3 weeks before the due date up to 2 weeks after it. I call that the window.
>
> - Due March 4, 2027, window February 11 to March 17
> - Due March 26, 2027, window March 5 to April 8
> - Due April 14, 2027, window March 24 to April 27
> - Due May 6, 2027, window April 15 to May 19

A table of Month, Could give birth, and With 3 a month: February 2027 1 Room left, March 2027 3 Full, April 2027 3 Full, May 2027 1 Room left.

> March and April are full, because 3 windows touch each of them. Another client whose window touches either month would put you over.

**Section: Try your own due dates.** The planner.

| Where | Words |
|---|---|
| No-script line | The planner needs JavaScript. The example above shows how it works. |
| Due dates legend | Due dates |
| Each date field | Due date 1, Due date 2 and so on, with the line "Window: August 20, 2027 to September 23, 2027" under it once a date is picked |
| Buttons | Add another due date; Remove (read as "Remove due date 2") |
| Births field | Births you take a month |
| Window legend | The window around each due date |
| Weeks fields | Weeks before; Weeks after |
| Weeks hint | From 0 to 8 weeks |
| Before a date is picked | Enter a due date to see your months. |
| Table | Caption "Clients who could give birth each month"; columns Month, Could give birth, With N a month; the last column says Room left, Full, or Over by N |

**Section: How the months are counted**

> A client counts in every month the window touches. If a window runs from February 11 to March 17, that client counts in February and in March. So each number is how many clients could give birth in that month, not how many will.
>
> A month is Full when its number matches the births you take, and Over when the number is higher.

**Section: Where the window comes from**

> I start with 3 weeks before the due date and end 2 weeks after it, the day before the 2 weeks are up. That is 37 weeks 0 days through 41 weeks 6 days of pregnancy. Until 2013 the American College of Obstetricians and Gynecologists and the Society for Maternal-Fetal Medicine called that whole stretch term. Now they split it into early, full and late term.
>
> You can change the weeks to match how you work.

**Section: Babies come outside the window**

> About 1 in 10 births in the United States in 2023 came before 37 weeks, so some babies will arrive before any window starts.

(10.41% from the Data Brief, rounded to "about 1 in 10" on the page, as pass one asked.)

**Section: See which days nobody is on call** (rewritten 2026-12-25 under [ADR-0088](../adr/0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md); not read aloud yet)

> A full month is easier with a backup. In DoulaCloud, each birth shows who's on call and which days nobody is, so you know where you need one. [On call and backups](doula-on-call-schedule.md)
>
> I'm Mark, and I built DoulaCloud. It's software for running a doula practice.

The on-call claim is the one on [`doula-on-call-schedule.md`](doula-on-call-schedule.md).

**Section: Try DoulaCloud on your next three births**

> You can set up your practice without a credit card. After your first three births, it's $20 a birth.

**[Take my first three births free]**, to signup

**Sources** (the frame writes this section, each with the date checked, December 11, 2026)

- ACOG Committee Opinion No 579: Definition of term pregnancy (Obstetrics and Gynecology, 2013), on PubMed
- Definition of Term Pregnancy, ACOG Committee Opinion No. 579 (Society for Maternal-Fetal Medicine)
- Births in the United States, 2023 (NCHS Data Brief No. 507)

## What this page does not say

- It gives no medical advice and says nothing about when a baby will come. It plans a calendar.
- It does not take counts per month without a date. Only due dates go in.
- It names no other tool and carries no count of users.
