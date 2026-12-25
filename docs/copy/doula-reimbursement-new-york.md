# `/doula-reimbursement/new-york`: who pays a doula in New York, and since when

**Written 2026-12-25.** The founder asked for a short history of Medicaid billing for doulas in New York with a graph of how many have signed up, read it as a draft, and approved it for the site the same day. His read-aloud (pass two of [copy review](../agents/copy-review.md)) has not happened.

The words are in `site/src/routes/doula-reimbursement/new-york/+page.svelte` and are not repeated here. This file holds who the page is for and where each fact was read.

## Why this address and title

A state's page sits at `/doula-reimbursement/<state>`, the way its fees sit at `/tools/medicaid-doula-fees/<state>` and its bills at `/doula-legislation/<state>`. The founder asked on 2026-12-25 whether Medicaid was too narrow, since the page is about how a doula comes to be reimbursed in a state, and asked for the address and heading to be chosen for search and for the assistants that answer questions.

- **Reimbursement, not Medicaid.** Medicaid is not the only payer: some states make private insurance pay, and TRICARE pays in all of them ([research](../research/doula-reimbursement-beyond-medicaid.md)).
- **No "history" in the address.** People look for who pays. Searches on 2026-12-25 for "doula reimbursement New York", "does insurance cover a doula in New York" and "how many doulas enrolled" returned state documents, bill texts and news, and no page that answered all three. How often each is searched was not measured.
- **The title is a pattern for each state:** "Doula reimbursement in New York: who pays, and since when".
- **The first paragraph is the whole answer,** so it can be quoted alone. Two sections are headed with the question a person would type.
- **What Medicaid pays, in detail, belongs to the fee page,** so the two don't compete: this one gives the most a pregnancy pays and links there.

The page spent its first hours at `/new-york-doula-medicaid-history`, which redirects here for good. `/doula-reimbursement` alone redirects here until a second state has a page, and then becomes the list of them.

## The reader

A New York doula who wants to know whether anyone but the client will pay, and is deciding whether to enroll in Medicaid. The page opens with who pays and how much, then how many doulas have enrolled. It is a page of facts, like [`/how-many-doulas`](doula-registers-page.md), and not a sales page: one short section at the end says who made it, that Medicaid billing for New York is built and included, and that it is being turned on for one practice at a time. It leads to the New York fee calculator, and that section links to [`/doula-medicaid-billing`](doula-medicaid-billing.md).

## The counts on the graph

Each count is one the state published with a date. They are kept in `counts.ts` beside the page. The state's website refuses automated reading, so the slides and the directory were read in a browser or as downloaded documents, all by 2026-12-25.

