# What Medicaid pays a doula, state by state: the research

**Checked 2026-12-12, for [#3326](https://github.com/markgoho/doula-cloud/issues/3326).** New York's figures are [#3086](https://github.com/markgoho/doula-cloud/issues/3086)'s, checked 2026-12-10, and unchanged.

## How a figure got onto a page

Three research agents swept the 50 states and DC from public sources; their raw notes are in [`medicaid-doula-fees/`](medicaid-doula-fees/) (`group-A.json`, `group-B.json`, `group-C.json`). Their notes are leads, not facts. A rate is printed only where it was then read, on the check date, in one of three places:

- the state Medicaid agency's own site (a fee schedule, a provider bulletin, a billing guide or manual);
- the state's statute;
- the state's approved State Plan Amendment on medicaid.gov.

A state where none of the three could be read is downgraded: to "the rate isn't printed here" when its coverage is plain from a primary source, and to "not settled" when even that isn't. A tracker, a news story, a health plan's repost of a state notice, or the agents' notes never put a figure on a page. A news story or a legislature's record can, on its own, say that a state doesn't pay.

One exception, decided by the founder on 2026-12-13: Delaware. The state posts no doula rate in any place that could be read, two of its Medicaid plans print the same rate, and the page prints that rate, says it is the plans', and names both.

Some state sites refuse automated readers (a bot check, a sign-in, a broken certificate, or an interactive report). This pass did not work around those; each such state is marked below, and a reader in a browser could likely settle it.

## The states

| State | Group | What was read, and where |
|---|---|---|
| Alabama | Doesn't pay | Read in a browser on 2026-12-12: Alabama Medicaid's Transforming Maternal Health page says its next steps include "developing a State Plan Amendment to cover doula services" |
| Alaska | Not settled | No primary source found |
| Arizona | Rate here | AHCCCS FY27 doula fee schedule (xlsx), effective 10/1/2026: T1032 $16.28 per 15 minutes; T1033 $781.32 per diem. Doula FAQs: up to 2 hours of T1032 at a time, more with prior authorization; T1033 once a day and once every 9 months. Benefit since 10/1/2024 |
| Arkansas | Rate here, table only | DHS Supportive Maternal Care fee schedule, run 08/27/2026: 59409 HD $468.55, 59514 HD $325.45, 59612 HD $527.78, 59620 HD $546.50. 59899 HD $64.45 is on the schedule with no unit or limit, so it is left out. SPA AR-26-0004: services on or after 3/1/2026 |
| California | Rate here, table only | Read in a browser on 2026-12-13: DHCS's Medi-Cal FFS Doula Billing Codes Chart, rates for services on or after 1/1/2024: Z1032 $197.98, Z1034 $162.11 (up to 8), 59409 $685.07, 59612 $768.69, 59620 $795.73, T1033 $250.85, 59840 $250.85, T1032 $486.36 (up to 2), Z1038 $162.11 (up to 9, second recommendation). One of the birth, miscarriage or abortion codes is billed, so no calculator. The 2026-12-12 pass read the reimbursement FAQ and not the chart |
| Colorado | Rate here | HCPF fee schedule, visible sheet "Fee Schedule 07-1-2026": T1032 $24.50 per 15 minutes, T1033 $882.00. Billing manual: 12 units before, 12 after, 1 birth; doula care is outside the managed care plans. (A hidden sheet holds the superseded 2025 rates, $25.40 and $914.40.) |
| Connecticut | Rate here | Provider Bulletin 2025-14 (ctdssmap.com), effective 1/1/2025: T1033 $100 per perinatal visit, 4 before or after the birth, more with medical justification; T1033 HD $800 for the birth |
| Delaware | The plans' rate here, calculator | 27 DE Reg. 428: coverage from 1/1/2024. SPA DE-24-0001 and SPA DE-25-0002 (effective 4/2/2025): up to 3 visits before and 3 after (more after with a recommendation), 15-minute units up to 6 a visit, a flat birth rate set by the state, an incentive for the full set; rates "published on the agency's website" at a dmap.state.de.us address that no longer resolves. Read on 2026-12-13: the Physician Fee Schedule effective 1/1/2026 (revised 10/1/2026) has no T1032 or T1033 row and no doula row; the HB 80 fiscal note gives yearly totals only; DHSS's site search finds nothing for "doula"; the DMAP repository's own search returns nothing for any word. Two plans print the same figures, and the page prints them as the plans' rate (the exception above): AmeriHealth Caritas Delaware's Summer 2024 newsletter and Delaware First Health's doula page both give T1032 $15.83 a unit, T1033 $477 and a $100 incentive. Ask DMMA for the schedule the State Plan cites |
| DC | Rate here, table only | DHCF Transmittal 25-36 and the doula provider manual, CY2026 (1/1 to 12/31/2026): 99600 HD $107.89 per visit, 12 in all; birth $762.98 (59400, 59514 or 59612 with HD; the manual also prints 58612); 99199 HD $13.48 per 15 minutes after the birth, up to 24 units a visit; 99199 HD U8 $100 incentive. The birth codes are alternatives, so no calculator. **The rates expire 12/31/2026**; the 2027 transmittal wasn't posted on the check date |
| Florida | Doesn't pay | AHCA SMMC contract, Attachment I, July 2026: doula care is an expanded benefit a plan may offer |
| Georgia | Doesn't pay | State Auditor's fiscal note on LC 46 1042, January 2026 |
| Hawaii | Not settled | No primary source found |
| Idaho | Not settled | No primary source found |
| Illinois | Rate here | HFS doula fee schedule effective 05/01/2026, updated 10/15/2026, and notice of 5/5/2026: S9445 $15 per 15 minutes (8 a day); S9445 HQ group $5; 59409/59514/59612/59620 $720; S9444 $15 (16 a day); S9444 HQ $5 (8 a day); 59430 $50, 2 at most; 99381 $50, 1; T1032 $15 for loss support (8 a day). No pregnancy limit on the 15-minute services |
| Indiana | Doesn't pay | IHCP Professional Fee Schedule (in.gov), last updated June 9, 2026: T1032 "SV DOULA BRTH WRK PER 15 MIN" and T1033 "SV DOULA BRTH WRK PER DIEM", both NOCOV, "Non Covered Services", maximum fee 0. HB 1049 (2026) would add coverage; its status couldn't be read on iga.in.gov |
| Iowa | Doesn't pay | SF 132, 91st General Assembly |
| Kansas | Rate here, calculator | Read in a browser on 2026-12-13: KMAP General Bulletin 24099 (May 2024), the state's own PDF from KMAP's public bulletin search, which needs no sign-in: T1032 $15.00 a unit, 28 units before the birth; T1033 $500, once in 280 days; T1032 TS $15.00 a unit, 25 units after. Coverage from 7/1/2024. The bulletin says rates may change; no public fee lookup was found to confirm they have not |
| Kentucky | Doesn't pay | HB 471, 2026; Humana Healthy Horizons' 2026 extras |
| Louisiana | Rate here, calculator | Read in a browser on 2026-12-13: the Professional Services fee schedule on lamedicaid.com for dates of service on and after 7/1/2026 (run 12/11/26), type of service 66: S9445 "Prenatal/postpartum visit" $69.69 and 99199 "Delivery attendance by doula" $459, both with a fee date of 1/1/2026. SPA LA-25-0024 and the LDH Professional Services manual, section 5.1: fee-for-service from 1/20/2026, plans from 1/1/2026, 5 visits before and 3 after, up to 90 minutes each, and the birth. The 2026-12-12 pass failed on the site's certificate in an automated reader; a browser loads it |
| Maine | Not yet | Resolves 2025, chapter 89 (LD 1523); MaineCare rate determination notice of 12/23/2025. Planned start 1/1/2028, subject to funding |
| Maryland | Rate here | Transmittal PT 84-26: T1032 $16.62 per 15 minutes before the birth, T1032 U9 $19.62 after; 4 units a visit; 8 visits in all; T1033 $800. Effective 7/1/2023 |
| Massachusetts | Rate here, table only | Read in a browser on 2026-12-12, on mass.gov: 101 CMR 319.03, effective 12/8/2023: 99600 $100 (visit up to 60 minutes), 99600 TF $150 (61 to 90 minutes), 99199 $900 (labor and delivery support); visit payments no more than $800 per perinatal period without prior authorization. The cap is in dollars, so no calculator |
| Michigan | Rate here | MSA Bulletin MMP 24-40 (on content.govdelivery.com, where MDHHS posts its bulletins; the one host here that isn't a state domain), from 10/1/2024: S9445 HD $100 per visit, 12, 6 more with approval; T1033 HD $1,500. MMP 26-43: home births from 1/1/2027 |
| Minnesota | Rate here | Minnesota Statutes 256B.758 (2026): $100 per prenatal or postpartum visit, $1,400 for the birth, since 1/1/2024. MHCP Provider Manual, Doula Services, revised 8/11/2026: up to 18 sessions without prior authorization, the birth included; visits bill T1033, the birth T1033 U4 |
| Mississippi | Doesn't pay | Mississippi Today, 11/4/2026 |
| Missouri | Rate here | (The page leaves out T1032 52, reduced services, which ended 4/1/2026.) MO HealthNet doula bulletin, effective 10/1/2024: S9445 TH/TS $75, 6 in all; S9443 $50, 2; S9482 $25, 10; T1033 $800 for the first 24 hours; T1032 $5 per 15 minutes past 24 hours, up to 95 units. Bulletin effective 12/15/2025: a cesarean birth at the same rate |
| Montana | Rate here | July 2026 doula fee schedule and provider notice: licensed doulas from 7/1/2026; T1032 $17.01 per 15 minutes, 6 visits before and 2 after, each up to 90 minutes (6 units); T1033 $745.25 once in 12 months |
| Nebraska | Not yet | Neb. Rev. Stat. 68-9,113 (LB 958): coverage no later than 1/1/2029 |
| Nevada | Rate here | SPA NV-23-0016, effective 10/1/2023: codes 59409, 59514, 59612 and 59620 $900, S9445 $100, 10% more for a recipient outside urban Washoe and urban Clark counties; NV-25-0013 says the doula rates were set as of 10/1/2023. Provider Type 90 billing guide and Web Announcement 3007: 4 visits and the birth, up to 2 more |
| New Hampshire | Rate here | Read in a browser on 2026-12-12, on nhmmis.nh.gov: 2026 Fee Schedule, Covered Procedures Report with SA Requirements as of 10-01-2026, page 1032: T1032 $12.50, max 32 units, SA required; T1033 $500.00, max 1, SA required; both from 10/1/2025. SPA NH-25-0015: up to 8 visits |
| New Jersey | Rate here, table only | SPA NJ-22-0020, effective 7/1/2022, Attachment 4.19-B: $16.62 per 15-minute unit, first prenatal visit up to 6 units, others up to 4; delivery $500; $100 value-based incentive; up to $1,065 (8 visits) or $1,331 (12 visits). Codes from Newsletter 31-04, February 2021: 99600 HD U7 first prenatal visit, 99600 HD prenatal, 99199 HD postpartum, 22 added on visits 9 to 12, 59409 HD and 59514 HD the birth, 99199 HD U8 the incentive. The newsletter prints $235 for the birth; the State Plan is newer. The visit count differs by age, so no calculator |
| New Mexico | Rate here | HCA "Reproductive Health and Child Specific Benefits Rates, Effective 1/1/2026": T1032 U1 $25.00 per 15 minutes, 8 units a day and 36 a calendar year; T1033 U3 $1,500.00 labor and delivery; T1032 U2 counseling $25.00. The HCPCS fee schedule lists T1032 and T1033 at $0.00 |
| New York | Rate here | #3086's record, unchanged |
| North Carolina | Doesn't pay | S463, 2025-2026 session. Plans offering doula care as a value-added benefit was seen only in search summaries, so the page doesn't say it |
| North Dakota | Doesn't pay | HB 1464, failed in the Senate 4/4/2025 |
| Ohio | Rate here | ODM MISP services overview, 1/22/2026, and OAC 5160-8-43: T1032 $12.50 per 15 minutes, 48 units, more with prior authorization; T1033 $600 once in 10 months. Plans had to pay at least these rates through October 2026; that has lapsed, so the page doesn't say it |
| Oklahoma | Rate here, table only, dated 2023 | SPA OK-23-0014: 40% of the physician fee schedule for a visit or a cesarean-only birth, 65% for the other births. Read on 2026-12-13: OHCA's State Plan Amendment Rate Committee brief of 6/21/2023 prints the dollar amounts it proposed for 7/1/2023: 59899 $64.45 a visit (40% of 99215), 59409 $468.55, 59514 $325.45, 59612 $527.78, 59620 $546.50. OHCA's doula page lists the same codes with HD. The fee schedule of 10/01/2026 has no doula rows and prices 59899 manually, so whether the 2023 amounts still hold was not confirmed; the same shares of the 2026 physician rates come to about 12% less. A figure is read, never worked out, so the 2023 amounts are printed with their date |
| Oregon | Rate here | OHA birth doula fee-for-service billing guide, January 2025: T1033 HD $1,505 package (2 visits before, 2 after, the birth); T1033 22 $645 for the birth alone; T1033 $215 a visit; up to 4 more visits at $215 within 12 months. The current fee schedule sits behind a license agreement |
| Pennsylvania | Rate here | Read in a browser on 2026-12-12, on pa.gov: MA Bulletin 13-25-01 and others, issued 12/23/2024, effective 1/1/2025: T1032 U7 prenatal $100 and T1032 U8 postpartum $100, combined 12 visits per calendar year; T1032 U9 other services $175, 2 per calendar year; T1033 labor and delivery $1,000, one per pregnancy. Visits at least 30 minutes; MCOs cover the same services at a minimum |
| Rhode Island | Rate here | EOHHS Doula Services Manual, July 2023: S9445 $100, 3; 59400 (vaginal) or 59510 (cesarean) $900; S9446 $100, 3; visits at least 60 minutes; unused visits and the birth may be billed as postnatal visits. SPA RI-21-0013: $1,500 a pregnancy |
| South Carolina | Not settled | Trackers contradict each other; no primary source read |
| South Dakota | Rate here, table only | Read in a browser on 2026-12-12: the Power BI fee schedule linked from dss.sd.gov, Doula Services, effective 7/1/2026: T1032 $17.32 per 15 minutes, T1033 $616.01 per diem. Doula Services billing manual: $1,800 a pregnancy, more with prior authorization, 1 labor and delivery. The cap is in dollars, so no calculator |
| Tennessee | Doesn't pay | SB 44, 114th General Assembly: the TennCare part was amended away |
| Texas | Doesn't pay | HB 1201 (89th) died in a Senate committee; HB 538 (90th) filed 11/9/2026 |
| Utah | Rate here | Read in a browser on 2026-12-12: PRISM Coverage and Reimbursement Code Lookup, PAC Doula 180: T1032 $11.59, 32 units a year; T1033 $834.28, 1 a year; both effective 4/1/2026 |
| Vermont | Not yet | Act 50 (S.53) as amended by Act 120 (H.611): the later of 7/1/2027 and federal approval |
| Virginia | Rate here, calculator | Read in a browser on 2026-12-13: DMAS's CPT procedure fee files, parts 3 and 4, carry rows typed "Doula", effective 09/01/2021 with no end date: 99600, 59425 and 59430 at $14.99 a unit, 59409 and 59514 at $350.00, 99199 at $50.00. SPA VA-26-0006: 4 visits before and 6 after, 6 units for the first visit and 4 for the others, two incentive payments, rates set as of 1/1/2022. The 2026-12-12 pass looked up T1032 and T1033 in the HCPCS file, codes Virginia doulas do not bill |
| Washington | Rate here | HCA birth doula fee schedule effective 1/1/2025 and billing guide of 7/1/2026: 59899 U1 $750 intake; T1033 $750; T1032 $25 per 15 minutes, up to 80 units, 6 kept for after the birth |
| West Virginia | Doesn't pay | SB 470, 2026, introduced |
| Wisconsin | Doesn't pay | Civic Media, 4/10/2026, quoting DHS |
| Wyoming | Doesn't pay | LSO review of maternal health care access, 2025 |

## The legislators' lookup pages

Each "Doesn't pay" page links the legislature's own find-your-legislator page, each loaded on the check date and confirmed to be a lookup: Florida, Georgia, Indiana, Iowa, Kentucky, North Carolina, North Dakota, Tennessee, Texas, Wisconsin and Wyoming. Mississippi's and West Virginia's weren't checked, so those pages give the note without a link.

## What to do next

- Recheck DC in January 2027 for the CY2027 transmittal.
- A browser pass on 2026-12-12 settled Alabama, California, Massachusetts and Pennsylvania; Hawaii's legislature had only advocacy testimony, and Alaska and Idaho had nothing on the state's own sites. A fourth pass on 2026-12-13 read California's, Kansas's, Louisiana's, Oklahoma's and Virginia's rates; Delaware publishes no doula rate in any posted fee schedule, so ask DMMA. Still to read in a browser: the "not settled" states. A third pass on 2026-12-12 read Minnesota's manual and Nevada's, New Hampshire's, New Jersey's, New Mexico's, South Dakota's and Utah's rates. A second pass on 2026-12-12 found no primary source for Alabama (medicaid.alabama.gov failed its certificate check), Alaska and Hawaii (the legislatures' sites refused automated reading) or Idaho; South Carolina's doula bills S.42 and H.3108 stalled in committee in 2025, and no SCDHHS statement was found, so it stays unsettled.
