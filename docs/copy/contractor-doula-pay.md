# `/tools/contractor-doula-pay`: what a contractor is paid and what the agency keeps

**Draft of 2026-12-11, written on [#3091](https://github.com/markgoho/doula-cloud/issues/3091).** It is a free tool under [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md): nothing stands between an agency owner and the result. The page has no form. Its one ask, signup, is at the end, after the calculator. It is written in our words until a doula's replace them.

The page sits in the search-page frame (#3082). The frame writes the one `h1` and the "Last updated" line. The page states no fact from outside, so it has no Sources section.

## The facts, and where each was read

There are none from outside. Every figure is arithmetic on what the visitor types, or on the fixed example, and both are `pay.ts`.

| Fact | Where it comes from |
|---|---|
| The example: a $1,200.00 package, a 60% split, 5 clients in a month | Chosen for the page. It is an illustration, not a typical or recommended split |
| A percentage is taken of the fee and a half cent rounds up; the agency keeps the rest, to the cent | `pay.ts`, `contractorCents` and `payPerClient` |
| A flat amount is paid as it is for each client | `pay.ts` |
| The calculator counts at most 1000 clients and a percentage from 0 to 100 | `pay.ts` limits |

## What the page does not say

- It says nothing about tax, employment status (a contractor or an employee) or the law, and says so in the notice.
- It does not say what a fair split is, or what other agencies pay.
- It does not say DoulaCloud pays contractors. It does not: there is no payout or pay run. The About section is the same two sentences as the Medicaid fee page's, about signing up only.
- It carries no count of users and names no other tool.

## The page

**`<title>` and `h1`:** Contractor doula pay calculator

**Meta description:** Enter a package fee and what you pay a contractor doula, as a percentage or a flat amount. See what you pay the contractor and what your agency keeps, for one client and for a month of clients. You can use it without signing up.

**Opening**

> Enter a package fee and what you pay a contractor doula. You'll see what you pay the contractor and what your agency keeps, for one client and for a month of clients.

**A notice**

> This only does the arithmetic and doesn't cover taxes or whether a doula is a contractor or an employee.

**Section: An example**

> A client's package is $1,200.00. You pay the contractor 60% of it. In a month, 5 clients book that package.

Table (printed from `pay.ts`):

| | You pay the contractor | You keep |
|---|---|---|
| For each client | $720.00 | $480.00 |
| For 5 clients in a month | $3,600.00 | $2,400.00 |

> If you pay the contractor a flat $500.00 for each client instead, you keep $700.00 of each package.

**Section: Try your own numbers**

| Where | Words |
|---|---|
| No-script line | The calculator needs JavaScript turned on. The example above shows the arithmetic. |
| Fee label and hint | Package fee for one client / In dollars |
| Split legend | How the contractor is paid |
| Split choices | A percentage of the fee; A flat amount for each client |
| Percentage label and hint | Percentage to the contractor / From 0 to 100 |
| Flat label and hint | Flat amount to the contractor / In dollars, for each client |
| Clients label and hint | Clients in a month / A whole number |
| A count over 1000 | The most you can enter is 1,000. |
| Before a fee is entered | Enter a package fee to see what you pay the contractor. |
| Result | For each client: You pay the contractor $720.00; You keep $480.00. For 5 clients in a month: the same two lines for the month |
| Flat amount over the fee | The flat amount is more than the fee, so you would pay out more than you take in. |

**Section: Agree on the fee before the birth** (rewritten 2026-12-25 under [ADR-0088](../adr/0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md); not read aloud yet)

> In DoulaCloud, a contractor sees the fee on the offer before accepting a birth, and you record what you paid and when. It doesn't send the money for you. [Working with contractors](contractor-doulas-page.md)
>
> I'm Mark, and I built DoulaCloud. It's software for running a doula practice.

**Section: Try DoulaCloud on your next three births**

> You can set up your practice without a credit card. After your first three births, it's $20 a birth.

**[Take my first three births free]**, to signup

## Review

Pass one's findings are recorded on the pull request. The founder's read-aloud (pass two) is deferred to after deploy.
