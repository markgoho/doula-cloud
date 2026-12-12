# `/tools/medicaid-doula-fees` — what Medicaid pays a doula, state by state

**Draft of 2026-12-12, written on [#3326](https://github.com/markgoho/doula-cloud/issues/3326).** It grows the New York tool ([#3086](https://github.com/markgoho/doula-cloud/issues/3086)) into one page per state and DC. New York's page keeps every line [`ny-medicaid-doula-fees.md`](ny-medicaid-doula-fees.md) records, including the counties wording the founder chose on 2026-12-10; only its address changed, and `/tools/ny-medicaid-doula-fees` redirects to `/tools/medicaid-doula-fees/new-york` (301, `firebase.json`).

It is a free tool under [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md). It is written in our words until a doula's replace them.

The pages sit in the search-page frame (#3082), which writes the one `h1`, the "Sources" section with each source's check date, and the "Last updated" line. Each state's figures, and the line each was read from, are in [`docs/research/medicaid-doula-fees.md`](../research/medicaid-doula-fees.md). The page text for a state is in `site/src/lib/medicaidFeeStates.ts`, beside its figures.

## The hub

**`<title>` and `h1`:** What Medicaid pays a doula, state by state

**Meta description:** Pick your state to see whether its Medicaid program pays doulas, the rate from the state's own fee schedule, and a calculator. Where it doesn't pay, see the bills about doulas there. You can use it without signing up.

**Opening**

> Pick your state. Where Medicaid pays doulas, you'll see the rate from the state's own fee schedule and can add up what one client's pregnancy pays. Where it doesn't, you'll see the bills about doulas there, or a note you could send your state legislators.

Then one section per group, each a list of state names linking to the state's page. A group with no state is left out.

| Group heading | Which states |
|---|---|
| Medicaid pays doulas, at a rate the state publishes | A fee-for-service schedule read from the state's own documents |
| Medicaid pays doulas through its health plans | Covered, but the plans set the rate or the state publishes none |
| A law says Medicaid will pay doulas, and it doesn't yet | Enacted or approved, not yet billable on the check date |
| Medicaid doesn't pay doulas | No coverage and nothing enacted |
| Not settled yet | The state's own documents did not settle it. These pages are noindexed and left out of the sitemap |

## A state's page

**`<title>` and `h1`**, by where the state stands:

| Status | Title |
|---|---|
| Pays, published rate | How much {State} Medicaid pays a doula |
| Pays through plans | How {State} Medicaid pays a doula |
| Not yet paying | When {State} Medicaid starts paying doulas |
| Doesn't pay, or not settled | Does {State} Medicaid pay for a doula? |

**Meta description**, by status:

- Pays, published rate: What {State} Medicaid's fee-for-service schedule pays a doula, from the state's own documents, with a calculator. You can use it without signing up.
- Pays through plans: How {State} Medicaid pays a doula through its health plans, from the state's own documents.
- Otherwise: Whether {State} Medicaid pays for doula care, the bills about doulas in {State}, and who to write to.

**Opening:** the state's own paragraphs, plain facts with a source each.

**Notice** (when the state has one): what a managed care plan pays, as New York's does.

**Section: The rates** (a state with a published rate). Caption "Fee-for-service rates in effect since {date}"; one row per service, "{Service} ({code})" with a line under it; one column per region, or one "Rate" column; and "Most you can bill for one pregnancy" when every service has a cap.

**Section: Add up your total.** The calculator, with the same lines as New York's:

| Where | Words |
|---|---|
| No-script line | The calculator needs scripts turned on. The table above has every rate. |
| A count's label | The service's own label, or a plural one ("Perinatal visits") |
| A count's hint | From 0 to {cap}, or "As many as you bill" with no cap, after the state's own hint when it has one ("Prenatal or postpartum, from 0 to 8") |
| A service paid once | Include the {unit} |
| Region legend | Region (only where the state prices by region) |
| Before a region is picked | Pick a region to see your total. |
| A count over the cap | The schedule pays for up to {cap} {units}, so I've counted {cap}. |
| A line | 3 visits × $93.75 = $281.25 |
| A service paid once | The birth is $750.00 |
| Total | Your total at fee-for-service rates is $1,031.25 |

**Section: Bills about doulas in {State}** (a state that doesn't pay yet, when the weekly bills snapshot has some). Up to five: the open ones, then those that became law, the ones whose title or summary names Medicaid first. Each is its number, linking to its page under `/doula-legislation`, its title, and its stage. Under them: "Every bill about doulas in {State}", linking to the state's bills page.

**Section: Ask your state legislators** (every state that doesn't pay yet)

When an open bill names Medicaid:

> A bill above names Medicaid. A short note from someone in the district asking a legislator to support it is the kind a legislator reads.

Otherwise, one of these, then the note:

> There's no open bill about doulas in {State}. A short note from someone in the district is the kind a legislator reads, and you could write one like this.

> None of the open bills about doulas in {State} names Medicaid. A short note from someone in the district is the kind a legislator reads, and you could write one like this.

The note:

> I'm a doula in [your town], and I'm writing to ask you to sponsor a bill that has {State} Medicaid pay for doula care. Medicaid in {n} states and DC already pays for it. A doula is with a family through pregnancy, the birth and the weeks after, and a family on Medicaid in {State} has to pay for that out of pocket now. I'd be glad to talk about what it would take. Thank you for reading.

{n} is counted from the states this tool lists as paying (both "pays" groups), so the note says nothing the pages don't; "and DC" is there only while DC is one of them. Under it: "Find your legislators on the site of {the legislature}", linking to the legislature's own lookup page. There is no form, and nothing is sent or collected: the reader copies the note.

**Then, on every state's page:** "See what Medicaid pays a doula in another state", linking to the hub; the About DoulaCloud section and the waitlist card, as on New York's page.

## What these pages do not say

- Who qualifies for Medicaid, how to enroll as a Medicaid doula, or how to bill.
- That a plan pays the same, more or less than the fee-for-service rate.
- A rate read from a tracker or a news story. A state whose own documents did not settle it is "Not settled yet".
- A count of users, or any other tool.

## Review

Pass one's findings and the founder's pass two are recorded on the pull request.