| Date | Doulas | Where it was read |
|---|---|---|
| 2023-03-07 | 37 | State Health Department testimony to the Senate (Erie County pilot only) |
| 2024-04-09 | 57 | State town hall slides April 9 2024 (includes 13 pilot doulas who had not returned a form) |
| 2024-05-14 | 66 | State town hall slides May 14 2024 (includes the same 13) |
| 2024-06-07 | 74 | State town hall slides June 11 2024 |
| 2024-07-05 | 88 | State town hall slides July 9 2024 |
| 2024-07-31 | 103 | State town hall slides August 13 2024 |
| 2024-08-31 | 115 | State town hall slides September 10 2024 |
| 2024-09-30 | 132 | State town hall slides October 8 2024 (its two parts add to 125) |
| 2024-10-31 | 145 | State town hall slides November 12 2024 |
| 2024-11-30 | 159 | State town hall slides December 10 2024 |
| 2024-12-31 | 167 | State town hall slides January 14 2025 |
| 2025-01-31 | 172 | State town hall slides February 11 2025 |
| 2025-02-28 | 141 | State town hall slides March 11 2025 |
| 2025-03-31 | 185 | State town hall slides April 8 2025 |
| 2025-04-30 | 214 | State town hall slides May 13 2025 |
| 2025-07-31 | 277 | State town hall slides August 12 2025 |
| 2025-11-25 | 341 | State town hall slides December 9 2025 |
| 2026-09-18 | 449 | State doula directory page (read in a search engine's copy) |
| 2026-10-01 | 451 | State doula directory page (read in a search engine's copy) |
| 2026-12-04 | 461 | State doula directory page (read in a search engine's copy) |
| 2026-12-18 | 473 | State doula directory page |

No count for the whole state was found between 2023-03-07 and 2024-04-09, or between 2025-11-25 and 2026-09-18. The founder asked for the second gap to be joined with a line. It is dashed, and the page says it isn't a count. The Internet Archive's saved copies of the directory hold no working copy from inside that gap at the page's main address.

The directory's own sentence says 473. Its list held 458 different National Provider Identifiers on 2026-12-25, and the page says so.

## The other facts

| Fact | Source |
|---|---|
| The plan of April 23, 2018, the two counties, the dates, the pilot's pay and visits, why Brooklyn didn't start, 20 to 23 doulas billing a year, 1,337 people | [Pilot summary](https://www.health.ny.gov/health_care/medicaid/program/doula/docs/2026/pilot_summary.pdf) |
| 37 doulas in March 2023 | [State Health Department testimony](https://nysenate.gov/sites/default/files/new_york_state_department_of_health_-_testimony.docx25736.pdf) |
| $1,930 asked for, and in the Senate's budget proposal | [Senator Brouk's report](https://www.nysenate.gov/sites/default/files/admin/structure/media/manage/filefile/a/2023-08/brouk-doula-medicaid-report_0.pdf) |
| Up to $1,500 in New York City and $1,350 elsewhere | [Slides of May 30, 2023](https://www.health.ny.gov/health_care/medicaid/program/doula/docs/2023-05-30_doula_town_hall.pdf) |
| The directory law of November 2023 | [The Governor's announcement](https://www.governor.ny.gov/news/governor-hochul-takes-infant-and-maternal-mortality-crisis) |
| January 1, 2024 as the date planned | [Slides of May 30, 2023](https://www.health.ny.gov/health_care/medicaid/program/doula/docs/2023-05-30_doula_town_hall.pdf) |
| The opening on March 1, 2024, the written recommendation, and the 57 listed as enrolled by February 29 | Slides of April 9 and May 14, 2024, on the [overview page](https://www.health.ny.gov/health_care/medicaid/program/doula/overview.htm) |
| Federal approval on March 25, 2024 | State Plan Amendment 24-0003, the approval letter |
| The February 28, 2025 renewal deadline, and 41 of the 172 from the pilot | Slides of February 11, 2025, on the [overview page](https://www.health.ny.gov/health_care/medicaid/program/doula/overview.htm) |
| Rates unchanged since March 1, 2024, and a plan paying its contract's rate | [The fee calculator's copy document](ny-medicaid-doula-fees.md) |
| The standing order of June 10, 2024 | [State press release](https://www.health.ny.gov/press/releases/2024/2024-06-10_doula.htm) |
| Billing health plans from April 1, 2025 | [Slides of April 8, 2025](https://www.health.ny.gov/health_care/medicaid/program/doula/docs/town_hall/2025-04-08.pdf) |
| 144 doulas paid as of October 31, 2025 | [Slides of December 9, 2025](https://www.health.ny.gov/health_care/medicaid/program/doula/docs/town_hall/2025-12-09.pdf) |
| Eight plans in New York City, and the $2,100 the City Health Department wants | [The State of Doula Care in NYC 2026](https://www.nyc.gov/assets/doh/downloads/pdf/csi/doula-report-2026.pdf) |
| S6494: the vote, the committee, and the bills before it from the 2017-2018 session | [The Senate's page for the bill](https://www.nysenate.gov/legislation/bills/2025/S6494), read 2026-12-25 |
| No New York law found that makes private insurance pay | [Research of 2026-12-13](../research/doula-reimbursement-beyond-medicaid.md), and S6494 still in committee on 2026-12-25 |
| Some private plans pay for a doula; employer programs by name | [The State of Doula Care in NYC 2026](https://www.nyc.gov/assets/doh/downloads/pdf/csi/doula-report-2026.pdf) and [NYC Health's doula page](https://www.nyc.gov/health/doula) |
| Employer programs pay the client back on an itemized invoice | [Research](../research/doula-reimbursement-beyond-medicaid.md), section 6 |
| TRICARE: birth doulas only, not in a military hospital, ends December 31, 2031 | [TRICARE's own page](https://tricare.mil/FAQs/General/GEN_Doula), read 2026-12-25; the start date is in the [research](../research/doula-reimbursement-beyond-medicaid.md) |

New York City's report counts 268 enrolled doulas working in the city on May 31, 2026. It is one city, so it is not on the graph.

The page's one guess, that the renewal deadline is why the count fell in February 2025, is marked on the page as a guess.

## Keeping it true

A new count goes in `counts.ts` and in the table above. The second paragraph, the 2026 heading and the paragraph on the directory's list name the newest count, so they change with it. The last section changes when the `medicaid-billing` Flag ([flags](../flags.md)) is on for everyone: "one practice at a time" and "after DoulaCloud opens" stop being true. The founder said on 2026-12-25 that copy shouldn't send people away because Medicaid billing isn't on yet.
