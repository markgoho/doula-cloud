# Clearinghouse payer coverage: Claim.MD and Stedi, payer by payer, in the 30 paying jurisdictions

**Checked 2026-12-13**, for [#335](https://github.com/markgoho/doula-cloud/issues/335) and [#809](https://github.com/markgoho/doula-cloud/issues/809). Extends [`claims-clearinghouses.md`](claims-clearinghouses.md), which covered New York in depth; the 30 jurisdictions are those [`medicaid-doula-fees.md`](medicaid-doula-fees.md) records as paying a doula rate (including Delaware, where the rate printed is the plans'). Every source was read on 2026-12-13. Non-Medicaid routes (commercial mandates, plans' extra benefits, HSA/FSA, superbills) are a separate document.

Same conventions as the earlier doc: **Confirmed** means a primary source says it and is cited; **Inference** is marked as such.

## The short version

- **Both vendors carry every one of the 30 fee-for-service Medicaid programs for professional claims (837P).** This is new for Stedi: the earlier doc had checked only New York. Stedi publishes its whole payer list, with per-transaction enrollment flags, at a public endpoint that needs no account (`https://payers.us.stedi.com/2024-04-01/public/payers`, 3,656 payers).
- **Managed Care plans:** there are 167 mainstream plan rows in the 26 jurisdictions that use Managed Care. Claim.MD has a payer row taking 837P for 162 of them, Stedi for 163. **147 at each vendor are named matches**; the rest go through a parent's umbrella ID that doesn't name the plan (mostly UnitedHealthcare's `87726`), which is inference. Four plans were found in neither list, and one (CalViva) only at Stedi. Many plans route through a parent's single payer ID (Centene's `68069` names its subsidiaries in both lists).
- **Enrollment before claims.** Stedi publishes the flag and Claim.MD doesn't publicly. Stedi marks 837P "enrollment required" for 17 of the 30 fee-for-service programs, for 6 of the Managed Care rows and for all four TRICARE rows. TRICARE's are "one-click": Stedi completes them with nothing from the provider, in weeks. every payer needs enrollment for remittances (ERA). Claim.MD has the same flag, but only in its payer list API, which needs an account key.
- **Account model, the decisive difference (inference).** Stedi lets DoulaCloud hold one account for all Practices: "Unlimited user seats and providers", enrollments created by API, Stedi signing enrollment forms where a payer allows it. No doula signs up for anything. Stedi's per-Practice alternative ("integrated accounts") requires each Practice to create its own Stedi account and accept its BAA. Claim.MD also has a single-vendor-account model, but each extra Tax ID costs $6 to $30 a month on the Unlimited plan, and it has no API to create accounts.
- **Price at an illustrative 500 Practices × 5 claims a month (list prices, inference):** Stedi, one DoulaCloud account: about **$1,250 to $1,363 a month** for claims, ERAs and eligibility together. Claim.MD, one vendor account: **$3,174 to $15,240 a month** plus an unpublished ERA charge. Claim.MD, one account per Practice on Basic: **$17,250 a month**.
- **Recommendation (inference): one vendor, Stedi, on a single DoulaCloud-held account.** Coverage does not need a second vendor. A second one is a resilience argument, not a coverage one. The strongest argument against is that a leaving Practice's payer enrollments and ERA routing sit in DoulaCloud's account, not the Practice's.

## 1. How this was done

**Plan lists.** The list of Managed Care plans comes from CMS's Managed Care enrollment file for 2024 (`https://download.medicaid.gov/data/managed-care-enrollment-by-program-and-plan2024-table4.csv`, rows with Year 2024), the latest year it carries. Each state's mainstream comprehensive program is kept. Programs only for people on both Medicare and Medicaid, long-term care, senior and special-needs programs are dropped (New York's HARP and Medicaid Advantage Plus, Ohio's MyCare, Minnesota's MSHO, MSC+ and SNBC, Massachusetts's Senior Care Options, New Jersey's FIDE SNP, Pennsylvania's Community HealthChoices, Virginia's CCC Plus, DC's Dual Choice and its children's SSI program). A plan listed once per county (California, Massachusetts's ACOs, Oregon's PacificSource regions) is collapsed to the carrier that receives its claims. **This departs from the brief, which asked for each state agency's own plan list. The agency pages were not read in this pass** (KanCare's home page names no plans to an automated reader, and Nevada's DHCFP refused the connection). Contracts that changed after 2024 are therefore not reflected. The file is already known to be stale in two places: Healthy Blue Kansas and CareSource Nevada Medicaid, which both vendors list as Medicaid plans and which are added for that reason. That is the first thing to redo before building on a given state (see "What to do next"). A second pass on 2026-12-13 ([#3384](https://github.com/markgoho/doula-cloud/issues/3384)) read 24 of the 26 Managed Care jurisdictions' own agency lists, and Florida's; see "State agency plan lists" at the end of §3. The counts in "The short version" are still those of the 2024 file.

Added on 2026-12-13, and kept out of the counts above:

- Florida's plans, from the same file. Florida's fee-for-service program doesn't pay doulas, but its plans offer doula care as an expanded benefit.
- The Blue plan in each of the five states with a commercial doula mandate.

Four jurisdictions have no comprehensive Managed Care rows in the file: Colorado (whose doula benefit sits outside its plans, per `medicaid-doula-fees.md`), Connecticut, Montana and South Dakota. Their table is the fee-for-service row alone. Arkansas's four PASSE plans are in the file but serve members with behavioral-health or developmental-disability needs. **Inference:** most Arkansas doula claims go to fee-for-service.

**Vendor lists.**

- Claim.MD: `https://www.claim.md/payer_list.json` (4,184 payers). Its `services` field says whether a payer takes CMS-1500 (837P), ERA and eligibility. It has no enrollment flag.
- Stedi: the public payer endpoint above, the same data its Payer Network page and "Download as CSV" button use. Read from the page's own script (`https://www.stedi.com/healthcare/network`), which calls `GET /public/payers` with no authentication. Each payer carries `transactionSupport.professionalClaimSubmission`, `claimPayment` (ERA) and `eligibilityCheck`, each `SUPPORTED`, `ENROLLMENT_REQUIRED` or `NOT_SUPPORTED`.

**Matching was by name, then read by hand.** Each plan was searched in both lists by name and alternate names, and a row was chosen. Where a plan has no row of its own but a parent's umbrella ID lists it among its names (Centene's `68069` names Sunflower, Delaware First Health, SilverSummit and the rest, in both lists), the umbrella ID is given and the note says so. Where no list names the plan and the parent's umbrella ID is used anyway (most UnitedHealthcare Community Plans at Stedi), the note says **inference**. Whether a given umbrella row carries the Medicaid product, not only the parent's commercial business, is stated by neither vendor. That is an open question for each one.

## 2. What Claim.MD's and Stedi's enrollment flags say

**Stedi (confirmed, public).** "For 835 ERAs, always yes. For other transactions, it depends on the payer," and each transaction is "Supported, enrollment not required", "Supported, enrollment required" or "Not supported" (https://www.stedi.com/docs/healthcare/transaction-enrollment). In the list read today, 2,499 of 3,656 payers mark ERA as enrollment-required and the rest don't support it, so the ERA column is "enroll" everywhere Stedi carries ERA.

**Fee-for-service programs where Stedi requires enrollment before the first 837P** (17): California, Colorado, DC, Louisiana, Maryland, Massachusetts, Michigan, Minnesota, Nevada, New Hampshire, New Jersey, New York, Oregon, Rhode Island, South Dakota, Utah, Washington. Office Ally's list, read for the earlier doc, names 17 too, and 16 are the same: Office Ally adds Illinois and lacks Rhode Island. **Inference:** two independent lists agreeing says the requirement is the state's, not the vendor's, so it applies under any clearinghouse.

**Claim.MD (confirmed, behind an account key).** Its payer list API (`POST /services/payerlist/`) returns `1500_claims`, `era` and `eligibility` with the values "Yes = Supported, Enrollment = Supported, but must enrollment is required, No = Not Supported". It also returns `avg_era_enroll_days`, "the average number of days it typically takes for Electronic Remittance Advice (ERA) enrollment to complete" (https://api.claim.md/, the payerlist schema; https://docs.claim.md/docs/what-does-avg-era-enroll-days-mean-in-the-api-payer-list). The public JSON omits these. So **the Claim.MD enrollment column in the matrix reads "not published"**, and a free test account would fill it in.

Claim.MD's list also marks some payers "Prime": "When 'Prime' is appended next to the payer, this means that there is a discounted cost. Ask your salesperson for details" (https://docs.claim.md/docs/where-can-i-find-the-payer-list).

## 3. The coverage matrix

How to read a cell. Claim.MD: `ID` then 837P (or **no 837P**), then ERA and elig where the list says the payer supports them. Stedi: `ID` then 837P, or 837P **enroll** where enrollment is required first, or **no 837P**; then ERA (enroll) and elig, with "(enroll)" where enrollment is required. "Not found" means no row matched by name.

### Arizona

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service (AHCCCS) | `AZMCD` 837P, ERA, elig | `AZ` 837P, ERA (enroll), elig |  |
| Arizona Complete Health - Complete Care Plan | `68069` 837P, ERA, elig | `68069` 837P, ERA (enroll), elig | Centene subsidiary: both lists carry it under the Centene umbrella ID 68069 (named in its alternate names) |
| Banner University Family Care | `09830` 837P, ERA | `66901` 837P, ERA (enroll), elig | Claim.MD row "University Family Care"; Stedi row is the ALTCS (long-term care) entry, the closest found |
| Care 1st | `68069` 837P, ERA, elig | `68069` 837P, ERA (enroll), elig | Centene subsidiary: both lists carry it under the Centene umbrella ID 68069 (named in its alternate names); Stedi also has 10981 Care1st Health Plan Arizona with no 837P. **Not on AHCCCS's list, 2026-12-13** |
| Health Choice Arizona | `62179` 837P, ERA | `62179` 837P, ERA (enroll), elig |  |
| Mercy Care | `86052` 837P, ERA, elig | `86052` 837P, ERA (enroll), elig |  |
| Molina Complete Care of Arizona | `MCC01` 837P, ERA, elig | `A4353` 837P, ERA (enroll), elig |  |
| UnitedHealthcare Community Plan | `03432` 837P, ERA, elig | `87726` 837P, ERA (enroll), elig | Stedi: no state-specific row found; the UnitedHealthcare umbrella ID 87726 is the likely route (inference) |

### Arkansas

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service | `12023` 837P, ERA, elig | `ARMCD` 837P, ERA (enroll), elig |  |
| Arkansas Total Care (PASSE) | `68069` 837P, ERA, elig | `68069` 837P, ERA (enroll), elig | Centene subsidiary: both lists carry it under the Centene umbrella ID 68069 (named in its alternate names) |
| CareSource (PASSE) | `ARCS1` 837P, ERA, elig | `ARCS1` 837P, ERA (enroll), elig |  |
| Empower Healthcare Solutions (PASSE) | `12956` 837P, ERA, elig | `12956` 837P, ERA (enroll), elig |  |
| Summit Community Care (PASSE) | `PASSE` 837P, ERA, elig | `PASSE` 837P, ERA (enroll), elig |  |

### California

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service (Medi-Cal) | `57016` 837P, ERA, elig | `100065` 837P **enroll**, ERA (enroll), elig |  |
| Alameda Alliance for Health | `95327` 837P, ERA | `95327` 837P **enroll**, ERA (enroll), elig |  |
| Anthem Blue Cross Partnership Plan | `47198` 837P, ERA, elig | `040` 837P, ERA (enroll), elig | commercial Anthem California rows; whether they carry Medi-Cal is not stated |
| Blue Shield of California Promise | `57115` 837P, ERA | `C1SCA` 837P, ERA (enroll), elig |  |
| CalOptima | `CALOP` 837P, ERA, elig | `CALOP` 837P, ERA (enroll), elig |  |
| CalViva Health | not found | `68069` 837P, ERA (enroll), elig | Stedi lists CalViva under Centene 68069; no Claim.MD row found by name |
| CenCal Health | `95386` 837P, ERA, elig | `95386` 837P, ERA (enroll), elig |  |
| Central California Alliance for Health | `SX169` 837P, ERA, elig | `10884` 837P, ERA (enroll), elig |  |
| Community Health Group | `66170` 837P, ERA | `66170` 837P, ERA (enroll), elig |  |
| Community Health Plan of Imperial Valley | not found | not found | no row found in either list by name |
| Contra Costa Health Plan | `CCHSP` 837P, ERA | `CCHS` 837P, ERA (enroll), elig |  |
| Gold Coast Health Plan | `77160` 837P, ERA | `77160` 837P, ERA (enroll), no elig |  |
| Health Net Community Solutions | `95567` 837P, ERA, elig | `95567` 837P, ERA (enroll), elig |  |
| Health Plan of San Joaquin / Mountain Valley Health Plan | `68035` 837P, ERA, elig | `68035` 837P **enroll**, ERA (enroll), elig |  |
| Health Plan of San Mateo | `HPSM1` 837P, ERA, elig | `HPSM1` 837P, ERA (enroll), elig |  |
| Inland Empire Health Plan | `IEHP1` 837P, ERA, elig | `IEHP1` 837P, ERA (enroll), elig |  |
| Kaiser Permanente (Medi-Cal) | `94134` 837P, elig | `94134` 837P, no ERA, elig | Kaiser Southern California rows, commercial-named; neither lists ERA for them |
| Kern Family Health Care | `77039` 837P, ERA | `77039` 837P, ERA (enroll), elig |  |
| L.A. Care Health Plan | `LACAR` 837P, ERA, elig | `LACAR` 837P, ERA (enroll), elig |  |
| Molina Healthcare of California | `38333` 837P, ERA, elig | `38333` 837P, ERA (enroll), elig |  |
| Partnership HealthPlan of California | `PHPCA` 837P, ERA | `10164` 837P **enroll**, ERA (enroll), elig |  |
| San Francisco Health Plan | `SFHP1` 837P, ERA | `SFHP1` 837P, ERA (enroll), elig |  |
| Santa Clara Family Health Plan | `24077` 837P, ERA | `10876` 837P, ERA (enroll), elig |  |

### Colorado

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service (Health First Colorado) | `SKCO0` 837P, ERA, elig | `COTXIX` 837P **enroll**, ERA (enroll), elig |  |

### Connecticut

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service (HUSKY) | `SKCT0` 837P, ERA, elig | `CTMCD` 837P, ERA (enroll), elig |  |

### Delaware

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service | `DEMCD` 837P, ERA, elig | `SKDE0` 837P, ERA (enroll), elig |  |
| AmeriHealth Caritas Delaware | `77799` 837P, ERA, elig | `77799` 837P, ERA (enroll), elig |  |
| Delaware First Health | `68069` 837P, ERA, elig | `68069` 837P, ERA (enroll), elig | Centene subsidiary: both lists carry it under the Centene umbrella ID 68069 (named in its alternate names) |
| Highmark Health Options | `47181` 837P, ERA, elig | `47181` 837P, ERA (enroll), elig |  |

### District of Columbia

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service | `DCMCD` 837P, ERA, elig | `DCMEDICAID` 837P **enroll**, ERA (enroll), elig |  |
| AmeriHealth Caritas District of Columbia | `77002` 837P, ERA, elig | `77002` 837P, ERA (enroll), elig |  |
| Amerigroup District of Columbia (Wellpoint) | `26375` 837P, ERA, elig | `26378` 837P, ERA (enroll), elig | Claim.MD: umbrella Amerigroup row that does not name DC (inference). **No longer a DC plan, 2026-12-13** |
| MedStar Family Choice DC | `RP062` 837P, ERA, elig | `RP062` 837P, ERA (enroll), elig |  |

### Illinois

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service | `IL621` 837P, ERA, elig | `IL621` 837P, ERA (enroll), elig |  |
| Aetna Better Health of Illinois | `68024` 837P, ERA, elig | `68024` 837P, ERA (enroll), elig |  |
| Blue Cross Community Health Plans | `MCDIL` 837P, ERA, elig | `66012` 837P, ERA (enroll), elig | Claim.MD row name says "DOS Prior to 12/31/25"; its current ID was not found |
| CountyCare Health Plan | `06541` 837P, ERA, elig | `06541` 837P, ERA (enroll), elig |  |
| Meridian Health | `13189` 837P, ERA, elig | `13189` 837P, ERA (enroll), elig |  |
| Molina Healthcare of Illinois | `20934` 837P, ERA, elig | `20934` 837P, ERA (enroll), elig |  |
| YouthCare (Meridian) | `13189` 837P, ERA, elig | `13189` 837P, ERA (enroll), elig | YouthCare is billed through Meridian (inference from Stedi naming) |
| Humana (statewide from 2027-01-01, not in the CMS 2024 file) | `61101` 837P, ERA, elig | `61101` 837P, ERA (enroll), elig | neither list names a Humana Illinois Medicaid plan; umbrella Humana row in both (inference) |

### Kansas

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service (KMAP) | `KSMCD` 837P, ERA, elig | `00005` 837P, ERA (enroll), elig |  |
| Aetna Better Health of Kansas | `128KS` **no 837P**, elig | `128KS` **no 837P**, ERA (enroll), elig | neither list carries 837P for it. **No longer a KanCare plan, 2026-12-13** |
| Sunflower State Health Plan | `68069` 837P, ERA, elig | `68069` 837P, ERA (enroll), elig | Centene subsidiary: both lists carry it under the Centene umbrella ID 68069 (named in its alternate names) |
| UnitedHealthcare Community Plan of Kansas | `96385` 837P, ERA, elig | `96385` 837P, ERA (enroll), elig |  |
| Healthy Blue Kansas (not in the CMS 2024 file) | `00047` 837P, ERA | `00047` 837P, ERA (enroll), elig | both lists carry it as Medicaid |

### Louisiana

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service | `LAMCD` 837P, ERA, elig | `100193` 837P **enroll**, ERA (enroll), elig |  |
| Aetna Better Health of Louisiana | `128LA` 837P, ERA, elig | `128LA` 837P, ERA (enroll), elig |  |
| AmeriHealth Caritas Louisiana | `27357` 837P, ERA, elig | `LCARE` 837P, ERA (enroll), elig |  |
| Healthy Blue Louisiana | `00661` 837P, ERA, elig | `661` 837P, ERA (enroll), elig | **Ends 2026-12-31** (LDH) |
| Humana Healthy Horizons in Louisiana | `61101` 837P, ERA, elig | `61101` 837P, ERA (enroll), elig | Stedi names it under Humana 61101; Claim.MD by inference |
| Louisiana Healthcare Connections | `68069` 837P, ERA, elig | `68069` 837P, ERA (enroll), elig | Centene subsidiary: both lists carry it under the Centene umbrella ID 68069 (named in its alternate names) |
| UnitedHealthcare Community Plan | `87726` 837P, ERA, elig | `87726` 837P, ERA (enroll), elig | no state-specific row found; the UnitedHealthcare umbrella ID 87726 is the likely route (inference). **Not among LDH's four plans for 2027** |

### Maryland

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service | `MDMCD` 837P, ERA, elig | `100198` 837P **enroll**, ERA (enroll), elig |  |
| Aetna Better Health of Maryland | `128MD` 837P, ERA, elig | `128MD` 837P, ERA (enroll), elig |  |
| CareFirst Community Health Plan Maryland | `45281` 837P, ERA, elig | `45281` 837P, ERA (enroll), elig |  |
| Jai Medical Systems | `JAI01` 837P, ERA | `JAI01` 837P, ERA (enroll), elig |  |
| Kaiser Permanente (Mid-Atlantic) | `52095` 837P, elig | `KSRA` 837P, no ERA, elig | commercial rows; neither lists ERA |
| Maryland Physicians Care | `76498` 837P, ERA, elig | `76498` 837P, ERA (enroll), elig |  |
| MedStar Family Choice | `RP063` 837P, ERA, elig | `RP063` 837P, ERA (enroll), elig |  |
| Priority Partners (Johns Hopkins) | `52189` 837P, ERA, elig | `52189` 837P, ERA (enroll), elig |  |
| UnitedHealthcare Community Plan | `87726` 837P, ERA, elig | `87726` 837P, ERA (enroll), elig | no state-specific row found; the UnitedHealthcare umbrella ID 87726 is the likely route (inference); Claim.MD 04567 is ERA-only |
| Wellpoint Maryland | `27517` 837P, ERA | `26375` 837P, ERA (enroll), elig |  |

### Massachusetts

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service (MassHealth) | `MAMCD` 837P, ERA, elig | `DMA7384` 837P **enroll**, ERA (enroll), elig (enroll) |  |
| Tufts Health Together (Tufts Health Public Plans) | `04332` 837P, ERA | `TUFTS` 837P **enroll**, ERA (enroll), elig |  |
| WellSense (BMC HealthNet) and its ACOs | `13337` 837P, ERA, elig | `13337` 837P, ERA (enroll), elig |  |
| Fallon Health (Berkshire Fallon, Fallon 365) | `22254` 837P, ERA, elig | `FALLN` 837P, ERA (enroll), elig |  |
| Mass General Brigham Health Plan | `04293` 837P, ERA, elig | `04293` 837P, ERA (enroll), elig |  |
| Health New England (BeHealthy Partnership) | `04286` 837P, ERA, elig | `10627` 837P, ERA (enroll), elig |  |

### Michigan

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service | `MIMCD` 837P, ERA, elig | `D00111` 837P **enroll**, ERA (enroll), elig (enroll) |  |
| Aetna Better Health of Michigan | `128MI` 837P, ERA, elig | `128MI` 837P, ERA (enroll), elig |  |
| Blue Cross Complete of Michigan | `32002` 837P, ERA, elig | `32002` 837P, ERA (enroll), elig |  |
| HAP CareSource | `MIHAP` 837P, ERA, elig | `MIMCDCS1` 837P, ERA (enroll), elig | Stedi row is "CareSource of Michigan Medicaid", read 2026-12-24. HAP CareSource's [provider manual](https://www.caresource.com/documents/mi-multi-p-2462851-mmp-and-medicaid-hap-caresource-provider-manual.pdf) gives `MIMCDCS1` for Medicaid and `MIMCRCS1` for MI Health Link, the duals plan |
| HAP Empowered | `38224` 837P, ERA | `38224` 837P, ERA (enroll), elig | Health Alliance Plan of Michigan rows; whether they carry the Medicaid plan is not stated. **Not on MDHHS's county listing (2025-01-10)** |
| McLaren Health Plan | `3833C` 837P, ERA | `3833C` 837P, ERA (enroll), elig |  |
| Meridian Health Plan of Michigan | `MHPMI` 837P, ERA | `MHPMI` 837P, ERA (enroll), elig |  |
| Molina Healthcare of Michigan | `38334` 837P, ERA, elig | `MLNMI` 837P, ERA (enroll), elig |  |
| Priority Health Choice | `38217` 837P, ERA, elig | `38217` 837P, ERA (enroll), elig |  |
| UnitedHealthcare Community Plan | `95467` 837P, ERA | `95467` 837P, ERA (enroll), elig |  |
| Upper Peninsula Health Plan | `38337` 837P, ERA | `38337` 837P, ERA (enroll), elig (enroll) |  |

### Minnesota

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service (MHCP) | `MNMCD` 837P, ERA, elig | `DPWMN` 837P **enroll**, ERA (enroll), elig (enroll) |  |
| Blue Plus | `00726` 837P, ERA, elig | `00726` 837P, ERA (enroll), elig |  |
| HealthPartners | `SX009` 837P, ERA, elig | `94267` 837P, ERA (enroll), elig (enroll) |  |
| Hennepin Health | `60058` 837P, ERA | `60058` 837P, ERA (enroll), elig |  |
| IMCare (Itasca Medical Care) | `41600` 837P, ERA, elig | `41600` 837P, ERA (enroll), elig |  |
| Medica | `71890` 837P, ERA, elig | `71890` 837P, ERA (enroll), elig | commercial-named rows; Medicaid routing not stated |
| PrimeWest Health | `61604` 837P, ERA | `61604` 837P, ERA (enroll), elig |  |
| South Country Health Alliance | `81600` 837P, ERA | `81600` 837P, ERA (enroll), elig |  |
| UCare (Medica One Health Plan from 2026-10-01) | `55413` 837P, ERA | `55413` 837P, ERA (enroll), elig | DHS's 2027 list names Medica One Health Plan, not UCare; neither vendor has the new name (route inference) |
| UnitedHealthcare of Minnesota | `87726` 837P, ERA, elig | `87726` 837P, ERA (enroll), elig | no state-specific row found; the UnitedHealthcare umbrella ID 87726 is the likely route (inference). **Not on DHS's 2027 PMAP list** |

### Missouri

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service (MO HealthNet) | `MOMCD` 837P, ERA, elig | `100211` 837P, ERA (enroll), elig |  |
| Healthy Blue Missouri | `00541` 837P, ERA, elig | `541` 837P, ERA (enroll), elig |  |
| Home State Health (and Show Me Healthy Kids) | `68069` 837P, ERA, elig | `68069` 837P, ERA (enroll), elig | Centene subsidiary: both lists carry it under the Centene umbrella ID 68069 (named in its alternate names) |
| UnitedHealthcare Community Plan Missouri | `86050` 837P, ERA, elig | `87726` 837P, ERA (enroll), elig | Stedi: no state-specific row found; the UnitedHealthcare umbrella ID 87726 is the likely route (inference) |

### Montana

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service | `MCDMT` 837P, ERA, elig | `MT` 837P, ERA (enroll), elig |  |

### Nevada

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service | `SKNV0` 837P, ERA, elig | `NV` 837P **enroll**, ERA (enroll), elig |  |
| Anthem Blue Cross and Blue Shield Healthcare Solutions | `00267` 837P, ERA | `00265` 837P, ERA (enroll), elig | Claim.MD row "NV BCBS (Medicaid)" |
| Molina Healthcare of Nevada | `MLNNV` 837P, ERA, elig | `MLNNV` 837P, ERA (enroll), elig |  |
| SilverSummit Health Plan | `68069` 837P, ERA, elig | `68069` 837P, ERA (enroll), elig | Centene subsidiary: both lists carry it under the Centene umbrella ID 68069 (named in its alternate names) |
| Health Plan of Nevada (UnitedHealthcare) | `76342` 837P, ERA, elig | `76342` 837P, ERA (enroll), elig |  |
| CareSource Nevada Medicaid (not in the CMS 2024 file) | `CSNVM` 837P, ERA, elig | `NVMD1` 837P, ERA (enroll), elig | both lists carry it as Nevada Medicaid |

### New Hampshire

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service | `NHMCD` 837P, ERA, elig | `100228` 837P **enroll**, ERA (enroll), elig |  |
| AmeriHealth Caritas New Hampshire | `87716` 837P, ERA, elig | `87716` 837P, ERA (enroll), elig |  |
| New Hampshire Healthy Families | `68069` 837P, ERA, elig | `68069` 837P, ERA (enroll), elig | Centene subsidiary: both lists carry it under the Centene umbrella ID 68069 (named in its alternate names) |
| WellSense Health Plan | `13337` 837P, ERA, elig | `13337` 837P, ERA (enroll), elig |  |

### New Jersey

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service (NJ FamilyCare) | `NJMCD` 837P, ERA, elig | `100229` 837P **enroll**, ERA (enroll), elig |  |
| Aetna Better Health of New Jersey | `46320` 837P, ERA, elig | `46320` 837P, ERA (enroll), elig |  |
| Amerigroup / Wellpoint New Jersey | `WLPNT` 837P, ERA, elig | `WLPNT` 837P, ERA (enroll), elig |  |
| Horizon NJ Health | `22326` 837P, ERA, elig | `22326` 837P, ERA (enroll), elig |  |
| UnitedHealthcare Community Plan | `86047` 837P, ERA, elig | `86047` 837P, ERA (enroll), elig |  |
| Wellcare of New Jersey (Fidelis Care NJ) | `14163` 837P, ERA, elig | `14163` 837P, ERA (enroll), elig | umbrella Wellcare row in both lists (inference) |

### New Mexico

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service | `NMMAD` 837P, ERA, elig | `77048` 837P, ERA (enroll), elig |  |
| Blue Cross Blue Shield of New Mexico | `MC721` 837P, ERA, elig | `GNMMD1` 837P, ERA (enroll), elig |  |
| Molina Healthcare of New Mexico | `MLNNM` 837P, ERA | `MLNNM` 837P, ERA (enroll), elig |  |
| Presbyterian Health Plan | `NMPHP` 837P, ERA | `NMPHP` 837P, no ERA, elig |  |
| UnitedHealthcare Community Plan | `87726` 837P, ERA, elig | `87748` 837P, ERA (enroll), no elig | Claim.MD: no state-specific row found; the UnitedHealthcare umbrella ID 87726 is the likely route (inference) |

### New York

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service (eMedNY) | `NYMCD` 837P, ERA, elig | `MCDNY` 837P **enroll**, ERA (enroll), elig (enroll) |  |
| Capital District Physicians' Health Plan | `SX065` 837P, ERA, elig | `141641028` 837P, ERA (enroll), elig |  |
| Excellus | `00804` 837P, ERA, elig | `10323` 837P, ERA (enroll), elig |  |
| Fidelis Care | `11315` 837P, ERA, elig | `11315` 837P, ERA (enroll), elig |  |
| Healthfirst | `80141` 837P, ERA, elig | `80141` 837P, ERA (enroll), elig |  |
| HealthPlus (Anthem/Empire) | `00803` 837P, ERA, elig | `803` 837P, ERA (enroll), elig | whether these carry HealthPlus Medicaid claims is not stated |
| Highmark Western & Northeastern NY | `00246` 837P, ERA, elig | `246` 837P, ERA (enroll), elig | Medicaid and CHP rows |
| HIP / EmblemHealth | `55247` 837P, ERA, elig | `55247` 837P, ERA (enroll), elig |  |
| Independent Health | `95308` 837P, ERA, elig | `95308` 837P **enroll**, ERA (enroll), elig |  |
| MetroPlusHealth | `13265` 837P, ERA, elig | `13265` 837P, ERA (enroll), elig |  |
| Molina Healthcare of New York | `16146` 837P, ERA, elig | `16146` 837P, ERA (enroll), elig |  |
| MVP Health Plan | `14165` 837P, ERA, elig | `14165` 837P, ERA (enroll), elig |  |
| UnitedHealthcare Community Plan of NY | `NYU01` 837P, ERA | `87726` 837P, ERA (enroll), elig | Stedi: no state-specific row found; the UnitedHealthcare umbrella ID 87726 is the likely route (inference) |

### Ohio

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service | `SKOH0` 837P, ERA, elig | `MMISODJFS` 837P, ERA (enroll), elig |  |
| AmeriHealth Caritas Ohio | `35374` 837P, ERA, elig | `35374` 837P, ERA (enroll), elig |  |
| Anthem (Ohio Medicaid) | `A0029` 837P, ERA, elig | `0002937` 837P, ERA (enroll), elig |  |
| Buckeye Community Health Plan | `00042` 837P, ERA, elig | `0004202` 837P, ERA (enroll), elig |  |
| CareSource | `00031` 837P, ERA, elig | `0003150` 837P, ERA (enroll), elig |  |
| Humana Healthy Horizons in Ohio | `61103` 837P, ERA, elig | `61103` 837P, ERA (enroll), elig |  |
| Molina Healthcare of Ohio | `00073` 837P, ERA, elig | `0007316` 837P, ERA (enroll), elig |  |
| UnitedHealthcare Community Plan of Ohio | `88337` 837P, ERA, elig | `87726` 837P, ERA (enroll), elig | Stedi: no state-specific row found; the UnitedHealthcare umbrella ID 87726 is the likely route (inference) |

### Oklahoma

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service (SoonerCare) | `OKMCD` 837P, ERA, elig | `SKOK0` 837P, ERA (enroll), elig |  |
| Aetna Better Health of Oklahoma | `128OK` 837P, ERA, elig | `128OK` 837P, ERA (enroll), elig |  |
| Humana Healthy Horizons of Oklahoma | `61101` 837P, ERA, elig | `61101` 837P, ERA (enroll), elig | umbrella Humana row (inference); Stedi's OSUHU row is commercial and enrollment-only |
| Oklahoma Complete Health | `68069` 837P, ERA, elig | `68069` 837P, ERA (enroll), elig | Centene subsidiary: both lists carry it under the Centene umbrella ID 68069 (named in its alternate names) |

### Oregon

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service (Oregon Health Plan) | `SKOR0` 837P, ERA, elig | `AIDOR` 837P **enroll**, ERA (enroll), elig |  |
| Advanced Health | `DOCSO` 837P, ERA | `DOCSO` 837P, ERA (enroll), elig |  |
| AllCare Health | `MRIPA` 837P, ERA | `MRIPA` 837P, ERA (enroll), elig |  |
| Cascade Health Alliance | `CHA01` 837P, ERA | `CHA01` 837P, ERA (enroll), elig |  |
| Columbia Pacific CCO (CareOregon) | `93975` 837P, ERA | `93975` 837P, ERA (enroll), elig | billed through CareOregon (inference) |
| Eastern Oregon CCO (Moda) | `13350` 837P, ERA, elig | `13350` 837P, ERA (enroll), elig | billed through Moda (inference) |
| HealthShare of Oregon | not found | not found | no row by name; its member plans include CareOregon (93975 in both) |
| InterCommunity Health Network CCO | `CP001` 837P, ERA, elig | `INCHN` 837P, ERA (enroll), elig | Claim.MD row is Samaritan Health Plans |
| Jackson Care Connect (CareOregon) | `93975` 837P, ERA | `93975` 837P, ERA (enroll), elig | billed through CareOregon (inference) |
| PacificSource Community Solutions (four regions) | `20416` 837P, ERA, elig | `20416` 837P, ERA (enroll), elig |  |
| Trillium Community Health Plan | `68069` 837P, ERA, elig | `68069` 837P, ERA (enroll), elig | Centene subsidiary: both lists carry it under the Centene umbrella ID 68069 (named in its alternate names) |
| Umpqua Health Alliance | `77501` 837P, ERA | `77503` 837P, ERA (enroll), elig |  |
| Yamhill Community Care | `77943` 837P, ERA | `77943` 837P, ERA (enroll), elig |  |

### Pennsylvania

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service | `PAMCD` 837P, ERA, elig | `236003113` 837P, ERA (enroll), elig |  |
| AmeriHealth Caritas Pennsylvania | `22248` 837P, ERA, elig | `22248` 837P, ERA (enroll), elig |  |
| AmeriHealth Caritas Northeast | not found | `77001` **no 837P**, ERA (enroll), elig | no Claim.MD row by name |
| Geisinger Health Plan | `75273` 837P, ERA, elig | `75273` 837P, ERA (enroll), elig |  |
| Health Partners Plans (Jefferson) | `80142` 837P, ERA, elig | `80142` 837P, ERA (enroll), elig |  |
| Highmark Wholecare | `25169` 837P, ERA | `10629T` 837P, ERA (enroll), elig | both rows carry its former name, Gateway Health Plan Medicaid PA (Stedi lists 25169 as an alias) |
| Keystone First | `23284` 837P, ERA, elig | `23284` 837P, ERA (enroll), elig |  |
| UPMC for You | `23281` 837P, ERA, elig | `23281` 837P, ERA (enroll), elig | UPMC Health Plan row |
| UnitedHealthcare Community Plan of Pennsylvania | `87726` 837P, ERA, elig | `86049` 837P, no ERA, no elig | Claim.MD: no state-specific row found; the UnitedHealthcare umbrella ID 87726 is the likely route (inference); Claim.MD 04567 is ERA-only |

### Rhode Island

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service | `SKRI0` 837P, ERA, elig | `SKRI0` 837P **enroll**, ERA (enroll), elig |  |
| Neighborhood Health Plan of Rhode Island | `05047` 837P, ERA | `05047` 837P, ERA (enroll), elig |  |
| Tufts Health Public Plans | `04332` 837P, ERA | `TUFTS` 837P **enroll**, ERA (enroll), elig |  |
| UnitedHealthcare of Rhode Island Community Plan | `87726` 837P, ERA, elig | `87726` 837P, ERA (enroll), elig | no state-specific row found; the UnitedHealthcare umbrella ID 87726 is the likely route (inference); Claim.MD lists "RITECARE UHC" among 87726's names |

### South Dakota

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service | `SDMCD` 837P, ERA, elig | `SD` 837P **enroll**, ERA (enroll), elig |  |

### Utah

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service | `UTMCD` 837P, ERA | `10648` 837P **enroll**, ERA (enroll), elig (enroll) |  |
| Healthy U (University of Utah Health Plans) | `SX155` 837P, ERA | `SX155` 837P, ERA (enroll), elig |  |
| Molina Healthcare of Utah | `SX109` 837P, ERA, elig | `MLNUT` 837P, ERA (enroll), elig |  |
| Select Health | `SX107` 837P, ERA, elig | `SX107` 837P, ERA (enroll), elig |  |
| Health Choice Utah | `45399` 837P | `45399` 837P, ERA (enroll), no elig |  |

### Virginia

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service | `VAMCD` 837P, ERA, elig | `10198` 837P, ERA (enroll), elig |  |
| Aetna Better Health of Virginia | `128VA` 837P, ERA, elig | `128VA` 837P, ERA (enroll), elig |  |
| Anthem HealthKeepers Plus | `00423` 837P, ERA, elig | `423` 837P, ERA (enroll), elig | Anthem Virginia rows |
| Molina Complete Care of Virginia | `MCC02` 837P, ERA | `MCC02` 837P, ERA (enroll), elig | **Left Cardinal Care 2025-07-01** (DMAS) |
| Sentara Health Plans | `54154` 837P, ERA, elig | `54154` 837P, ERA (enroll), elig |  |
| UnitedHealthcare Community Plan | `87726` 837P, ERA, elig | `87726` 837P, ERA (enroll), elig | no state-specific row found; the UnitedHealthcare umbrella ID 87726 is the likely route (inference) |
| Humana Healthy Horizons of Virginia (new 2025-07-01, not in the CMS 2024 file) | `61101` 837P, ERA, elig | `61101` 837P, ERA (enroll), elig | neither list names it; umbrella Humana row in both (inference) |

### Washington

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service (Apple Health) | `SKWA0` 837P, ERA, elig | `AIDWA` 837P **enroll**, ERA (enroll), elig |  |
| Wellpoint Washington (Amerigroup) | `26375` 837P, ERA, elig | `26375` 837P, ERA (enroll), elig | umbrella Amerigroup row (inference) |
| Community Health Plan of Washington | `SB613` 837P, ERA, elig | `CHPWA` 837P, ERA (enroll), elig |  |
| Coordinated Care of Washington | `68069` 837P, ERA, elig | `68069` 837P, ERA (enroll), elig | Centene subsidiary: both lists carry it under the Centene umbrella ID 68069 (named in its alternate names) |
| Molina Healthcare of Washington | `38336` 837P, ERA, elig | `38336` 837P, ERA (enroll), elig |  |
| UnitedHealthcare Community Plan | `87726` 837P, ERA, elig | `87726` 837P, ERA (enroll), elig | no state-specific row found; the UnitedHealthcare umbrella ID 87726 is the likely route (inference) |

### TRICARE

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| TRICARE East (Humana Military) | `99727` 837P, ERA, elig | `99727` 837P **enroll**, ERA (enroll), elig | Humana Military is among the row's names in both lists; Claim.MD adds "DOS 1/1/25 and After" |
| TRICARE West Region (TriWest) | `99726` 837P, ERA, elig | `99726` 837P **enroll**, ERA (enroll), elig | Claim.MD names it "Palmetto TriWest"; Stedi names "PGBA", "Triwest Tricare" and "TriWest Region 4 CCN" |
| TRICARE For Life | `TDFIC` 837P, ERA, elig | `TDFIC` 837P **enroll**, ERA (enroll), elig | Claim.MD names it WPS Tricare for Life |
| TRICARE Overseas | `SX163` 837P, ERA, elig | `10947` 837P **enroll**, ERA (enroll), elig |  |

### National commercial carriers

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| UnitedHealthcare | `87726` 837P, ERA, elig | `87726` 837P, ERA (enroll), elig |  |
| Aetna | `60054` 837P, ERA, elig | `60054` 837P, ERA (enroll), elig |  |
| Cigna | `62308` 837P, ERA, elig | `62308` 837P, ERA (enroll), elig |  |
| Humana | `61101` 837P, ERA, elig | `61101` 837P, ERA (enroll), elig |  |
| Centene / Ambetter | `68069` 837P, ERA, elig | `68069` 837P, ERA (enroll), elig |  |
| Elevance (Anthem Blue Cross Blue Shield) | not found | not found | no single national ID: Anthem bills by state (e.g. 040 California at Stedi, 00423 Virginia at Claim.MD) |

### Florida (plans offer doula care as an expanded benefit)

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Medicaid fee-for-service (does not pay doulas) | `77027` 837P, ERA, elig | `77027` 837P **enroll**, ERA (enroll), elig |  |
| Aetna Better Health of Florida | `128FL` 837P, ERA, elig | `128FL` 837P, ERA (enroll), elig |  |
| AmeriHealth Caritas Florida | `77003` 837P, ERA, elig | `77003` 837P, ERA (enroll), elig | not on AHCA's 2025-2030 plan grid (see "State agency plan lists") |
| Children's Medical Services Network (specialty plan) | not found | not found | no row found in either list by name. **Run by Molina from 2026-10-01** (AHCA), so its claims go to Molina's row (inference) |
| Community Care Plan | `59065` 837P, ERA | `59065` 837P, ERA (enroll), elig |  |
| Florida Community Care | `FLCCR` 837P, ERA | `FLCCR` 837P, ERA (enroll), no elig |  |
| Humana Medical Plan (Humana Healthy Horizons) | `61101` 837P, ERA, elig | `61101` 837P, ERA (enroll), elig | umbrella Humana row in both lists (inference) |
| Molina Healthcare of Florida (and its specialty plan) | `51062` 837P, ERA, elig | `51062` 837P, ERA (enroll), elig |  |
| Simply Healthcare Plans (and Clear Health Alliance) | `SMPLY` 837P, ERA, elig | `SMPLY` 837P, ERA (enroll), elig |  |
| Sunshine State Health Plan (and its SMI specialty plan) | `68057` 837P, ERA, elig | `68069` 837P, ERA (enroll), elig | Stedi lists Sunshine Health under Centene 68069 |
| UnitedHealthcare of Florida | `87726` 837P, ERA, elig | `87726` 837P, ERA (enroll), elig | no state-specific row found; the UnitedHealthcare umbrella ID 87726 is the likely route (inference) |

### Commercial carriers in the five commercial-mandate states

| Payer | Claim.MD | Stedi | Note |
| --- | --- | --- | --- |
| Colorado: Anthem Blue Cross Blue Shield of Colorado | `00050` 837P, ERA, elig | `050` 837P, ERA (enroll), elig |  |
| Delaware: Highmark Blue Cross Blue Shield of Delaware | `00570` 837P, ERA, elig | `00570` 837P **enroll**, ERA (enroll), elig |  |
| Louisiana: Blue Cross and Blue Shield of Louisiana | `23738` 837P, ERA, elig | `53120` 837P **enroll**, ERA (enroll), elig |  |
| Oregon: Regence BlueCross BlueShield of Oregon | `00851` 837P, ERA, elig | `00851` 837P, ERA (enroll), elig |  |
| Oregon: Providence Health Plan | `SX133` 837P, ERA, elig | `PHP01` 837P, ERA (enroll), elig |  |
| Oregon: Kaiser Foundation Health Plan of the Northwest | `93079` 837P, elig | `100178` 837P, no ERA, elig | neither lists ERA |
| Rhode Island: Blue Cross & Blue Shield of Rhode Island | `00870` 837P, ERA, elig | `RIBLS` 837P, ERA (enroll), elig |  |

### State agency plan lists (read 2026-12-13, #3384)

Each list below was read on 2026-12-13 from the state Medicaid agency's own page or document. The "Read by" column says how: **Chrome** (Claude in Chrome), **PDF** (the agency's PDF downloaded and read in full), or **reader** (an automated page reader that summarizes the page; its wording isn't quoted here). "Matches" means the same carriers as the matrix rows above. A plan the agency lists that the matrix lacks is a new row in the matrix, and a plan the agency no longer lists is marked in the matrix's note column.

| Jurisdiction | Plans the agency lists | Against the matrix | Source | Read by |
| --- | --- | --- | --- | --- |
| Arizona | Arizona Complete Health - Complete Care Plan, Banner-University Family Care, Molina Healthcare, Mercy Care, Blue Cross Blue Shield of Arizona Health Choice, UnitedHealthcare Community Plan (ACC map effective October 1, 2024) | **Care 1st is not listed**; Health Choice Arizona now carries the Blue Cross Blue Shield of Arizona name | https://www.azahcccs.gov/Members/ProgramsAndCoveredServices/availableHealthPlans.html | reader |
| Arkansas | Arkansas Total Care, CareSource PASSE, Empower Healthcare Solutions, Summit Community Care ("There are four PASSE organizations") | Matches | https://humanservices.arkansas.gov/divisions-shared-services/medical-services/healthcare-programs/passe/for-passe-providers/ | Chrome |
| Delaware | AmeriHealth Caritas, Delaware First Health, Highmark Health Options | Matches | https://dhss.delaware.gov/dmma/home/medicaid/diamond-state-health-plan/ | Chrome |
| District of Columbia | "The District contracts with 2 MCPs … AmeriHealth Caritas DC and MedStar Family Choice DC" (plus HSCSN for the children's SSI program) | **Wellpoint DC (Amerigroup) is gone.** A DHCF transmittal seen only in a search excerpt moved its members to AmeriHealth Caritas DC on 2026-08-01 | https://dhcf.dc.gov/page/medicaid-managed-care-plans-mcps | Chrome |
| Florida | Aetna Better Health of Florida, Community Care Plan, Florida Community Care, Humana Medical Plan, Molina Healthcare, Simply Healthcare Plans, Sunshine State Health Plan, UnitedHealthcare. This is the expanded benefits grid (effective 2025-02-01), which stands in for a plan roster: AHCA's 2025-2030 plans page links no roster of its own | **AmeriHealth Caritas Florida is not on it.** The Children's Medical Services (CMS) Plan, run by Sunshine through 2026-09-30, moved to Molina on 2026-10-01 | https://ahca.myflorida.com/medicaid/statewide-medicaid-managed-care/2025-2030-smmc-plans/expanded-benefits.html (grid PDF); https://ahca.myflorida.com/medicaid/statewide-medicaid-managed-care/2025-2030-smmc-plans/cms-plan-transition.html | PDF, Chrome |
| Illinois | Map "January 1, 2027": statewide Aetna Better Health, Blue Cross Community Health Plans, **Humana**, Meridian Health, Molina HealthCare; CountyCare in Cook County; YouthCare (Meridian) for youth in care | **Humana is a new statewide HealthChoice Illinois plan** (row added above). Meridian stays a general plan | https://hfs.illinois.gov/content/dam/soi/en/web/hfs/medicalproviders/cc/documents/managedcaremap.pdf | PDF |
| Kansas | Healthy Blue, Sunflower Health Plan, United Healthcare (2026 open enrollment) | **Aetna Better Health of Kansas is gone**; the page posts an "Aetna - Healthy Blue Change Letter". Healthy Blue Kansas is confirmed | https://www.kancare.ks.gov/apply-now/health-plans | Chrome |
| Louisiana | From 2027-01-01, "the four remaining health plans: Aetna Better Health, AmeriHealth Caritas of Louisiana, Humana Healthy Horizons in Louisiana, and Louisiana Healthcare Connections" | **Healthy Blue Louisiana ends 2026-12-31.** UnitedHealthcare is not among the four; that it has left is inference, as no page read says when | https://www.ldh.la.gov/medicaid/medicaid2027 | Chrome |
| Maryland | Aetna Better Health, CareFirst BlueCross BlueShield Community Health Plan Maryland, Jai Medical Systems, Kaiser Permanente, Maryland Physicians Care, MedStar Family Choice, Priority Partners, UnitedHealthcare Community Plan, Wellpoint Maryland | Matches. Priority Partners is "closed to new enrollments" | https://health.maryland.gov/mmcp/healthchoice/Documents/hc-mco-comparison-chart.pdf (undated) | PDF |
| Massachusetts | Enrollment guide for January 2027 (revised 2026-09-30): plans offered by Fallon Health, Health New England (BeHealthy Partnership Plan), Mass General Brigham, Tufts Health Plan, WellSense Health Plan; Primary Care ACOs and the PCC Plan, which bill MassHealth | Matches by carrier | https://www.masshealthchoices.com/content/dam/digital/united-states/massachusetts/mah-bss/pdf/en/EG-MH-Rev.%202026-09-30.pdf | PDF |
| Michigan | County listing dated 2025-01-10: Aetna Better Health of Michigan, Blue Cross Complete of Michigan, HAP CareSource, McLaren Health Plan, Meridian Health Plan of Michigan, Molina Healthcare of Michigan, Priority Health Choice, UnitedHealthcare Community Plan, Upper Peninsula Health Plan | **HAP Empowered is not listed** (only HAP CareSource) | https://www.michigan.gov/mdhhs/doing-business/providers/providers/managedcare/medicaidhealthplans/medicaid-health-plans and its "MHP_Service_Area_Listing.pdf" | Chrome, PDF |
| Minnesota | 2027 selection, PMAP: Blue Plus, HealthPartners, Hennepin Health, Itasca Medical Care, Medica, Medica One Health Plan, PrimeWest Health, South Country Health Alliance | **UnitedHealthcare is not listed. Medica One Health Plan is new by name**: a DHS enrollment document seen only in a search excerpt says UCare became Medica One on 2026-10-01 | https://mn.gov/dhs/health-plan-selection/ | Chrome |
| Missouri | Healthy Blue, Home State Health, Show Me Healthy Kids, United Healthcare (2025 external quality reviews, one per plan) | Matches | https://dss.mo.gov/mhd/managed-care-health-plans | Chrome |
| Nevada | Anthem Blue Cross and Blue Shield Healthcare Solutions, CareSource, Health Plan of Nevada, Molina Healthcare of Nevada, SilverSummit Healthplan | Matches; CareSource is confirmed. dhcfp.nv.gov refused the connection in Chrome too. The agency's member site (https://www.nevadamedicaid.nv.gov/medicaid-members/health-plan-home/) reads but names no plans on its landing page, so this is the Nevada Medicaid provider portal's list | https://www.medicaid.nv.gov/providers/enrollees/MCOinfo.aspx | Chrome |
| New Hampshire | AmeriHealth Caritas New Hampshire, NH Healthy Families, WellSense Health Plan | Matches | https://www.dhhs.nh.gov/programs-services/medicaid/medicaid-care-management | Chrome |
| New Jersey | Aetna Better Health of New Jersey, Fidelis Care, Horizon NJ Health, UnitedHealthcare Community Plan, Wellpoint | Matches; "Wellcare of New Jersey" is Fidelis Care. Stedi's Fidelis Care row (`11315`) is New York's, so `14163` stays (inference) | https://www.nj.gov/humanservices/dmahs/individuals-families/familycare/health-plans/ | reader |
| New Mexico | Blue Cross Blue Shield of New Mexico, Molina Healthcare of New Mexico, Presbyterian Health Plan, UnitedHealthcare Community Plan of New Mexico | Matches | https://www.hca.nm.gov/get-help/turquoise-care-nm-medicaid-managed-care-program | reader |
| Ohio | AmeriHealth Caritas Ohio, Anthem Blue Cross and Blue Shield, Buckeye Health Plan, CareSource, Humana Healthy Horizons in Ohio, Molina Healthcare of Ohio, UnitedHealthcare Community Plan | Matches | https://managedcare.medicaid.ohio.gov/individuals/individuals | Chrome |
| Oklahoma | Aetna Better Health of Oklahoma, Humana Healthy Horizons of Oklahoma, Oklahoma Complete Health (last modified 2026-07-06) | Matches | https://oklahoma.gov/ohca/soonerselect.html | reader |
| Oregon | 15 CCOs: Advanced Health, AllCare, Cascade Health Alliance, Columbia Pacific, Eastern Oregon, Health Share of Oregon, InterCommunity Health Network, Jackson Care Connect, PacificSource (three regions), Trillium (two regions), Umpqua Health Alliance, Yamhill Community Care | Matches. PacificSource is three regions (Central Oregon, Columbia Gorge, Marion/Polk), not four | https://www.oregon.gov/oha/hsd/ohp/pages/coordinated-care-organizations.aspx | reader |
| Pennsylvania | By zone: AmeriHealth Caritas Pennsylvania, AmeriHealth Caritas Northeast, Geisinger Health Plan, Jefferson Health Plans EverWell, Highmark Wholecare, Keystone First, UPMC for You, United Healthcare Community Plan | Matches. Health Partners Plans is now Jefferson Health Plans EverWell; Stedi's `80142` names EverWell, Claim.MD's names "Health Partners PA" | https://www.pa.gov/agencies/dhs/resources/medicaid/hc/hc-mco | Chrome |
| Rhode Island | RIte Care: Neighborhood Health Plan of Rhode Island, Tufts Health Plan, UnitedHealthcare Community Plan (page undated) | Matches | https://eohhs.ri.gov/Consumer/FamilieswithChildren/RIteCare.aspx | Chrome |
| Utah | Health Choice Utah, Healthy U, Molina Healthcare, SelectHealth Community Care (last modified 2026-10-06) | Matches | https://medicaid.utah.gov/managed-care/ | reader |
| Virginia | "Aetna Better Health of Virginia, Anthem HealthKeepers Plus, Humana Healthy Horizons of Virginia (new), Sentara Health Plans, and UnitedHealthcare of the Mid-Atlantic", from 2025-07-01. This is a July 2025 press release, not a current roster; no DMAS member page read names the plans | **Molina Complete Care of Virginia is gone; Humana Healthy Horizons of Virginia is new** (row added above) | https://www.dmas.virginia.gov/media/o23jogwx/dmas-press-release-07-01-2025.pdf | PDF |
| Washington | Community Health Plan of Washington, Coordinated Care, Molina Healthcare of Washington, UnitedHealthcare Community Plan, Wellpoint Washington | Matches | https://www.hca.wa.gov/free-or-low-cost-health-care/i-need-medical-dental-or-vision-care/apple-health-managed-care | Chrome |

**Not read, and why** (the matrix rows for these stay as the CMS 2024 file has them):

- **California.** DHCS's directory is a county-by-county search over 58 counties, and its county map PDF shows plan models "As of January 1, 2024", not plan names (https://www.dhcs.ca.gov/individuals/medi-cal-managed-care-health-plan-directory/). There's no statewide list to read in one place.
- **New York.** The Department of Health's "Alphabetical Plan Listing", linked from https://www.health.ny.gov/health_care/managed_care/choosing.htm, is a directory dated February 10, 2016. No current mainstream plan list was found on health.ny.gov.

**New gaps from this pass.** Each is a plan neither vendor names, and each has the same standing at both vendors, so none changes the vendor choice.

- **Humana Healthy Horizons of Virginia** (from 2025-07-01) and **Humana in Illinois** (statewide from 2027-01-01). Neither list names either one. Both vendors carry Humana's umbrella `61101`, whose Stedi names include Humana Healthy Horizons in Louisiana but not these two states, so the route is inference.
- **Medica One Health Plan (Minnesota).** Neither list has the new name. If it is UCare renamed (search excerpt only), UCare's `55413` at both vendors is the likely route (inference).

**Plans the agencies no longer list.** Their matrix rows are marked: Care 1st (Arizona), Aetna Better Health of Kansas, Wellpoint DC, HAP Empowered (Michigan), UnitedHealthcare of Minnesota, Molina Complete Care of Virginia, AmeriHealth Caritas Florida, Healthy Blue Louisiana (from 2027-01-01) and UnitedHealthcare in Louisiana (inference). Two earlier gaps close with them: Aetna Better Health of Kansas is no longer a KanCare plan, and Florida's Children's Medical Services Plan is now run by Molina, whose `51062` both vendors carry. That its claims go to Molina's payer ID is inference.

### The gaps, together

- **In neither list by name:** Community Health Plan of Imperial Valley (California), HealthShare of Oregon (a coordinated care organization whose members' claims go to its partner plans, CareOregon among them, which both carry), AmeriHealth Caritas Northeast (Pennsylvania; Stedi lists it with no 837P), and Aetna Better Health of Kansas (both list it for eligibility only; KanCare no longer lists it, so this gap closes). The 2026-12-13 state pass adds Humana in Virginia and Illinois and Minnesota's Medica One Health Plan, each named by neither vendor (see "State agency plan lists").
- **Stedi only:** CalViva Health (California, under `68069`; Claim.MD's Centene row doesn't name it).
- **Matched to an umbrella that doesn't name the plan (inference), about 15 rows at each vendor:** mostly UnitedHealthcare Community Plans routed to `87726`, plus Humana Healthy Horizons of Oklahoma (`61101`), Wellcare of New Jersey (`14163`), Wellpoint Washington (`26375`), and three Oregon coordinated care organizations routed to CareOregon (`93975`) or Moda (`13350`). The matrix notes say which.
- **Commercial-named rows whose Medicaid routing is not stated:** Kaiser's Medi-Cal and Maryland plans, Medica in Minnesota, HAP Empowered in Michigan, Anthem in California and New York.
- **TRICARE:** both carry East (`99727`), West (`99726`), For Life and Overseas.
  - The East row names Humana Military in both lists. The West row is "Palmetto TriWest" at Claim.MD and names "PGBA" and "Triwest Tricare" at Stedi.
  - **Stedi requires enrollment before the first 837P to East and West, and for ERA.** All four enrollments are "ONE_CLICK", meaning Stedi completes them with no signature or document from the provider. Each has a timeframe of "WEEKS". East's ERA enrollment does not take a requested effective date. Both rows aggregate ERA by NPI or TIN.
  - Claim.MD lists 837P, ERA and eligibility for both, and its enrollment flag is not public.
  - The sibling research (`doula-reimbursement-beyond-medicaid.md`) says PGBA processes both regions' claims. Neither list says so for East.
- **Florida** pays no doula rate through fee-for-service, but its plans list doula care as an expanded benefit. Its 2024 plans are in the matrix. Both vendors carry every one except Children's Medical Services Network, a specialty plan found in neither list, which Molina has run since 2026-10-01 (AHCA), so the gap closes if its claims go to Molina's row (inference). Humana's and UnitedHealthcare's plans are reached only through umbrella IDs (inference). Five of AHCA's eight current plans pay a doula on a claim by their own provider documents (`doula-reimbursement-beyond-medicaid.md` §4), and every one of the five is carried by both vendors.
- **Commercial carriers in the five mandate states** (Colorado, Delaware, Louisiana, Oregon, Rhode Island): the matrix covers each state's Blue plan, plus Providence and Kaiser in Oregon. The national carriers are in the national table. Market share was not checked, so "largest" here means the state's Blue plan, not a measured ranking. Both vendors carry all seven. Stedi requires enrollment before the first 837P to Highmark Delaware and Louisiana Blue, and neither vendor lists ERA for Kaiser Northwest.
- **Elevance (Anthem) has no national payer ID** at either vendor. Each Anthem state plan has its own row, and whether a state's commercial Anthem row carries its Medicaid plan (California's Anthem Blue Cross Partnership Plan, New York's HealthPlus) is not stated.

## 4. Account models for a software platform

### Stedi

Two models, both documented.

- **One account held by the platform.** Production accounts include "Unlimited user seats and providers" and "Transaction enrollment, including the Transaction Enrollment API" (https://www.stedi.com/docs/healthcare/billing). A provider record is created by API "for each NPI and tax ID combination you need to enroll", then one enrollment request "for each combination of provider record, transaction type, and payer" (https://www.stedi.com/docs/healthcare/transaction-enrollment-api). "Stedi signs enrollment PDF forms on your behalf, when possible"; where a payer needs the provider, Stedi sets `PROVIDER_ACTION_REQUIRED` and adds a task "with clear instructions". CMS attestation is a task Stedi "can't complete … on the provider's behalf" (https://www.stedi.com/docs/healthcare/transaction-enrollment). Tasks are readable by API (List Enrollments, Retrieve Enrollment), so DoulaCloud can show them in its own screens. **The BAA** is agreed when the account upgrades to production: "When you upgrade to a paid plan, you'll set up Multi-Factor Authentication (MFA) and agree to a Business Associate Agreement (BAA)" (https://www.stedi.com/docs/healthcare/account-settings). **Customer of record (inference):** DoulaCloud. Stedi is then DoulaCloud's subcontractor, and DoulaCloud remains each Practice's business associate.
- **Integrated accounts, one per Practice.** "Integrated accounts are Stedi accounts that your providers create and link to your product through a Stedi app." The flow: "A provider clicks the link and creates their production Stedi account", reviews the app's access, authorizes it (https://www.stedi.com/docs/healthcare/integrated-account-overview). Limits: "Customers can only install apps in new Stedi accounts"; a new app "stays unlisted and supports at most 5 active installs" until "Stedi approves it" after "Submit for approval" (https://www.stedi.com/docs/healthcare/oauth-apps, https://www.stedi.com/docs/healthcare/oauth-apps-setup). Each account is on its own pay-as-you-go balance, "starting at $25", unless the platform is on a custom plan, which lists "consolidated billing for integrated accounts" (billing page above). **Inference:** this model puts a Stedi signup, a BAA and a card in front of every doula, which is the cost the founder's 2026-12-13 direction wants to avoid.

### Claim.MD

- **One vendor account, no provider access.** "To use a single account with Claim.MD and provide no direct access to your providers … only the software vendors staff may have credentials into the Claim.MD portal." The vendor's software must show "claim rejections and denials" and allow resubmission. Enrollment is done by the vendor's staff "or you will need to implement the /services/enroll/ API services". Under this model "Providers may not contact Claim.MD directly" (https://docs.claim.md/docs/test-account-quickstart-guide). Many Practices in one account means many billing Tax IDs: "Additional Billing Provider Tax ID (EIN/SSN): One included | $30/mo - $6/mo Tiered Pricing", on the Unlimited plan only (https://www.claim.md/pricing). The tiers' break points are not published.
- **One account per Practice, with DoulaCloud as "bill vendor".** Described in the earlier doc. The new reading is what happens when a Practice leaves. "Taking ownership of a bill-vendor account does **not** create a separate Claim.MD account. The existing account number, account content, and history remain", after "the current vendor must approve the request" (https://docs.claim.md/docs/how-do-i-change-from-one-vendor-to-another-in-claimmd). There is also a "discount-based" relationship, in which the provider owns the account and gets a vendor price (same page). No API to create Claim.MD accounts appears in the API reference (endpoints read: upload, uploadlist, claimdata, response, elig, eligdata, eralist, era835, erapdf, eradata, archive, modify, enroll, appeal, payerlist, notes; https://api.claim.md/). Healthie's "we handle your Claim.MD account creation" (earlier doc) says the vendor does it by some route; which one is not documented.
- **Enrollment links expire in about 30 seconds.** The enroll API "returns a one-time authorization URL that expires very quickly—typically within about 30 seconds", so it "cannot be sent via email" and the app must redirect the user at once (https://docs.claim.md/docs/can-enrollment-instructions-be-emailed-to-a-practice-through-an-outside-portal). **Inference:** under either Claim.MD model, the doula fills in Claim.MD-hosted enrollment forms during a DoulaCloud session. That is visible but not managed by the doula, which fits the founder's direction.
- **Canceling an account deletes its history.** "All account history, including claims, ERA and eligibility will be permanently deleted" on cancellation (https://docs.claim.md/docs/how-to-cancel-a-claimmd-account).

### ERA exclusivity and a Practice that leaves

"Electronic Remittance Advice (ERA) enrollment is exclusive to one clearinghouse. Switching a provider to Stedi stops ERA delivery through the previous clearinghouse" (Stedi, transaction enrollment). Claim.MD's procedure for moving ERA to a new account starts with the old account deleting the provider or pressing "Stop" on the ERA enrollment. If the old holder can't be reached, the new account re-adds the provider and completes revalidation (https://docs.claim.md/docs/how-to-enroll-in-era-for-an-npi-already-associated-with-another-account). **Inference:**

- Under a single DoulaCloud-held account, at either vendor, a leaving Practice takes its claim and remittance history as DoulaCloud's own export, not as a clearinghouse account.
- At its next clearinghouse it re-enrolls for ERA with every payer, typically days to weeks each. DoulaCloud's part is to stop its ERA enrollments promptly so the move isn't blocked.
- A per-Practice Claim.MD account avoids this, since the Practice takes the account itself. That costs $30 a month per Tax ID at minimum.

## 5. API quality, from the docs

| | Claim.MD | Stedi |
| --- | --- | --- |
| Claim in | 837P file, CSV/XLS, or JSON/XML fields by API; SFTP | JSON (Stedi writes the X12), raw X12, or SFTP |
| First acknowledgment | Per-claim acknowledgment in the upload response; no 999 ("Claim.MD returns rejections at the individual claim level") | An initial 277CA in the submission response, from Stedi's claim edits |
| Payer 277CA | Polled with `/services/response/` and a stored `last_responseid`; X12 277 "through SFTP only" | Event destinations (webhooks) or polling, then fetch |
| 835 ERA | Polled with `/services/eralist/` and a stored `last_eraid`; "ERA events are not included in webhook notifications" | Event destinations or polling; 835 report and PDF endpoints |
| Webhooks | Enrollment and appeal events only, registered by support ticket per account | Signed (Standard Webhooks), thin events for enrollment, file processing and app installs |
| Eligibility | Real-time `/services/eligdata/`; "Providers do not need to be pre-enrolled" for it by API | Real-time and batch 270/271 |
| Enrollment API | `/services/enroll/` returns a 30-second one-time URL to Claim.MD's form | Create provider, create enrollment, tasks, documents; status events |
| Payer list API | Yes, with enrollment flags; needs an account key | Yes, with enrollment flags and activation timeframes; public |
| Matching ERA to claim | "ERA are not matched to a specific Claim.MD claim ID … It is up to your software" | Correlation guidance in "Get and correlate 277CAs and 835 ERAs" |
| Sandbox | Test account that simulates rejections ("REJECT") and denials ("DENY") | Free sandbox; "Sandbox accounts don't support submitting test claims"; test claims need a production account |

Sources: https://docs.claim.md/docs/test-account-quickstart-guide, https://docs.claim.md/docs/which-x12-claim-status-and-acknowledgment-transactions-are-supported-by-claimmd, https://docs.claim.md/docs/does-the-claimmd-webhook-deliver-era-notifications, https://docs.claim.md/docs/is-provider-pre-enrollment-required-for-eligibility-requests-submitted-via-the-api, https://docs.claim.md/docs/production-account-api-faqs, https://api.claim.md/; https://www.stedi.com/docs/healthcare/receive-claim-responses, https://www.stedi.com/docs/healthcare/event-destinations-event-types, https://www.stedi.com/docs/healthcare/billing.

**Certification before production.**

- Claim.MD documents none beyond completing each enrollment again in the production account ("Enrollments completed in the test account do not carry over") and registering the enrollment webhook by ticket.
- Stedi documents an app review only for integrated-account apps ("Submit for approval"). None for a single account.

## 6. Price at DoulaCloud-like volume (an illustration)

**Assumptions, for illustration only:** 500 Practices, 5 claims each a month (2,500 claims), one ERA line per claim, one eligibility check per claim. List prices read today.

| Setup | Monthly | Per Practice | Basis |
| --- | --- | --- | --- |
| Stedi, one DoulaCloud account | $1,250 to $1,362.50 | $2.50 to $2.73 | Claims tiers $0.30 (1 to 500), $0.20 (501 to 2,500); ERA $0.20, $0.15; eligibility $0.30 (1 to 250), $0.15 (251 to 3,500); 277CA free. The low figure applies the 2,500-volume rate to every unit, the high one charges each tier's units at its own rate. The page doesn't say which (https://www.stedi.com/pricing) |
| Stedi, integrated account per Practice | $2,000 | $4.00 | Each account at tier 1: 5 × ($0.30 + $0.20 + $0.30), each with its own $25 starting balance, unless a custom plan consolidates billing |
| Claim.MD, one vendor account (Unlimited) | $3,174 to $15,240, plus ERA | $6.35 to $30.48 | $120, plus 499 extra Tax IDs at $6 to $30, plus 1,500 eligibility checks over the 1,000 included at $0.04 to $0.10. The ERA line reads both "Unlimited ERA" and "Charges calculated per claim response (CLP)", with no rate |
| Claim.MD, account per Practice (Basic) | $17,250 | $34.50 | $30 + 15 transactions at $0.30 |
| Claim.MD, account per Practice (Small Volume) | $30,000 | $60.00 | $60, with 100 of each included |

**Inference:** at this shape (many small Practices, few claims each), per-Tax-ID pricing dominates. Stedi has none. A Claim.MD vendor price or a "Prime" discount, neither published, could change Claim.MD's rows.

## 7. What this means for DoulaCloud (inference)

**One vendor or two.** Neither vendor is short of payers for this work. Both carry all 30 fee-for-service programs. Each has a named row for 147 of 167 mainstream plans (88%), and 162 to 163 (97%) once parent umbrella IDs are counted. Their gaps differ by one plan (CalViva), and four are in neither. DoulaCloud owns the interface, so a second vendor stays possible: for a gap plan, or for failover after a Change Healthcare-style outage. **Coverage alone does not need a second vendor at launch.** Build behind one internal submit, status and remittance interface, as #809 already decided, and add a second only for a named payer or for resilience.

**Which one leads: Stedi.** This reverses the earlier doc's lean toward Claim.MD. That lean rested on three things:

1. Claim.MD being "the only candidate confirmed" for all 30 programs and twelve New York plans. Today's lists show Stedi carries them too.
2. The vendor-managed account. It is now clear that model either puts a Claim.MD account in each Practice's name or charges per Tax ID.
3. A precedent, Healthie, which still holds but is not a reason by itself.

Stedi fits the founder's direction most closely:

- one DoulaCloud account;
- no doula-facing signup or BAA with a vendor;
- enrollment run through the API, with Stedi signing forms where a payer allows it and DoulaCloud showing the rest as tasks;
- webhooks for acknowledgments and remittances;
- a public payer list with enrollment flags that DoulaCloud can read at build time;
- the lowest list price at this shape.

**The strongest argument against.** Under a single DoulaCloud-held account, every Practice's payer enrollments, and with them its ERA routing, live in DoulaCloud's Stedi account. A Practice that leaves has to re-enroll for ERA with every payer before its remittances flow elsewhere. That sits uneasily with ADR-0048's rule that a leaving Practice takes everything with it. It is also not what Stedi itself recommends to software vendors: its EHR post calls the per-Practice account, where "each provider or practice creates their own Stedi account for free", the recommended model (cited in `claims-clearinghouses.md` §4). And Stedi's terms and BAA text were not read; only the docs saying a BAA is agreed at upgrade were. It also puts DoulaCloud between every Practice and Stedi in the BAA chain, and DoulaCloud pays every transaction out of the Credit. Claim.MD's per-Practice bill-vendor account is the one model read where the Practice walks away holding its own clearinghouse account and history, and that is worth $30 a month per Tax ID only if leaving is common. What keeps the lean on Stedi:

- ERA re-enrollment is days to weeks per payer at any clearinghouse.
- The history DoulaCloud keeps is exportable.
- The leaving path can be a documented procedure: DoulaCloud stops its ERA enrollments on request, the same day.

A further caveat: Stedi requires enrollment before the first claim in 17 fee-for-service programs. Under either vendor, the doula's own paperwork (provider enrollment with each program, New York's notarized certification) is unchanged.

## 8. Questions only a sales call could answer (no one was contacted)

The ones that bear on the route are answered from published sources in §9.

1. **Stedi:**
   - Do the umbrella IDs `87726` (UnitedHealthcare) and `68069` (Centene) carry each state's Medicaid plan claims, or only commercial?
   - Are pay-as-you-go tiers graduated or volume-wide?
   - Under one platform account, whose name goes on enrollment forms Stedi signs "on your behalf", the Practice's or DoulaCloud's? Does any payer refuse a platform as signer?
   - How does Stedi handle eMedNY's notarized, wet-signed certification?
   - Will it add the plans neither vendor lists (Community Health Plan of Imperial Valley, AmeriHealth Caritas Northeast's 837P) on request, and how fast?
   - Is a custom plan needed to run an integrated-account app at more than 5 installs, or only to list it?
2. **Claim.MD:**
   - The vendor price, and the extra-Tax-ID tier break points.
   - What "Prime" pricing is.
   - Whether a vendor can create Practice accounts without the Practice signing up.
   - The `1500_claims` enrollment flags for the 30 programs (a free test account would answer this one without a call).
   - What "Charges calculated per claim response (CLP)" costs on Unlimited.
3. **Both:**
   - Does each umbrella row receive Medicaid claims for the plans named in its alternate names?
   - Does either require anything of a platform that submits for hundreds of unrelated Tax IDs from one account, such as a reseller agreement, or a BAA naming each Practice?
4. **The state agencies (no call needed, a browser pass):**
   - The current Managed Care plan list in each of the 26 states, to replace the 2024 CMS file. Done for 24 of them and Florida on 2026-12-13; California and New York remain (§3, "State agency plan lists").

## 9. Answers from published sources, 2026-12-14 (#3372)

Settled on 2026-12-14, before contacting anyone, by reading Stedi's legal pages and eMedNY's own rules. No vendor or agency was asked. Questions that change no decision were dropped rather than asked: the tier arithmetic (§6 already shows both readings), the umbrella IDs (testable with an eligibility check in a production account's test mode at build time) and Claim.MD's vendor price (it matters only if Stedi fails).

- **Whose name is on enrollment forms Stedi signs.** DoulaCloud is the Customer. Stedi signs "on behalf of" the Customer and its "Designated Providers", the providers that "directly or indirectly use Customer's services through Stedi's platform" (https://legal.stedi.com/legal/payer-enrollment-authorization; Customer Agreement §11, https://legal.stedi.com/legal/customer-agreement). DoulaCloud warrants it "has obtained and will maintain all necessary consents and authorizations from each Designated Provider", must tell Stedi when one is withdrawn, and indemnifies Stedi for forms filed on its instructions (§14.3). Where a payer refuses a delegate, "the provider must sign the form directly" (https://www.stedi.com/blog/introducing-delegated-signature-authority-for-enrollment-forms). **For the build:** the Practice's consent to Stedi signing for it is a recorded act in DoulaCloud, with who and when.
- **New York's notarized certification.** eMedNY requires "a notarized Certification Statement ... for each enrolled Provider ID and ETIN combination", renewed yearly, with "an original, wet signature" (`ny-medicaid-claims-route.md` §(a) item 4). A notarized wet signature is the provider's own, so Stedi's delegated signing cannot cover it (inference). **Each doula signs and notarizes EMEDNY-490602 every year, naming Stedi's ETIN.** Stedi's ETIN, and whether Stedi pre-fills the form, come out of the first real enrollment and change no decision.
- **A reseller agreement for one account serving many Tax IDs: none needed.** Stedi names the shape: "the EHR creates one Stedi account and uses it to process transactions for all providers and practices" (https://www.stedi.com/blog/how-stedi-integrates-with-ehrs). The Customer Agreement permits use "to provide Customer's own products and services to its customers and other End Users" (§1) and bars only standalone access, "reselling raw API access or operating a white-labeled clearinghouse on the Services" (§9(a)(iv)). It requires submitting "only for healthcare providers that have authorized Customer" (§9(b)(vi)). The BAA is between Stedi, Inc. and the Customer only (https://legal.stedi.com/legal/baa), which matches `hipaa-role-on-the-claims-route.md`.
- **Whether DoulaCloud is an eMedNY "service bureau" that must enroll: no.** Every eMedNY enrollment rule turns on exchanging data with eMedNY itself: "Clearinghouses, Service Bureaus or any entity that intends to exchange electronic data with NYS Medicaid must be enrolled" (`ny-medicaid-claims-route.md` §(a)), and "Every entity that exchanges administrative health care transactions with eMedNY systems must be enrolled as a Trading Partner" (eMedNY CAQH-CORE companion guide, https://www.emedny.org/hipaa/5010/transactions/eMedNY_Transaction_Information_CAQH-CORE_CG_X12_version_5010.pdf). DoulaCloud exchanges nothing with eMedNY; Stedi does. What eMedNY checks on a claim is the provider side: "The billing provider's NPI, the group NPI, and the rendering provider's NPI" must be linked to the submitter's ETIN (https://www.emedny.org/info/etin/). DoulaCloud's identity appears nowhere in that check. Software vendors that route New York Medicaid through a clearinghouse, such as SimplePractice through its clearinghouse partner, have the provider enroll with the clearinghouse, not the vendor with eMedNY (lead, not read: SimplePractice's support site refused the fetch). If eMedNY ever read it otherwise, the cost is one $750 service-bureau enrollment in one state, not a change of route.

## Corrections to `claims-clearinghouses.md`

1. Its §7 says Stedi had New York confirmed and "the other 29 not checked", and that Claim.MD "is the only candidate confirmed to carry all 30 fee-for-service programs and all twelve New York plans". Stedi carries all 30 programs for 837P. It also carries CDPHP, Healthfirst, HIP/EmblemHealth, Independent Health and MetroPlus; UnitedHealthcare's New York plan is reached only by the umbrella `87726`, which is inference.
2. It says Stedi's enrollment requirement was "not shown on the page". It is in the public payer data. Stedi requires enrollment before the first 837P for New York Medicaid (`MCDNY`).
3. Office Ally and Availity: nothing read today changes that doc's findings, except that Stedi's fee-for-service enrollment list nearly matches Office Ally's (§2).

## What to do next

- California and New York have no current statewide plan list on the agency's site ("State agency plan lists", §3). Read California's directory county by county, and find New York's current list, before launching claims there.
- Recount "The short version" against the 2026-12-13 lists once California and New York are read.
- Open a free Claim.MD test account and a Stedi sandbox, and pull Claim.MD's authenticated payer list to fill its enrollment column.
- Recheck Stedi's public payer endpoint at build time; it is the same data its API serves.

## Sources

All read 2026-12-13.

- CMS Managed Care Enrollment by Program and Plan, 2024 — https://download.medicaid.gov/data/managed-care-enrollment-by-program-and-plan2024-table4.csv
- Claim.MD payer list (JSON) — https://www.claim.md/payer_list.json
- Claim.MD pricing — https://www.claim.md/pricing
- Claim.MD API reference (payerlist schema, enroll, webhooks) — https://api.claim.md/
- Claim.MD docs: API quickstart — https://docs.claim.md/docs/test-account-quickstart-guide
- Claim.MD docs: where to find the payer list ("Prime") — https://docs.claim.md/docs/where-can-i-find-the-payer-list
- Claim.MD docs: avg_era_enroll_days — https://docs.claim.md/docs/what-does-avg-era-enroll-days-mean-in-the-api-payer-list
- Claim.MD docs: enrollment links cannot be emailed — https://docs.claim.md/docs/can-enrollment-instructions-be-emailed-to-a-practice-through-an-outside-portal
- Claim.MD docs: changing vendors — https://docs.claim.md/docs/how-do-i-change-from-one-vendor-to-another-in-claimmd
- Claim.MD docs: ERA for an NPI on another account — https://docs.claim.md/docs/how-to-enroll-in-era-for-an-npi-already-associated-with-another-account
- Claim.MD docs: canceling an account — https://docs.claim.md/docs/how-to-cancel-a-claimmd-account
- Claim.MD docs: production API FAQs — https://docs.claim.md/docs/production-account-api-faqs
- Claim.MD docs: X12 status and acknowledgments — https://docs.claim.md/docs/which-x12-claim-status-and-acknowledgment-transactions-are-supported-by-claimmd
- Claim.MD docs: webhook and ERA — https://docs.claim.md/docs/does-the-claimmd-webhook-deliver-era-notifications
- Claim.MD docs: eligibility without pre-enrollment — https://docs.claim.md/docs/is-provider-pre-enrollment-required-for-eligibility-requests-submitted-via-the-api
- Stedi payer network page and its script — https://www.stedi.com/healthcare/network
- Stedi public payer list — https://payers.us.stedi.com/2024-04-01/public/payers
- Stedi pricing — https://www.stedi.com/pricing
- Stedi billing and pricing — https://www.stedi.com/docs/healthcare/billing
- Stedi account settings (BAA at upgrade) — https://www.stedi.com/docs/healthcare/account-settings
- Stedi integrated accounts — https://www.stedi.com/docs/healthcare/integrated-account-overview
- Stedi OAuth apps — https://www.stedi.com/docs/healthcare/oauth-apps
- Stedi: build an OAuth app — https://www.stedi.com/docs/healthcare/oauth-apps-setup
- Stedi transaction enrollment — https://www.stedi.com/docs/healthcare/transaction-enrollment
- Stedi transaction enrollment API — https://www.stedi.com/docs/healthcare/transaction-enrollment-api
- Stedi: get and correlate 277CAs and 835 ERAs — https://www.stedi.com/docs/healthcare/receive-claim-responses
- Stedi events and message schema — https://www.stedi.com/docs/healthcare/event-destinations-event-types
