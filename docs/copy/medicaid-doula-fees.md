# `/tools/medicaid-doula-fees` — what Medicaid pays a doula, state by state

**Draft of 2026-12-12, written on [#3326](https://github.com/markgoho/doula-cloud/issues/3326).** It grows the New York tool ([#3086](https://github.com/markgoho/doula-cloud/issues/3086)) into one page per state and DC. New York's page keeps every line [`ny-medicaid-doula-fees.md`](ny-medicaid-doula-fees.md) records, including the counties wording the founder chose on 2026-12-10; only its address changed, and `/tools/ny-medicaid-doula-fees` redirects to `/tools/medicaid-doula-fees/new-york` (301, `firebase.json`).

It is a free tool under [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md). It is written in our words until a doula's replace them.

The pages sit in the search-page frame (#3082), which writes the one `h1`, the "Sources" section with each source's check date, and the "Last updated" line. Each state's figures, and the line each was read from, are in [`docs/research/medicaid-doula-fees.md`](../research/medicaid-doula-fees.md). A state's own paragraphs are in `site/src/lib/medicaidFeeStates.ts`, beside its figures, and are part of this review.

## The hub

**`<title>` and `h1`:** What Medicaid pays a doula, state by state

**Meta description:** Pick your state to see whether its Medicaid program pays doulas and, where the state's own documents give it, the rate, with a calculator for most of those states. Where it doesn't pay, see the bills about doulas there. You can use it without signing up.

**Opening**

> Pick your state. Where Medicaid pays doulas and the state's own documents give the rate, you'll see it, and in most of those states you can add up what one client's pregnancy pays. Where Medicaid doesn't pay, you'll see the bills about doulas there, or a note you could send your state legislators.

Then one section per group, each a list of state names linking to the state's page. A group with no state is left out.

| Group heading | Which states |
|---|---|
| Medicaid pays doulas, and the rate is here | A rate read on the state's own site, in its statute, or in its approved state plan |
| Medicaid pays doulas, and the rate isn't shown here | Covered, but the state posts no rate anywhere it could be read |
| A law says Medicaid will pay doulas, and it doesn't yet | Enacted, not yet billable on the check date |
| Medicaid doesn't pay doulas | No coverage and nothing enacted |
| Not settled yet | The state's own documents did not settle it. These pages are noindexed and left out of the sitemap |

## A state's page

**`<title>` and `h1`**, by group:

| Group | Title |
|---|---|
| The rate is here | How much {State} Medicaid pays a doula |
| The rate isn't shown here | How {State} Medicaid pays a doula |
| Not yet | When {State} Medicaid starts paying doulas |
| Doesn't pay, or not settled | Does {State} Medicaid pay for a doula? |

**Meta description**, by group:

- The rate is here, with a calculator: What {State} Medicaid pays a doula, read from the state's own documents, with a calculator. You can use it without signing up.
- The rate is here, table only: What {State} Medicaid pays a doula, read from the state's own documents.
- The rate isn't shown here: How {State} Medicaid pays a doula, and where the state publishes the rate.
- Not yet: When {State} Medicaid starts paying doulas, and the law that says it will.
- Doesn't pay: Whether {State} Medicaid pays for doula care, the bills about doulas in {State}, and who to write to.
- Not settled: Whether {State} Medicaid pays for doula care, and the bills about doulas in {State}.

**Opening:** the state's own paragraphs, plain facts the sources carry. Where the rate isn't shown, they say why, in the first person ("I couldn't read the fee schedule"), and what the state does pay for.

**Notice** (when the state has one): a line set apart, such as New York's on managed care plans or DC's on the year its rates cover. A notice that has lapsed comes off.

**Section: The rates** (a state whose rate is here). The state's caption ("Fee-for-service rates in effect since March 1, 2024", "Rates for January 1 through December 31, 2026"); one row per service, "{Service} ({code})" with a line under it; one column per region, or one "Rate" column. Where every counted service has a cap, a last row: "Most you can bill for one pregnancy", with what it counts in brackets where that is short ("(8 visits and the birth)"). A row can be an alternative to the others, such as Oregon's birth without the package; it is in the table and left out of the calculator and the maximum.

**Section: Add up your total** (a state whose services add up; a state whose rows are alternatives, such as DC's or Arkansas's, or whose caps couldn't be read, such as Minnesota's, has the table only). The same lines as New York's, and one more:

| Where | Words |
|---|---|
| No-script line | The calculator needs scripts turned on. The table above has every rate. |
| A count's label | The state's label for it ("Time before the birth, in 15-minute units"), or the service's own |
| A count's hint | From 0 to {cap}, or "As many as you bill" with no cap, after the state's own hint when it has one ("4 units is a visit, from 0 to 32") |
| A service paid once | Include the {unit} |
| Region legend | Region (only where the state prices by region) |
| Before a region is picked | Pick a region to see your total. |
| A count over its cap | The schedule pays for up to {cap} {units}, so I've counted {cap}. |
| Counts over a cap two services share | The schedule pays for up to 32 units (8 visits) in all, so I've counted 32. (Rhode Island's: up to 7 payments in all) |
| A line | 3 visits × $93.75 = $281.25 |
| A service paid once | The birth is $750.00 |
| Total | Your total at fee-for-service rates is $1,031.25 |

**Section: Bills about doulas in {State}** (a state that doesn't pay, isn't paying yet, or isn't settled, when the weekly bills snapshot has some). Up to five: the open ones, then those that became law, the ones whose title or summary names Medicaid first. Each is its number, linking to its page under `/doula-legislation`, its title, and its stage. Under them: "Every bill about doulas in {State}", linking to the state's bills page.

**Section: Ask your state legislators** (a state whose Medicaid doesn't pay doulas, and nothing enacted; not a state with a law already passed, and not one still unsettled)

When an open bill names Medicaid:

> A bill above names Medicaid. You could ask your legislators to support it.

Otherwise, one of these (neither when the weekly bills check hasn't run, as in a pull request build), then the note:

> There's no open bill about doulas in {State}.

> None of the open bills about doulas in {State} names Medicaid.

> Here's a short note you could send.

The note:

> I'm a doula in [your town], and I'm writing to ask you to sponsor a bill that has {State} Medicaid pay for doula care. Medicaid in {n} states and DC already pays for it. A doula is with a family through pregnancy, the birth and the weeks after, and Medicaid in {State} doesn't pay for it now. I'd be glad to talk about what it would take. Thank you for reading.

{n} is counted from the states in both "Medicaid pays doulas" groups, so the note says nothing the pages don't; "and DC" is there only while DC is one of them. Under it, where the legislature has a lookup page that was checked: "Find your legislators on the site of {the legislature}". There is no form, and nothing is sent or collected: the reader copies the note.

**Then, on every state's page:** "See what Medicaid pays a doula in another state", linking to the hub; a section on billing Medicaid; the closing section, "For the clients who pay you themselves", and "Try it on your next three births", as on New York's page.

The section on billing Medicaid is New York's own on New York's page. On every other page it is this (added 2026-12-25; not read aloud yet):

> **If you bill Medicaid.** Medicaid billing isn't on in DoulaCloud yet, and New York comes first. If you want it for {State}, tell me at [hello@doula.cloud](mailto:hello@doula.cloud). That's how I'll pick the next state.

## What these pages do not say

- Who qualifies for Medicaid, how to enroll as a Medicaid doula, or how to bill.
- That a plan pays the same, more or less than the fee-for-service rate.
- A rate read from a tracker, a news story, or a health plan's copy of a state notice. A rate the state's own documents couldn't give on the check date isn't printed. Delaware is the one exception, decided by the founder on 2026-12-13: the state posts no doula rate, two of its Medicaid plans print the same one, and the page prints it as the plans' rate.
- A count of users, or any other tool.

## Review

Pass one ran on 2026-12-12; its findings, and what changed for each, are on the pull request. Pass two, the founder reading it aloud, is still to come. Pass one also asked for a plain-words gloss of "fee-for-service" in the captions and the calculator's total line; that line is New York's founder-approved wording, so it's left for pass two.
