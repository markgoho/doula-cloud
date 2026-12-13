# What Medicaid pays a doula, state by state: the research

**Checked 2026-12-12, for [#3326](https://github.com/markgoho/doula-cloud/issues/3326).** New York's figures are [#3086](https://github.com/markgoho/doula-cloud/issues/3086)'s, checked 2026-12-10, and unchanged.

## How a figure got onto a page

Three research agents swept the 50 states and DC from public sources; their raw notes are in [`medicaid-doula-fees/`](medicaid-doula-fees/) (`group-A.json`, `group-B.json`, `group-C.json`). Their notes are leads, not facts. A rate is printed only where it was then read, on the check date, in one of three places:

- the state Medicaid agency's own site (a fee schedule, a provider bulletin, a billing guide or manual);
- the state's statute;
- the state's approved State Plan Amendment on medicaid.gov.

A state where none of the three could be read is downgraded: to "the rate isn't printed here" when its coverage is plain from a primary source, and to "not settled" when even that isn't. A tracker, a news story, a health plan's repost of a state notice, or the agents' notes never put a figure on a page. A news story or a legislature's record can, on its own, say that a state doesn't pay.

Some state sites refuse automated readers (a bot check, a sign-in, a broken certificate, or an interactive report). This pass did not work around those; each such state is marked below, and a reader in a browser could likely settle it.

## The states

| State | Group | What was read, and where |
|---|---|---|
| Alabama | Doesn't pay | Read in a browser on 2026-12-12: Alabama Medicaid's Transforming Maternal Health page says its next steps include "developing a State Plan Amendment to cover doula services" |
| Alaska | Not settled | No primary source found |
| Arizona | Rate here | AHCCCS FY27 doula fee schedule (xlsx), effective 10/1/2026: T1032 $16.28 per 15 minutes; T1033 $781.32 per diem. Doula FAQs: up to 2 hours of T1032 at a time, more with prior authorization; T1033 once a day and once every 9 months. Benefit since 10/1/2024 |
| Arkansas | Rate here, table only | DHS Supportive Maternal Care fee schedule, run 08/27/2026: 59409 HD $468.55, 59514 HD $325.45, 59612 HD $527.78, 59620 HD $546.50. 59899 HD $64.45 is on the schedule with no unit or limit, so it is left out. SPA AR-26-0004: services on or after 3/1/2026 |
| California | Rate not shown | Read in a browser on 2026-12-12: DHCS's doula reimbursement FAQ says Medi-Cal covers doula services in managed care and fee-for-service, and that doulas bill the same codes as physicians, with modifier XP, at the same rate. Rates are per code in the Medi-Cal rates lookup |
| Colorado | Rate here | HCPF fee schedule, visible sheet "Fee Schedule 07-1-2026": T1032 $24.50 per 15 minutes, T1033 $882.00. Billing manual: 12 units before, 12 after, 1 birth; doula care is outside the managed care plans. (A hidden sheet holds the superseded 2025 rates, $25.40 and $914.40.) |
| Connecticut | Rate here | Provider Bulletin 2025-14 (ctdssmap.com), effective 1/1/2025: T1033 $100 per perinatal visit, 4 before or after the birth, more with medical justification; T1033 HD $800 for the birth |
| Delaware | Rate not printed | Delaware Register 27 DE Reg. 428: coverage from 1/1/2024. The DMAP fee schedule couldn't be read |
| DC | Rate here, table only | DHCF Transmittal 25-36 and the doula provider manual, CY2026 (1/1 to 12/31/2026): 99600 HD $107.89 per visit, 12 in all; birth $762.98 (59400, 59514 or 59612 with HD; the manual also prints 58612); 99199 HD $13.48 per 15 minutes after the birth, up to 24 units a visit; 99199 HD U8 $100 incentive. The birth codes are alternatives, so no calculator. **The rates expire 12/31/2026**; the 2027 transmittal wasn't posted on the check date |
| Florida | Doesn't pay | AHCA SMMC contract, Attachment I, July 2026: doula care is an expanded benefit a plan may offer |
| Georgia | Doesn't pay | State Auditor's fiscal note on LC 46 1042, January 2026 |
| Hawaii | Not settled | No primary source found |
| Idaho | Not settled | No primary source found |
| Illinois | Rate here | HFS doula fee schedule effective 05/01/2026, updated 10/15/2026, and notice of 5/5/2026: S9445 $15 per 15 minutes (8 a day); S9445 HQ group $5; 59409/59514/59612/59620 $720; S9444 $15 (16 a day); S9444 HQ $5 (8 a day); 59430 $50, 2 at most; 99381 $50, 1; T1032 $15 for loss support (8 a day). No pregnancy limit on the 15-minute services |
| Indiana | Doesn't pay | IHCP Professional Fee Schedule (in.gov), last updated June 9, 2026: T1032 "SV DOULA BRTH WRK PER 15 MIN" and T1033 "SV DOULA BRTH WRK PER DIEM", both NOCOV, "Non Covered Services", maximum fee 0. HB 1049 (2026) would add coverage; its status couldn't be read on iga.in.gov |
| Iowa | Doesn't pay | SF 132, 91st General Assembly |
| Kansas | Rate not printed | KMAP General Bulletin 24099, as a KanCare plan reposted it: coverage from 7/1/2024. KMAP's own copy sits behind a sign-in |
| Kentucky | Doesn't pay | HB 471, 2026; Humana Healthy Horizons' 2026 extras |
| Louisiana | Rate not printed | SPA LA-25-0024 and the LDH Professional Services manual, section 5.1: fee-for-service from 1/20/2026, plans from 1/1/2026, 5 visits before and 3 after, up to 90 minutes each, and the birth. lamedicaid.com failed its certificate check |
| Maine | Not yet | Resolves 2025, chapter 89 (LD 1523); MaineCare rate determination notice of 12/23/2025. Planned start 1/1/2028, subject to funding |
| Maryland | Rate here | Transmittal PT 84-26: T1032 $16.62 per 15 minutes before the birth, T1032 U9 $19.62 after; 4 units a visit; 8 visits in all; T1033 $800. Effective 7/1/2023 |
| Massachusetts | Rate here, table only | Read in a browser on 2026-12-12, on mass.gov: 101 CMR 319.03, effective 12/8/2023: 99600 $100 (visit up to 60 minutes), 99600 TF $150 (61 to 90 minutes), 99199 $900 (labor and delivery support); visit payments no more than $800 per perinatal period without prior authorization. The cap is in dollars, so no calculator |
| Michigan | Rate here | MSA Bulletin MMP 24-40 (on content.govdelivery.com, where MDHHS posts its bulletins; the one host here that isn't a state domain), from 10/1/2024: S9445 HD $100 per visit, 12, 6 more with approval; T1033 HD $1,500. MMP 26-43: home births from 1/1/2027 |
| Minnesota | Rate here | Minnesota Statutes 256B.758 (2026): $100 per prenatal or postpartum visit, $1,400 for the birth, since 1/1/2024. Codes and the visit limit are in the provider manual, which couldn't be read; they are left off the page, and so is the calculator, which would total any number of visits |
| Mississippi | Doesn't pay | Mississippi Today, 11/4/2026 |
| Missouri | Rate here | (The page leaves out T1032 52, reduced services, which ended 4/1/2026.) MO HealthNet doula bulletin, effective 10/1/2024: S9445 TH/TS $75, 6 in all; S9443 $50, 2; S9482 $25, 10; T1033 $800 for the first 24 hours; T1032 $5 per 15 minutes past 24 hours, up to 95 units. Bulletin effective 12/15/2025: a cesarean birth at the same rate |
| Montana | Rate here | July 2026 doula fee schedule and provider notice: licensed doulas from 7/1/2026; T1032 $17.01 per 15 minutes, 6 visits before and 2 after, each up to 90 minutes (6 units); T1033 $745.25 once in 12 months |
| Nebraska | Not yet | Neb. Rev. Stat. 68-9,113 (LB 958): coverage no later than 1/1/2029 |
| Nevada | Rate not printed | Provider Type 90 billing guide and Web Announcement 3007: 4 visits and the birth, up to 2 more, rural rates 10% higher. The guide prints no rates; the SPA couldn't be read |
| New Hampshire | Rate not printed | SPA NH-25-0015, effective 10/1/2025: up to 8 visits. The fee schedule couldn't be read |
| New Jersey | Rate not printed | Newsletter 31-04 (2021) prints the 2021 rates. A research agent quoted SPA NJ-22-0020 (effective 7/1/2022: $16.62 per 15 minutes, $500 delivery, $100 incentive), which this pass couldn't open itself; the SPA says the current rates are on njmmis.com |
| New Mexico | Rate not printed | SPA NM-24-0004, from 10/1/2024. The HCA fee schedule couldn't be read |
| New York | Rate here | #3086's record, unchanged |
| North Carolina | Doesn't pay | S463, 2025-2026 session. Plans offering doula care as a value-added benefit was seen only in search summaries, so the page doesn't say it |
| North Dakota | Doesn't pay | HB 1464, failed in the Senate 4/4/2025 |
| Ohio | Rate here | ODM MISP services overview, 1/22/2026, and OAC 5160-8-43: T1032 $12.50 per 15 minutes, 48 units, more with prior authorization; T1033 $600 once in 10 months. Plans had to pay at least these rates through October 2026; that has lapsed, so the page doesn't say it |
| Oklahoma | Rate not printed | SPA OK-23-0014: a percentage of the physician fee schedule, so there is no doula dollar rate |
| Oregon | Rate here | OHA birth doula fee-for-service billing guide, January 2025: T1033 HD $1,505 package (2 visits before, 2 after, the birth); T1033 22 $645 for the birth alone; T1033 $215 a visit; up to 4 more visits at $215 within 12 months. The current fee schedule sits behind a license agreement |
| Pennsylvania | Rate here | Read in a browser on 2026-12-12, on pa.gov: MA Bulletin 13-25-01 and others, issued 12/23/2024, effective 1/1/2025: T1032 U7 prenatal $100 and T1032 U8 postpartum $100, combined 12 visits per calendar year; T1032 U9 other services $175, 2 per calendar year; T1033 labor and delivery $1,000, one per pregnancy. Visits at least 30 minutes; MCOs cover the same services at a minimum |
| Rhode Island | Rate here | EOHHS Doula Services Manual, July 2023: S9445 $100, 3; 59510 $900; S9446 $100, 3; visits at least 60 minutes; unused visits and the birth may be billed as postnatal visits. SPA RI-21-0013: $1,500 a pregnancy |
| South Carolina | Not settled | Trackers contradict each other; no primary source read |
| South Dakota | Rate not printed | SPA SD-24-0017: $1,800 in 18 months, with a referral. Rates are in a Power BI report |
| Tennessee | Doesn't pay | SB 44, 114th General Assembly: the TennCare part was amended away |
| Texas | Doesn't pay | HB 1201 (89th) died in a Senate committee; HB 538 (90th) filed 11/9/2026 |
| Utah | Rate not printed | S.B. 284 (2025); coverage from 4/1/2026. Rates only in an interactive lookup |
| Vermont | Not yet | Act 50 (S.53) as amended by Act 120 (H.611): the later of 7/1/2027 and federal approval |
| Virginia | Rate not printed | SPA VA-26-0006; the DMAS HCPCS fee file lists the doula codes as priced case by case |
| Washington | Rate here | HCA birth doula fee schedule effective 1/1/2025 and billing guide of 7/1/2026: 59899 U1 $750 intake; T1033 $750; T1032 $25 per 15 minutes, up to 80 units, 6 kept for after the birth |
| West Virginia | Doesn't pay | SB 470, 2026, introduced |
| Wisconsin | Doesn't pay | Civic Media, 4/10/2026, quoting DHS |
| Wyoming | Doesn't pay | LSO review of maternal health care access, 2025 |

## The legislators' lookup pages

Each "Doesn't pay" page links the legislature's own find-your-legislator page, each loaded on the check date and confirmed to be a lookup: Florida, Georgia, Indiana, Iowa, Kentucky, North Carolina, North Dakota, Tennessee, Texas, Wisconsin and Wyoming. Mississippi's and West Virginia's weren't checked, so those pages give the note without a link.

## What to do next

- Recheck DC in January 2027 for the CY2027 transmittal.
- A browser pass on 2026-12-12 settled Alabama, California, Massachusetts and Pennsylvania; Hawaii's legislature had only advocacy testimony, and Alaska and Idaho had nothing on the state's own sites. Still to read in a browser: the sources marked unreadable (California, Delaware, Kansas, Louisiana, Massachusetts, Minnesota's manual, Nevada's SPA, New Hampshire, New Jersey, New Mexico, Pennsylvania, South Dakota, Utah), and the "not settled" states. A second pass on 2026-12-12 found no primary source for Alabama (medicaid.alabama.gov failed its certificate check), Alaska and Hawaii (the legislatures' sites refused automated reading) or Idaho; South Carolina's doula bills S.42 and H.3108 stalled in committee in 2025, and no SCDHHS statement was found, so it stays unsettled.
