# `/doula-reimbursement`: who pays for a doula in each state

**Written 2026-12-25.** The founder asked for it the same day: an address with pages under it needs a page of its own ([ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md)). His read-aloud (pass two of [copy review](../agents/copy-review.md)) has not happened.

The words are in `site/src/routes/doula-reimbursement/+page.svelte` and `payers.ts`, and are not repeated here.

## The reader and the title

A doula in any state who wants to know whether anyone but the client will pay. The first paragraph is the whole answer, so it can be quoted alone, and the section headings are the questions a person would type. Each state's name leads to what its Medicaid pays, and "How each state got here" lists every page under this one by itself.

It says who pays. How much Medicaid pays belongs to [`/tools/medicaid-doula-fees`](medicaid-doula-fees.md), so the two don't compete.

## Where each fact is from

| Fact | Source |
|---|---|
| Whether a state's Medicaid pays | `site/src/lib/medicaidFeeStates.ts`, the fee pages' own figures; the counts are worked out from it |
| The year each state's Medicaid started | `benefitStart` in [`medicaid-doula-fees/`](../research/medicaid-doula-fees.md), and four it left open: |
| California, 2023 | [National Health Law Program](https://healthlaw.org/private-insurance-coverage-of-doula-care-spring-2024-state-of-the-states/), "as of January 2023" |
| Oregon, 2014 | [Oregon legislative staff summary of SB 692](https://olis.oregonlegislature.gov/liz/2025r1/Downloads/CommitteeMeetingDocument/300774): "In 2014, Oregon began to cover doula services" |
| Virginia, 2022 | the same research file's summary, "since spring 2022" |
| Minnesota, 2014 | [National Health Law Program, February 2024](https://healthlaw.org/doula-medicaid-project-february-2024-state-roundup/): "the doula Medicaid benefit formally began in 2014" |
| The most a pregnancy pays | worked out by `maximumCents`, the same sum as the state's own page |
| Florida and Kentucky health plans | the fee pages' own copy |
| The six insurance laws, Arkansas and Virginia | [Doula reimbursement beyond Medicaid, section 3](../research/doula-reimbursement-beyond-medicaid.md) |
| Colorado, July 1, 2025 | The law takes the later of that day and 12 months after Medicaid's federal request. The [Division of Insurance's draft bulletin](https://doi.colorado.gov/sites/doi/files/documents/DRAFT%20Proposed%20New%20Bulletin%20B-4.1XX%20Doula%20Coverage_0.pdf) dates the request May 30, 2024, so July 1, 2025 is the later |
| Illinois | Public Act 103-0720. ilga.gov refuses automated reading, so the date and the limits are from search excerpts of the statute, and the National Health Law Program's "beginning in 2026" |
| Large employers that pay their own medical bills | the same research, on self-funded plans |
| TRICARE | <https://tricare.mil/FAQs/General/GEN_Doula> |

"No law found" is the wording for the other states because the research didn't read every state's insurance code.

**Copy review, pass one, 2026-12-25:** a reviewer that did not write the page, and Maya (the solo birth doula persona). Illinois's limits stay: a search on 2026-12-25 returned the current text of 215 ILCS 5/356z.40 with both.

## Upkeep

A state whose Medicaid starts paying needs a year in `payers.ts`; the page's spec fails until it has one. A new insurance law is added to `payers.ts`, and the word "Six" in the first paragraph changes with it; the spec fails there too.
