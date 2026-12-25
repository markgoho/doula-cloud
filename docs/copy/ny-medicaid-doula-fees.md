# `/tools/ny-medicaid-doula-fees` — what New York Medicaid pays a doula

**Draft of 2026-12-10, written on [#3086](https://github.com/markgoho/doula-cloud/issues/3086), revised the same day after copy review pass one and again after the founder's read-aloud (pass two), which rewrote it in his voice.** It is a free tool under [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md): nothing stands between a doula and the result. The one form on the page is the waitlist card, at the end, after the calculator. It is written in our words until a doula's replace them.

The page sits in the search-page frame (#3082). The frame writes the one `h1`, the "Sources" section with each source's check date, and the "Last updated" line.

## The facts, and where each was read

All three documents were fetched from emedny.org on **2026-12-10**.

| Fact | Source |
|---|---|
| T1032, perinatal visit: New York City $93.75, Rest of State $84.37 | Doula fee schedule (`Doula_Fee_Schedule.xlsx`, last modified 2024-04-09) |
| T1033, labor and delivery: New York City $750.00, Rest of State $675.00 | Doula fee schedule |
| Up to 8 perinatal visits and 1 labor and delivery encounter per pregnancy | Doula fee schedule; Doula Services Policy Manual, section 14 and 13.2 |
| Perinatal visit: prenatal or postpartum, at least 30 minutes, in person or by telehealth | Policy Manual, 13.2.1 and 14 |
| Labor and delivery: in person, present for the birth | Policy Manual, 13.2.2 and 14 |
| The fee-for-service schedule is effective March 1, 2024 | Policy Manual, 13.6 and document control (version 6/2/2025) |
| From April 1, 2025 doula services are in the managed care benefit package and are billed to the member's plan; a doula and a plan may negotiate the contract that sets the rate | Policy Manual, section 15 |
| The most one pregnancy pays (every visit and the birth) | Worked out from the two rates: 8 x $93.75 + $750.00 = $1,500.00; 8 x $84.37 + $675.00 = $1,349.96. It is not a line in the schedule |
| The rate is NYC for New York City and the Rest of State rate for everywhere else in the state | NYS Medicaid Benefit for Doula Services (DOH, 2024): "fee-for-service up to $1500 in New York City and $1350 everywhere else in NYS" |
| New York City is the five boroughs, each its own county: Manhattan (New York County), the Bronx (Bronx County), Brooklyn (Kings County), Queens (Queens County), Staten Island (Richmond County) | New York City Administrative Code § 2-202, "The city of New York is hereby divided into five boroughs ... The borough of Manhattan shall consist of the territory known as New York county" and likewise for each, as published at nyc-laws.readthedocs.io. The official hosts (codelibrary.amlegal.com, nyc.gov) returned 403 and were not read. Charter § 2 only continues the boroughs and names no counties. That eMedNY's "NYC" is the same five boroughs is not stated by eMedNY or the state's overview |
| STATED: the doula claim carries the provider's correspondence address (field 31), the place-of-service code (field 24B, "the type of location where the service was rendered (E.g. 12 - patient's home)"), and leaves blank the facility name (21), facility address (21A) and locator code (25C) | Doula Billing Guidelines (version 2024-01), fields 21, 21A, 24B, 25C and 31. The general professional guidelines say the locator code "corresponds to the address where the service was performed", and the 837P companion guide (v5.2.1, July 7, 2026) says that when a service facility is sent "eMedNY uses the zip+4 to derive the location where the service was provided"; a doula claim sends none of that |
| STATED: the Medicaid member's ZIP code determines the rate, so the rate follows where the client lives and not where the service happens or the doula's address | The New York State Medicaid Maternal and Child Health Policy Team, by email on 2026-12-17: "The Medicaid Member's zip code determines the reimbursement rate for doula services claims." Recorded in `docs/research/ny-medicaid-claims-route.md`, section (f) |
| Whether the rate follows where the service happens, the doula's address or where the client lives | Not stated in the fee schedule, the Policy Manual, the Billing Guidelines, the benefit overview, SPA 24-0003, the 2024-09-18 billing session, the 2025-03-11 and 2025-12-09 town halls, the enrollment page or the General Professional Billing Guidelines. The doula Billing Guidelines say to leave the locator code (field 25C, the service address) blank. The 2024-06-05 billing session returned 403 and was not read. **Answered by the policy team's email of 2026-12-17, the row above** |

## The voice

Written to the founder's voice profile (drawn from his own email): short sentences joined by "and", "but" or "so"; contractions; no sentence opening with a bare "It"; no "called X" gloss; no balanced "You …, and …" claim; no colon reveals, semicolons, em dashes or emphasis; and no closing flourish. "Rest of State" stays in the table, the legend and the radio because it is the schedule's own term. The prose says "the rest of the state".

## The page

**`<title>` and `h1`:** How much New York Medicaid pays a doula

(The `<title>` also carries "— DoulaCloud", written by the frame.)

**Meta description:** Add up what New York Medicaid's fee-for-service schedule pays a doula for perinatal visits and a birth, in New York City and the rest of the state. You can use it without signing up.

**Opening**

> New York Medicaid pays for up to 8 perinatal visits and 1 birth in each pregnancy. The rate is higher in New York City than in the rest of the state.

**A notice, before the table**

> These are the fee-for-service rates, which the state pays directly. Since April 1, 2025, a client in a Medicaid managed care plan is billed to the plan instead. The plan pays whatever rate is in its contract with you, so that rate may be different.

Policy Manual section 15 says a doula or group "may negotiate or renegotiate MMC contracts" and that a plan "will reimburse" for dates of service from April 1, 2025, so the rate is the contract's, and the notice says that.

**Section: The rates**

Caption (the date is `EFFECTIVE_DATE` in `fees.ts`):

> Fee-for-service rates in effect since March 1, 2024

Table (the 8, the 1 and the 30 are `fees.ts` constants; the rates are printed from its cents):

| Service | New York City | Rest of State |
|---|---|---|
| Perinatal visit (T1032). *Up to 8 in a pregnancy. Each one is 30 minutes or more, in person or by telehealth.* | $93.75 | $84.37 |
| Birth (T1033). *You're there in person. 1 in a pregnancy.* | $750.00 | $675.00 |
| Most you can bill for one pregnancy (8 visits and the birth) | $1,500.00 | $1,349.96 |

**Section: Add up your total**

The calculator. The no-script line shows until the calculator mounts, so a script that fails to load still shows it.

| Where | Words |
|---|---|
| No-script line | The calculator needs scripts turned on. The table above has every rate. |
| Visits field label | Perinatal visits |
| Visits field hint | Prenatal or postpartum, from 0 to 8 |
| Birth checkbox | Include the birth |
| Region legend | Region |
| Region choices | New York City; Rest of State |
| Before a region is picked | Pick a region to see your total. |
| A count over 8 | The schedule pays for up to 8 visits, so I've counted 8. |
| Visits line | 3 visits × $93.75 = $281.25 (one visit: "1 visit × …") |
| Birth line | The birth is $750.00 (when the box is ticked) |
| Total line | Your total at fee-for-service rates is $1,031.25 |

**Section: Which counties are New York City**

> New York City means the five boroughs, which are the Bronx, Brooklyn (Kings County), Manhattan (New York County), Queens and Staten Island (Richmond County). The state's overview of the benefit sets the New York City rate for those and the Rest of State rate for everywhere else in the state.
>
> The claim form for doulas has no place for the address where you saw a client, so the rate doesn't depend on where the visit happens. The state's Medicaid maternal and child health policy team told me the ZIP code of the person on Medicaid decides the rate. So your client's ZIP code decides if you're paid the New York City rate or the rate for the rest of the state.

The founder chose the first paragraph and the first sentence of the second on 2026-12-10. The second paragraph's last two sentences replace the 2026-12-10 ones on 2026-12-17 ([#3702](https://github.com/markgoho/doula-cloud/issues/3702)), from the stated row in the table above. They wait for the founder to read them aloud.

**Section: For the clients who pay you themselves** (rewritten 2026-12-25 under [ADR-0088](../adr/0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md); not read aloud yet)

> For a client who pays you, you set what's due and when, once the contract is signed. [Getting paid by your clients](doula-payment-schedule.md)
>
> I'm Mark, and I'm building DoulaCloud. It's software for running a doula practice, and it opens in January 2027. Put your name down and I'll write to you when it opens.

**Section above it: Bill New York Medicaid from DoulaCloud** (added 2026-12-25, in place of "DoulaCloud doesn't bill Medicaid"; not read aloud yet)

> With DoulaCloud, you'll start a claim from the visits you've already written down. It isn't on yet, and after DoulaCloud opens I'll turn it on for one practice at a time. [Medicaid billing for New York doulas](doula-medicaid-billing.md)

"It isn't on yet, and" goes once Medicaid billing is on for everyone, as in [`medicaid-billing.md`](medicaid-billing.md).

**The waitlist card** (`WaitlistCard`, unchanged, with `WAITLIST_FORM_ACTION`; its own copy is the home page's)

**Sources** (the frame writes this section; each link carries `utm_source=doula.cloud&utm_medium=referral`)

- Doula fee schedule (www.emedny.org). Checked on December 10, 2026.
- Doula Services Policy Manual (www.emedny.org). Checked on December 10, 2026.
- NYS Medicaid Benefit for Doula Services (healthweb-back.health.ny.gov). Checked on December 10, 2026.
- New York City Administrative Code, section 2-202, Division into boroughs (nyc-laws.readthedocs.io). Checked on December 10, 2026.
- Doula Services Professional Billing Guidelines (www.emedny.org). Checked on December 10, 2026.

## What this page does not say

- It does not say who qualifies for Medicaid, how to enroll as a Medicaid doula, or how to bill. It says what the schedule pays.
- It does not say a plan pays the same, more or less. It says the rate may be different.
- It does not say whether the doula's address or the client's county sets the region. That is not in the sources. The page says the claim form has no service address, says that leaves the two, and says who to ask.
- It names no other tool and carries no count of users.

## Review

Pass one's findings and the founder's pass-two rewrite are recorded on the pull request.
