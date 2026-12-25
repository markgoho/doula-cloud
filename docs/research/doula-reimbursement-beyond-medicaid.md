# Who pays a doula besides Medicaid: TRICARE, state mandates, health plans, HSAs and superbills

**Checked 2026-12-13**, for [#335](https://github.com/markgoho/doula-cloud/issues/335). Builds on [`medicaid-doula-fees.md`](medicaid-doula-fees.md) (checked 2026-12-12 and 2026-12-13) and [`claims-clearinghouses.md`](claims-clearinghouses.md) (checked 2026-12-13). Every source below was read on 2026-12-13 unless a line says otherwise. **Extended 2026-12-22** for [#3943](https://github.com/markgoho/doula-cloud/issues/3943): what employer benefit programs and HSA or FSA plans ask for on a doula's receipt (§§6 to 9).

The founder's question: "Not all 50 states have Medicaid reimbursement for doulas, but surely every state has some kind of doula reimbursement? If Medicaid doesn't pay, is billing moot in that state?"

Conventions, the same as the clearinghouse research: **Confirmed** means a primary source (a statute, a federal notice, an insurance department bulletin, a payer's own page or document) says it, and it is cited. **Inference** means reasoned from cited sources and not stated anywhere read. A tracker (National Health Law Program, Georgetown CCF and the like), a news story, a vendor's help article or a search-result summary is a lead, never a cited fact; where only a lead exists, the line says so.

## The short version

- **No, billing is not moot anywhere. One payer pays doulas in every state: TRICARE**, the military's health program. Its Childbirth and Breastfeeding Support Demonstration has covered certified labor doulas in the United States since 1 January 2022 and now runs to **31 December 2031**. In 2026 it pays **$915.38 to $1,261.52 for the birth (T1033) and $30.19 to $41.60 per 15 minutes for visits (T1032), up to 24 units**, depending on locality. A doula must sign a participation agreement with the regional contractor and bill under the doula's own NPI. Claims go to PGBA under payer ID **99727 (East)** or **99726 (West)**.
- **Nine states have a law aimed at private insurance or a state employee plan** (Rhode Island, Louisiana, Colorado, Delaware, Illinois, Oregon, Arkansas, Virginia, Utah), but only five are confirmed in force for private plans today: Rhode Island, Louisiana, Colorado (large group), Delaware and Oregon. Illinois enacted one, but its text and start date were read only in search excerpts. Virginia's 2024 law needed reenacting in 2025 and its section is not in the published Code; Utah's covered state employees only, and only for plan years before 1 July 2026; Arkansas's says a certified doula "shall receive compensation" from health plans but is not written as an insurance mandate. Louisiana's private-insurance mandate came two years before its Medicaid paid (January 2024 against January 2026).
- **A state mandate reaches only "fully insured" plans**: those where an insurance company carries the risk. In a **self-funded** plan the employer pays claims itself and a company like UnitedHealthcare only administers them, and a federal law, ERISA, keeps state insurance law off it. Many large employers self-fund (common knowledge, not sourced here). So in a mandate state, a doula's client may or may not be covered, depending on how the employer's plan is funded.
- **In the Medicaid "doesn't pay" states, Florida's managed care plans all list doula care as an extra benefit.** The state's own grid marks "Doula Services" for all eight health plans. Five of the eight (Aetna, Humana, Molina, Sunshine, UnitedHealthcare) pay an enrolled, contracted doula on a claim, by their own provider documents. Community Care Plan and Florida Community Care are unsettled, and Simply appears to route doula care through a vendor (§4). None publishes a rate.
- **Large insurers mostly do not cover doulas unless a state makes them.** Cigna's policy excludes doula services "unless required by state regulations, mandates. or otherwise covered under the benefit plan". FEP Blue, the largest federal employee plan, lists doulas under "Not covered". The exceptions are opt-in employer benefits: UnitedHealthcare launched a "Doula Support" option for employer plans in 2026 (§6), and GEHA's federal plan pays up to $1,000 a pregnancy.
- **HSAs and FSAs: nothing from the IRS settles it.** Publication 502 (2025) never mentions doulas, and no IRS text read asks for a letter of medical necessity for one. The administrators read all do ask for a letter, and it comes from the client's clinician, not from the doula (§7).
- **Employer programs pay the member back on an itemized invoice and proof of payment, and most want a trained or certified doula.** Maven and Progyny say so in their own documents or an employer's copy; Walmart asks for a receipt; Carrot adds its own approval of the doula and, since 1 December 2026, a yearly $100 fee from a U.S. doula (§6). The Superbill has the itemized half. It prints no payment date or method (§8).
- **What this means for DoulaCloud (inference):** a claims feature that reaches **Medicaid (about 30 jurisdictions) plus TRICARE's two payer IDs** covers every state where a doula can be paid as a provider, and in a "doesn't pay" state TRICARE is the only nationwide one. Commercial claims are a long tail of per-plan contracts. A **superbill** (an itemized receipt a client sends to the client's own insurer or HSA) is the feature that works in every state for every client, and costs no payer connection.

## The states

TRICARE (§2) pays in every row and is left out of the columns. "Medicaid FFS" is the group in [`medicaid-doula-fees.md`](medicaid-doula-fees.md): "Pays" is any of its "Rate here" groups. "Not checked" means this pass did not look, not that nothing exists.

| State | Medicaid FFS | Commercial mandate | MCO extra benefit | Notes |
| --- | --- | --- | --- | --- |
| Alabama | Doesn't pay | None found | Not checked | |
| Alaska | Not settled | None found | Not checked | |
| Arizona | Pays | None found | n/a | |
| Arkansas | Pays | Act 965 of 2025: "shall receive compensation" from health plans | n/a | Not written as an insurance mandate (§3) |
| California | Pays | None found | n/a | AB 904 is not a coverage mandate; CalPERS lead only |
| Colorado | Pays | C.R.S. 10-16-104(3)(e): large group from mid-2025 | n/a | Individual and small group limited (§3) |
| Connecticut | Pays | None found | n/a | |
| Delaware | Pays | 18 Del. C. §§ 3370G, 3553A, from 1 January 2026 | n/a | |
| DC | Pays | None found | n/a | |
| Florida | Doesn't pay | None found | All eight SMMC health plans (AHCA grid) | Humana: "Unlimited doula service" |
| Georgia | Doesn't pay | None found | Not checked | |
| Hawaii | Not settled | None found | Not checked | |
| Idaho | Not settled | None found | Not checked | |
| Illinois | Pays | 215 ILCS 5/356z.40 (P.A. 103-0720) | n/a | Text read only in search excerpts |
| Indiana | Doesn't pay | None found | Not checked | |
| Iowa | Doesn't pay | None found | Not checked | |
| Kansas | Pays | None found | n/a | |
| Kentucky | Doesn't pay | None found | Humana Healthy Horizons (per the Medicaid fee research) | |
| Louisiana | Pays | R.S. 22:1059.2, from 1 January 2024, up to $1,500 a pregnancy | n/a | Doula must register with the state board |
| Maine | Not yet | None found | Not checked | |
| Maryland | Pays | None found | n/a | |
| Massachusetts | Pays | None found | n/a | H.2576 (2025) pending, tracker lead |
| Michigan | Pays | None found | n/a | |
| Minnesota | Pays | None found | n/a | HF 3779 (2026) would start 1 January 2027; not enacted as found |
| Mississippi | Doesn't pay | None found | Not checked | |
| Missouri | Pays | None found | n/a | |
| Montana | Pays | None found | n/a | |
| Nebraska | Not yet | None found | Not checked | |
| Nevada | Pays | None found | n/a | SB 192 (2025) pending, tracker lead |
| New Hampshire | Pays | None found | n/a | |
| New Jersey | Pays | None found | n/a | State employee plans do not cover doulas (fiscal note, search excerpt) |
| New Mexico | Pays | None found | n/a | |
| New York | Pays | None found | n/a | Senate passed a bill 29 April 2026; not enacted as found |
| North Carolina | Doesn't pay | None found | Seen only in search summaries | |
| North Dakota | Doesn't pay | None found | Not checked | |
| Ohio | Pays | No statute found | n/a | UnitedHealthcare: ODM "announced that commercial plans are now covering doula services" |
| Oklahoma | Pays | None found | n/a | |
| Oregon | Pays | ORS 743A.081, from 1 January 2026, at least 24 hours and $3,760 a year | n/a | |
| Pennsylvania | Pays | None found | n/a | |
| Rhode Island | Pays | R.I. Gen. Laws § 27-18-87, from 1 July 2022 | n/a | |
| South Carolina | Not settled | None found | Not checked | S.42 and H.3108 would add private coverage (tracker lead) |
| South Dakota | Pays | None found | n/a | |
| Tennessee | Doesn't pay | None found | Not checked | |
| Texas | Doesn't pay | None found | None found in a search | HB 2477 (state employees) not enacted as found |
| Utah | Pays | State employees only (PEHP), plan years before 1 July 2026 | n/a | Read only in search excerpts |
| Vermont | Not yet | None found | Not checked | |
| Virginia | Pays | **None in force**: SB 118 (2024) needed reenactment in 2025 | n/a | Trackers list it as a mandate state |
| Washington | Pays | None found | n/a | |
| West Virginia | Doesn't pay | None found | Not checked | |
| Wisconsin | Doesn't pay | None found | Not checked | |
| Wyoming | Doesn't pay | None found | Not checked | |

"n/a" in the MCO column: where Medicaid pays, the managed care plans generally must cover what fee-for-service covers, so an "extra" benefit is not the question (inference); the plans' own doula rates were not read here.

## 1. A primer: who can pay a doula

A doula gets paid in one of three ways:

1. **The client pays** (cash, card, or the client's HSA/FSA card).
2. **A payer pays the doula directly**: the doula is a recognized provider, sends a claim (the 837P described in [`claims-clearinghouses.md`](claims-clearinghouses.md) §1), and gets the payer's rate. This needs the payer to cover doulas and the doula to be enrolled or contracted with it. Medicaid, TRICARE and some managed care and commercial plans work this way.
3. **The client pays, then claims it back**: the client sends a receipt (a "superbill") to the client's own insurer, employer-benefit vendor or HSA administrator. The doula is never enrolled anywhere. This is how out-of-network reimbursement works.

**Fully insured vs. self-funded, in plain words.** When an employer buys a health insurance policy from an insurer, that policy is "fully insured": the insurer takes the risk, and the state insurance department regulates it, so a state mandate applies. When an employer pays its workers' medical bills from its own money and hires an insurer only to process claims (a "self-funded" or "ASO" plan, administrative services only), the plan is governed by the federal Employee Retirement Income Security Act (ERISA). ERISA "shall supersede any and all State laws insofar as they may now or hereafter relate to any employee benefit plan", but saves "any law of any State which regulates insurance", and says an employee benefit plan shall not be "deemed to be an insurance company or other insurer" for that purpose (29 U.S.C. 1144(a), (b)(2)(A) and (b)(2)(B), https://www.law.cornell.edu/uscode/text/29/1144). In plain words: a state can make an insurer's policy cover doulas, but it cannot make an employer's self-funded plan do so, because the plan is not an insurer. The plan may look identical (same insurer name on the card) but a state mandate does not reach it. Inference: in a mandate state, a doula has to ask, for each client, whether the plan is fully insured. The Rhode Island and Virginia texts below apply to policies "delivered, issued for delivery, or renewed" in the state and Louisiana's to a plan "delivered or issued for delivery in this state", the form a state law takes because it can reach only insurance it regulates.

## 2. TRICARE: the one payer in every state

### What it is, and how long it lasts

Confirmed. Section 746 of the FY2021 National Defense Authorization Act directed a five-year demonstration covering doulas and lactation consultants and counselors; DoD implemented it as the **Childbirth and Breastfeeding Support Demonstration (CBSD)**, starting 1 January 2022 in the United States (86 FR 60006, 29 October 2021), and overseas on 1 January 2025 (88 FR 50850). On 10 April 2026 DoD extended it: "The CBSD extension will run from January 1, 2027, to December 31, 2031", to finish the evaluation and "engage in any rulemaking that may be necessary if it is deemed appropriate to make some or all of the CBSD permanent" (FR Doc. 2026-06913, published 10 April 2026, read as the public-inspection PDF https://public-inspection.federalregister.gov/2026-06913.pdf; federalregister.gov itself redirected an automated reader to a bot check). TRICARE's own FAQ agrees: "The demonstration ends on December 31, 2031" (https://tricare.mil/FAQs/General/GEN_Doula).

Who it covers: "TRICARE Select, TRICARE Prime, or TRICARE Prime Remote enrollee[s]"; it "covers birth doulas. It doesn't cover other doulas"; not for a birth in a military hospital, nor for a birth without a TRICARE-authorized provider (https://tricare.mil/FAQs/General/GEN_Doula). Every state and DC is covered; there is no state list.

### What it pays

Confirmed. TriWest's provider page: **T1032**, antepartum and postpartum visits in 15-minute units, "a maximum of 24 increments combined" per birth (six hours); **T1033**, continuous labor support, one per birth "regardless of the length of labor"; no extra charge for travel or a long labor; participation required for services on or after 1 January 2025; the doula must "accept TRICARE reimbursement as payment in full"; no balance billing, beneficiary cost $0; taxonomy **374J00000X** (https://tricare.triwest.com/link/c1921072b733462685c8e457ec78674d.aspx).

Rates are set by DHA and published each 1 March (https://health.mil/Military-Health-Topics/Access-Cost-Quality-and-Safety/TRICARE-Health-Plan/Rates-and-Reimbursement/Childbirth-Support-Doula-Services). The 2026 file, "Locality-Adjusted Rates for TRICARE Doula Services, March 1, 2026 to February 28, 2027" (https://health.mil/Downloads/Rates-and-Reimbursement-Files/Doula-rates/Doula-rates-2026, an .xlsx), has 115 localities:

| Locality | T1033 (birth) | T1032 (per 15 min) |
| --- | --- | --- |
| National | $1,000.41 | $32.99 |
| Arkansas (lowest) | $915.38 | $30.19 |
| Alabama, Mississippi | $925.38 | $30.52 |
| North Carolina | $954.39 | $31.47 |
| Rest of Georgia | $958.39 | $31.60 |
| Rest of New York | $965.40 | $31.84 |
| Rest of Texas | $973.40 | $32.10 |
| Rest of Florida | $1,000.41 | $32.99 |
| Manhattan | $1,130.46 | $37.28 |
| Alaska (highest) | $1,261.52 | $41.60 |

The file's note: "T1033 is allowed to be billed once for delivery services. T1032 is billed as a 15 min increment." Inference: the full package (24 units and the birth) is $1,639.94 (Arkansas) to $2,259.92 (Alaska), more than most state Medicaid programs pay.

How the rate is set. Confirmed. A 2024 notice moved doulas to a Medicaid-derived rate: state Medicaid doula rates, scaled to a Medicare-like level, weighted by TRICARE births per state, adjusted by locality, about "$107.00 per visit and $957.00 for continuous labor support" for 2024; from 1 January 2025 a doula must be a participating provider, and "Non-participating providers will be ineligible for reimbursement of services rendered on or after January 1, 2025" (89 FR 25617, 11 April 2024, https://www.govinfo.gov/content/pkg/FR-2024-04-11/html/2024-07705.htm). A January 2026 notice fixed the 1 March 2025 rate as a "baseline" raised each year by the Medicare Economic Index, because the old method would have cut the labor rate "between $100.00 to $200.00" as low-paying states added Medicaid doula benefits; "this change will ensure that childbirth support services rates will not decrease" (FR Doc. 2026-01803, published 29 January 2026, https://public-inspection.federalregister.gov/2026-01803.pdf).

### What a doula must do to be paid

Confirmed, from TriWest's qualifications page (https://tricare.triwest.com/en/provider/childbirth-and-breastfeeding-support/tricare-childbirth-and-breastfeeding-support-provider-qualifications/):

- at least 24 education hours (labor physiology, labor, antepartum and postpartum doula training);
- a current certification, obtained within the last three years, from BirthWorks International, CAPPA, DONA International, ICEA, To Labor, or the National Black Doulas Association; **or**, in a state with an active statewide Medicaid doula benefit, participation in that Medicaid program instead ("CLD may only practice in the state in which they are a Medicaid doula"; added by the 2024 notice);
- continuous in-person support at three births in the last three years, at least 15 hours in all;
- current adult, child and infant CPR; a state license where the state offers one;
- "Doula must submit claims under their own National Provider Identification (NPI) Number";
- "a signed participation agreement before delivering services."

Humana Military (East) publishes the same as a CLD certification application and a CLD participation agreement (https://assets.humana.com/is/content/humana/certified-labor-doula-(CLD)-provider-certification-applicationpdf and https://assets.humana.com/is/content/humana/certified-labor-doula-(CLD)-participation-agreementpdf; found by search, not opened on this pass).

### Where claims go

Confirmed. Both regions' claims are processed by **PGBA**:

- **East (Humana Military):** "Humana Military's claims processor has switched from Wisconsin Physicians Service (WPS) to PGBA LLC, effective January 1, 2025. For EDI Claims, the 2025 TRICARE East Payer ID is 99727." A new direct submitter files "a trading partner agreement and enrollment form"; a clearinghouse that already files to PGBA must offer 99727 (https://assets.humana.com/is/content/humana/providers-staying-in-the-east-region-faqspdf).
- **West (TriWest):** "The TRICARE West Region Payer ID is 99726." "Providers must submit TRICARE claims to PGBA for processing." Electronic submission is "required for TRICARE network providers and encouraged for non-network providers" (https://tricare.triwest.com/en/provider/claims-guidelines/).

Which states are in which region: tricare.mil offers only a ZIP lookup (https://tricare.mil/west). Not settled here; a claims feature would route by the beneficiary's region, which the eligibility check (270/271) returns (inference).

## 3. State laws that make private insurance pay

| State | Law | Applies to | In force | What it requires |
| --- | --- | --- | --- | --- |
| Rhode Island | R.I. Gen. Laws § 27-18-87 (and § 27-20-75 for nonprofit service corporations); P.L. 2021, ch. 209 and ch. 321 | "Every individual or group health insurance contract" delivered, issued or renewed in the state | On or after 1 July 2022 | Perinatal doula services, paid "in accordance with each health insurer's respective principles and mechanisms of reimbursement"; no dollar cap in the section. https://webserver.rilegislature.gov/Statutes/TITLE27/27-18/27-18-87.htm |
| Louisiana | R.S. 22:1059.2, Act 270 of 2023 (HB 272) | "A health coverage plan delivered or issued for delivery in this state that provides benefits for maternity services" | New plans on and after 1 January 2024; existing plans by renewal, no later than 1 January 2025 | Doula maternity support before, during and after birth, including postpartum bereavement support; deductibles and copays allowed; "a limit per pregnancy not to exceed one thousand five hundred dollars"; a doula who wants plan payment must hold approved registration with the Louisiana Doula Registry Board; plans may add credentialing. https://legis.la.gov/Legis/ViewDocument.aspx?d=1332432 |
| Colorado | C.R.S. 10-16-104(3)(e), SB24-175 | Large group: plans issued or renewed "on or after July 1, 2025, or twelve months after" Medicaid's federal request, "whichever is later". Individual and small group: only services already reimbursed for other providers or part of the maternity essential health benefit, pending a federal defrayal decision | Large group from 1 July 2025: the Division of Insurance's draft bulletin dates Medicaid's request 30 May 2024 (read 2026-12-25), so 1 July is the later date | Large group: "the same scope and duration" as the Medicaid doula benefit, and the same doula qualifications may be required. https://content.leg.colorado.gov/sites/default/files/2024a_175_signed.pdf |
| Delaware | 18 Del. C. § 3370G (individual) and § 3553A (group), HB 362 (2024) | Individual and group policies | 1 January 2026 | A doula certified by the Delaware Certification Board; at least three prenatal and three postpartum visits up to 90 minutes each, labor and birth, and more postpartum visits a licensed clinician recommends. Delaware Insurance Department Universally Applicable Bulletin No. 9 (revised), https://insurance.delaware.gov/wp-content/uploads/sites/15/2024/11/Universally-Applicable-Bulletin-009-Revised.pdf. A search summary said the bulletin allows a $750 cap; that text was not in the bulletin as read, so it is not repeated here |
| Illinois | 215 ILCS 5/356z.40, as amended by Public Act 103-0720 (HB 5142, 2024) | State-regulated policies | Not confirmed; trackers say 1 January 2026 | **Read only in search excerpts of ilga.gov**: ilga.gov fails certificate verification for an automated reader, and this pass did not work around it. The excerpts: insurers "shall cover all services for pregnancy, postpartum, and newborn care that are rendered by perinatal doulas or licensed certified professional midwives"; a policy may limit perinatal doula home visits to 16 before and 16 after the birth, and not more than $8,000 a pregnancy (whether the cap survived to the enacted text was not confirmed); no cost-sharing except for home births |
| Oregon | ORS 743A.081, SB 692 (2025), amended by SB 1568 (2026) | Health benefit plans | 1 January 2026 | Oregon's Division of Financial Regulation, report on its proposed bulletin, 13 October 2026: for plans issued or renewed 1 January 2026 to 31 December 2027, labor and delivery plus "a minimum of 24 hours of prenatal or postpartum doula services, regardless of birth outcome", a minimum annual cap of $3,760, the doula a Birth Doula registered with OHA's Traditional Health Worker program. DFR had first told plans SB 1568 delayed the mandate to 2028, and corrected that. https://dfr.oregon.gov/laws-rules/Documents/Bulletins/bulletin2026-09-report-to-agency.pdf |
| Arkansas | Ark. Code 17-108-303, Act 965 of 2025 (HB 1252), approved 21 April 2025 | "Health benefit plan", including "self-insured governmental or church plan" | Not stated | "A certified community-based doula under this chapter shall receive compensation for services provided from: (1) The Arkansas Medicaid Program; and (2) A health benefit plan." It sits in the doula certification chapter, not the insurance code; inference: whether the Insurance Department enforces it against insurers is not settled. https://www.arkleg.state.ar.us/Home/FTPDocument?path=%2FACTS%2F2025R%2FPublic%2FACT965.pdf |
| Virginia | SB 118 (2024), would have added § 38.2-3414.2 | Individual and group policies with obstetrical coverage | **Not in force** | The enrolled act required eight visits and labor support from 1 January 2025, but clause 2: "the provisions of the first enactment of this act shall not become effective unless reenacted by the 2025 Session". The table of contents of Chapter 34 of Title 38.2, read on 2026-12-13, runs § 38.2-3414, § 38.2-3414.1, § 38.2-3415, with no § 38.2-3414.2 (https://law.lis.virginia.gov/vacode/title38.2/chapter34/); inference: it was not reenacted. The enrolled text read has a blank "Approved" line, so whether it was signed in that form was not confirmed either. Trackers list Virginia as a mandate state; what was read does not support that. https://legacylis.virginia.gov/cgi-bin/legp604.exe?241+ful+SB118ER+pdf= |
| Utah (state employees) | Utah Code 49-20-422, HB 415 (2023) | Only PEHP, the state employees' plan | Plan years from 1 July 2023 and before 1 July 2026; section repealed 1 July 2027 | **Read only in search excerpts** of le.utah.gov and PEHP's 2023-2024 guide ("BIRTH DOULA SERVICES ... JULY 1, 2023 THROUGH JUNE 30, 2026"). Inference: the mandate has run out unless renewed; no renewal found |

Leads not confirmed, so not in the table:

- **Ohio.** UnitedHealthcare's provider notice says "The Ohio Department of Medicaid recently announced that commercial plans are now covering doula services", making Medicaid the payer of last resort from 1 July 2026 (https://www.uhcprovider.com/en/resource-library/news/2026/oh-medicaid-doula-services-coverage.html). No Ohio statute requiring it was found (Ohio Revised Code chapter 3923 search, codes.ohio.gov). Ask ODM what it announced.
- **New York.** The Senate passed a commercial doula coverage bill 57 to 1 on 29 April 2026 (S6494, https://www.nysenate.gov/legislation/bills/2025/S6494, read 2026-12-25) and it was still in the Assembly insurance committee on 25 December 2026; no enactment found.
- **Minnesota.** HF 3779 (2026) would require all health plans to cover doulas from 1 January 2027 (bill text on revisor.mn.gov, seen in search); no enactment found.
- **California.** AB 904 (2023) requires plans to build maternal health equity programs, not to cover doulas (tracker lead). CalPERS added doula benefits for 2025 (tracker lead, not read).
- **New Jersey.** A 2024 legislative fiscal note says the State Health Benefits Program and School Employees' program "do not cover services rendered by doulas" (search excerpt of pub.njleg.gov); no enacted change found.
- **Texas.** HB 2477 (89th) would have covered state employees; not enacted as far as found.

Every other state: no mandate found. This was not a statute-by-statute sweep of all 51 insurance codes; it started from the National Health Law Program's tracker of April 2025 (https://healthlaw.org/private-insurance-coverage-of-doula-care-spring-2024-state-of-the-states/) and a search for 2026 enactments.

## 4. Medicaid managed care in the "doesn't pay" states

- **Florida. Confirmed.** AHCA's SMMC expanded benefits grid for the health plans, effective 1 February 2025, marks "Doula Services" for all eight plans on it (Aetna Better Health of Florida, Community Care Plan, Florida Community Care, Humana Medical Plan, Molina Healthcare, Simply Healthcare Plans, Sunshine State Health Plan, UnitedHealthcare), "For benefit specific details, please contact the plan." (linked from https://ahca.myflorida.com/medicaid/statewide-medicaid-managed-care/2025-2030-smmc-plans/expanded-benefits.html; the PDF is https://ahca.myflorida.com/content/download/25560/file/SMMC%203.0%20Expanded%20Benefits%20Grid_Health%20Plan_02012025v2.pdf). Humana's own page: "Unlimited doula service during pregnancy, delivery, and after your baby is born", in its MMA, SMI and HIV/AIDS plans (https://www.humana.com/medicaid/florida-medicaid/medicaid-extras/expanded-benefits); it does not say whether the doula must be in network. Sunshine Health has a clinical policy for doula services as an expanded benefit, FL.CP.MP.18 (search excerpt; the PDF returned 404), and Aetna Better Health of Florida requires prior authorization (search excerpt of a 2021 claims training). Inference, resting on those two unread leads: a plan with a clinical policy and prior authorization pays the doula as a provider on a claim, not the member with a voucher. Each plan's provider contract was not read.

  **Plan by plan, from each plan's own provider documents (read 2026-12-13, [#3384](https://github.com/markgoho/doula-cloud/issues/3384)).** AHCA's grid is the list of eight; AmeriHealth Caritas Florida is not on it, and the Children's Medical Services Plan has been Molina's since 2026-10-01 (AHCA's CMS Plan Transition page). **No rate appears in any document read.** Each plan points elsewhere: its contract (Molina), a "standard reimbursement rate" (Humana), a reimbursement policy (UnitedHealthcare), or the "Medicaid Fee Schedule" (Sunshine). These were not opened: Aetna's guide page 4, Sunshine's fee schedule link, Humana's doula billing training at Humana.com/FLTraining, Molina's "Doula Billing and Reimbursement Guidelines" (its 2022 URL returned 404), and UnitedHealthcare's Obstetrical Services reimbursement policy. Rate is unsettled for all eight.

  | Plan | Pays a doula on a claim? | What its own document says | Source |
  | --- | --- | --- | --- |
  | Aetna Better Health of Florida | **Yes** | "Doula Provider Billing Guide": claims on a CMS-1500 or electronically to payer ID `128FL`, with the doula as billing and rendering provider ("MID number and NPI number"). Approved codes are S9442 to S9446 (TS for postpartum) and 59400/59409/59510/59514/59610/59612 with modifier XU. No rate on pages 1 to 3. The guide is undated | https://www.aetnabetterhealth.com/content/dam/aetna/medicaid/florida/provider/pdf/doula_provider_billing_guide.pdf |
  | Community Care Plan | **Unsettled** | 2026 MMA provider manual: "pregnant members should contact CCP to get a list of covered doulas", "Doulas receive referrals from" PCPs and OB/GYNs, no prior authorization, unlimited visits. It says nothing on billing. Inference: a list of covered doulas suggests contracted providers paid on claims, but no billing text was found | https://www.ccpcares.org/wp-content/uploads/CCP-MMA-Provider-Manual_07.1.26.pdf |
  | Florida Community Care | **Unsettled** | Member page, read through an automated page reader: unlimited doula visits for pregnant members, with nothing on how a doula is paid. No provider document on doulas was found | https://fcchealthplan.com/for-pregnant-women/ |
  | Humana Medical Plan (Humana Healthy Horizons in Florida) | **Yes** | Member guide: members may use any doula who "Is in Florida" and "Will accept our standard reimbursement rate", and the "Doula should bill Humana Healthy Horizons directly and not ask you to pay in advance". It refers to a doula billing training at Humana.com/FLTraining (not read). The standard rate is not published | https://assets.humana.com/is/content/humana/Guide_to_doula_servicespdf |
  | Molina Healthcare of Florida | **Yes** | Provider handbook dated 2026-09-09: "Doula Services do not require Prior Authorization. Providers billing for Doula Services should bill according to their Molina contract." Its code table lists S9442, S9446, 59400, 59409, 59510 and others for doula services. The rate is in the contract, not published | https://www.molinahealthcare.com/-/media/Project/PWS/Healthcare/PDF/PDF/Providers/FL/Manuals/09-09-26-MHFL-Molina-Provider-Handbook-CMS-and-SMMC-508.pdf |
  | Simply Healthcare Plans (and Clear Health Alliance) | **Unsettled, likely not directly** | The 2026 provider manual lists the doula benefit but says nothing on billing. A 2021 maternity billing guide says Simply "partnered with the National Doula Network" to offer doula services, an "independent company providing … support services on behalf of Simply". Members are referred by email. Inference: an independent doula is paid through that network, not by Simply on the doula's own claim, if the 2021 arrangement still stands | https://provider.simplyhealthcareplans.com/docs/FLFL_SMH_FHKProviderManual.pdf; https://provider.simplyhealthcareplans.com/docs/gpp/FL_CHA_MaternityBIllingQRG.pdf |
  | Sunshine State Health Plan | **Yes** | "Doula Billing Quick Reference Guide", read through an automated page reader, so these are its relayed words. Payer ID `68069`; codes 59400 to 59620 with XU, and S9442 to S9446 (TS for postpartum); no prior authorization. A doula must not see members before receiving a provider enrollment confirmation letter, and enrollment takes up to 60 days. Rates are referred to the "Medicaid Fee Schedule". The CMS Plan it ran moved to Molina on 2026-10-01 | https://www.sunshinehealth.com/providers/Billing-manual/doula.html |
  | UnitedHealthcare Community Plan of Florida | **Yes** | 2026 SMMC provider manual: "doulas must be enrolled with the state Medicaid program, follow designated onboarding and intake processes, and be contracted", and "must use approved codes T1032 and T1033". Payment follows the Obstetrical Services Reimbursement Policy (not read). No rate | https://www.uhcprovider.com/content/dam/provider/docs/public/admin-guides/comm-plan/FL-Care-Provider-Manual-Statewide-Medicaid-Managed-Care.pdf |

  **Inference for DoulaCloud.** Five of Florida's eight plans pay an enrolled, contracted doula on a professional claim, so Florida belongs on the claims list as a managed-care-only state. The doula needs a Florida Medicaid ID (Aetna asks for the "MID"; UnitedHealthcare and Sunshine require Medicaid enrollment) and a contract or letter of agreement with each plan. The codes differ by plan: UnitedHealthcare uses T1032 and T1033; Aetna, Molina and Sunshine use S9442 to S9446 and delivery codes 59400 to 59620 with XU. A claim builder for Florida needs per-plan code sets.
- **Kentucky.** `medicaid-doula-fees.md` cites Humana Healthy Horizons' 2026 extras; not reread here.
- **North Carolina.** A plan value-added doula benefit was seen only in search summaries (as the Medicaid fee research also found).
- **Texas.** No STAR plan value-added doula benefit found in a search; not checked plan by plan.
- **Georgia, Indiana, Iowa, Mississippi, Tennessee, West Virginia, Wisconsin, Wyoming, Alabama, North Dakota:** not checked on this pass. Each state's plans publish value-added benefit lists; that is the next read.

## 5. Federal plans

- **FEHB (federal employees).** Coverage is plan by plan. **GEHA (2026 brochure, Benefit Plan):** "Benefits are allowable for services of a certified doula providing support for pregnancy-related care. Coverage is limited to $1,000 per pregnancy and must include in-person support during labor and delivery when pregnancy results in birth"; a doula eligible for any state Medicaid program, or certified by an organization a state Medicaid program recognizes, counts as certified (https://www.opm.gov/healthcare-insurance/healthcare/plan-information/plans/pdf/2026/brochures/71-006.pdf). **FEP Blue (Blue Cross and Blue Shield Service Benefit Plan, 2026):** "Not covered: ... Doula, birth companion, and similar supporter" (https://www.opm.gov/healthcare-insurance/healthcare/plan-information/plans/pdf/2026/brochures/71-005.pdf). Search excerpts (not opened) said the Foreign Service Benefit Plan pays up to $1,200 a year, Sharp Health Plan and Anthem Blue Cross CA Select HMO cover in-network doulas, and CareFirst BlueChoice added doulas for 2026. PSHB (the Postal Service plans) was not checked.
- **Medicare.** Not searched on this pass. Inference, not sourced: Medicare has no doula benefit, and covers few pregnancies.
- **TRICARE** is §2.

## 6. National carriers and employer-benefit vendors

- **Cigna.** Administrative Policy A002, effective 8 August 2026: Cigna does not cover "Doula services (e.g., childbirth education and support services during pregnancy by a trained non-clinician), unless required by state regulations, mandates. or otherwise covered under the benefit plan." (https://a.static.cigna.com/assets/chcp/pdf/coveragePolicies/medical/ad_a002_administrativepolicy_home_birth.pdf)
- **UnitedHealthcare.** Confirmed, read 2026-12-22. "Doula Support" launched on 1 January 2026 for self-funded and select fully insured employer groups, with "two benefit models: covered and member reimbursement". Under reimbursement, employees "pay out-of-pocket and then submit a reimbursement form along with a copy of their doula's training certificate and receipt(s) of service and are reimbursed up to the maximum set by the employer"; they can choose "any trained doula" (https://www.uhc.com/employer/news-strategies/doula-support-benefit-launching-jan-1). The national form was not found. The form for California members asks the doula for the date and place of service, T1032 or T1033, "Units or Hours", a diagnosis code, charges, name, tax ID, address, phone and signature, with "the receipt for services" and "a copy of your doula's certification" attached; its deadline is only "in a timely manner" (https://www.uhc.com/content/dam/uhcdotcom/en/memberresources/forms/Doula-Claim-Form-for-CA.pdf). Inference: the doula never bills UnitedHealthcare; a superbill carries what the form asks for, except the signature and the certificate.
- **Aetna, Elevance/Anthem, the Blues (commercial).** No commercial doula policy found in a search; the results were Medicaid plan policies. Not settled.
- **Maven, Carrot, Progyny and Walmart** are below. All were read on 2026-12-22.

### What each employer program asks for

Two kinds of source, marked on each line: the **program's own** page or form, and an **employer's copy**, a benefit document an employer hosts for its own staff. An employer's copy is evidence of that employer's plan. The rules change from one employer to the next.

| Program | What the receipt or claim shows | Who sends it, and by when | The doula |
| --- | --- | --- | --- |
| **Maven Wallet** | Itemized invoice and proof of payment | The member. 90 or 180 days from the date of service in the overviews read | Set by the employer: "certified Doula" (Lowe's); the member certifies "up-to-date training and certification" (CVS Health). No network found |
| **Carrot** | Itemized statement and proof of payment | The member. UC: by 31 March for the year before | Must be approved by Carrot before the care counts |
| **Progyny** | Invoices with "their corresponding proof-of-payment", and an attestation form | The member, after the care ends. Within 12 months of the expense in the plan read | Proof of certification from a training program. No network found |
| **Walmart** | The program's own claim form, and "a receipt" if the patient has paid | Form signed by patient and doula. The Plan's general limit is 12 months from the date of service | DONA International or National Black Doulas Association, or a signed attestation |

**Maven Wallet. This settles the earlier inference that Wallet takes a receipt: it does, with proof of payment beside it.**

- Program's own. Its terms for employers make each member "responsible for timely submitting valid proofs of payment, itemized invoices for services ... and any requested substantiation documentation" (https://www.mavenclinic.com/lp/wallet-attachment-mma). Its employer FAQ: "The member submits the itemized receipt"; "Coverage can include doula services"; a claim fails "outside of the rolling submission deadline" (https://info.mavenclinic.com/hubfs/Client%20Success/Digital%20CS-%20Employer%20Resource%20Hub/Maven%20Products%20FAQ.pdf). Its help center: "If your employer offers Maven Wallet, you may be able to use your funds for eligible doula services", and the member's Program Overview lists what is eligible (https://support.mavenclinic.com/hc/en-us/articles/34230180378387-Will-insurance-cover-the-cost-of-an-in-person-doula).
- Employer's copy, Lowe's 2025, which covers doulas up to $1,000 a pregnancy: "The itemized invoice should show the date of service, description of services, and service provider's name and contact information. A receipt showing your financial responsibility for the service serves as proof of payment." Within 180 days. "Eligible expenses must be accompanied by a letter of medical necessity from your provider." Care by "anyone other than a certified Doula" is not eligible (https://cdn.prod.website-files.com/5fb2b678e994739660d95086/67a4f001b3ea241aac83414e_MMB%20Lowes%20Maven%20Wallet%20Program%20Overview%20VF%202025.pdf). Maven's letter form in the same document says "doula care for pregnancy" is "not enough information": the clinician must name a condition, the treatment, and start and end dates.
- Employer's copy, CVS Health, November 2024: "Make sure your receipts include you or your spouse's/partner's name, the date of service and the amount", and the member certifies the doula's training. It asks for no letter, and pays after tax (https://assets.ctfassets.net/7fji7rqeal55/3WvDeA3DACg6e1X0Fi0KoI/c77afd7b791841c1718a4fc5e00210e9/Expectant_Parents_Guide_Effective_November_2024_-_110424.pdf).
- The same invoice rule is in overviews that do not mention doulas: Columbia University 2025, 180 days (https://humanresources.columbia.edu/sites/humanresources.columbia.edu/files/content/Benefits/Wellness/Maven%20Wallet%20Program%20Overview%20-%20Medical%20Plan%20Only%20(2025).pdf); Franklin County, Ohio, 90 days (https://www.franklincountyohio.gov/files/assets/public/v/1/benefits/documents/family-forming/taxation-overview.pdf); and Ursinus College 2023, 90 days, where proof of payment is "such as a receipt" (https://www.ursinus.edu/live/files/5032-paisboa-maven-wallet-program-overview-2023finalpdf).

**Carrot.**

- Program's own, terms for U.S. doulas effective 1 December 2026 (Part II of https://www.get-carrot.com/terms-conditions-doula). "Carrot reimburses the member, not you." The doula applies and must hold: Medicaid approval, or an active certification Carrot approves, or a Carrot-approved training program and three years of experience; current CPR; $1,000,000 of liability insurance; and a reference check. The doula files a rate range with Carrot, and the member is paid back no more than the top of it. A U.S. doula pays **$100 with each yearly application**, unless waived; a first application asked for by a member is waived. Without approval and the fee, care "will not be eligible for reimbursement through Carrot". Doulas approved before that date pay nothing until the insurance certificate on file expires. The terms do not say what a statement must show.
- Employer's copy, University of California residents (https://www.ucresidentbenefits.com/social-and-family/carrot-faq/): "an itemized statement that includes" the legal name of the business and of the doula, the doula's address and phone, the recipient's name, the type of doula service, the date or range of dates, "separate line items for each expense in the contract", "Total contract cost", "Amount paid: If paying in installments, please submit a separate statement for each payment", and "Proof of payment".
- Employer's copy, Benesch 2023: an itemized statement with "the services included in the doula's service package, the prices, and the doula's contact information", a doula attestation, and proof of insurance and certification (https://mybeneschbenefits.com/wp-content/uploads/2023/10/Carrot-Covered-Expenses21738260.1.pdf).
- Lead only. A public Google Doc, "Carrot Requirements + Updates", reads as a copy of a Carrot page about rules from 15 July 2024 and names no author (https://docs.google.com/document/d/1xTuUxCLxAaTEhBafT0xIi9wJa2q2EvCWbrhwIAEU6Nk/mobilebasic). It adds the label "For Carrot reimbursement", the remaining contract balance and, for postpartum care, the delivery date, hours, hourly rate and hours a day. It asks for a bank or card statement, or a payment app screenshot, only "if your statement does not show proof of payment". Its certification list predates the terms above. Opened again on 2026-12-23: the label, the total contract cost and the remaining contract balance are in its list for every doula service; the delivery date, the hours and hourly rate for daytime and for overnight support, and the hours a day are its additions for postpartum care.
- **Carrot's own list was looked for on 2026-12-23 and not found.** So no source of Carrot's confirms the remaining balance, the label or any postpartum item. The University of California page was read again the same day and still asks for the total contract cost, and for none of those.
  - Searched: the web for Carrot's doula statement, itemized receipt, contract balance, postpartum hours and hourly rate, once limited to Carrot's own sites and once for employers' benefit documents; and the search page of Carrot's website for "doula statement" (30 results, no list).
  - Read, Carrot's own: the terms for doulas above, which say nothing on a statement's contents; and "How much does a doula cost" (https://www.get-carrot.com/blog/doula-costs, 4 August 2025), which says only to "request an itemized receipt".
  - Read, employers' copies: Okta's Carrot guides (https://rewards.okta.com/document/127, and 144, 148 and 232), Conga's 2021 plan document, Fisher Investments' Carrot questions, Portland's benefit guide (portland.gov) and Samsara's benefit page. None lists what a doula's statement must show.
  - Not read: the member's own account, where Carrot shows its rules after sign-in. `help.get-carrot.com` does not resolve.
  - Lead only: some doulas' public guides repeat the Google Doc's list, with no link to a page of Carrot's.
- Not found: one deadline for every plan.

**Progyny.**

- Program's own site: its reimbursement rules were not read. A blog post on postpartum care says nothing on receipts; the help pages opened as the home page, and the investor page refused an automated reader. Lead only, from a search excerpt: "some employers may provide reimbursement for doula services", so check with HR.
- Employer's copy, ACWA JPIA: "You will submit a copy of the agency or legal agreement and any invoices with their corresponding proof-of-payment for eligible expenses" (2023 member guide, https://www.cvwdwater.com/DocumentCenter/View/6577/2023-Progyny-Member-Guide). The flyers add: use Progyny's Attestation Form; claim only once the work with the doula is complete; "within twelve months of incurring such expenses"; and nothing for doulas who "cannot show proof of certification from a doula training program" (https://www.cvwdwater.com/DocumentCenter/View/6548/Progyny-Flyers-Combined). Up to $1,000 a child. CPC's 2025 overview gives $1,800 a pregnancy (https://www.mycpchembenefits.com/Documents/Health-Wellness/CPC-2025-Progyny-Benefit-Overview.pdf).
- Not found: what the invoice itself must show, or the attestation form's text. Bowdoin's 2026 Progyny guide names no doula reimbursement, only doulas through Progyny itself.

**Walmart.** Program's own throughout.

- The Doula Claim Form, updated 15 September 2025, goes to Consociate Health (https://one.walmart.com/content/dam/themepage/pdfs/Doula-Claim-Form.pdf). The patient gives name, date of birth, address, benefit ID, the obstetric provider and the expected date of delivery. The doula gives name, address, phone, credential, **tax ID, NPI**, birth or postpartum, and cost. Patient and doula both sign. If the patient has paid, "a receipt must be provided"; the form does not say what it must show. If not, **the plan pays the doula directly** on a completed W-9.
- Up to $1,000 a pregnancy, "regardless of medical necessity", so no letter; taxable to the associate (2027 Associate Benefits Book, effective 1 January 2027, https://one.walmart.com/content/dam/themepage/pdfs/2027_Benefits_Book_en.pdf). The 12 months is that book's general rule, "unless otherwise specified in this chapter"; no doula deadline was found.
- A doula outside DONA International and the National Black Doulas Association signs an attestation: 24 hours of training, 15 hours of care in three years, and three births or three postpartum families. It also says **"I do not work through an on-call rotation. Outside of unforeseeable circumstances (or rare planned absences), I intend to be the primary doula assigned to support this Member."** A Practice whose doulas share on-call cannot sign that as written (inference).

## 7. HSA, FSA and HRA

Confirmed: IRS Publication 502 (2025) defines medical care as expenses "primarily to alleviate or prevent a physical or mental disability or illness", not "merely beneficial to general health", and **does not mention doulas** (searched the full text of https://www.irs.gov/pub/irs-pdf/p502.pdf). It does list breast pumps and lactation supplies, and "nursing services" performed by someone who is not a nurse when "of a kind generally performed by a nurse", with the cost split when the attendant also does household work. IRS guidance on HSAs and FSAs ties eligibility to the same section 213 definition (https://www.irs.gov/individuals/frequently-asked-questions-about-medical-expenses-related-to-nutrition-wellness-and-general-health, search excerpt). No private letter ruling on doulas was found.

**Who sees the receipt. Confirmed, read 2026-12-22.** The two accounts work differently.

- **HSA:** nobody has to approve the expense first. The holder must "keep records sufficient to show" that the money paid for qualified medical expenses, that nothing else paid for them and that they were not deducted, and "Don't send these records with your tax return" (IRS Publication 969, https://www.irs.gov/pub/irs-pdf/p969.pdf). "Qualified" is section 213(d) medical care (26 U.S.C. 223(d)(2), https://www.law.cornell.edu/uscode/text/26/223).
- **FSA:** the plan must see proof before it pays. "All expenses must be substantiated by information from a third-party that is independent of the employee", "describing the service or product, the date of the service or sale, and the amount" (proposed 26 CFR 1.125-6(b)(3), 72 FR 43938, 6 August 2007, https://www.govinfo.gov/content/pkg/FR-2007-08-06/html/E7-14827.htm). An IRS Chief Counsel memorandum applies that rule and refuses samples and small-amount exceptions (https://www.irs.gov/pub/irs-wd/202317020.pdf). The three facts are on a superbill.

**By when.** An FSA claim must be proven "prior to any run-out period imposed by the plan", and each plan sets its own period (BenefitHelp Solutions, below). Publication 969 gives no deadline for an HSA holder to pay themselves back in the text read.

**The letter of medical necessity.** No statute, regulation or IRS publication read asks for one by name for a doula. Administrators ask for it:

- BenefitHelp Solutions, an FSA administrator: doulas are "Potentially" eligible. "Typically doulas do not provide medical care", so a licensed medical provider "must provide a statement detailing that a medical service was provided by the doula". It wants an itemized statement and a letter. Any claim shows the patient, the service, the provider's name, the date of service and the out-of-pocket amount. An expense is incurred "when the service that causes the expense is provided not when the expense is paid" (https://www.benefithelpsolutions.com/-/media/BHS/pdfs/members/guides/fsa-eligible-expenses.pdf). Inference: a retainer cannot be claimed there until the care is given.
- Lively, an HSA and FSA provider: eligible "when you have a Letter of Medical Necessity (LMN) signed by your doctor"; keep "an itemized receipt showing the provider or store, date, item description, and price paid" (https://livelyme.com/whats-eligible/doula).
- WageWorks, now HealthEquity, in a 2014 list Boston College still hosts: "Doula or birthing coach", with a letter (https://www.bc.edu/content/dam/files/offices/hr/pdf/HCFSA_ELIGIBLE_EXPENSE.pdf). HealthEquity's own current pages refused an automated reader.
- FSAFEDS, the federal employees' plan: lead only, because its site refused an automated reader. Search excerpts agree that it takes "itemized medical care only, from a certified provider", and not emotional support, parenting information, childcare or housekeeping. They disagree on whether it wants a prescription or a letter.

An employer program can pay for doula care that is not medical care, because it can pay it as taxable income; Walmart's and CVS Health's do. An HSA or FSA cannot (inference).

Oregon's 2026 bulletin limits its mandated doula services to those directly related to covered medical services, "consistent with applicable definitions and guidance adopted by the federal Internal Revenue Service", a sign that the line is unsettled even for regulators.

## 8. Superbills

A superbill is an itemized receipt in a claim's vocabulary, so a client can send it to the client's insurer (an out-of-network claim) or HSA administrator. No payer or CMS page read defines a "superbill" for doulas. One payer's member-claim rule, GEHA's 2026 FEHB brochure (the plan that covers doulas up to $1,000): "Bills and receipts should be itemized and show": the patient's name, date of birth, address, phone and relationship to the enrollee; the plan ID number; the name and address of the provider; the dates of service; the diagnosis; "Type of each service or supply; itemized bill including valid codes such as ADA, CPT, HCPCS"; and "The charge for each service or supply". "Canceled checks, cash register receipts, or balance due statements are not acceptable substitutes for itemized bills." (https://www.opm.gov/healthcare-insurance/healthcare/plan-information/plans/pdf/2026/brochures/71-006.pdf.) The list below follows that, with what the other payers above put on a claim (inference beyond GEHA's list):

- **Provider:** the doula's name, address, phone, **NPI** (TRICARE: "under their own" NPI), taxonomy **374J00000X** (TriWest lists it as the doula taxonomy), tax ID or EIN, and the certification or Medicaid enrollment that makes the doula "certified" to the payer (GEHA, TRICARE and the state laws above each name one).
- **Client:** name, date of birth, address, the insurer's member ID.
- **Each service:** date, place of service, a procedure code and units. The codes payers use: **T1032** (per 15 minutes; TRICARE, most Medicaid programs) and **T1033** (birth or per diem); some states use **S9445**, **99600**, **59409** and others with modifiers (see [`medicaid-doula-fees.md`](medicaid-doula-fees.md)). The superbill should carry whichever codes the client's insurer recognizes; T1032 and T1033 are the closest to a national default (inference).
- **Diagnosis:** an ICD-10 code for pregnancy or postpartum care; New York Medicaid's Z32.2 and Z32.3 are in [`claims-clearinghouses.md`](claims-clearinghouses.md) §1 and #803. Which a given commercial insurer accepts was not read.
- **Charges and payment:** the fee for each line, total, amount paid, date paid.

### What the superbill and a paid Invoice print, against what is asked

Read 2026-12-22 from `api/internal/superbill/pdf.go`, [ADR-0075](../adr/0075-a-superbill-is-rendered-never-stored-holds-no-insurance-identifier-uses-a-fixed-diagnosis-list-and-never-passes-what-was-paid.md) and `app/src/lib/clientInvoice.ts`. **A paid Invoice is a page in the portal, not a document**: a client could print the page and nothing else.

| Asked for | By | Superbill PDF | Paid Invoice page |
| --- | --- | --- | --- |
| Date of service | Maven, Carrot (UC), FSA rule, UnitedHealthcare | Yes, each line | No |
| Description of the service | Maven, Carrot (UC), FSA rule | Yes: type, code, units, place, diagnosis | No |
| Amount charged for each service | Carrot (UC, Benesch), FSA rule | Yes | The Invoice's amount only |
| Recipient's name | Maven (CVS), Carrot (UC), BenefitHelp Solutions | Yes, with date of birth and address | No |
| Business name, address, phone | Maven, Carrot (UC) | Yes, from the Practice's billing details; "not provided" where a name or phone is blank | Practice name in the page's frame only |
| The doula's own name | Carrot (UC) | Yes, when the line names a doula | No |
| Tax ID and NPI | Walmart form, UnitedHealthcare California form (tax ID) | Yes: EIN, organization NPI, doula's NPI | No |
| The doula's certification | All four programs, UnitedHealthcare | The words the doula entered, or nothing. Never the certificate | No |
| Amount paid | Maven (CVS), Carrot (UC) | Yes, but for the whole Engagement, not this superbill's lines | Yes |
| **Payment date** | Not named by any source; it is what makes a receipt proof of payment (inference) | **No** | Yes |
| **Payment method** | Not named by any source; same reason | **No** | Only for a payment recorded by hand. A card or bank payment shows none |
| Total contract cost | Carrot (UC) | Yes, when chosen as it is prepared; since [#3982](https://github.com/markgoho/doula-cloud/issues/3982) | No |
| Remaining contract balance | Carrot, lead only; printed on the founder's decision | Yes, with the price, as "Contract price not paid"; since [#3982](https://github.com/markgoho/doula-cloud/issues/3982) | No |
| Label "For Carrot reimbursement"; delivery date; postpartum hours, rate, day or night, hours a day | Carrot, lead only | **No** (units and charges only) | No |
| A statement for each installment | Carrot (UC) | Only once there is care to list: a line cannot be dated in the future | One page for each Invoice, no document |
| Doula's signature or attestation | Walmart, Carrot, UnitedHealthcare California form | No, and it goes on the program's own form | No |
| Letter of medical necessity | Maven (Lowe's), HSA and FSA administrators | No: a clinician writes it | No |

Three gaps are filed under [#3930](https://github.com/markgoho/doula-cloud/issues/3930):

- [A Superbill prints each Payment: the day, the method and the amount (#3980)](https://github.com/markgoho/doula-cloud/issues/3980).
- [A Client downloads a receipt for a paid Invoice (#3981)](https://github.com/markgoho/doula-cloud/issues/3981).
- [A Superbill can carry what Carrot asks for: the Contract's price, what is left, and postpartum hours (#3982)](https://github.com/markgoho/doula-cloud/issues/3982).

The letter, the certificate and the signed forms are not gaps in a receipt. They come from the clinician or the doula.

## 9. What this means for DoulaCloud (inference)

1. **Every state has a path to payment.** The client can always pay and claim it back (superbill); TRICARE pays a doula directly in every state; and in about 30 jurisdictions Medicaid does. "Medicaid doesn't pay here" makes claims smaller, not moot.
2. **The payers a claims feature must reach, in order of reach:** the state Medicaid programs and their managed care plans (the existing #335 plan); **TRICARE, which is two payer IDs (99726, 99727) at one processor, PGBA, the same rate table nationwide, and one participation agreement per region**. Confirmed: Claim.MD's published payer list (https://www.claim.md/payer_list.json) carries both, "99727" "Tricare East" and "99726" "Tricare West Region", each with services "1500 UB04 ERA Prime Eligibility" (claims, remittances and eligibility); Stedi's list was not checked. Then a long tail of commercial plans in the five or six mandate states, each with its own contracting.
3. **TRICARE is the cheapest second payer to add.** Its rules are national, its rates are published, its codes are the same T1032/T1033 most Medicaid programs use, and in a "doesn't pay" state like Texas, Georgia or North Carolina it is the only payer confirmed here that a doula can bill as a provider (those states' managed care plans were not checked).
4. **A superbill feature needs no payer at all**: the Practice's NPI, taxonomy and certification on its profile; the client's insurer and member ID on the Engagement; a code (T1032/T1033 by default) and units on each Visit; and an exported, signed PDF. It gives the itemized half of what UnitedHealthcare's reimbursement model, Maven Wallet, Carrot, Progyny and an FSA ask for (§8). The client adds proof of payment, the doula's certificate or the program's form and, for an HSA or FSA, usually a clinician's letter. It is the one feature that answers the founder's question for a doula in Wyoming.
5. **The doula's own enrollment is the gate in every route**: an NPI, a certification from a named list, and, for TRICARE, a signed participation agreement before the first visit. The product could carry these as Practice facts whether or not it ever submits a claim.

## Open questions

1. Whether Stedi carries 99726 and 99727 (Claim.MD does), and what PGBA's EDI enrollment asks of a doula's clearinghouse.
2. Florida: the five paying plans' rates (in each plan's contract or "standard reimbursement rate", not published); whether Community Care Plan and Florida Community Care pay a doula on a claim; and whether Simply still uses the National Doula Network. The same plan-by-plan read for the other "doesn't pay" states' plans.
3. Illinois's enacted text and effective date (ilga.gov in a browser).
4. Ohio: what the Department of Medicaid announced about commercial coverage, and under what authority.
5. Colorado's large-group start date (the date Medicaid filed its federal request).
6. Utah: whether PEHP still covers doulas after 30 June 2026.
7. Carrot: its current list of what a doula's statement must show, from Carrot's own page or form ([#3982](https://github.com/markgoho/doula-cloud/issues/3982)). Looked for on 2026-12-23 and not found (§6). A member can read it after signing in to Carrot.
8. Progyny: the text of its Attestation Form, and what an invoice must show.
9. FSAFEDS and HealthEquity: their current doula entries, read in a browser.
