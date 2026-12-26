# What backs each claims rule: a quoted source, a written answer, or an inference

**Read 2026-12-22, for [#3704](https://github.com/markgoho/doula-cloud/issues/3704)**, the first piece of [#3703](https://github.com/markgoho/doula-cloud/issues/3703). The tables, counts, answers and sources below are written from [`rules.json`](../../api/internal/payerrates/rules.json), which is the inventory. Change that file, then run `bun scripts/claims-rules.ts`.

## Adding or changing a rule

The api tests read `rates.json` and the Go code that makes, checks and sends a Claim, and fail on anything the inventory does not list. What each failure asks for:

- **"rates.json has X and no rule names it"**: add X to the `facts` of its rule, or write the rule.
- **"the claims code has X and rules.json does not list it"**: X is a number, a code or a refusal in the Go code. Add it to the `code` of its rule, or to `notRules` with the reason it is not one.
- **"what rates.json says under X is not what its rule was written for"**: a value changed. Read the source again, correct the rule, its quote and its tag, then set the new `pin` from the message.
- **"is inferred and acts on a Claim"**: find the sentence that states it, or get an answer, or write in `allowed` why it may stand and until when.
- **"was allowed as an inference until"** and **"was to be read again by"**: the date has passed. Do what the message says before you move it.
- **"sets an amount and has no shown words"**: a Practice reads this rule beside the amount on its Claim. Write `shown`: `as` is the label, `says` is the value, in the Voice of [`brief.md`](../design/brief.md), and `region` or `service` where the rule is about only one. A rule with `shown` needs a source or an answer, and its page needs a `checked` day in `rates.json`.

**What the tests cannot see.** Review has to catch a new rule of these kinds:

- one that is only the shape of the code: a check that is absent, `<` where `<=` belongs, one table read before another. 22 rules in the inventory are of this kind or are written in lowercase words, and no test notices when one changes: N11, N28, N31, N34, N37, N42, N49, N51, M5, M6, M8, M9, E1, E5, E9, E11, S2, S7, S9, S10, S12, S13;
- a code made of letters only and longer than one, such as the filing codes `MC` and `CI`, and a value that is a lowercase word;
- a bare 0 or 1 inside a function, unless it is given to a named field or to `AddDate`;
- the same value used a second time in the same function;
- a file outside the claims packages that imports none of them. `claimsPackages` in `rulescode_test.go` names the packages.

## How to read the tables

**Where** is a path under `api/internal/`. `rates.json` is `api/internal/payerrates/rates.json`; the `facts` of the rule in `rules.json` say where in it.

**Tag** says what backs the rule as the code applies it:

- **quoted**: the sentence that states the deciding fact was read in this pass, and is in the row.
- **answered**: the payer or program answered in writing, and the answer is in the row.
- **inferred**: no source states it. The row says what was found, and a question that is still open is in [Questions to ask](#questions-to-ask). A rule that a source contradicts is also inferred, because nothing backs it; its note says **Wrong** and names the ticket.
- **inferred, not read**: the source the file cites could not be opened by an automated reader in this pass. An earlier pass read it in a browser ([`medicaid-doula-fees.md`](medicaid-doula-fees.md)), and that reading is not a quotation.

**Scope** says what happens to the rule in another state:

- **generic**: it holds for any professional claim to any payer, or is DoulaCloud's reading of a national standard.
- **data**: it differs by payer, and it is already a value in `rates.json`.
- **hardcoded**: it differs by payer, and it is written in Go. Another state needs a code change.

`[...]` in a quote marks words left out. Quotes keep the source's words, drop its line breaks and page headers, and join a table cell that wraps.

## Counts

<!-- from rules.json: counts -->

| Table | Rules | quoted | answered | inferred | inferred, not read | Wrong |
|---|---|---|---|---|---|---|
| New York fee-for-service | 84 | 58 | 1 | 25 | 0 | 0 |
| New York Managed Care | 18 | 10 | 0 | 8 | 0 | 0 |
| Eligibility | 16 | 10 | 2 | 4 | 0 | 0 |
| Sending, responses and money | 23 | 16 | 3 | 4 | 0 | 0 |
| Reason codes | 37 | 37 | 0 | 0 | 0 | 0 |
| States with a rate | 63 | 51 | 0 | 6 | 6 | 0 |
| States with no rate | 18 | 6 | 0 | 9 | 3 | 0 |
| **All** | **259** | **188** | **6** | **56** | **9** | **0** |

"Wrong" is a part of "inferred". The 37 reason codes are translations of X12's list, so read the quoted total with them set aside: 151 of 222.

<!-- end -->

## Inferred rules that act on a Claim

Nobody has confirmed these, and a Claim goes out on them. Each one has a reason it may stand and a date after which the tests ask again. The other inferred rules are about payers no Claim can go to; giving one a `clearinghouse` in `rates.json` makes the tests ask for theirs.

<!-- from rules.json: allowed -->

| # | Rule | Why it may stand | Until |
|---|---|---|---|
| N7 | Which ZIPs are NYC | The state says the ZIP decides and names no list. HUD is the federal record of which county a ZIP is in, and nyc-zips.yml compares it each month. A wrong border ZIP changes the amount we expect, not the charge. Asked in Q-DOH-2. | 2027-03-31 |
| N8 | Any other ZIP is Rest of State | The fee schedule has two prices, so a ZIP outside the city has only this one. It changes the amount we expect, not the charge. Asked in Q-DOH-2. | 2027-03-31 |
| N9 | No modifier on either code | eMedNY's own sample of a paid T1032 has no modifier, and the fee schedule prints both codes without one. A missing one is a denial that names it, and the Claim can be sent again. | 2027-03-31 |
| N15a | A birth by video or phone goes with the place and the modifier of any other Visit by video or phone, and nothing on the Claim names the circumstance | The manual sends a birth under the exception to the telehealth policy, and that policy's place and modifier are what every other line by video or phone carries. The circumstance is kept here for the payer to ask about. | 2027-03-31 |
| N18 | No Claim is drafted for a payer with a limit the check does not count: one in a year, or a run of days or months, one in units of time, a shared pool or a dollar cap | All of New York's limits are for a pregnancy or a day and are counted, so nothing is left out for a payer a Claim goes to. A payer with any other limit gets no Claim. | 2027-03-31 |
| N24 | An office is 11, a hospital 21 with the Client admitted and 22 without, a birth center 25, and anywhere else 99 | These are the national definitions of the places, and New York pays in "hospital, clinic, or community settings". | 2027-03-31 |
| N26b | The day consent was first written down is what is compared, paper included, not the day the Client agreed or the day it was typed in. Consent first written down after the first Visit by video or phone does not open the later ones | The manual says nothing of a late note, so a late one stops every line and none is sent on a guess. Asked in Q-DOH-5. | 2027-03-31 |
| N26c | A Client under 18 consents to doula care by video or phone alone. No parent or guardian is asked for, and no Claim waits for one | No source says a parent must agree, and asking for one on a guess could tell a parent about a pregnancy a minor may lawfully keep private. Asked in Q-DOH-8. | 2027-03-31 |
| N27 | The Visit that was still going on the day the pregnancy ended is the birth, whichever day it started, unless a Staff member gave it a type | A Staff member can give the Visit a type, which overrides the times, and a Visit that could be either is held back instead of guessed (#3870). | 2027-03-31 |
| N28 | The date of service is the day the Visit starts, in the Practice's time zone; for a birth that started on an earlier day, it is the day of the birth | The draft names both days, and the birth is the day the doula has to be there for. Asked in Q-EMED-4. | 2027-03-31 |
| N30 | The taxonomy is 374J00000X | eMedNY says a taxonomy is not necessary, so New York fee-for-service does not depend on it. The code means doula in the national list, and Delaware's plan and Illinois print it. A payer that wants another says so in a rejection before it decides the Claim. | 2027-03-31 |
| N35a | A doula who has left the Practice is judged by the enrollment and group on file the day the Membership ended, on the date of service, for a correction, a resend and a first Claim alike | Every source read that names a date judges a provider on the date of service, and none says a later departure undoes care already given. Asked in Q-EMED-10. | 2027-03-31 |
| N40a | A doula who has left the Practice is not held to a current statement; the Claim shows that it was not checked | The edit asks for one active certification among the providers on the claim, and the group's own is checked. Refusing would stop every correction for care already given, on a paper the Practice cannot renew. The Claim names what was not checked. | 2027-03-31 |
| N40b | A statement must also cover the date of service of a Claim, a correction or a Claim sent again. A withdrawal and a status check are not held to it | It is the strict reading: it holds back a Claim the edit is described as refusing, says which day is not covered, and never sends one on a guess. Asked in Q-EMED-7. | 2027-03-31 |
| N42 | A contractor's work is billed through the group like an employee's | The manual takes a "member" with a written agreement and does not ask for employment. Whether a contractor is one is the open question in "A contractor in a group". Asked in Q-DOH-1. | 2027-03-31 |
| N44a | A written recommendation counts when it was signed on or before the first Visit of the pregnancy, under New York Medicaid, that no standing order covers. One recommendation covers one pregnancy and the year after it, and the one recorded last stands | Read strictly, a Client in care when an order ends could never be billed for again, which the manual does not say. A recommendation signed after an uncovered Visit stops every such line, so none is sent on a guess. Q-DOH-7 is deferred until an order ends without a renewal. | 2027-03-31 |
| N46f | The answer to a claim on paper comes with a Practice's electronic remittances only once the Practice has filed the Default ETIN Selection Form. The remittance enrollment through Stedi does not do it | Filing the form twice changes nothing, since a provider has one default ETIN. A Practice that does not file it gets the answer on paper and can enter it. | 2027-03-31 |
| N46d | A mailed Claim is counted from the day the Practice mailed it, on or after the last Visit and the day the delay ended and within the reason's days. One mailed by its last day can be recorded after that day | It only records what the Practice already did, and the screen states the stricter rule. A claim that arrives late is denied by the payer, and the Claim then shows that. | 2027-03-31 |
| N46e | A mailed Claim the payer has not answered can be mailed again under the same number, on a new original form and not a photocopy, within the reason's days and before the Claim's last day, and its standing counts from the newest mailing. It uses no resubmission | It only records what the Practice already did, and holds it to the stricter reading. If both arrive, the payer decides one and denies the other as a duplicate, and either answer finds the Claim by its number. | 2027-03-31 |
| N51 | What counts as one of the two | Counting an adjustment is the strict reading: it can stop a try the payer would still take, and never sends one it would not. Asked in Q-EMED-5. | 2027-03-31 |
| N52c | A Claim sent for the review still carries a delay reason, and its only days are the 60 from the cause | The Claim is denied whatever it carries, and that denial is what it is sent for. The review reads the documents, not the code, and the 60 days are the ones eMedNY prints for a claim this old. | 2027-03-31 |
| N52e | The review's answer comes by letter. A Claim it allowed waits for the payer's remittance and is not sent again. One it did not allow shows the day of the letter and nothing more | It records what the letter said and sends nothing. The letter tells the Practice if it has to do more, and a payment under the Claim's number is matched whenever it comes. | 2027-03-31 |
| N54a | A paid Claim that named another Doula or NPI takes no correction: it is withdrawn, then its Visits are billed on a new Claim. One that keeps the Doula and the NPI still goes as frequency 7 | A void and a new claim is a way New York takes in every case, while a replacement it does not take spends one of two corrections. The payment goes back until the new claim is paid. Asked in Q-EMED-12. | 2027-03-31 |
| N56a | A withdrawal the payer refused leaves the Claim as it was: it can be withdrawn again, naming the last paid version's number, or corrected | The payment still stands and no source limits the number of voids. The payer refuses a void it does not want, and that answer is shown and changes nothing. Asked in Q-EMED-14. | 2027-03-31 |
| N56b | A withdrawn Claim's Visits follow the payer's last answer: an acceptance frees them, and a later refusal puts them back. A Visit another Claim or Superbill took in between is not sent or issued until that withdrawal is accepted | It only holds care back: a Visit the payer still counts as paid is not billed a second time, and it is freed as soon as a withdrawal is accepted. | 2027-03-31 |
| M3 | Each plan takes T1032 and T1033 with no modifier | The manual gives these codes for the benefit in both programs. The Practice's contract with the plan has the plan's own, and a line can be corrected. Asked in Q-PLAN. | 2027-03-31 |
| M4 | Each plan pays for 8 visits, 1 in a day, and 1 birth, 30 minutes at least | The benefit is the same in both programs by the manual, and the limits are its limits. Asked in Q-PLAN. | 2027-03-31 |
| M5c | The other five plans have no time on file, so no last day is shown | Nothing is shown and nothing is refused, so no wrong date is given. Asked in Q-PLAN. | 2027-03-31 |
| M6a | A denied Claim to one of the other eight plans is not sent again until the plan's rule is in the file; a paid one is replaced, with no limit on tries | The Claim is held and says what to ask the plan, so nothing is sent on a guess. Asked in Q-PLAN. | 2027-03-31 |
| M7 | Records are kept 10 years from the service | It is the longer of the two periods found, so a record is kept too long at worst. Asked in Q-PLAN. | 2027-03-31 |
| M8 | The doula needs an enrollment with the plan, with the group's NPI on it where the Practice bills as a group | It is what New York asks for fee-for-service, and the plan pays only a doula who is enrolled there. Asked in Q-PLAN. | 2027-03-31 |
| M9 | A plan Claim does not need the New York Certification Statement | The statement is for eMedNY, and a plan's Claim never goes there. Asked in Q-PLAN. | 2027-03-31 |
| M12 | The id for the other 9: 141641028, 10323, 11315, 80141, 55247, 95308, 13265, 16146, 87726 | The carrier is right in each row, and an eligibility check for a real member answers under the same id before a Claim goes. Asked in Q-STEDI-1. | 2027-03-31 |
| E6 | A plan's name in the answer matches ours when one contains the other, from 8 letters | A name that does not match leaves the plan for the Practice to choose, and a match has to be of 8 letters. The first real answers will show each plan's spelling. Asked in Q-STEDI-2. | 2027-03-31 |
| E7a | Reject codes 58, 66, 68 and 73-75 mean the details do not match a member | Each of the six is a detail that did not match or was missing, by Stedi's list. The Practice is told to compare the card with the Client, and no Claim is stopped for good. | 2027-03-31 |
| E9 | The Client's name and birth date go out as the payer last spelled them | The payer's own spelling is the one it matches on, and it came from the payer. Asked in Q-STEDI-2. | 2027-03-31 |
| E14 | An eligibility check to New York fee-for-service needs the statement of the provider it names: the group's, or the individual doula's | Whether the statement is needed depends on how Stedi sends the check, asked in Q-STEDI-5. Until then the check is refused before it is asked, so it is not charged for, and the Practice needs the same statement before any Claim can go. | 2027-03-31 |
| S5a | Where the payer paid zero and no status answer says denied or paid, what it said by phone settles the Claim until it sends an answer. The call moves no deadline | It is asked only after a status check that did not settle it, or of a payer that takes none, and it is shown as spoken. A wrong answer is replaced by the payer's next one, and the payer refuses a send that does not fit. | 2027-03-31 |
| S10a | An acceptance from a clearinghouse (sender AY) is not the payer's answer. One from the payer (PR), or with no sender named, is. A rejection from either is a refusal | The two codes are Stedi's own list. A payer's acknowledgment that names no sender still counts as its answer, as it did before. | 2027-03-31 |
| S11a | An acknowledgment in category A4 or E is a refusal too, and anything else means the payer has the Claim | A4 says in X12's words that the claim was not taken. The E group is about a request with no answer about a claim; reading it as refused shows the Claim for a person to look at. | 2027-03-31 |
| S19 | The registry's name for the billing NPI is the billing name or the doula's own, and for a doula's own NPI the doula's. One that is not is shown first, with a way to go on | A difference is never a refusal: the person is shown both names and may go on. | 2027-03-31 |

<!-- end -->

## New York Medicaid, fee-for-service

### Codes, rates and regions

<!-- from rules.json: ny-codes -->

| # | Rule | Where | Source | Quote | Tag | Scope | Note |
|---|---|---|---|---|---|---|---|
| N1 | A perinatal visit is T1032 | rates.json | [FS] | "Perinatal Service: Prenatal or postpartum doula support (minimum of 30 minutes)", in the T1032 row | quoted | data |  |
| N2 | The birth is T1033 | rates.json | [FS] | "Labor and Delivery: In-person doula support during labor and birth (no time minimum, must be present for the birth)", in the T1033 row | quoted | data |  |
| N3 | T1032 pays $93.75 in NYC and $84.37 elsewhere | rates.json | [FS] | "NYC: $93.75 per visit Rest of State: $84.37 per visit" | quoted | data |  |
| N4 | T1033 pays $750 in NYC and $675 elsewhere | rates.json | [FS] | "NYC: $750.00 Rest of State: $675.00" | quoted | data |  |
| N5 | The rates start 2024-03-01 | rates.json | [PM] §13.6, §4 | "The FFS doula services fee schedule is effective March 1, 2024." | quoted | data | The [first posted schedule](https://www.emedny.org/ProviderManuals/Doula/PDFS/Doula_Fee_Schedule__2024-1.xlsx), published March 15, 2024, has the same prices as today's; that they never changed is read from the matching copies. [State Plan Amendment 24-0003](https://www.health.ny.gov/regulations/state_plans/status/non-inst/approved/docs/app_2024_03_25_spa_24-03.pdf), approved March 25, 2024, says "Effective January 1, 2024", and the benefit began on March 1 |
| N6 | The Client's ZIP picks the region, not the Practice's | rates.json, payerrates/claimsfacts.go, claim/draft.go | [DOH-2026-12-17] | "The Medicaid Member's zip code determines the reimbursement rate for doula services claims." | answered | data | [#3702](https://github.com/markgoho/doula-cloud/issues/3702) |
| N7 | Which ZIPs are NYC | rates.json | [HUD], and [ZIP] for the 27 ZIPs HUD leaves out | none; both files list counties, not prices | inferred | data | From HUD's 2026 quarter 3 since [#3709](https://github.com/markgoho/doula-cloud/issues/3709), compared with HUD's newest quarter each month by `nyc-zips.yml` ([#3892](https://github.com/markgoho/doula-cloud/issues/3892)). A ZIP in several counties goes to the one with the most residential addresses; that rule is ours. Q-DOH-2 |
| N8 | Any other ZIP is Rest of State | rates.json | [FS] | "Rest of State" | inferred | data | The two prices leave no third place inside the state. A Client living outside New York is not addressed. Q-DOH-2 |
| N9 | No modifier on either code | rates.json | [BG], [ePACES] | "If the Procedure Code requires the addition of modifiers" | inferred | data | The fee schedule prints no modifier. eMedNY's own sample, [ePACES] slides 64 and 66 to 74, bills T1032 with all four modifier boxes empty and is answered "The claim/line has been paid"; the slides are pictures, so a job cannot read those words. The only modifier it names is for telehealth. It has no T1033 sample, and no document says in words that none is needed |

<!-- end -->

### Limits

<!-- from rules.json: ny-limits -->

| # | Rule | Where | Source | Quote | Tag | Scope | Note |
|---|---|---|---|---|---|---|---|
| N10 | 8 perinatal visits and 1 birth in a pregnancy | rates.json, claim/check.go | [PM] §13 | "The Medicaid-enrolled doula services provider may be reimbursed for up to eight perinatal visits and one labor and delivery encounter per pregnancy." | quoted | data |  |
| N11 | A new pregnancy starts the count again | claim/check.go | [PM] §4 | "their eligibility for doula services will start over with the new pregnancy but unused perinatal visits from the prior pregnancy will not carry over" | quoted | data | How the code decides two Engagements are one pregnancy is ours: see [Our own choices](#our-own-choices) |
| N12 | A perinatal visit is at least 30 minutes | rates.json, claim/check.go | [PM] §13.2.1 | "Each perinatal visit must be at least 30 minutes of direct interaction with the Medicaid member to be reimbursed." | quoted | data |  |
| N13 | A Visit goes on a Claim only once it is over, so one that is not kept is not billed | claim/visits.go, claim/draft.go, claim/send.go | [PM] §13.2.1 | "Reimbursement is not available for doula service visits/appointments that are not kept." | quoted | generic | A Visit whose planned time has passed looks over. A perinatal one that was not kept has no recorded length, and N12 refuses it. A birth needs its attestation |
| N14 | Two visits in a day are paid only as one perinatal visit and one birth, so a second perinatal visit in a day is refused | rates.json, claim/check.go | [PM] §13.2.3 | "Multiple visits are not allowed in the same day except for the following instances: A perinatal doula visit occurs early in the day, and a Labor & Delivery doula visit occurs later in the day" | quoted | data | The manual lists the reverse order too, so the order is not checked. A second birth in the day is past N10's one in a pregnancy |
| N15 | A birth by video or phone is not sent until a person states which circumstance let it happen: illness, emergency or precipitous birth | rates.json, claim/exception.go | [PM] §11, [TH] §10.7 | "Must be provided to the Medicaid member in-person except in extenuating circumstances, such as illness, emergency or precipitous birth, in which case the current telehealth policy will apply." | quoted | data | The line keeps the statement with who made it and when. "Such as" leaves room for another circumstance, and the choices are the three the manual names. Built by [#4018](https://github.com/markgoho/doula-cloud/issues/4018) |
| N15a | A birth by video or phone goes with the place and the modifier of any other Visit by video or phone, and nothing on the Claim names the circumstance | rates.json, claim/exception.go | [PM] §11, [BG] field 16A | "in extenuating circumstances, such as illness, emergency or precipitous birth, in which case the current telehealth policy will apply."; "only when the condition being treated is related to an emergency" | inferred | data | The emergency box is for the condition treated, not for why the doula was on video or the phone. No source names T1033 beside a modifier, or says outright that keeping the circumstance in the record is enough. An accepted reading, with no question pending |
| N16 | A licensed practitioner attended the birth, and the doula attests to it | rates.json, claim/check.go, claim/view.go | [PM] §13.2.2 | "A licensed perinatal services provider must be in attendance for the doula to be reimbursed." | quoted | data | A payer with no `birthAttestation` gets no refusal and no button |
| N17 | The 12 services that are not covered | rates.json | [PM] §9 | "Group doula services or group classes", one of the manual's 12 | quoted | data | All 12 were compared with the manual's list and match |
| N18 | No Claim is drafted for a payer with a limit the check does not count: one in a year, or a run of days or months, one in units of time, a shared pool or a dollar cap | rates.json, claim/check.go, claim/draft.go | none | none | inferred | hardcoded | [#4531](https://github.com/markgoho/doula-cloud/issues/4531) counts the rest. The check counts Visits in a pregnancy and in a day, and the least minutes of each. `Billable` in the rates package refuses the rest, and a test fails when a payer with a clearinghouse id has one. A limit under `unmodeled` stops no Claim and says why in `because` ([#4534](https://github.com/markgoho/doula-cloud/issues/4534)). [#3872](https://github.com/markgoho/doula-cloud/issues/3872) |

<!-- end -->

### What goes on a line

<!-- from rules.json: ny-line -->

| # | Rule | Where | Source | Quote | Tag | Scope | Note |
|---|---|---|---|---|---|---|---|
| N19 | Z32.2 and Z32.3 are the only diagnoses | rates.json, claim/claim.go, claim/correct.go | [BG] | "Include ICD-10-CM diagnosis code Z32.2 or Z32.3 as appropriate." | quoted | data | Michigan asks for Z33.1 and Z39.2, Washington for Z39.2 after the birth. A payer that names no codes gets no Claim |
| N20 | Z32.2 before and at the birth, Z32.3 after | rates.json, claim/draft.go | [PM] §14, [FS] | "Z32.2 (prenatal/ pregnancy) or Z32.3 (postpartum)" in the T1032 row; "Z32.2" in the T1033 row | quoted | data | The fee schedule prints both on the T1032 row without the words in brackets. Oklahoma prints the same split |
| N21 | Units are 1 on every line | claim/draft.go | [BG] | "Enter '1' as the number of units." | quoted | hardcoded | [#4529](https://github.com/markgoho/doula-cloud/issues/4529) fills units from the length of the Visit. Wrong for a payer that bills by 15 minutes, as 17 payers in the file do |
| N23 | A Visit at the Client's home is place of service 12 | rates.json | [BG] | "(E.g. 12 - patient's home)" | quoted | data | A Visit says where it happened, and a Claim is refused until it does. Built by [#3865](https://github.com/markgoho/doula-cloud/issues/3865) |
| N24 | An office is 11, a hospital 21 with the Client admitted and 22 without, a birth center 25, and anywhere else 99 | rates.json | [PM], [BG] field 24B | "Medicaid reimbursement is available for doula services provided in the hospital, clinic, or community settings."; "This two-digit code indicates the type of location where the service was rendered" | inferred | data | New York prints no code for these. They are the national definitions in the [CMS place of service code set][CMS-POS]. An accepted reading, with no question pending. Built by [#3865](https://github.com/markgoho/doula-cloud/issues/3865) |
| N25 | A correction may name any place the payer's file names, 02 and 10 among them | rates.json, claim/correct.go, claim/view.go | [TH] | "On professional claims, place of service (POS) "02", "10", or "11" must be coded to document the location of the NYS Medicaid member during the telehealth visit." | quoted | data | Built by [#3865](https://github.com/markgoho/doula-cloud/issues/3865) |
| N26 | A perinatal visit by video or phone is place 10 with the Client at home and 02 away from it, with modifier 95 for video and 93 for phone | rates.json | [PM], [TH] | "Can be administered in-person or via telehealth according to current Medicaid telehealth policy."; "95 and GT indicate audio-visual telehealth. Both modifiers are allowable per NYS Medicaid FFS guidance"; "All audio-only claims and encounters must include the "93" or "FQ" modifier unless modifiers are not allowable"; "POS "2" and "10" are always allowable, although in many instances, POS "11" pays at the higher rate so we encourage providers to use that to ensure proper reimbursement per payment parity statute, as applicable." | quoted | data | The manual says "must" for the place and for the phone modifier, and "allowable" for the video one. [TH] §9.2 says "This guidance applies to all professional claims for telehealth services; place of service codes are not specific to certain modalities or procedure codes.", so T1032 is taken in with the rest. No source prints T1032 beside a modifier, and a plan may add to the rule. A phone visit shows a warning with the manual's conditions for one. Built by [#3865](https://github.com/markgoho/doula-cloud/issues/3865). Decided on December 26, 2026 ([#4618](https://github.com/markgoho/doula-cloud/issues/4618)): a visit by video or phone is never sent as place 11. [TH] §9.3 also says "Providers who would report POS 11 if the visit had been in person should report POS 11 on the telehealth claim to ensure proper reimbursement.", but its reason is a higher rate, and [FS] prints one price per region and none by place, so 11 pays a doula no more |
| N27 | The Visit that was still going on the day the pregnancy ended is the birth, whichever day it started, unless a Staff member gave it a type | claim/service.go, visit/type.go | [FS], [DM] | "must be present for the birth"; "The period of attendance at delivery is limited to the visit which results in the actual delivery of the infant." | inferred | hardcoded | It reads the Visit's own record and not a payer's rule. A payer with other services is [#4532](https://github.com/markgoho/doula-cloud/issues/4532). The sources name the visit that results in the delivery, and nothing on a Visit says that. The times are our stand-in, and a Staff member can say otherwise on the Visit. The second quote is from the pilot's manual. Built by [#3870](https://github.com/markgoho/doula-cloud/issues/3870) |
| N28 | The date of service is the day the Visit starts, in the Practice's time zone; for a birth that started on an earlier day, it is the day of the birth | visit/type.go, claim/service.go | [BG] | "Enter the date on which the service was rendered in the format MM/DD/YY." | inferred | generic | One date and no range: the guidelines leave the from-and-through fields blank for a doula. No source says which day a birth that crosses midnight takes. The day of the birth is chosen because T1033 is paid for being present at the birth. The draft names both days, and a denial over the date of service is shown as one. Built by [#3870](https://github.com/markgoho/doula-cloud/issues/3870). Q-EMED-4 |
| N29 | The charge is the Practice's customary charge, and a Claim with none is not sent | claim/submission.go, claim/check.go, claimcharge/claimcharge.go | [BG] | "The Amount Charged may not exceed the provider's customary charge for the procedure." | quoted | generic | Was wrong until [#3705](https://github.com/markgoho/doula-cloud/issues/3705): the charge was the rate we expected, which hid an underpayment. A charge below the payer's rate shows a warning |
| N30 | The taxonomy is 374J00000X | claim/submission.go | [NUCC], [EMEDNY-2026-12-24] | "Nursing Service Related Providers", "Doula", in the 374J00000X row | inferred | generic | The code means doula. eMedNY says New York does not need one to bill, and has not said that sending it does harm. It is sent on every Claim, to plans and other states too: Delaware's plan and Illinois print the same code |
| N31 | One line for each Visit, and the doula's NPI on each | claim/submission.go | [PM] §13.1.2 | "The Medicaid provider number of the doula who provided the services; and, The Medicaid provider number of the group" | quoted | generic | The sentence is about a group. For an individual doula the billing provider is the doula, and the line names no other: N37. Until the send the line names the doula the Visit is with now, on a correction too, because a replacement states the whole claim again; a withdrawal names the doula of the version it withdraws. [#4079](https://github.com/markgoho/doula-cloud/issues/4079). A paid Claim that named another doula takes no correction: N54a |
| N32 | Medicaid is billed as the first payer | rates.json, clearinghouse/stedi.go | [BG] | "Providers of doula services are not required to bill other insurance or Medicare before Medicaid." | quoted | data | The same document says "Medicaid is always the payer of last resort." 18 NYCRR 540.6(e)(7) agrees with the first sentence for prenatal care. The code tells no payer about other coverage, and a payer that does not state `billedFirst` gets no Claim |
| N33 | The provider accepts assignment, and signatures are on file | clearinghouse/stedi.go | [447.15] | "accept, as payment in full, the amounts paid by the agency" | quoted | generic | Assignment is quoted. The signatures are the Practice's to keep; #3461 records the choice |

<!-- end -->

### Who may bill

<!-- from rules.json: ny-who -->

| # | Rule | Where | Source | Quote | Tag | Scope | Note |
|---|---|---|---|---|---|---|---|
| N26a | A Client's consent to telehealth is on record, first written down by the day of the first Visit by video or phone, before one is sent | rates.json, claim/telehealth.go, client/telehealth.go | [TH] §8 | "Written consent by the NYS Medicaid member is not required, but the provider must document informed consent in the chart of the patient before or during the first visit in which"; "Although some providers may choose to document informed consent to receive telehealth services using a form, it is not necessary to use a specific form." | quoted | data | Fee-for-service only. §9.19 sends a plan's documentation questions to the plan: "Questions regarding MMC reimbursement or documentation requirements should be directed to the MMC Plan of the enrollee." The chart is the Client's record, so one consent covers every Engagement. No other payer in the file sets a telehealth consent rule of its own. [#4071](https://github.com/markgoho/doula-cloud/issues/4071) |
| N26b | The day consent was first written down is what is compared, paper included, not the day the Client agreed or the day it was typed in. Consent first written down after the first Visit by video or phone does not open the later ones | rates.json, claim/telehealth.go | [TH] §8, [504.3] | "must document informed consent in the chart of the patient before or during the first visit in which telehealth services are provided."; "to prepare and to maintain contemporaneous records demonstrating its right to receive payment" | inferred | data | A doula can note consent on paper at the Visit and type it in later, so the record keeps the day the Client agreed, the day it was first written down and the moment it was typed in. No source says what happens to later visits; the manual names only the first. Decided on December 26, 2026 on [#4618](https://github.com/markgoho/doula-cloud/issues/4618), built by [#4865](https://github.com/markgoho/doula-cloud/issues/4865). Q-DOH-5. `first-visit` is the only day the check compares with, and the rates file takes no other |
| N26c | A Client under 18 consents to doula care by video or phone alone. No parent or guardian is asked for, and no Claim waits for one | rates.json, claim/telehealth.go, client/telehealth.go | [TH] §8, [PHL2504] subdivisions 1 and 3, [MINOR-FAQ] 1.1 and 2.0 | "Where the NYS Medicaid member is a minor and the service requires parent/guardian consent"; "Any person who is pregnant may give effective consent for" "medical, dental, health and hospital services relating to prenatal care."; a person who "is the parent of a child or has married" may consent "and the consent of no other person shall be necessary." "A minor or youth may consent to any type of treatment if they are pregnant, parenting, or married."; "A youth's verbal assertion that they are pregnant, parenting, married" [...] "is sufficient for youth to consent to their own care." None names doula care | inferred | data | The subdivisions and the FAQ cover a minor who is pregnant and a minor with a living child, so only one with no living child rests on an inference: neither covers a minor whose pregnancy ended with no living child, and the section names no labor, postpartum or support service. The statute is about medical, dental, health and hospital services, and [PM] §3 calls doula care "non-medical support", so nothing found says that doula care requires a parent's consent at any age. The FAQ was written for the runaway and homeless youth law. The statute was read in the New York State Senate's copy, revised August 8, 2025. Q-DOH-8. [#4215](https://github.com/markgoho/doula-cloud/issues/4215) `alone` is the only value the rates file takes, so a state that wants a parent's consent needs that built before its rule can be entered |
| N34 | A Practice that bills as a group is the billing provider, with the group's NPI and EIN | claim/submission.go | [PM] §13.1.2 | "The Medicaid-enrolled doula-only group or multi-professional group may serve as the billing provider when the doula providing the services is enrolled in Medicaid and affiliated with that group." | quoted | generic |  |
| N35 | The doula has an active enrollment on the date of service | programenrollment/programenrollment.go, claim/check.go | [PM] §13.3.1 | "All doulas must be enrolled in Medicaid as a fee-for-service/billing provider to bill Medicaid for their services" | quoted | generic | 42 CFR 455.410(b) asks the same of every state |
| N35a | A doula who has left the Practice is judged by the enrollment and group on file the day the Membership ended, on the date of service, for a correction, a resend and a first Claim alike | programenrollment/programenrollment.go, claim/departed.go | [OPR], [OSC-72], [EEKB] edit 00164 | "This Provider was Not Certified/Eligible to be Paid For this Procedure/Service on this Date of Service"; "Formally remind facilities not to delete affiliations with providers in eMedNY who are no longer affiliated with the facility in order to maintain a record of the affiliation."; "The individual provider (Rendering Provider) indicated on the claim is not a member of the Group Provider (Billing Provider) indicated on the claim." | inferred | generic | The first two judge the date of service, and are about ordering, prescribing, referring and attending providers. Edit 00164, updated February 7, 2014, is about a rendering provider in a group and names no date. [#4066](https://github.com/markgoho/doula-cloud/issues/4066). Q-EMED-10 |
| N36 | Where the Practice bills as a group, the doula is affiliated with it | rates.json, programenrollment/programenrollment.go | [PM] §13.1.2 | "affiliated with that group" | quoted | data | The Practice bills as a group when its billing NPI is no member's own NPI, never by how many doulas it has. [#3869](https://github.com/markgoho/doula-cloud/issues/3869) |
| N37 | A doula who bills as an individual needs no group, and is the billing provider on the claim | programenrollment/biller.go, claim/submission.go | [PM] §13.1.1 | "The enrolled doula is the billing provider." | quoted | data | Known by the billing NPI being that doula's own. Changes [#3382](https://github.com/markgoho/doula-cloud/issues/3382) §1, item 2. [#3869](https://github.com/markgoho/doula-cloud/issues/3869) |
| N37a | An individual doula's NPI bills only for that doula's own Visits | rates.json, programenrollment/programenrollment.go | [PM] §13.4, §13.3.2 | "they are required to have rendered the service, certify as such, and utilize their individual provider number"; "An individual's Medicaid provider number may not be used to bill for services performed by other group members." | quoted | data | A second doula's Visit is held back until the Practice enters a group's NPI. [#3869](https://github.com/markgoho/doula-cloud/issues/3869) |
| N38 | Revalidation is due on a date the Practice enters | programenrollment/programenrollment.go | [PM] §18.4 | "every five years" | quoted | generic | The code asks for the date and assumes no interval |
| N39 | A Certification Statement lasts one year, and its last good day is the day before the anniversary | rates.json, programenrollment/statement.go | [ETIN], [MU-2010] | "ETIN certifications need to be certified every year."; "the new certification date will be 1 year from the date on the form"; "If the certification is not renewed annually, claims and other transactions will be rejected on the expiration date." | quoted | data | The year runs from the form's "As of" date, or from the day it is processed where that is blank, so the screen asks for the earlier of that date and the date signed. It expires on the anniversary, and eMedNY rejects from that day on, so the anniversary itself is not covered. One year is the only length the rates file takes, because the view `certification_statements_due` counts one too. One payer at most can ask for a statement, because a recorded date does not say which payer it is for |
| N40 | A statement must be current on the day a Claim, a correction, a withdrawal or a status check is sent | rates.json, programenrollment/statement.go, claim/statement.go | [ETIN], [TPG] §3.2 | "In order to have access to any electronic transaction with eMedNY, the ETIN has to be up to date and active."; "NYS DOH requires the Billing Provider to be currently certified with the ETIN submitted in NM109 of loop 1000A." | quoted | data | Was wrong until [#3867](https://github.com/markgoho/doula-cloud/issues/3867), which reverses [#3382](https://github.com/markgoho/doula-cloud/issues/3382) §1, item 3. The date of service is a second rule: N40b |
| N40a | A doula who has left the Practice is not held to a current statement; the Claim shows that it was not checked | claim/departed.go, programenrollment/statement.go | [TPG] §3.2, [OSC] pages 11 and 12 | "NYS DOH requires the Billing Provider to be currently certified with the ETIN submitted in NM109 of loop 1000A."; "Another edit denies a claim if there is no active ETIN affiliation with at least one of the following types of providers"; "this edit uses the date of service to determine whether the ETIN affiliation is active." | inferred | hardcoded | It acts only for a payer with a `certificationStatement`, and one payer at most has one. A second payer's rule for a doula who has left is read when it is added. The sentence in [TPG] names the billing provider, which for a group is not the doula. The edit in [OSC] looks at the supervising, rendering and billing providers and asks for one that is active on the date of service, so a former doula's lapsed statement should not stop a claim while the group's own is active. [OSC] also describes an edit that wants "the ETIN and provider combination on a claim to be valid on the date of service" and does not say which provider, and it names no adjustment or void. The Practice cannot renew the doula's. The group's own is still checked: N41. An accepted reading, with no question pending. [#4066](https://github.com/markgoho/doula-cloud/issues/4066) |
| N40b | A statement must also cover the date of service of a Claim, a correction or a Claim sent again. A withdrawal and a status check are not held to it | rates.json, programenrollment/statement.go, claim/statement.go | [OSC] pages 11 and 12 | "one edit requires the ETIN and provider combination on a claim to be valid on the date of service"; "this edit uses the date of service to determine whether the ETIN affiliation is active." | inferred | data | The edit is quoted. That a renewal does not reach back over a gap is not stated. A statement can be dated "anytime within the past 11 months" ([ETIN]), so one dated on or before the day closes the gap, and one dated after it is taken not to. Every date is kept, so an earlier statement still covers its own year. A withdrawal asks for no payment for the day. [#4000](https://github.com/markgoho/doula-cloud/issues/4000). Q-EMED-7 |
| N41 | A group that bills has a statement of its own, held to N40 and N40b beside the doula's | rates.json, programenrollment/statement.go, claim/check.go | [TPG] §2.2.2, [PAE], [ETIN] | "A notarized Certification Statement must be submitted for each enrolled Provider ID and ETIN combination."; "The Billing Provider is not certified with the Electronic Transmitter Identification Number (ETIN)."; "These “Front-end” rejections stop the claims from being adjudicated or paid." | quoted | data | Was missing until [#3999](https://github.com/markgoho/doula-cloud/issues/3999). The rejection comes before the edit of which [OSC] says "If the rendering provider's ETIN is present on the claim and passes the affiliation check, the billing provider's ETIN affiliation does not need to pass the check." That the doula in a group needs one too is [ETIN]: "The billing provider's NPI, the group NPI, and the rendering provider's NPI." For an individual the doula is the billing provider and there is no group. |
| N42 | A contractor's work is billed through the group like an employee's | programenrollment/programenrollment.go | [PM] §13.3.1, [MIDWIFE] §20.2, [PHYSICIAN] | "Members of the group will either be owners, members or managing employees."; for midwives and physicians, "Members of the group will either be principals (associates), employees, independent contractors or a combination of the above." | inferred | hardcoded | A Practice bills as one group or one person whoever it pays, and Q-DOH-1 has not said that a contractor differs. It would become a fact of `billingProvider` if the answer does. Two other New York manuals name independent contractors as members of a group, and the doula manual does not. See [A contractor in a group](#a-contractor-in-a-group). Q-DOH-1 |
| N43 | The doula needs an NPI on file | claim/check.go | [PM] §13.3.2 | "Where a group provider number is used on the Medicaid claim, the individual provider of care must be identified." | quoted | generic |  |
| N44 | From 2024-06-10 through 2027-06-09 a standing order stands in for a recommendation; a Visit on any other day needs a written one on record, with the practitioner's name, license number and the day it was signed, or its Claim is not sent | rates.json, payerrates/claimsfacts.go, claim/recommendation.go, client/recommendation.go | [PM] §12.1, §12.2, §12.3, [SO] | "Doula services are a preventative health service, and as such, must be recommended by a physician or other licensed practitioner of the healing arts"; "recommendation for doula services includes the following", which lists "Medicaid member's first and last name.", "Medicaid member's date of birth.", "Licensed practitioner's first and last name.", "Licensed practitioner's license number.", "Date of recommendation; and", "Licensed practitioner's signature."; "A standing order for doula services has been issued as of June 10, 2024 by the New York State Commissioner of Health."; "Effective Date of Order: June 10, 2026"; "This non-patient-specific standing order shall remain in effect for one year." | quoted | data | The last two quotes are the order in effect now, a reissue. One year from June 10, 2026 is read as ending with June 9, 2027. The days before it rest on the manual, which in March 2026 still says "On and After June 10, 2024". A renewed order is a new row. A Claim names no ordering provider: [BG] says "Leave this field blank." for Name of Referring Physician, 2310A NM1. A test fails until a person has read the order's page 45 days before its last day, 14 days before it, and after it. The Client's name and date of birth are on the Client's record already, and the signed paper stays with the Practice. A Managed Care plan takes the rule from the program with the standing orders. Built by [#4201](https://github.com/markgoho/doula-cloud/issues/4201) and [#4085](https://github.com/markgoho/doula-cloud/issues/4085) |
| N44a | A written recommendation counts when it was signed on or before the first Visit of the pregnancy, under New York Medicaid, that no standing order covers. One recommendation covers one pregnancy and the year after it, and the one recorded last stands | rates.json, claim/recommendation.go | [PM] §12.2, §12.3, Appendix A | "You must obtain a recommendation prior to the initiation of doula services for the services to be covered by Medicaid"; "for the duration of the pregnancy and up until 12 months postpartum."; "or use the standing order in place of the individual licensed practitioner recommendation requirement." None says what a Client needs whose care began under an order that has since ended | inferred | data | The order stood in for the paper from the first Visit to the order's last day, so the paper is asked for by the first Visit after it. For a Client with no Visit under an order that is the first Visit of all. The same pregnancy is the window the Visit limits use, 300 days. What a Client needs once an order has ended is Q-DOH-7, which is deferred: the order in force runs to June 9, 2027 |

<!-- end -->

### Time limits, corrections and records

<!-- from rules.json: ny-time -->

| # | Rule | Where | Source | Quote | Tag | Scope | Note |
|---|---|---|---|---|---|---|---|
| N45 | A Claim goes within 90 days of the date of service | rates.json, payerrates/claimsfacts.go | [BG] | "claims must be submitted within 90 days of the Date of Service unless acceptable circumstances for the delay can be documented." | quoted | data |  |
| N46 | After 90 days a Claim or a correction goes only with a delay reason code the sender chose, and that reason has its own days: 30 for 1, 2, 3, 4, 7, 8 and 15, 60 for 9 and 11 | rates.json, claim/late.go | [GB], [DF], [TG] | "HIPAA mandates that any claim submitted beyond the timely filing limit must include a numeric delay reason code."; "It is the provider's responsibility to determine and report the appropriate delay reason code." | quoted | data | Was wrong until [#3864](https://github.com/markgoho/doula-cloud/issues/3864). 1 is for a first claim only, 9 is "invalid for adjustments" and not for a claim denied for lateness. 2, 3, 7, 11 and 15 go on paper (N46a, N46b, N46c); 5, 6 and 10 do not fit a doula's claim. "If none of the acceptable delay reasons apply, the claim is not payable." After a denial, 4 and 8 are taken to be open for their own 30 days even past the 60: edits 02160 and 02163 in [EEKB], updated September 12, 2024, list what makes them invalid, and an earlier denial is not on the list. **A reading, not a quote:** [540.6] still says a claim "not correctly resubmitted within 60 days" is not valid |
| N46a | A professional claim over 90 days old with delay reason 2, 3, 11 or 15 goes on paper, never electronically | claim/mailing.go, claim/late.go | [ED-23], [ED-3], [ED-11], [ED-15], [DF] | "Professional and Dental claims with dates of service over 90 days old, submitted with Delay Reason 2 “Litigation”, cannot be electronically submitted and must be on paper claim forms"; "Effective 2/15/2018, All claims (except clinic and inpatient) with dates of service over 90 days old, submitted with Delay Reason 3 “Authorization Delay” cannot be electronically submitted"; "Professional and Dental claims with dates of service over 90 days old, submitted with Delay Reason 11 “Other” cannot be electronically submitted"; "Effective June 1, 2023, claims with dates of service over 90 days old, submitted with Delay Reason 15 “Natural Disaster”, cannot be electronically submitted" | quoted | data | Read 2026-12-23 for [#4040](https://github.com/markgoho/doula-cloud/issues/4040). [DF] says the same of professional claims: "delay reason code 11, for professional claims only, are required to be billed on paper." 11 D and E do not fit a doula's claim. DoulaCloud sends nothing: it shows what to mail and records who mailed it and when |
| N46b | A claim on paper uses form 150003 with its own Delay Reason Code Form, one box marked, and goes to PO Box 4601. The Claim's number goes in field 32, and a correction has X in box A with the paid claim's number | claim/mailing.go | [GP837], [FOD-7001], [GB], [BG] | "must use the New York State eMedNY-150003"; "Attach an eMedNY Delay Reason Code form to each claim form directly behind the claim form and before any supporting documents"; "Please select ONLY one"; "This field can accommodate up to 20 alphanumeric characters and will be returned on the Remittance Advice."; "If submitting an adjustment (replacement) to a previously paid claim, enter ‘X’ in the ‘A’ box." | quoted | data | The form comes from the call center, 1-800-343-9000. [GP837]: "Providers who have a valid ETIN for the submission of electronic claims do not need an additional ETIN for paper submissions." The Certification Statement still has to be on file, so a lapsed one holds a mailing too |
| N46f | The answer to a claim on paper comes with a Practice's electronic remittances only once the Practice has filed the Default ETIN Selection Form. The remittance enrollment through Stedi does not do it | claim/mailing.go | [TPG] §2.2.2 and §7.2.1, [DEF-ETIN] | "Medicare Crossover claims and paper claims come to eMedNY without an ETIN for remit routing. In order to route the remits for these claims, providers must have a designated Default ETIN"; "You must select a default ETIN to identify where remittances for these types of claims are to be routed"; "You can only have ONE default ETIN per MMIS/NPI."; "You must complete a certification statement for the ETIN entered"; "Have the ETIN entered on this form set up for PDF or Electronic Remittances." | inferred | data | That paper claims need a default ETIN, and the form that sets it, are quoted. That the enrollment does not set it is read from two documents that disagree: [TPG] speaks of a "default ETIN option" on the Electronic Remittance Request Form, and that form, EMEDNY-700201 of November 2023, has no such field. No eMedNY or Stedi page says what Stedi's enrollment selects. The ETIN to name is the one on the Certification Statement, since the form takes no other, and it has to be set up for remittances first. The form takes "UP TO 14 BUSINESS DAYS". Q-STEDI-3, which Stedi support was still checking on December 24, 2026. Built by [#4234](https://github.com/markgoho/doula-cloud/issues/4234) |
| N46g | An answer that came on a paper remittance is typed by a person. The days to correct a denied Claim or ask for the review run from the date on it, and edit 01292 is the denial the review needs. Anything the payer sends electronically stands in its place | claim/paperanswer.go | [FOD-7000], [GB] | "On Paper Remits: Edit 01292"; "within 60 days of the date on the remittance advice" | quoted | data | What was typed is kept apart from what the payer sent and never becomes a payment record |
| N46h | A payment typed from a paper remittance can carry the TCN printed beside it, 16 digits with the dashes taken out. A correction or a withdrawal of the Claim names it, and is not offered without it | rates.json, claim/paperanswer.go, claim/decision.go | [REMIT] §3.5.10.2, [FAQ], [GP837] | "The Transaction Control Number (TCN) is a unique identifier assigned to each claim that is processed."; "The TCN appears on a paper remit with dashes added to improve readability. When the TCN is sent on an adjustment or void it must not include the dashes."; "A TCN is a 16-digit identifier that is assigned to each claim document or electronic record" | quoted | data | Read 2026-12-23. [REMIT] is from 2013 and its sample page masks the TCN as 4, 9, 1 and 1 digits, which is 15. The two newer documents say 16, so 16 is checked. A denial takes no number, since a denied Claim goes again as an original (N53). Built by [#4274](https://github.com/markgoho/doula-cloud/issues/4274) |
| N46i | A payment typed from a paper remittance for a correction takes off what the replaced Claim was paid, and one the payer takes back electronically is set against what was typed | claimmoney/paper.go | [REMIT] §3.5.10.2 | "An adjustment has two components: the credit transaction (previously paid claim), and the debit transaction (adjusted claim)." | quoted | generic | The person types what the correction was paid. The credit line beside it on the remittance is worked out from what stood paid before. A payment the payer sends for the same version replaces the entry, so neither is counted twice. Built by [#4274](https://github.com/markgoho/doula-cloud/issues/4274) |
| N46c | Delay reason 7 goes on paper with the other payer's explanation of benefits, within 30 days of that payer's decision | claim/mailing.go | [ED-7], [GB], [TG] | "Delay reason 7 is not valid when NY Medicaid is the primary payer for a service."; "with paper claims, include an Explanation of Medical Benefits"; "If billed on paper supply the primary EOMB." | quoted | data | eMedNY takes 7 electronically, from a claim that names the other payer and what it paid. DoulaCloud sends every Claim with Medicaid as the only payer, so 7 on one would be untrue. [BG] p. 9: "Providers of doula services are not required to bill other insurance or Medicare before Medicaid." Decided on [#4040](https://github.com/markgoho/doula-cloud/issues/4040) |
| N46d | A mailed Claim is counted from the day the Practice mailed it, on or after the last Visit and the day the delay ended and within the reason's days. One mailed by its last day can be recorded after that day | claim/mailing.go, claim/mailings.go | [540.6](a)(4) | "upon its receipt by the department or its fiscal agent" | inferred | generic | The regulation counts the day the claim arrives, which nobody here can see. The screen says it must arrive within the days, and the record keeps the day it was mailed. Every check is made as of that day, whenever it is recorded: the payer's days, the Claim's Problems and the Certification Statements ([#4232](https://github.com/markgoho/doula-cloud/issues/4232)) |
| N46e | A mailed Claim the payer has not answered can be mailed again under the same number, on a new original form and not a photocopy, within the reason's days and before the Claim's last day, and its standing counts from the newest mailing. It uses no resubmission | rates.json, claim/mailings.go | [FOD-7005], [540.6], [GB] | "If specific claims never appeared on your remittance statement, unfortunately, we have to make the assumption that these claims never reached our office. Therefore, the only way for these claims to be processed is for you to submit new original claims to eMedNY. Carbon copies or photocopies are not acceptable for paper submissions and will be returned if submitted."; "a claim is considered submitted upon its receipt by the department or its fiscal agent"; "If a claim is returned to a provider due to data insufficiency or claiming errors (rejected or denied), it must be corrected and resubmitted within 60 days of the date of notification" | inferred | generic | The first says what to mail and the second when it counts. That a second mailing after the reason's days is late, and that it uses no resubmission, is a deduction from them. What proves a first mailing that eMedNY lost is Q-EMED-17, which is deferred until a Practice can show that eMedNY received a missing envelope in time |
| N47 | Nothing is payable after 24 months | rates.json, claim/late.go | [GB] | "All claims must be finally submitted to the fiscal agent and be payable within two years from the date the care, services or supplies were furnished" | quoted | data | Past it a Claim goes only to be denied, for the Two Year Claim Review (N52a) |
| N48 | A returned claim is corrected within 60 days | rates.json, payerrates/claimsfacts.go | [GB] | "it must be corrected and resubmitted within 60 days of the date of notification to the provider" | quoted | data |  |
| N49 | The 60 days run from the day of the payment decision | claim/status.go, claim/correct.go | [TG] | "(date of the remittance)" | quoted | data | The guide says it beside the 60 days. [GB] says "the date of notification". A denied Claim sent again as an original keeps the same 60 days |
| N50 | Two corrections, then no more | rates.json, claim/correct.go | [GB], [ED-02292], [540.6] | "Claims not correctly resubmitted within 60 days, or those continuing to not be payable after the second resubmission, are neither valid nor enforceable."; "Effective June 1, 2026, claims setting Edit 02292 will be denied after the fourth claim resubmission."; "with the goal of working towards lowering it to the regulatory limit of three submissions."; "Any returned claim not correctly resubmitted within 60 days or on the second resubmission is neither valid nor enforceable" | quoted | data | Since June 1, 2026 eMedNY allows 4 resubmissions, 5 submissions in all, and says it means to go down to the regulation's limit of 3 submissions, the original and 2 more. It gives no date. The founder decided on 2026-12-24 that the app stays at 2, and that a Claim that has used both shows eMedNY's number beside DoulaCloud's. [#4617](https://github.com/markgoho/doula-cloud/issues/4617) |
| N51 | What counts as one of the two | rates.json, claim/correct.go | [GB], [EEKB] edit 02292 | "If a claim is returned to a provider due to data insufficiency or claiming errors (rejected or denied), it must be corrected and resubmitted within 60 days"; "This edit is applied to claims when the total number of paid and denied historical claims, excluding voided claims, with an exact match on Client ID, Date of Service, billing provider and procedure codes, exceeds the maximum number of submissions permitted by New York State Department of Health." | inferred | data | Each resend the clearinghouse accepted counts, a denied Claim sent again as an original included. The rule is written for those. eMedNY counts by member, date, billing provider and procedure, and the app counts per Claim. **An inference, not a quote:** the two can differ when one Visit is billed on a second Claim, or when eMedNY rejects a correction before processing it. That matters more if eMedNY goes down to 3 submissions. Whether an adjustment to a paid claim uses one is not stated, and it is counted. Q-EMED-5. `every-resend` is the only count the rates file takes |
| N52 | A Claim over two years old names the Two Year Claim Review, what it is for, its form, and its 60 days. Any other Claim that ran out of days or tries says no review is on record | rates.json, claim/late.go | [GB], [PPCF-2026] | "The Department will only consider claims over two years old for payment if the provider can produce documentation verifying that the cause of the delay was the result of errors by the Department"; "within 60 days of the date on the remittance advice"; "Effective July 1, 2026, these requests must be submitted with the completed Provider-Payer Communications Form and all required supporting documentation." | quoted | data | Was wrong until [#3866](https://github.com/markgoho/doula-cloud/issues/3866), which reverses [#3383](https://github.com/markgoho/doula-cloud/issues/3383). The review wants the state's own denial first, and N52a sends the Claim for it |
| N52a | A Claim over two years old goes for the denial the review needs, once the sender states which of the two causes applies and its date, within 60 days of that date | claim/late.go | [GB] | "All claims aged over two years after the date of service must be submitted directly to the fiscal agent within 60 days of the date of the court order or Medicaid system change allowing the payable claim submission. Those claims will be automatically denied" | quoted | data | [DF] agrees: "These claims would be submitted through normal processing". [FOD-7000] counts the 60 days from "the date submission came within" the provider's control instead; the guide names two dates a person can give, so those are asked for. Built by [#4041](https://github.com/markgoho/doula-cloud/issues/4041) |
| N52b | A Claim for care billed before on a Claim that was withdrawn is not sent for the review | claim/late.go | [GB] | "The new claim will not be considered as an agency error and, therefore, will not qualify for a waiver of the two-year regulation." | quoted | generic | So the delay reasons that name a withdrawn claim, 11B and 11C, are not offered past two years |
| N52c | A Claim sent for the review still carries a delay reason, and its only days are the 60 from the cause | claim/late.go | [GB], [FOD-7000] | "All timely submission rules apply."; "All claims over two years old must be submitted directly to eMedNY within 60 days of the date submission came within control of the provider." | inferred | generic | The first is about a claim billed again after a void. The second gives a claim over two years old its own 60 days. That the delay reason's 30 days do not apply beside them is a reading of the more specific rule; no source says it outright |
| N52d | A review can be recorded as asked for from the day of the denial to 60 days after it, by fax, email or mail | rates.json, claim/reviewsteps.go | [2YR-2025] | "Requests and supporting documentation must be received within 60 days of the date on the remittance advice."; "or those not submitted within 60-day time period from the remittance advice will not be considered" | quoted | data | The words count the day a request is received. The Claim shows the last day to ask, and a mailed request is held to it by the day it was mailed, which is all a person can state. Recorded later, it is checked against the day it went ([#4233](https://github.com/markgoho/doula-cloud/issues/4233)) |
| N52e | The review's answer comes by letter. A Claim it allowed waits for the payer's remittance and is not sent again. One it did not allow shows the day of the letter and nothing more | claim/reviewsteps.go | [PPCF-2026], [CHRISLEX] | "Final status of adjudicated claims will appear on the provider's remittance statement. For two-year waiver requests, the documentation will be reviewed, and a determination letter will be issued to the provider."; "a proceeding against a body or officer must be commenced within four months after the determination to be reviewed becomes final and binding upon the petitioner"; "is ordered to grant a waiver of the two-year claims submission requirement" | inferred | generic | The letter is quoted. A provider can ask a court to review a refusal under CPLR article 78: in [CHRISLEX], one trial court decision from 2003, the provider sued over the refusal of a two-year waiver and won, and the four months ran from the denial of an appeal inside the Department. Decided on December 26, 2026 ([#4618](https://github.com/markgoho/doula-cloud/issues/4618)): show the court route and its four months as a fact, once Q-EMED-18 says if the Department still takes an appeal. [#4866](https://github.com/markgoho/doula-cloud/issues/4866) builds it. No source read says if the state pays the denied claim itself or wants it billed again |
| N53 | A denied Claim goes again as a new original, frequency 1, with no payer number | rates.json, claim/decision.go | [FAQ] | "Claims that were denied or rejected due to billing error should be corrected and rebilled as original claims." | quoted | data | [GP837] agrees: "Leave this field blank when submitting an original claim or resubmission of a denied claim." Built by [#3863](https://github.com/markgoho/doula-cloud/issues/3863) on 2026-12-22, which reversed [#3383](https://github.com/markgoho/doula-cloud/issues/3383) |
| N54 | A Claim paid in part goes again as frequency 7 | claim/correct.go | [TG], [ST-RE] | "Only previously paid claims can be adjusted"; "Adjudication, non-Medicare": "All claim types: 7 (Replacement of Prior Claim) or 8 (Void/Cancel of Prior Claim)" | quoted | generic | Stedi says it for every payer but Medicare, and adds "Resubmission requirements can vary by payer." A claim the payer denied is the one that does vary here, and it follows the payer's own `afterDenial` (N53) |
| N54a | A paid Claim that named another Doula or NPI takes no correction: it is withdrawn, then its Visits are billed on a new Claim. One that keeps the Doula and the NPI still goes as frequency 7 | rates.json, claim/doulachange.go, claim/correct.go | [GB], [EEKB] edit 00725 | "incorrect beneficiary or provider identification (ID) number. Such claims cannot be corrected by an adjustment and must be voided."; against it, "If the original claim was paid to the individual provider but should have been paid to a professional services group: Adjust the original claim." | inferred | data | No source says whether "provider" takes in the rendering doula. For it: the Guide to Timely Billing says "Provider ID number or the Member's Medicaid ID number cannot be adjusted.", and the Professional billing guidelines map the "Provider Identification Number" of a claim to "Loop 2010AA NM109 OR Loop 2310B NM109", the second being the rendering provider. Against it: the same guidelines list what an adjustment cannot correct as "Billing Provider ID", "Group Provider ID" and "Member ID", and edit 00725, updated February 4, 2014, tells a provider to adjust a claim that was paid to the individual and not the group. No plan has said, so a plan's Claim is still corrected. Q-EMED-12. Built by [#4148](https://github.com/markgoho/doula-cloud/issues/4148) |
| N55 | A correction or a withdrawal names the last paid version's number | claim/decision.go | [DF] | "Provider-initiated adjustments would use the most recent paid TCN number." | quoted | generic | After a denied adjustment too: "You would adjust the original paid claim TCN number since that is the only paid claim in eMedNY." A number from an acknowledgment is never used. Built by [#3863](https://github.com/markgoho/doula-cloud/issues/3863) |
| N56 | Only a Claim with a payment standing, even one of zero, can be withdrawn with frequency 8 | claim/decision.go | [TG] | "Only previously paid claims can be voided" | quoted | generic | [DF]: "a provider can void any paid claim even if the paid amount is zero". Built by [#3863](https://github.com/markgoho/doula-cloud/issues/3863). The payment still stands when a later correction came back undecided, so that Claim can be withdrawn too ([#4080](https://github.com/markgoho/doula-cloud/issues/4080)) |
| N56a | A withdrawal the payer refused leaves the Claim as it was: it can be withdrawn again, naming the last paid version's number, or corrected | claim/withdrawal.go, claim/view.go, claim/status.go, claim/responses.go | [DF], [ST-RE], [X12-1423] | "eMedNY allows providers to void claims for an unlimited amount of time."; "You can review related 277CA claim acknowledgments containing the errors you need to address before resubmitting."; "If the patient/subscriber is found in the payer's system, then the payer is able to process the claim, and codes 1, 2 or 3 apply, even when the processing result is no payment." | inferred | generic | The first two are about a void and about a claim an acknowledgment rejected; neither is about a second void after a rejected one. **Read as accepted:** a reversal (claim status 22) under the withdrawal's number or the paid Claim's, or the payer's own acknowledgment while no decision has come. **Read as refused:** an acknowledgment that rejects the void, a remittance under claim status 4, one that pays $0.00 with a reason other than CARC 45 or the member's own share (group PR), whatever its status, or a status answer of F2. **Read as not settled:** a remittance that says neither. A decision outranks an acknowledgment, whichever came last. That eMedNY denies a void under 1, 2 or 3 is an inference from how it denies a claim; no sample is published. Built by [#4146](https://github.com/markgoho/doula-cloud/issues/4146), [#4194](https://github.com/markgoho/doula-cloud/issues/4194) and [#4616](https://github.com/markgoho/doula-cloud/issues/4616). Q-EMED-14 |
| N56b | A withdrawn Claim's Visits follow the payer's last answer: an acceptance frees them, and a later refusal puts them back. A Visit another Claim or Superbill took in between is not sent or issued until that withdrawal is accepted | claim/withdrawal.go, claim/check.go, claim/send.go, claim/submission.go, superbill/issue.go | [ST-RCR] | "You may receive additional 277CA acceptances or rejections as the claim is routed to the payer." | inferred | generic | The words say more than one answer can come, not what a second one does to a void. While the void stands refused the first payment stands, so billing the same Visit again would be a duplicate. Built by [#4194](https://github.com/markgoho/doula-cloud/issues/4194) |
| N57 | A Claim refused before the payer decided it goes again as frequency 1, with the same control number | claim/refile.go | [ST-RE] | "Same PCN as original submission", in the row for "Pre-adjudication (all payers)"; "Professional/Dental: 1 (Admit thru Discharge Claim)" for the frequency code | quoted | generic |  |
| N58 | Records are kept 6 years from the latest of the last date of service, the last day the Claim was sent, and the date of payment | rates.json, client/erasehold.go | [517.3](b)(1); [GPOL] | "for a period of six years from the date the care, services or supplies were furnished or billed, whichever is later"; "for six years following the date of payment" | quoted | data | Read again 2026-12-22 for [#3919](https://github.com/markgoho/doula-cloud/issues/3919), which reverses part of [#3479](https://github.com/markgoho/doula-cloud/issues/3479): a Claim no payer accepted counted from the service alone. The regulation was read in Cornell's copy; the state's page refused an automated request. 517.3(c): notice of an audit "shall toll the six-year period", so no timer erases. What counts as billed is in [Our own choices](#our-own-choices) |
| N59 | The Client is never billed the difference | payments/medicaid_block.go | [PM] §13.2.3 | "Medicaid providers are not allowed to balance bill Medicaid members; reimbursement received through Medicaid is considered payment in full for services rendered." | quoted | generic | 42 CFR 447.15 says it for every state |

<!-- end -->

## New York Medicaid Managed Care, 12 plans

**Are fee-for-service rates applied to plan members? No.** Every plan's `rates` list is empty, `inherit` copies no rate, and `RateOn` finds none. The line shows that no rate is on file. What the code does copy from fee-for-service is the codes, the limits and the regions, and that is the inference below. A line goes out with the Practice's customary charge ([#3705](https://github.com/markgoho/doula-cloud/issues/3705)).

<!-- from rules.json: ny-plans -->

| # | Rule | Where | Source | Quote | Tag | Scope | Note |
|---|---|---|---|---|---|---|---|
| M1 | A plan member's care is billed to the plan | rates.json, claim/draft.go, claim/nextpayer.go | [PM] §4 | "Doula providers are required to bill the individual's MMC plan for covered doula services on and after April 1, 2025, and will continue to bill FFS only when the Medicaid member is enrolled in FFS." | quoted | data | A Claim made before the Payer changed gives up its Visits to a new Claim to the plan, once nothing is waiting on the first payer and no payment of its stands: claim/nextpayer.go, [#4080](https://github.com/markgoho/doula-cloud/issues/4080) |
| M2 | The plan's rate is not known | rates.json, payerrates/payerrates.go | [PM] §15 | "The plan will reimburse no less than the FFS equivalent until 12 months after the end of the pregnancy" | quoted | data | That floor covers only members who were already receiving care before 2025-04-01. For everyone else the contract sets the rate |
| M3 | Each plan takes T1032 and T1033 with no modifier | rates.json | [PM] §18.3 | "providers must contact the member's MMC plan for billing instructions that apply on and after April 1, 2025." | inferred | data | HIP and MetroPlusHealth publish the same codes for doulas with no modifier ([HIP-DOULA] slide 14, [METRO-DOULA]). Nothing was found for the other ten. Q-PLAN |
| M4 | Each plan pays for 8 visits, 1 in a day, and 1 birth, 30 minutes at least | rates.json, payerrates/claimsfacts.go | [PM] §4 | "New York State Medicaid covers doula services for Medicaid fee-for-service (FFS) and Medicaid Managed Care (MMC) members" | inferred | data | HIP and MetroPlusHealth publish the same limits for doulas ([HIP-DOULA] slide 14, [METRO-DOULA]), and neither says one visit a day. For the other ten, the benefit is the same, and that no plan has a rule of its own is not stated. Q-PLAN |
| M5 | A first Claim to seven plans has the plan's own published time from the date of service: 90 days for Anthem, Fidelis Care and MetroPlusHealth, 120 for HIP and Highmark, 180 for MVP, and never more than 180 for Healthfirst | rates.json, payerrates/claimsfacts.go, claim/late.go | [ANTHEM-TF]; [FIDELIS] page 34; [METRO-CLAIMS]; [HIP-TF]; [HIGHMARK] page 12; [MVP] page 71; [HEALTHFIRST] 17.3 | "90 days for participating providers and facilities"; "within ninety (90) calendar days of the date of service"; "Claims must be submitted within 90 days of the date of service or discharge"; "new claims must be received within 120 days of the"; "Timely filing is within 120 days from the date of service"; "a timely filing limitation of 180 days"; "more than 180 (one hundred eighty) days after the date of service" | quoted | data | Built by [#4882](https://github.com/markgoho/doula-cloud/issues/4882). [`ny-plan-claim-rules.md`](ny-plan-claim-rules.md) has the table. Healthfirst's manual lists reasons for which it takes a later one |
| M5a | A corrected Claim to six plans has the plan's own published time: 60 days from the payment notice for Anthem and Fidelis Care, 90 for Highmark, 180 from the denial or the payment for MVP, 220 from the date of service for HIP, and the time of a first Claim for Healthfirst | rates.json, payerrates/claimsfacts.go, claim/late.go | [ANTHEM-CC]; [FIDELIS] page 79; [HIGHMARK] page 12; [MVP] page 71; [HIP-CC]; [HEALTHFIRST] 17.6 | "60 days from Explanation of Payment (EOP)"; "within sixty (60) days of the remittance advice"; "within 90 days from the date of Explanation of Payment (EOP)"; "Providers may request an adjustment within 180 days"; "providers have 220 days"; "Corrected Claims submission must follow timely filing guidelines for new claims" | quoted | data | MetroPlusHealth gives a time for an appeal and none for a correction, so none shows. Built by [#4882](https://github.com/markgoho/doula-cloud/issues/4882) |
| M5b | The Practice's contract with a plan comes before the plan's published time, so a Claim past it is marked late and still goes | rates.json, payerrates/claimsfacts.go, claim/late.go | [MVP] page 71; [HIGHMARK] page 12; [HIP-TF]; [HEALTHFIRST] 17.3 | "or as specified in your contract"; "or per the terms of the provider agreement"; "Unless otherwise specified by the applicable participation agreement"; "In no event will Healthfirst pay claims submitted more than 180" | quoted | data | Healthfirst's own number is the longest its contracts give, so its line says the contract can be shorter. DoulaCloud holds no contract, so nothing is refused on a plan's published time |
| M5c | The other five plans have no time on file, so no last day is shown | payerrates/claimsfacts.go | none | none | inferred | data | CDPHP and UnitedHealthcare name a time and give no number. None was found for Excellus or Independent Health. Molina's site refuses an automated reader. Q-PLAN |
| M6 | A denied Claim to HIP, UnitedHealthcare, Healthfirst or MVP is replaced, with frequency 7 and the plan's own claim number | rates.json, claim/decision.go | [HIP-CC]; [UHC-NY]; [HEALTHFIRST] 17.6; [MVP] page 73 | "or was denied by the Plan"; "If a claim was denied and you resubmit the claim as a new claim, then you will receive a duplicate claim rejection"; "The claim type/frequency (CLM05-03) must be a 7."; "an adjustment of a previously adjudicated (approved or denied) claim" | quoted | data | Healthfirst counts a claim it paid or denied as accepted, and corrects an accepted one with 7. Built by [#4882](https://github.com/markgoho/doula-cloud/issues/4882) |
| M6a | A denied Claim to one of the other eight plans is not sent again until the plan's rule is in the file; a paid one is replaced, with no limit on tries | claim/decision.go | [ST-RE] | "Resubmission requirements can vary by payer. Always confirm this guidance with the payer's companion guide." | inferred | data | A wrong guess is a second denial, so the Claim says what to ask the plan. Built by [#3863](https://github.com/markgoho/doula-cloud/issues/3863). Anthem and Highmark take frequency 7 for a correction and do not say if a denied claim is one. Fidelis Care's manual says 7 for its paper form. Q-PLAN |
| M7 | Records are kept 10 years from the service | rates.json | [DM] | "MMC plans may require in-network Doulas to maintain medical records for ten years after the date of service" | inferred | data | "May require": each plan's contract sets the period. The page refused an automated request on 2026-12-22 ([#3919](https://github.com/markgoho/doula-cloud/issues/3919)), so the quote is from an earlier pass. No plan's manual was found to ask for more than 10 years for an adult: Healthfirst and Fidelis Care ask for 10, and the others read ask for 6. For a minor see M7a: the other plans' 3 years after majority always end sooner than 10 years from the service for a Client over 11. Q-PLAN |
| M7a | For a Client who was under 18 at a Visit on the Claim, records are kept at least 10 years from the age of 18 at Healthfirst, and 6 at Fidelis Care and MetroPlusHealth | rates.json, payerrates/claimsfacts.go, client/erasehold.go | [HEALTHFIRST] page 52; [FIDELIS] page 43; [METRO-MANUAL] page 140 | "for 10 (ten) years from the age of majority"; "six (6) years from the age of majority for children"; "for a minor, six (6) years after majority" | quoted | data | The later of this and M7 holds. It runs to December 31 of its year, because the day a hold ends is told and logged, and the exact day would give the date of birth away. With no date of birth on record, M7 alone holds. Built by [#4882](https://github.com/markgoho/doula-cloud/issues/4882) |
| M7b | Healthfirst's 10 years count from the Client's last Visit with the Practice, on a Claim or not | rates.json, payerrates/claimsfacts.go, client/erasehold.go | [HEALTHFIRST] page 52 | "for a period of 10 (ten) years after the last visit date" | quoted | data | A Visit on any Engagement of the Client's counts, once it has begun |
| M8 | The doula needs an enrollment with the plan, with the group's NPI on it where the Practice bills as a group | programenrollment/programenrollment.go | [PM] §15 | the plan pays only where the doula is enrolled in fee-for-service, contracted with the plan, and billing the plan | inferred | data | The contract is stated. MetroPlusHealth ties the doula to the group as the state does, by affiliation ([METRO-DOULA]). That another plan ties the doula to the group by NPI is not stated. Q-PLAN |
| M9 | A plan Claim does not need the New York Certification Statement | programenrollment/programenrollment.go | [ETIN], [PM] §15 | "any electronic transaction with eMedNY"; "The doula, doula-only group, or multi-professional group is required to begin billing the MMC member's plan" | inferred | data | Was wrong until [#3867](https://github.com/markgoho/doula-cloud/issues/3867). No source says a plan's Claim depends on it, and a plan's Claim does not go to eMedNY. No source says in so many words that it does not |
| M10 | A Claim to a plan needs a live claims enrollment at the clearinghouse only where the plan asks for one | rates.json | [ST-PAY] | `professionalClaimSubmission`: `SUPPORTED` for 11 of the 12, `ENROLLMENT_REQUIRED` for Independent Health; `claimPayment`: `ENROLLMENT_REQUIRED` for all 12 | quoted | data | Was wrong for 11 plans until [#3868](https://github.com/markgoho/doula-cloud/issues/3868), which also stopped asking the 12 for an eligibility enrollment and 11 for a status one. Compared with the list each week by `payer-support.yml`. A send with no live remittance enrollment needs the sender's statement; that rule is ours |
| M11 | The clearinghouse id for Highmark is 246, for Anthem 803, for MVP 14165 | rates.json | [ST-PAY] | "Highmark Blue Cross Blue Shield (NY) - Medicaid and CHP"; "MVP Medicaid Managed Care"; 803 lists `MEDICAID` in its programs and New York as its state | quoted | data | Settles whether Highmark is 246 or 55204: 55204 is not the Medicaid id |
| M12 | The id for the other 9: 141641028, 10323, 11315, 80141, 55247, 95308, 13265, 16146, 87726 | rates.json | [ST-PAY] | "CDPHP", "Excellus BlueCross BlueShield", "Fidelis Care", "Healthfirst" and so on | inferred | data | Stedi support said on December 24, 2026 that all nine ids look correct. HIP's guide for doulas gives 55247 for its Medicaid members ([HIP-DOULA] slide 15). UnitedHealthcare's list gives its New York plan's remittances the id `NYU01`, which Stedi lists as another name for 87726, and gives 04567 to other states ([UHC-ERA]). Q-STEDI-1 |

<!-- end -->

## Eligibility

<!-- from rules.json: eligibility -->

| # | Rule | Where | Source | Quote | Tag | Scope | Note |
|---|---|---|---|---|---|---|---|
| E1 | Coverage is asked for on the date of service | engagement/eligibility.go, clearinghouse/stedi.go | [ST-EL], [x12-CG] | "NYSDOH expects to receive Date of Service (DoS)"; "When checking eligibility for today, omit the date properties to ensure consistent behavior across payers." | quoted | generic | Fixed by [#3862](https://github.com/markgoho/doula-cloud/issues/3862). The date goes in `encounter.dates.service.start`, and is left out when it is today. New York answers a request with no date "for the current DoS" |
| E2 | Coverage is checked for each date before a Claim goes | claim/send.go, claim/check.go | [x12-CG] | "NYSDOH expects to receive Date of Service (DoS)" | quoted | generic |  |
| E3 | The question is about service type 30, general coverage | clearinghouse/stedi.go | [ST-STC] | "These STCs are supported by all payers and are a good fall back when a payer doesn't support a more specific STC." | quoted | generic | An answer to 30 says the person is covered. It does not say doula care is. Asked in Q-STEDI-2, Stedi support said on December 24, 2026 that no service type is specific to doula care, that New York Medicaid has not returned the maternity ones lately, and to use 30 for active coverage only |
| E4 | The New York eligibility id is MCDNY | rates.json | [ST-PAY] | "Medicaid New York", in the MCDNY row | quoted | data |  |
| E5 | An active plan in the answer is the plan to bill | engagement/eligibility.go | [x12-CG] | "the entity identified here is a Managed Care Plan", where EB01 is U and NM101 is Y2 | quoted | data |  |
| E6 | A plan's name in the answer matches ours when one contains the other, from 8 letters | engagement/eligibility.go | none | none | inferred | generic | Our matching rule. The first real answer from each plan will show its spelling. Q-STEDI-2 |
| E7 | Reject codes 64, 65, 67, 71 and 72 mean the details do not match a member | engagement/eligibility.go | [STEDI-2026-12-24-AAA] | "AAA errors 64, 65, 67, 71, and 72 indicate that the payer can't find the member with the info you've submitted" | answered | generic | Q-STEDI-2 |
| E7a | Reject codes 58, 66, 68 and 73-75 mean the details do not match a member | engagement/eligibility.go | [ST-TR] | "Invalid/Missing Date-of-Birth" | inferred | generic | Stedi lists each of the six with what to correct. Its answer of December 24, 2026 named only the five of E7, so that these mean the same is our reading. 68 is "Duplicate Patient ID Number", another member with the same ID |
| E8 | Reject codes 42 and 80 mean try again later | engagement/eligibility.go | [STEDI-2026-12-24-AAA] | "AAA errors like 42 and 80 indicate an outage or timeout error on the payer's end, and should be retried after a few minutes." | answered | generic | Q-STEDI-2. E8a holds the exception for 42 |
| E8a | Reject code 79, and code 42 when the payer says not to resubmit, mean that trying again does not help | engagement/eligibility.go | [ST-TR] | "There is a problem connecting with this payer. Contact Stedi support."; "Follow-up action `C`, `N`, or `S`: There is a problem with your request. Contact Stedi Support." | quoted | generic | The three follow-up actions are read by the labels Stedi gives C, N and S. When 79 comes beside a 42, the 42 decides, as Stedi says |
| E9 | The Client's name and birth date go out as the payer last spelled them | claim/subscriber.go | none | none | inferred | generic | Follows from how a payer matches a member. No source states it. Not asked in Q-STEDI-2 as it was sent |
| E10 | A Practice needs a live eligibility enrollment for New York Medicaid, and for none of the 12 plans | rates.json | [ST-PAY] | MCDNY: `ENROLLMENT_REQUIRED` for eligibility, status, claims and payment; the 12 plans: `eligibilityCheck` `SUPPORTED` | quoted | data |  |
| E11 | A plan member whose plan is not known is checked with the state program | engagement/eligibility.go | [x12-CG] | "the entity identified here is a Managed Care Plan", in the state's own answer | quoted | generic |  |
| E12 | A check about a date after the current month waits for that month | engagement/eligibility.go | [x12-CG], [ST-EL] | "Eligibility requests for dates in subsequent months will not be allowed."; "Payers aren't required to support dates outside these ranges." | quoted | generic | Built by [#3887](https://github.com/markgoho/doula-cloud/issues/3887). New York states it as a rule and Stedi as advice for every payer. Stedi names CMS as a payer that answers further ahead; no payer in `rates.json` is known to. The month is the Practice's |
| E13 | Reject codes 57, 62 and 63 mean the payer does not answer about that date | engagement/eligibility.go | [ST-TR] | "Date of Service Not Within Allowable Inquiry Period"; "The payer doesn't support the date(s) of service you provided." | quoted | generic | Stedi's fix for 57, "Invalid/Missing Date(s) of Service", names the same range of dates |
| E14 | An eligibility check to New York fee-for-service needs the statement of the provider it names: the group's, or the individual doula's | rates.json, programenrollment/statement.go, engagement/eligibility.go | [ETIN], [MU-2018], [x12-CG], [BAT], [TPG], [SED-19-01], [EMEDNY-2026-12-24] | "any electronic transaction with eMedNY"; "It is important to recertify your ETIN annually in order to prevent any interruption in services such as eligibility verification"; "This MMIS-ID must be currently certified with the ETIN in GS02."; "For the 270/278/276 transactions, NYDOH expects the GS02 to be the ETIN certified to the submitter identified in the transaction."; "authorize a contracted Medicaid service bureau to submit eligibility inquiries and/or claims on their behalf by certifying the service bureau’s ETIN, and recertifying that ETIN annually." | inferred | data | eMedNY says a provider that is not certified with the submitter's ETIN can still be asked for, when the submitter sends its own MMIS ID in the 2100B REF segment. So a lapsed statement need not stop a check, if Stedi sends that segment, and that is the open question for Stedi, Q-STEDI-5. eMedNY's ETIN page and the Medicaid Update speak to the provider. [#4001](https://github.com/markgoho/doula-cloud/issues/4001). Decided on December 26, 2026 ([#4618](https://github.com/markgoho/doula-cloud/issues/4618)): keep the stop until Stedi answers Q-STEDI-5. If Stedi sends its own MMIS ID, `eligibility` comes out of `certificationStatement` |

<!-- end -->

## Sending, responses and money

<!-- from rules.json: sending -->

| # | Rule | Where | Source | Quote | Tag | Scope | Note |
|---|---|---|---|---|---|---|---|
| S1 | The New York claims id is MCDNY | rates.json | [ST-PAY] | "Medicaid New York", in the MCDNY row | quoted | data |  |
| S2 | A correction or a void has a control number of its own | claim/correct.go | [ST-RE] | "Use a new, unique PCN for adjudication non-Medicare resubmissions." | quoted | generic |  |
| S3 | The control number is 16 characters | claim/claim.go | [ST-RE] | "Keep it 17 characters or less." | quoted | generic | New York allows 20 |
| S4 | 835 claim status 22 is a reversal, and the payment that replaces it can be in the same remittance | claim/responses.go, claimmoney/claimmoney.go | [FAQ] | "The CLP segment contains 22 (Reversal) in CLP02" | quoted | generic | Both are kept, and the reversal is read first however the file lists them. A reversal frees the Visits only of a Claim that was withdrawn |
| S5 | A Claim paid nothing is a denial when the payer says so, by claim status 4 or a claim status answer of F2, and paid at zero on F1 | claim/decision.go | [CSC], [EMEDNY-2026-12-24], [X12-1423] | "Finalized/Denial-The claim/line has been denied"; "Paid claims will get a F1. Denied will get a F2."; "If the patient/subscriber is found in the payer's system, then the payer is able to process the claim, and codes 1, 2 or 3 apply, even when the processing result is no payment." | quoted | generic | Not by the 835 alone: status 4 is only for a patient the payer does not know, so it will rarely come, and F2 does the work. eMedNY's [sample files](https://www.emedny.org/HIPAA/5010/5010_sample_files/index.aspx) carry denials under status 1, 2 and 3. Until the payer says, the Claim is "Not paid" and offers Check status. Built by [#3863](https://github.com/markgoho/doula-cloud/issues/3863) |
| S5a | Where the payer paid zero and no status answer says denied or paid, what it said by phone settles the Claim until it sends an answer. The call moves no deadline | claim/payeranswer.go, claim/decision.go | [TG] | "For questions related to the denial of specific claims, contact the eMedNY Call Center at 1-800-343-9000." | inferred | generic | The words send a provider to the phone about a denial. No source says a spoken answer may be relied on, or that the payer gives a call reference. The 60 days still count from the remittance (N49). An accepted reading, with no question pending. Built by [#3929](https://github.com/markgoho/doula-cloud/issues/3929). |
| S6 | Adjustment 45 is the contract write-off, not a problem | claim/status.go | [CARC] | "Charge exceeds fee schedule/maximum allowable or contracted/legislated fee arrangement." | quoted | generic |  |
| S7 | A deposit is matched to its remittance by trace number | claimmoney/claimmoney.go | [STEDI-2026-12-24-TRN] | "Usually yes. The trace number in the 835 (TRN02, Check or EFT Trace Number) should match the trace number the payer sends with the deposit's record." | answered | generic | "Usually", so a deposit that matches nothing is shown as unmatched. Q-STEDI-2 |
| S8 | Claim status is asked for in a window of 30 days | claim/checkstatus.go | [ST-ST] | "Keep the date range to 30 days or less." | quoted | generic | HIP takes no status check at all, so none is offered: [#3868](https://github.com/markgoho/doula-cloud/issues/3868) |
| S9 | A Claim to a plan is filed as Medicaid coverage | claim/submission.go, clearinghouse/stedi.go | [STEDI-2026-12-24-MC] | "Yes, in general, we recommend sending MEDICAID for claims to Medicaid Managed Care plans like Healthfirst and Fidelis." | answered | generic | It is sent as claim filing indicator MC. A plan may want another value, and then its 277CA refuses the Claim and usually says which. Q-STEDI-2 |
| S10 | Status answers and remittances come under the claims id | payerenrollment/payerenrollment.go | [ST-PAY] | each payer has one id, with eligibility, claim status, claims and payment listed under it | quoted | generic | The list is data, and the row for each of the 13 payers was read |
| S10a | An acceptance from a clearinghouse (sender AY) is not the payer's answer. One from the payer (PR), or with no sender named, is. A rejection from either is a refusal | clearinghouse/stedi.go, claim/withdrawal.go, claim/status.go | [ST-277], [ST-RCR] | "The payer or intermediary clearinghouse's business name."; "Note that this initial 277CA only indicates whether Stedi has accepted or rejected the claim submission." | inferred | generic | The two sender codes, AY for Clearinghouse and PR for Payer, are the reference's own allowed values. Reading a missing sender as the payer is ours. Built by [#4194](https://github.com/markgoho/doula-cloud/issues/4194) |
| S11 | An acknowledgment in category A3, A6, A7 or A8, at any level of the report, is a refusal | clearinghouse/clearinghouse.go, clearinghouse/stedi.go | [STEDI-2026-12-24-277] | "A rejection at any level means the claim was rejected, even if the claim-level status shows A1 and 20." | answered | generic | The same answer names the four categories. Q-STEDI-2 |
| S11a | An acknowledgment in category A4 or E is a refusal too, and anything else means the payer has the Claim | clearinghouse/clearinghouse.go | [CSC], [ST-RS] | "The claim/encounter can not be found in the adjudication system."; "Response not possible - error on submitted request data" | inferred | generic | The words are for A4 and E0. Stedi's answer of December 24, 2026 names neither group. That they are a refusal is our reading |
| S12 | A response finds its Claim by the patient control number | claim/responses.go | [ST-RE] | "The payer returns this value in related transactions, such as the 277CA claim acknowledgment and 835 Electronic Remittance Advice (ERA), so you can correlate responses with the original claim." | quoted | generic |  |
| S13 | A payment finds its line by the line's control number | claim/responses.go | [ST-CL] | "We strongly recommend it so you can match the 277CA and 835 ERA to the right line." | quoted | generic |  |
| S14 | A line takes four modifiers at most | claim/correct.go | [ST-CR] | "Up to four modifier codes" | quoted | generic |  |
| S15 | The Client's sex goes on the Claim as the payer records it: F, M or U | engagement/payer.go, clearinghouse/stedi.go | [ST-CL], [ST-TR] | "DMG02 (Subscriber Birth Date) and DMG03 (Subscriber Gender Code)"; "is set to a valid value that matches the payer's records" | quoted | generic | The second quote is from the eligibility page. Found by the inventory test on 2026-12-22; the audit had left it out |
| S16 | A denial's reason code points at the field to correct: 4, 181 and 182 the code, 5 the place, 11 and 146 the diagnosis, 31 the Client, 150 and 151 the units, 208 the doula | claim/correct.go | [CARC] | "Diagnosis was invalid for the date(s) of service reported."; "Procedure code was invalid on the date of service."; "Procedure modifier was invalid on the date of service."; "National Provider Identifier - Not matched." | quoted | generic | The words are for 146, 181, 182 and 208; the others are C1, C2, C3, C11 and C19. It only marks a field, and a person decides. 150 is about the level of service, and pointing at the units is our reading. Found by the inventory test on 2026-12-22 |
| S17 | An NPI the public NPI registry does not list, or lists as deactivated, cannot start a Payer enrollment, and is not kept as a doula's own | payerenrollment/npi.go, staffauth/npicheck.go | [ST-NPI] | "An active NPI is required for claim submission. Correct and resubmit." | quoted | generic | Stedi refuses the Claim, so DoulaCloud refuses the enrollment, or the doula's save, before it. [#3917](https://github.com/markgoho/doula-cloud/issues/3917), [#4297](https://github.com/markgoho/doula-cloud/issues/4297) |
| S18 | A doula's own NPI is listed for a person and a group's for an organization. One that is not is shown before the enrollment, or before the doula's own is kept, with a way to go on | payerenrollment/npi.go, staffauth/npicheck.go | [NPPES] | "NPI-1: Individual Providers (Type 1) NPIs", "NPI-2: Organizational Providers (Type 2) NPIs" | quoted | generic | Who the NPI belongs to is N37. [#3917](https://github.com/markgoho/doula-cloud/issues/3917), [#4297](https://github.com/markgoho/doula-cloud/issues/4297) |
| S19 | The registry's name for the billing NPI is the billing name or the doula's own, and for a doula's own NPI the doula's. One that is not is shown first, with a way to go on | payerenrollment/npi.go, staffauth/npicheck.go, npiregistry/name.go | [NPPES] | "Provider Organization Name (Legal Business Name)" | inferred | generic | The registry holds the legal name. No source says a billing name must match it, or how closely. [#3917](https://github.com/markgoho/doula-cloud/issues/3917), [#4297](https://github.com/markgoho/doula-cloud/issues/4297) |
| S20 | A Practice's billing ZIP code has nine digits, and the last four are not 0000 or 9999, before a Claim or a Payer enrollment is sent | payerenrollment/payerenrollment.go | [ST-CR] | "For United States addresses, use the full nine-digit ZIP code" | quoted | generic | Stedi refused a test claim to Anthem's HealthPlus on 2026-12-23 with code 33: "It must be 9 digits and the last 4 cannot be placeholders such as "0000" or "9999"." Stedi's test payer, New York Medicaid and four other plans took five digits that day; DoulaCloud asks every Practice for nine, as Stedi's reference does. A Superbill still takes five |

<!-- end -->

### Reason codes in plain words

The `adjustments` of `rates.json`. Each plain sentence was compared with X12's own. All are generic.

<!-- from rules.json: reasons -->

| # | Code | X12's words | Tag | Note |
|---|---|---|---|---|
| C1 | 4 | "The procedure code is inconsistent with the modifier used." | quoted |  |
| C2 | 5 | "The procedure code/type of bill is inconsistent with the place of service." | quoted |  |
| C3 | 11 | "The diagnosis is inconsistent with the procedure." | quoted |  |
| C4 | 16 | "Claim/service lacks information or has submission/billing error(s)." | quoted |  |
| C5 | 18 | "Exact duplicate claim/service" | quoted |  |
| C6 | 22 | "This care may be covered by another payer per coordination of benefits." | quoted |  |
| C7 | 24 | "Charges are covered under a capitation agreement/managed care plan." | quoted | "Send the claim to the plan" is our advice, and [PM] §4 backs it |
| C8 | 26 | "Expenses incurred prior to coverage." | quoted |  |
| C9 | 27 | "Expenses incurred after coverage terminated." | quoted |  |
| C10 | 29 | "The time limit for filing has expired." | quoted |  |
| C11 | 31 | "Patient cannot be identified as our insured." | quoted |  |
| C12 | 45 | "Charge exceeds fee schedule/maximum allowable or contracted/legislated fee arrangement." | quoted |  |
| C13 | 50 | "These are non-covered services because this is not deemed a 'medical necessity' by the payer." | quoted |  |
| C14 | 96 | "Non-covered charge(s)." | quoted |  |
| C15 | 97 | "The benefit for this service is included in the payment/allowance for another service/procedure that has already been adjudicated." | quoted |  |
| C16 | 109 | "Claim/service not covered by this payer/contractor. You must send the claim/service to the correct payer/contractor." | quoted |  |
| C17 | 119 | "Benefit maximum for this time period or occurrence has been reached." | quoted |  |
| C18 | 140 | "Patient/Insured health identification number and name do not match." | quoted |  |
| C19 | 151 | "Payment adjusted because the payer deems the information submitted does not support this many/frequency of services." | quoted |  |
| C20 | 170 | "Payment is denied when performed/billed by this type of provider." | quoted |  |
| C21 | 177 | "Patient has not met the required eligibility requirements." | quoted |  |
| C22 | 185 | "The rendering provider is not eligible to perform the service billed." | quoted |  |
| C23 | 204 | "This service/equipment/drug is not covered under the patient's current benefit plan" | quoted |  |
| C24 | 252 | "An attachment/other documentation is required to adjudicate this claim/service." | quoted |  |
| C25 | B7 | "This provider was not certified/eligible to be paid for this procedure/service on this date of service." | quoted |  |
| C26 | M51 | "Missing/incomplete/invalid procedure code(s)." | quoted |  |
| C27 | M76 | "Missing/incomplete/invalid diagnosis or condition." | quoted |  |
| C28 | M77 | "Missing/incomplete/invalid/inappropriate place of service." | quoted |  |
| C29 | MA130 | "Your claim contains incomplete and/or invalid information, and no appeal rights are afforded because the claim is unprocessable. Please submit a new claim with the complete/correct information." | quoted | "A new claim" is frequency 1, which is what a denied Claim goes as for New York since [#3863](https://github.com/markgoho/doula-cloud/issues/3863) |
| C30 | N20 | "Service not payable with other service rendered on the same date." | quoted |  |
| C31 | N30 | "Patient ineligible for this service." | quoted |  |
| C32 | N211 | "Alert: You may not appeal this decision." | quoted |  |
| C33 | N216 | "We do not offer coverage for this type of service or the patient is not enrolled in this portion of our benefit package." | quoted |  |
| C34 | N257 | "Missing/incomplete/invalid billing provider/supplier primary identifier." | quoted |  |
| C35 | N290 | "Missing/incomplete/invalid rendering provider primary identifier." | quoted |  |
| C36 | N362 | "The number of Days or Units of Service exceeds our acceptable maximum." | quoted |  |
| C37 | N382 | "Missing/incomplete/invalid patient identifier." | quoted |  |

<!-- end -->

## Every other state

No Claim is drafted for these payers: only a payer with a `clearinghouse` entry can be billed, and only New York's have one. The site's fee pages, the calculators and the app read these rows. All are **data**, and the sources are the `sources` of each row in `rates.json`.

A row with two parts has two lines, so a quoted rate is not lent to a limit nobody wrote down.

### States with a rate

<!-- from rules.json: states-rate -->

| # | Rule | Where | Quote | Tag | Note |
|---|---|---|---|---|---|
| AZ1 | T1032 $16.28 for 15 minutes, T1033 $781.32, from 2026-10-01 | rates.json | "T1032 Services performed by a doula birth worker, per 15 minutes $ 16.28 T1033 Services performed by a doula birth worker, per diem $ 781.32" | quoted |  |
| AZ2 | One birth in any 9 months. T1032's 2 hours are recorded, not counted | rates.json | "per 15 minutes (up to 2 hours)"; "per diem (once per day, once every 9 months)" | quoted | The source does not say whether the 2 hours are a visit or a day, so the file says them as `unmodeled`. The day's limit on the birth is inside the 9 months |
| AR1 | 59409 $468.55, 59514 $325.45, 59612 $527.78, 59620 $546.50, all HD, from 2026-03-01 | rates.json | "59409 HD $468.55 59514 HD $325.45 59612 HD $527.78 59620 HD $546.50" | quoted | 59899 HD is left out on purpose: the schedule gives no unit |
| AR2 | One birth in a pregnancy | rates.json | none | inferred | Q-STATE |
| CA1 | Nine services and their rates and limits, from 2024-01-01 | rates.json | none | inferred, not read | The chart returned an empty page. Q-STATE |
| CA2 | Every code carries XP | rates.json | "Doulas need to use modifier XP when billing for services provided to fee-for-service and Medi-Cal MCP members." | quoted |  |
| CO1 | T1032 $24.50, T1033 $882, from 2026-07-01 | rates.json | "T1032 [...] 24.5"; "T1033 [...] 882" | quoted |  |
| CO2 | 12 units before, 12 after and 1 birth, each in a pregnancy | rates.json | "Prenatal doula services billed under HCPCS procedure code T1032 are limited to 12 units (180 minutes) per member per pregnancy."; "Postpartum doula services billed under HCPCS procedure code T1032 are limited to 12 units (180 minutes) per member per pregnancy."; "Labor and delivery support services billed under HCPCS procedure code T1033 are limited to one unit per member per pregnancy" | quoted | The manual was changed on 2026-12-22, by its own log "Updated Covered Services". Before that it limited each to 12 months from the first doula claim, and the heading of its table still says "Limitations per 12-month period". [#3871](https://github.com/markgoho/doula-cloud/issues/3871) |
| CT1 | T1033 $100 a visit, T1033 HD $800 for the birth, from 2025-01-01 | rates.json | "T1033 Services performed $100.00"; "T1033-HD* Services $800.00" | quoted |  |
| CT2 | 4 visits and 1 birth | rates.json | "four (4) total antepartum or postpartum visits" | quoted |  |
| DE1 | T1032 $15.83, T1033 $477, $100 incentive, as two plans pay it | rates.json | "Attendance at delivery T1033 $477 1 $477 (Flat Fee)"; "T1032 $15.83 6 $95"; "Incentive Payment $100 1 $100" | quoted | The state posts no rate |
| DE2 | 18 units before and 18 after | rates.json | "Max of three (3) prenatal visits up to 90 minutes" | quoted | 3 visits of 6 units. The 5 more after a recommendation are recorded as `unmodeled`. One plan's 2 more before the birth are in `notes` |
| DE3 | The incentive is T5999 HD, and a visit after the birth carries HD | rates.json | "T1032 Per Visit of Postpartum (15min/unit) HD"; "T5999 Incentive Payment* HD"; "T1032 Per Visit of Prenatal (15min/unit) No Modifier" | quoted | Delaware First Health's Doula Quick Reference Guide, updated October 2025. It is one plan's. AmeriHealth Caritas Delaware's table prints no code for the incentive and no modifier, and none was found from the state. Q-STATE |
| DC1 | 99600 HD $107.89; 59400, 59514, 59612 HD $762.98; 99199 HD $13.48; 99199 HD U8 $100, for 2026 | rates.json | "99600 – HD Perinatal Doula Support Visit $105.05 $107.89" | quoted | The rates end 2026-12-31 |
| DC2 | 12 visits in all, 24 units a visit after the birth, when the incentive is paid | rates.json | "The District will pay for up to 12 total visits"; "One postpartum visit cannot be longer than 24 units, which equals 6 hours." | quoted | Recorded as `unmodeled`, each with its reason, so it only warns |
| IL1 | S9445 and S9444 $15, HQ $5, 594xx and 596xx $720, 59430 and 99381 $50, T1032 $15 | rates.json | "S9445** 02/01/24 15.00 8 120.00" | quoted |  |
| IL2 | Those rates start 2024-02-01 | rates.json | "02/01/24 15.00 8 120.00", in the S9445 row; each other row has the same date | quoted | The schedule's own heading says "Effective 05/01/2026", which is when the daily limits began |
| IL3 | 8 units a day of S9445, S9445 HQ, S9444 HQ and T1032, and 16 of S9444, from 2026-05-01; one birth, 2 postpartum visits and one newborn visit in a pregnancy | rates.json | "Effective May 1, 2026, the Department will implement limits on the number of daily units for doula services"; "for individual prenatal educational sessions.", 8 units; "Daily limit of four (4) hours (16 units - billable in 15 min increments per unit) for individual postpartum educational sessions"; "for group prenatal and postpartum educational sessions.", 8 units; "for Medicaid customers that experience a loss due to miscarriage or have an abortion.", 8 units; "limit of two (2) postpartum visits per customer per pregnancy" | inferred | The daily limits and the 2 postpartum visits are quoted. The schedule gives the birth and the newborn visit "1" a day and no period, so once in a pregnancy is our reading. A limit has no start date of its own, so 2026-05-01 is in `notes`. Q-STATE |
| KS1 | T1032 $15, T1033 $500, T1032 TS $15; 28 units before, 1 birth and 25 units after in a pregnancy, and one birth in any 280 days; from 2024-07-01 | rates.json | "The coverage will be effective with dates of service on and after July 1, 2024."; "Limit per Pregnancy", over "28 (15-minute units)", "1 Visit" and "25 (15-minute units)"; "$15.00 per unit"; "Doulas are allowed to bill T1033 once per 280 days." | quoted | A second birth inside 280 days is paid with papers that show another pregnancy. "The effective date of the policy is June 1, 2024" is the day doulas could enroll. [#3871](https://github.com/markgoho/doula-cloud/issues/3871) |
| LA1 | S9445 $69.69 and 99199 $459, from 2026-07-01 | rates.json | none | inferred, not read | The site's certificate failed. Our own record gives a fee date of 2026-01-01. Q-STATE |
| LA2 | 8 visits and 1 birth | rates.json | "1. five prenatal visits for up to 90 minutes each; 2. three postpartum visits for up to 90 minutes each" | quoted | The file does not keep the split of 5 and 3 |
| MD1 | T1032 $16.62, T1032 U9 $19.62, T1033 $800, from 2023-07-01 | rates.json | "Prenatal service visits (15 min/unit) T1032 $16.62 4 Attendance at delivery (flat rate) T1033 $800 1 Postpartum service visit (15 min/unit) T1032 U9 $19.62 4" | quoted |  |
| MD2 | 32 units shared before and after, and 1 birth | rates.json | "a birthing parent can use any combination of prenatal and postpartum visits, up to a maximum of eight visits. Each perinatal visit is 60 minutes" | quoted | 8 visits of 4 units |
| MA1 | 99600 $100, 99600 TF $150, 99199 $900, from 2023-12-08 | rates.json | "99600", "$100", "Perinatal visit up to 60 minutes."; "99600 TF", "$150", "Perinatal visit from 61 minutes up to 90 minutes."; "99199", "$900", "Labor and delivery support."; "effective for dates of service provided on and after December 8, 2023" | quoted | 101 CMR 319.03, read in a browser on 2026-12-23. Q-STATE asks whether the rates are current |
| MA2 | Visits are paid up to $800 in a pregnancy, and one birth | rates.json | "For MassHealth providers of doula services, the payment for perinatal visits will not exceed $800 per perinatal period per member, with the exception of payment for additional perinatal visits for which a provider receives prior authorization" | inferred | The cap is quoted. The perinatal period is "pregnancy and labor and delivery, through 12 months following delivery". That a pregnancy has one birth is not in the regulation. Q-STATE |
| MI1 | S9445 HD $100 and T1033 HD $1,500, from 2024-10-01 | rates.json | "S9445 HD Prenatal: 12 Total Visits $100"; "T1033 HD Z33.1 1 Visit $1500" | quoted |  |
| MI2 | 12 visits, 1 a day and at least 20 minutes each, and 1 birth | rates.json | "The total number of covered doula visits is increased to 12 per pregnancy."; "must be at least a minimum of 20 minutes in duration with a beneficiary to be considered eligible"; "a doula may only bill for one prenatal/postpartum visit per calendar day." | quoted | The 20 minutes are from Bulletin MMP 22-47, and the Medicaid Provider Manual of October 2026 repeats them. The one visit a day is from the state's FAQ of November 5, 2025. Its FAQ of 2023 said one service a day, so whether a visit on the day of the birth is paid is not settled |
| MN1 | $100 a visit and $1,400 for the birth, from 2024-01-01 | rates.json | "$100 per prenatal or postpartum visit and $1,400 for attending and providing doula services at birth" | quoted |  |
| MN2 | T1033 and T1033 U4; 17 visits | rates.json | none | inferred, not read | The manual sits behind a bot check. Q-STATE |
| MO1 | S9445 TH and TS $75, S9443 $50, S9482 $25, T1033 $800, T1032 $5, from 2024-10-01 | rates.json | "S9445 TH classified, 60+ minutes Six $75.00 session"; "S9482 stabilization navigation 15+ minutes by phone; up $25.00" | quoted |  |
| MO2 | 6 sessions shared, 2, 10, 1, 95 units; at least 60, 30 and 15 minutes a session or contact | rates.json | "Six combined", in the S9445 TS row; "The time requirement must be met for each service in order to bill."; "60+ minutes", "30+ minutes", "15+ minutes" | quoted |  |
| MT1 | T1032 $17.01 and T1033 $745.25, from 2026-07-01 | rates.json | "Reimbursed at $17.01 per 15 minutes (1 unit)"; "Reimbursed at $745.25 per visit" | quoted |  |
| MT2 | 36 units before, 12 after and 1 birth, each in any 12 months, and 48 units before and after in a pregnancy | rates.json | "Limited to six antepartum visits and two postpartum visits per 12-month period"; "Each visit is limited to 90 minutes (6 units)"; "Total billed units per pregnancy should not exceed 48 units"; "Limited to one per-diem labor and delivery visit per 12-month period" | quoted | The units are the visits at their longest, so a seventh short visit before the birth is not seen, and the file says so as `unmodeled`. The notice does not say when the 12 months start, so any 12 count. [#3871](https://github.com/markgoho/doula-cloud/issues/3871) |
| NV1 | S9445 $100, births $900, and 10% more outside urban Washoe and Clark, from 2023-10-01 | rates.json | "Codes 59409, 59514, 59612 and 59620; $900.00 ii. Code S9445; $100.00 iii. A 10 percent increase to rates identified in i.-ii." | quoted |  |
| NV2 | Every code carries U1 | rates.json | "These codes should be billed with the U1 modifier."; "59409 U1 Vaginal delivery only"; "S9445 U1 Patient education not otherwise classified non physician provider" | quoted |  |
| NV3 | 4 visits, 1 a day, and one birth in a pregnancy. The 2 conditional visits and prior authorization are recorded, not counted | rates.json | "Doula services for the same recipient and pregnancy are limited to a maximum of the following:"; "Four (4) visits during the prenatal, antepartum, and/or postpartum period up to 90 days postpartum"; "Code S9445 also has a limitation of one (1) visit per day."; "One (1) visit at the time of labor and delivery"; "up to two (2) additional doula visits may be reimbursed" | quoted | The 2 more are from Web Announcement 3007, of February 2023. The billing guide of July 2026 does not repeat them, and says any other visit needs prior authorization. Neither says the 2 have ended |
| NH1 | T1032 $12.50 and T1033 $500, 32 units and 1 birth, from 2025-10-01 | rates.json | none | inferred, not read | The rates sit in an interactive portal. The State Plan gives "up to 8 visits per pregnancy". Q-STATE |
| NJ1 | $16.62 for 15 minutes, $500 for the birth, $100 incentive, from 2022-07-01 | rates.json | "at $16.62 per unit rate"; "Reimbursement for attendance during delivery is set at a flat rate of $500.00" | quoted | The State Plan's figures, approved 2022-10-24 and from 2022-07-01. Newsletter 31-04, of February 2021, is older and prints $235 for the birth |
| NJ2 | 99600 HD before the birth and 99199 HD after it, U7 on the first visit and 22 on the 4 more of enhanced care; 59409 HD or 59514 HD for the birth; 99199 HD U8 for the incentive | rates.json | "99600 HD U7 Initial prenatal service visit 6 units+ (90 minutes) $99.72"; "99600 HD Prenatal service visits 4 units+ (60 minutes) $66.48"; "59409 HD Attendance at delivery (vaginal)"; "59514 HD Attendance at delivery (cesarean)"; "99199 HD Postpartum service visit 4 units+ (60 minutes) $66.48"; "99199 HD U8 Incentive payment 1 unit (flat rate) $100"; "99600 HD 22 Prenatal service visits 4 units+ (60 minutes) $66.48"; "99199 HD 22 Postpartum service visit 4 units+ (60 minutes) $66.48" | quoted | Newsletter 31-04. The State Plan prints no code |
| NJ3 | One birth and one incentive in a pregnancy. The units in a visit, the 8 or 12 visits and the one visit a day are recorded, not counted | rates.json | "The 8-1 or 12-1 visit limits apply to each doula-member pair."; "Multiple visits are not allowed in the same day except for the following instances"; "Incentive payment 1 unit (flat rate) $100" | inferred | The newsletter counts one birth for each doula and member, and we count it for a pregnancy. That the incentive is once in a pregnancy is our reading of "1 unit". The file cannot count a limit that depends on the member's age or on which doula it is, so the rest is `unmodeled` |
| NM1 | T1032 U1 $25, T1033 U3 $1,500, T1032 U2 $25, from 2026-01-01 | rates.json | "T1032 Services performed by a Doula Birth U1 [...] 1 unit = 15 min $25.00" | quoted | The document's address says "Proposed" |
| NM2 | 36 units a year and 8 a day, of U1 and of U2 apart, and one birth in a pregnancy | rates.json | "Max of 8 units per day"; "Max of 36 units per Calendar year", in the U1 row and the U2 row; "Max of 1 unit - billed after delivery" | inferred | The two limits on time are quoted. The birth's row gives no period, and neither does NM-24-0004, so a pregnancy is our reading. Q-STATE |
| OH1 | T1032 $12.50 and T1033 $600, from 2026-01-01 | rates.json | "T1032 – Services provided by a doula birth worker, per 15 min unit: $12.50 per unit" | quoted | The date is the document's. The rule took effect 2024-10-03 |
| OH2 | 48 units in a pregnancy | rates.json | "provided in fifteen-minute units up to a maximum of forty-eight units" | quoted |  |
| OH3 | One birth in a pregnancy, and one in any 10 months | rates.json | "T1033 can be billed once per ten (10) months"; "One comprehensive support service, regardless of duration, provided during labor and delivery", in "a coverage period" | quoted | The coverage period is the rule's: from conception, or the first visit, to 365 days after the birth. [#3871](https://github.com/markgoho/doula-cloud/issues/3871) |
| OK1 | 59899 $64.45, 59409 $468.55, 59514 $325.45, 59612 $527.78, 59620 $546.50, all HD, from 2023-07-01 | rates.json | "59899 Prenatal & Postpartum Visit Billing Codes 99215 $ 161.13 $ 64.45 8 $ 515.60 59409 Labor & Delivery (VAGINAL DELIVERY ONLY) 59409 $ 720.84 $ 468.55" | quoted | What the state proposed in 2023. The same amounts as Arkansas's, and both sources print them |
| OK2 | 8 visits of 60 minutes or more, and 1 birth | rates.json | "be payable for Doula Services that are 60+ minutes. The limit of this code is 8 per member per pregnancy. All other codes are based off the same procedure code and are limited to one per member per delivery." | quoted |  |
| OR1 | T1033 HD $1,505, T1033 $215, T1033 22 $645, from 2025-01-01 | rates.json | "T1033 HD Global doula benefit with support at delivery $1505.00" | quoted |  |
| OR2 | 1 package and 4 more visits, or 4 single visits and one birth alone, in a pregnancy | rates.json | "Bill only once per pregnancy."; "OHA will pay up to four additional support visits"; "Bill once for each visit actually provided (up to two prenatal and two postpartum visits)."; "For labor and delivery support, bill only one of the following delivery codes per patient." | inferred | "Per patient" is read as in a pregnancy, and so are the 4 single visits. The 2 before and 2 after are recorded as `unmodeled` |
| PA1 | T1032 U7 and U8 $100, U9 $175, T1033 $1,000, from 2025-01-01 | rates.json | "T1032 U7 Doula Services (Prenatal visit) $100.00 Combined limit of 12 visits per calendar" | quoted |  |
| PA2 | 12 visits a year shared, 30 minutes or more each, U9 too, and 1 birth in a pregnancy | rates.json | "Combined limit of 12 visits per calendar"; "All visits using procedure code T1032 must be a minimum of 30 minutes."; "T1033 Labor and Delivery $1000.00 Limit one per pregnancy" | quoted |  |
| PA3 | 2 of U9 in a calendar year | rates.json | "$175.00 2 total “other services” per calendar year"; "is limited to a total of two visits for “other services” per 365 days" | quoted | The bulletin says both. Its fee table and its covered services chart say a calendar year, so that is counted, and the 365 days are in `notes` |
| RI1 | S9445 $100, 59400 and 59510 $900, S9446 $100, from 2023-07-01 | rates.json | "The rate per visit is $100."; "Labor and Delivery: The rate is $900." | quoted |  |
| RI2 | The birth is 59400 when it is vaginal and 59510 when it is a cesarean | rates.json | "59510 – Routine obstetric care including antepartum care, cesarean delivery, and postpartum care (labor & delivery doula services)"; "59400 – Routine obstetric care including antepartum care, vaginal delivery (with or without episiotomy, and/or forceps) and postpartum care" | quoted | The manual says a Managed Care plan may ask for a modifier with these codes |
| RI3 | 3 before, 1 birth, up to 7 after, 7 in all; 60 minutes or more a visit; $1,500 in a pregnancy | rates.json | "a Doula Provider may claim up to seven (7) post-natal visits"; "Pre-natal and post-natal visits must be at least sixty (60) minutes in duration to be billed."; "A doula may not receive more than $1500.00 per pregnancy." | quoted | The cap is in RI-21-0013, and is what 6 visits and the birth come to |
| SD1 | T1032 $17.32 and T1033 $616.01, from 2026-07-01 | rates.json | none | inferred, not read | The rates sit in an interactive report. Q-STATE |
| SD2 | One birth, and $1,800 for the time and the birth, in a pregnancy | rates.json | "Medicaid covers a maximum of $1,800 of doula services per pregnancy."; "One labor and delivery care visit is covered per recipient, per pregnancy." | quoted | More than $1,800 needs prior authorization |
| UT1 | T1032 $11.59 and T1033 $834.28; 32 units and 1 birth a year; from 2026-04-01 | rates.json | none | inferred, not read | The lookup is a form. Q-STATE |
| VA1 | 99600, 59425, 59430 $14.99; births $350; 99199 $50 | rates.json | "LABOR SUPPORT, VAGINAL BIRTH", "DOULA", "000350.00", in the 59409 row | quoted | The state's file has these rows with no HD. Q-STATE |
| VA2 | Those rates start 2022-01-01 | rates.json | "are set as of January 1, 2022, and are effective for services on or after that date" | quoted |  |
| VA3 | 6 units first, then 12 before and 24 after, and 2 incentives | rates.json | "with up to four visits during pregnancy and up to six visits in the 12 months postpartum"; "all other visits have a maximum capacity of four (4) units" | quoted | 1 visit of 6, 3 of 4, 6 of 4 |
| WA1 | 59899 U1 $750, T1032 $25, T1033 $750, from 2025-01-01 | rates.json | "59899 [...] U1 [...] 750 [...] Prenatal Intake" | quoted |  |
| WA2 | 80 units, 6 of them kept for after the birth; an intake of 2 hours or more | rates.json | "A maximum of 20 hours (80 units) is available across the prenatal and postpartum periods."; "1.5 hours (6 units) are designated"; "Limited to 18.5 hours (74 units)"; "a minimum of 2 hours" | quoted | The 6 are recorded as `unmodeled` |

<!-- end -->

### States with no rate

<!-- from rules.json: states-none -->

| # | Rule | Where | Quote | Tag | Note |
|---|---|---|---|---|---|
| X1 | Alabama does not pay | rates.json | none | inferred, not read | Q-STATE |
| X2 | Alaska, Hawaii, Idaho and South Carolina are not settled | rates.json | none | inferred | The file says `unconfirmed`, which is what is known. Q-STATE |
| X3 | Florida does not pay; a plan may | rates.json | "The Managed Care Plan shall provide the following expanded benefits" | quoted | Doula Services is in that list |
| X4 | Georgia does not pay | rates.json | "This bill would create a pilot program to provide coverage for doula care for pregnant Medicaid recipients." | inferred | As Iowa. Q-STATE |
| X5 | Indiana does not pay | rates.json | "T1032 [...] SV DOULA BRTH WRK PER 15 MIN [...] NOCOV [...] Non Covered Services" | quoted |  |
| X6 | Iowa does not pay | rates.json | "MEDICAID REIMBURSEMENT FOR MATERNITY CARE [...] INCLUDING DOULA CARE." | inferred | A bill that was introduced. It shows there was no coverage then, and does not say so now. Q-STATE |
| X7 | Kentucky does not pay | rates.json | "Last Action 01/30/26: to Health Services (H)" | inferred | As Iowa. One plan offers doula care as an extra. Q-STATE |
| X8 | Maine is not yet live | rates.json | "kicked off a rate determination process for doula services" | quoted | The notice of 2025-12-23 with the planned start of 2028-01-01 is gone from the site; this is the bulletin of 2026-11-18 |
| X9 | Mississippi does not pay | rates.json | none | inferred, not read | The news site refused the reader. Q-STATE |
| X10 | Nebraska is not yet live | rates.json | "No later than January 1, 2029, the department shall reimburse a provider for doula services." | quoted |  |
| X11 | North Carolina does not pay | rates.json | "Ref To Com On Rules and Operations of the Senate on 3/25/2025" | inferred | As Iowa. Q-STATE |
| X12 | North Dakota does not pay | rates.json | "Second reading, failed to pass, yeas 19 nays 26" | inferred | As Iowa. The bill failed in April 2025. Q-STATE |
| X13 | Tennessee does not pay | rates.json | "adds doula services [...] to the list of services that may be provided as medical assistance under the TennCare program" | inferred | As Iowa. The summary read is of the bill as introduced. Q-STATE |
| X14 | Texas does not pay | rates.json | "Last Action: 11/09/2026 H Filed", "Relating to Medicaid coverage and reimbursement of doula services." | inferred | As Iowa. Q-STATE |
| X15 | Vermont is not yet live | rates.json | "the Department of Vermont Health Access shall seek a state plan amendment" | quoted |  |
| X16 | West Virginia does not pay | rates.json | "File a state plan amendment to extend Medicaid coverage to include doula services." | inferred | As Iowa. Q-STATE |
| X17 | Wisconsin does not pay | rates.json | "Doula services aren't covered by Wisconsin Medicaid – known as BadgerCare – as of April 2026." | quoted | A news report that names the state's Department of Health Services |
| X18 | Wyoming does not pay | rates.json | none | inferred, not read | Q-STATE |

<!-- end -->

## Our own choices

These are DoulaCloud's design. No payer states them and none needs to, so they are outside the counts and the numbering has gaps where a rule moved here.

<!-- from rules.json: choices -->

| Choice | Where | Recorded in |
|---|---|---|
| One payer on a Claim | claim/draft.go | [#3461](https://github.com/markgoho/doula-cloud/issues/3461) |
| At most 50 Visits on a Claim | claim/claim.go | [#3461](https://github.com/markgoho/doula-cloud/issues/3461) |
| Two Engagements are one pregnancy when their end or due dates are within 300 days | claim/check.go | the code; it only decides what "the same pregnancy" means |
| A Visit is on one Claim at a time, and is freed when the Claim is withdrawn or reversed | claim/draft.go, claim/responses.go | [#3383](https://github.com/markgoho/doula-cloud/issues/3383) |
| A Visit in the future cannot be billed | claim/draft.go | [#3461](https://github.com/markgoho/doula-cloud/issues/3461) |
| Enrollment with the clearinghouse is tested on the day of sending | payerenrollment/payerenrollment.go | [#3382](https://github.com/markgoho/doula-cloud/issues/3382) |
| An unmodeled limit warns and never refuses | claim/check.go | [ADR-0074](../adr/0074-payer-rates-codes-and-limits-are-one-effective-dated-file-owned-by-the-api.md) |
| The first code of a service is the one billed | claim/draft.go | the code; New York has one code for each service |
| A payment is compared with our rate on the date of service. A plan line has none, so any payment above zero reads as paid | claim/status.go, claimmoney/claimmoney.go | [#3383](https://github.com/markgoho/doula-cloud/issues/3383) |
| No Claim without the business associate agreement | claim/check.go | [#3409](https://github.com/markgoho/doula-cloud/issues/3409) |
| No Claim with a blank in the Practice's billing details or the Client's street, city or state: the clearinghouse refuses the whole request | claim/check.go | [#3703](https://github.com/markgoho/doula-cloud/issues/3703) |
| No Claim without the Client's ZIP, or without a rate from a payer that prints one | claim/check.go | [#3702](https://github.com/markgoho/doula-cloud/issues/3702) |
| A correction's units are 1 to 99 | claim/correct.go | [#3383](https://github.com/markgoho/doula-cloud/issues/3383) |
| A member ID is up to 64 letters, digits or dashes. New York's is 8 characters, "in the format AANNNNNA", and that is not checked | engagement/payer.go | the code |
| A date due is shown 60 days ahead, with a second reminder at 14 | billingneeds/billingneeds.go | [#3382](https://github.com/markgoho/doula-cloud/issues/3382) |
| A Superbill offers T1032, T1033, S9445, 99600 and 59899, with no rate and no limit | superbill | [ADR-0075](../adr/0075-a-superbill-is-rendered-never-stored-holds-no-insurance-identifier-uses-a-fixed-diagnosis-list-and-never-passes-what-was-paid.md) |
| A Claim is billed on each day it was sent, or queued to be. One rejected, denied, corrected, withdrawn or reversed was billed; one the clearinghouse refused, or whose send never got through, was not. A remittance that paid nothing counts like a payment. A Claim the payer has never decided has no end date; one decided once and then sent again has one, from its last send | client/erasehold.go | [#3919](https://github.com/markgoho/doula-cloud/issues/3919) |
| A Program enrollment marked ended after a Claim was sent warns on its correction and does not stop it: the send checked it, and no end date is on file | claim/departed.go | [#4066](https://github.com/markgoho/doula-cloud/issues/4066) |
| A Visit whose day is covered by no Payer DoulaCloud can send to can be removed from its Claim, unless the payer has the Claim or has paid it | claim/removevisits.go | [#4101](https://github.com/markgoho/doula-cloud/issues/4101) |
| The idempotency key is the control number and the version | claim/subscriber.go | [#3474](https://github.com/markgoho/doula-cloud/issues/3474) |
| A Visit of a doula who deleted the login is not billed | claim/check.go, claim/visits.go | [#4002](https://github.com/markgoho/doula-cloud/issues/4002) |
| A Claim goes only to a payer with a clearinghouse id | claim/draft.go, engagement/eligibility.go | [#3461](https://github.com/markgoho/doula-cloud/issues/3461) |
| Nothing more is sent for a Claim whose Client was erased with no details held for it | claim/erased.go, claim/subscriber.go, engagement/eligibility.go | [#3908](https://github.com/markgoho/doula-cloud/issues/3908) |
| Visits move to the Payer that covers them now, and a Claim the first payer paid is withdrawn before that | claim/nextpayer.go | [#4080](https://github.com/markgoho/doula-cloud/issues/4080) |
| A payer settling a service differently from its rule is recurring at 3 Claims in 2 Practices, or 6 Claims in one, in 90 days | claim/differences.go | [#3703](https://github.com/markgoho/doula-cloud/issues/3703) |
| One answer from the NPI registry covers the enrollments and saves of the next 24 hours | npiregistry/answer.go | [#3917](https://github.com/markgoho/doula-cloud/issues/3917) |

<!-- end -->

## A contractor in a group

A Practice whose doulas are 1099 contractors is the open question in [`ny-medicaid-claims-route.md`](ny-medicaid-claims-route.md), number 3. This pass looked again and it is still open.

- **The manual, §13.3.1:** "Members of the group will either be owners, members or managing employees." A contractor is not an owner or a managing employee. "Members" is not defined.
- **The manual, §13.4:** payment may go to "The group which employs the doula; or, The group in which the doula is a member." The second half does not ask for employment.
- **The manual, §13.3.1:** the "compensation agreement between the group and its members must be in writing". A written contract with a contractor could be that agreement.
- **Two other New York manuals**, [Midwifery][MIDWIFE] §20.2 and [Physician][PHYSICIAN] page 9: "Members of the group will either be principals (associates), employees, independent contractors or a combination of the above." The doula manual does not say it.
- **Federal, 42 CFR 447.10(g):** payment may go to "The employer of the practitioner, if the practitioner is required as a condition of employment to turn over his fees to the employer", or to "A foundation, plan, or similar organization operating an organized health care delivery system, if the practitioner has a contract under which the organization submits the claim." The second is a route for a contractor, if a Practice is such an organization.

So a contractor who has joined the group in eMedNY, with a written agreement, looks payable through the group. That is a reading, not a rule. The code asks for the group link and does not ask about employment, which fits the reading. Q-DOH-1 settles it.

## New York only, or any state

<!-- from rules.json: scopes -->

| Table | generic | data | hardcoded |
|---|---|---|---|
| New York fee-for-service | 24 | 55 | 5 |
| New York Managed Care | 0 | 18 | 0 |
| Eligibility | 12 | 4 | 0 |
| Sending, responses and money | 22 | 1 | 0 |
| Reason codes | 37 | 0 | 0 |
| States with a rate | 0 | 63 | 0 |
| States with no rate | 0 | 18 | 0 |
| **All** | **95** | **159** | **5** |

<!-- end -->

Every rule that is still **hardcoded** says in its note which issue takes it out of the code, or why it stays (`stays` in `rules.json`). A test asks for one or the other.

A payer gets a Claim only once the file states its clearinghouse id, a code for the visits and one for the birth, its diagnosis codes and that it is billed first (`Billable`). What it does not state it does not get: no birth attestation, no Certification Statement, no consent to telehealth.

What another state's Claim needs that is Go today, and not data:

1. **Units.** Always 1 (N21, [#4529](https://github.com/markgoho/doula-cloud/issues/4529)). Seventeen payers in the file pay by 15 minutes.
2. **Which code.** Always the first (`claim/draft.go`, [#4530](https://github.com/markgoho/doula-cloud/issues/4530)). DC, Illinois, Nevada, New Jersey, Rhode Island and Virginia have a code for each kind of birth.
3. **Which service.** Only `perinatal` and `birth` are drafted (N27, [#4532](https://github.com/markgoho/doula-cloud/issues/4532)). Other states name a visit before and a visit after the birth, an intake, an incentive, a group session.
4. **Limits by the year, by a run of days or months, by units of time, by a pool or by dollars** (N18, [#4531](https://github.com/markgoho/doula-cloud/issues/4531)). The rates file can say each of them. The check counts Visits in a pregnancy and in a day, so a payer that has any other gets no Claim until it does. A limit the file can only say in words is under `unmodeled`, with why in `because`: it warns and stops nothing.

Facts that are in the file with only one value the code can follow. The file refuses any other, so a state that has another cannot be entered until the code can do it:

- `certificationStatement.years` is 1, and one payer at most asks for a statement (N39).
- `writtenRecommendation.signedBy`, `telehealthConsent.by`: the first Visit (N44a, N26b).
- `telehealthConsent.minors`: a Client under 18 consents alone (N26c).
- `filing.triesCount`: every resend (N51).
- `lateReview.askBy`: fax, email and mail, and no other way (N52d).
- `billedFirst`: a Claim is only ever written with the payer first (N32).

New York's are the only places of service (N15, N23 to N26) and diagnosis codes (N19, N20) in the file.

## Tickets

Filed from this audit, all under [#335](https://github.com/markgoho/doula-cloud/issues/335). A rule wrong in several states for one reason has one ticket.

| Ticket | Rows |
|---|---|
| [An eligibility check asks about the date of service, not today (#3862)](https://github.com/markgoho/doula-cloud/issues/3862) | E1 |
| [An eligibility check for a Payer that starts in a later month waits for that month (#3887)](https://github.com/markgoho/doula-cloud/issues/3887) | E12, E13 |
| [New York: a denied claim goes again as an original, and a correction or void names the last paid claim (#3863)](https://github.com/markgoho/doula-cloud/issues/3863) | N53, N55, N56, S5, C29, M6, built 2026-12-22 |
| [New York: a claim sent after 90 days carries a delay reason code, or is not offered (#3864)](https://github.com/markgoho/doula-cloud/issues/3864) | N46, built 2026-12-22 |
| [A Visit says where it happened, so a claim carries the right place of service and telehealth modifier (#3865)](https://github.com/markgoho/doula-cloud/issues/3865) | N15, N23 to N26, built 2026-12-22 |
| [New York: the Two Year Claim Review is offered only for a claim more than two years old (#3866)](https://github.com/markgoho/doula-cloud/issues/3866) | N52, built 2026-12-22 |
| [The New York Certification Statement is checked on the day a claim is sent, and not for a plan's claim (#3867)](https://github.com/markgoho/doula-cloud/issues/3867) | N40, M9 |
| [The group's own Certification Statement is recorded, and checked before a claim is sent (#3999)](https://github.com/markgoho/doula-cloud/issues/3999) | N41, built 2026-12-23 |
| [New York: care given while the Certification Statement had lapsed is named before a claim is sent (#4000)](https://github.com/markgoho/doula-cloud/issues/4000) | N40b, built 2026-12-23 |
| [New York: an eligibility check says when the Certification Statement has lapsed (#4001)](https://github.com/markgoho/doula-cloud/issues/4001) | E14, built 2026-12-23 |
| [A claim to a plan that needs no claims enrollment is not held up for one (#3868)](https://github.com/markgoho/doula-cloud/issues/3868) | M10 |
| [A doula who bills New York as an individual is not asked for a group (#3869)](https://github.com/markgoho/doula-cloud/issues/3869) | N36, N37, N37a, M8 |
| [A birth that crosses midnight is billed as the birth (#3870)](https://github.com/markgoho/doula-cloud/issues/3870) | N27, N28 |
| [A limit can be once in 9 or 10 months, 280 days or 12 months from the first claim (#3871)](https://github.com/markgoho/doula-cloud/issues/3871) | AZ2, CO2, KS1, MT2, OH3 |
| [State limits the rates file leaves out are in it, or recorded as unmodeled (#3872)](https://github.com/markgoho/doula-cloud/issues/3872) | N18, AZ2, MA2, MO2, NM2, OK2, OR2, PA2, RI3, SD2, WA2 |
| [Delaware: the incentive code and the postpartum modifier have a source, or are taken out (#3873)](https://github.com/markgoho/doula-cloud/issues/3873) | DE3, built 2026-12-23 |
| [Illinois: the rates start when the fee schedule says, and the daily limits are in the file (#3874)](https://github.com/markgoho/doula-cloud/issues/3874) | IL2, IL3, built 2026-12-23 |
| [New Jersey: the doula codes are in the file (#3875)](https://github.com/markgoho/doula-cloud/issues/3875) | NJ2, built 2026-12-23 |
| [Nevada: the doula codes carry U1, and two of the six visits are conditional (#3876)](https://github.com/markgoho/doula-cloud/issues/3876) | NV2, NV3, built 2026-12-23 |
| [Pennsylvania: the birth is once in a pregnancy, and other services are twice a year (#3877)](https://github.com/markgoho/doula-cloud/issues/3877) | PA2, PA3, built 2026-12-23 |
| [Rhode Island: a vaginal birth is 59400 (#3878)](https://github.com/markgoho/doula-cloud/issues/3878) | RI2, built 2026-12-23 |

Already filed: [A claim's charge is the Practice's customary charge (#3705)](https://github.com/markgoho/doula-cloud/issues/3705), N29; [The NYC ZIP list comes from HUD's crosswalk (#3709)](https://github.com/markgoho/doula-cloud/issues/3709), N7, built 2026-12-22.

## Questions to ask

Each names the rows it settles. New York's are the `questions` of [`rules.json`](../../api/internal/payerrates/rules.json); when one is answered (`replied` by its office, `answered` by a published source), dropped or deferred, say so in its `closed` there and in the rules it names. The rest are written here.

<!-- from rules.json: questions -->

### New York State Department of Health, Maternal and Child Health Policy

MaternalAndChild.HealthPolicy@health.ny.gov, printed in [PM]. Sent on 2026-12-24, by email.

- **Q-DOH-1** (N42): "Doula Policy Manual 13.1.2 lets a group bill when the doula is enrolled in Medicaid and affiliated with the group, and 13.4 allows payment to a group that employs the doula or "in which the doula is a member". Does "member" include an independent contractor who is enrolled, affiliated with the group, and has a written agreement with it? (The Physician and Midwifery manuals name independent contractors as group members; the doula manual does not say either way.)"
- **Q-DOH-2** (N7, N8): "The member's ZIP code decides the doula rate. When a ZIP code covers both New York City and a neighboring county, such as 11001 or 11040, which rate applies? Which rate applies when the member's address on file is outside New York State?"
- **Q-DOH-8** (N26c): "A Medicaid member under 18 had a miscarriage or stillbirth, has no living child, and is receiving doula support in the 12 months after. May the member consent alone to that support, including by telehealth, or is a parent's or guardian's consent required?"

### New York State Department of Health, telehealth policy office

telehealth.policy@health.ny.gov, 518-473-2160, printed in [TH]. Sent on 2026-12-24, by email.

- **Q-DOH-5** (N26b): "Telehealth Policy Manual section 8 asks for consent to be documented before or during the first telehealth visit. If that was missed and consent was documented afterward, are the telehealth visits after that date payable?"

### New York State Department of Health, Bureau of Medical Review Claims Unit

pend@health.ny.gov, 1-800-342-3005, option 3, printed in an eMedNY notice of June 4, 2026. Sent on 2026-12-24, by email.

- **Q-EMED-5** (N51): "Edit 02292 counts paid and denied claims for the same service. Does it count an adjustment (frequency code 7) to a paid claim? Does it still count the paid claim that the adjustment replaced?"
- **Q-EMED-18** (N52e): "When the Two Year Claim Review approves a claim, do you pay the claim that was denied for edit 01292, or does the provider bill it again? If again, by when, and what goes on it? If the review says no, does your office take an appeal of that decision?"

### eMedNY, provider services

emednyproviderservices@emedny.org, printed in [x12-CG] sections 3 and 6, for connectivity and technical issues, so a billing question may be sent on. The fallback is the [contact form](https://www.emedny.org/contacts/emedny.aspx). Sent on 2026-12-24, by email.

- **Q-EMED-4** (N28): "Labor support starts on one day and the birth is the next day. Which date of service goes on the T1033 line?"
- **Q-EMED-7** (N40b): "A doula's ETIN certification lapsed for two weeks and was then renewed. If the new statement's As of date is on or before the day the old one lapsed, are visits in between payable? If it is dated later, can those visits be covered at all?"
- **Q-EMED-10** (N35a): "A doula has left our group, and the end date is on file. Does edit 00164 test group membership on the date of service, or on the day the claim, adjustment or resubmission arrives?"
- **Q-EMED-12** (N54a): "A group's paid claim named the wrong rendering provider (Loop 2310B). The group and the member are right. Can an adjustment (frequency code 7) name the right one, or must the claim be voided and billed again?"
- **Q-EMED-14** (N56a): "If a void (frequency code 8) is rejected or denied, does the original claim stay paid, so that it can be voided again or adjusted with the same TCN?"

### Answered in writing

- **Q-EMED-3** (N30): "Does an 837P claim for doula services need a billing provider taxonomy code? If so, is 374J00000X right for a doula-only group?" eMedNY HIPAA Support, [EMEDNY-2026-12-24]: a taxonomy is not necessary to bill.
- **Q-EMED-6** (S5): "For a claim approved and paid at zero, which status category does the 277 return: F1, F0 or F4? Is a denied claim always F2?" eMedNY HIPAA Support, [EMEDNY-2026-12-24]: paid gets F1 and denied gets F2.
- **Q-EMED-13** (E14): "A clearinghouse submits a real-time 270 for a provider. Does eMedNY also check that the provider in loop 2100B is certified to that ETIN?" eMedNY HIPAA Support, [EMEDNY-2026-12-24]: the provider need not be certified with the ETIN when the clearinghouse sends its own MMIS ID in the 2100B REF segment. Whether Stedi does is Q-STEDI-5.

### Answered by published sources

- **Q-DOH-4** (N5, N20): "Is Z32.2 the diagnosis for a prenatal T1032 visit and Z32.3 for a postpartum one? Have the T1032 and T1033 fees been the same since March 1, 2024?" The T1032 row of [PM] section 14 reads "Z32.2 (prenatal/ pregnancy) or Z32.3 (postpartum)", the T1033 row reads "Z32.2", and section 13.6 says "The FFS doula services fee schedule is effective March 1, 2024." The first posted schedule, March 15, 2024, has the same prices as today's, so that they never changed is read from the matching copies.
- **Q-EMED-1** (N9): "Do T1032 and T1033 need any modifier on a fee-for-service claim?" eMedNY's own sample, [ePACES] slides 64 and 66 to 74, bills T1032 with all four modifier boxes empty and shows "The claim/line has been paid". The only modifier case it names is telehealth. It has no T1033 sample.
- **Q-EMED-2** (N39, N41): "A doula-only group bills through a clearinghouse, and the group and each doula have signed a Certification Statement. Is a claim refused when the group's has lapsed and the doula's is current? Is a statement still good on the day one year after its As of date, or does it lapse the day before?" "The Billing Provider is not certified with the Electronic Transmitter Identification Number (ETIN)." is a listed rejection in [PAE], and "These “Front-end” rejections stop the claims from being adjudicated or paid." The day joins two sources: "the new certification date will be 1 year from the date on the form" ([ETIN]) and "claims and other transactions will be rejected on the expiration date" ([MU-2010]). So the last good day is the day before the anniversary.
- **Q-EMED-8** (N46a): "Your 2021 FAQ says delay reason codes 2, 3, 11 and 15 must be billed on paper for professional claims. Is that still so, or can they go on an 837P now?" Answered on 2026-12-23 by eMedNY's own published notices, not by a call or a message: nobody was asked. All four stay on paper for a professional claim. eMedNY said so of 2 and 3 on December 5, 2013, of 3 again on February 13, 2018, of 11 on April 29, 2014 and of 15 on May 5, 2023: each notice says "cannot be electronically submitted". The rows are N46a and its sources.
- **Q-EMED-16** (N52c): "A claim over two years old is sent for the edit 01292 denial within 60 days of the court order or system change, but after its delay reason's own 30 days. Will the Two Year Claim Review still consider it?" "All claims over two years old must be submitted directly to eMedNY within 60 days of the date submission came within control of the provider." ([FOD-7000]) No source says outright that the delay reason's own 30 days do not apply; that is a reading of the more specific rule, which the app follows.

### Not asked

- **Q-DOH-3** (N24, N26): T1032 by telehealth, and the in-person places. [TH] sections 9.2 and 9.3 cover "all professional claims for telehealth services" and call 95, GT, 93 and FQ "allowable", and [BG] field 24B says only that the code "indicates the type of location where the service was rendered". No document prints T1032 beside 95. What is left is not worth asking.
- **Q-DOH-6** (N15a): A birth by telehealth. [PM] section 11 allows it "in extenuating circumstances, such as illness, emergency or precipitous birth, in which case the current telehealth policy will apply.", and [BG] field 16A keeps the emergency box for "when the condition being treated is related to an emergency". No source says outright that keeping the reason in the record is enough. What is left is not worth asking.
- **Q-EMED-9** (N46): Delay reason 4 or 8 more than 60 days after a denial. Treated as yes: [DF] says a claim over 90 days old "cannot be submitted if no delay reason code is appropriate", and edits 02160 and 02163 in [EEKB] do not list an earlier denial among what makes 4 and 8 invalid. This is a reading: [540.6] still says a claim "not correctly resubmitted within 60 days" is not valid.
- **Q-EMED-11** (N40a): The certification of a doula who has left. [OSC] pages 11 and 12 say the edit denies a claim only when there is no active ETIN affiliation with "at least one of" the supervising, rendering and billing providers, and that it "uses the date of service to determine whether the ETIN affiliation is active." The group's own is checked, so a former doula's should not matter.
- **Q-EMED-15** (S5a): Relying on a spoken answer. No source answers it, and it matters only for a phone call.

### Deferred, and what brings each back

- **Q-DOH-7** (N44a): "Doula Policy Manual Appendix A says a recommendation must be obtained before doula services begin. A member's doula care began while the statewide standing order was in effect, the order then ended without a renewal, and a licensed practitioner signed a written recommendation before the next visit. Are the visits after the order ended covered? If the recommendation is signed after one of those visits, are the later visits covered? Does one recommendation cover one pregnancy and its 12 months postpartum?" One recommendation covers "the duration of the pregnancy and up until 12 months postpartum." ([PM] Appendix A). The standing order runs through June 9, 2027 ([SO]), and it was reissued with no gap in 2025 and 2026. **Ask if it ends without a renewal, or if a new Commissioner does not reissue it.**
- **Q-EMED-17** (N46e): "We mailed a claim over 90 days old on form 150003 with a delay reason, and it never showed on a remittance. Can we mail it again with the same delay reason after that reason's 30 days, if the first one was mailed in time? What proves the first mailing? Does the second one count as one of the two resubmissions?" [FOD-7005] says a claim that never appeared on a remittance is taken never to have reached eMedNY and has to be sent as a new original, and [540.6] counts a claim as submitted "upon its receipt". So a second mailing after the reason's 30 days is late, and it uses no resubmission. **Ask only if a Practice can show that eMedNY received a missing envelope in time.**

<!-- end -->

### Each Medicaid Managed Care plan

The provider line for each plan is in [MC].

- **Q-PLAN** (M3, M4, M5, M6, M7, M8): "For doula services to a Medicaid member: Which codes, modifiers and places of service do you accept? What are your visit limits? What do you pay in New York City and in the rest of the state? How long after the date of service can a claim be filed, and how long after a denial can it be corrected? Is a denied claim sent again as frequency 1 or 7? How do you link a doula to a group? How many years must a doula keep a member's records, and from which day: the service, the claim or the payment?" **Answered in part by the plans' own published pages**, read on December 26, 2026: seven of the 12 print how long a claim can wait, HIP and MetroPlusHealth print their doula codes and limits, and HIP, UnitedHealthcare, Healthfirst and MVP say a denied claim is replaced with frequency 7. Each plan's contract comes first. The table and what is still open are in [`ny-plan-claim-rules.md`](ny-plan-claim-rules.md). [#4882](https://github.com/markgoho/doula-cloud/issues/4882) put them in the rules.

### Stedi

Support, from the Practice-facing Stedi account. The first four were asked in the support channel on December 24, 2026, and the reply came the same day.

- **Q-STEDI-1** (M12): "Is each of these the id for the plan's New York Medicaid Managed Care members, for claims and for eligibility: CDPHP 141641028, Excellus 10323, Fidelis Care 11315, Healthfirst 80141, HIP 55247, Independent Health 95308, MetroPlusHealth 13265, Molina 16146, UnitedHealthcare 87726? The payer list names no Medicaid program for them." **Answered in part:** the ids look correct. Stedi is still checking that HIP's covers its Medicaid members, and whether UnitedHealthcare's remittances need an enrollment under 04567. **Both are answered by the plans' own pages**, read on December 26, 2026: HIP's guide for doulas gives 55247 for its Medicaid members, and UnitedHealthcare's list of remittance ids gives New York `NYU01`, another name for 87726 in Stedi's list, and gives 04567 to other states. See [`ny-plan-claim-rules.md`](ny-plan-claim-rules.md).
- **Q-STEDI-2** (E3, E6, E7, E7a, E8, E9, S7, S9, S11, S11a): "Which AAA reject reasons mean the member was not found, and which mean try again? How do the New York plans spell their names in a 271? Does New York Medicaid answer any service type for doula care? Is the trace number on the remittance always the one on the deposit? Which 277CA categories mean the claim was refused? Is `insuranceType` `MEDICAID` right for a Medicaid Managed Care plan?" **Answered in part:** E7, E8, S7, S9 and S11. How plans spell their names (E6) and the spelling sent back to a payer (E9) were not in the message.
- **Q-STEDI-3** (N46f): "When you enroll a New York Medicaid provider for remittances, does the enrollment make your ETIN the provider's Default ETIN at eMedNY, so the answers to paper claims come on the 835 too? Or does the provider have to file the Default ETIN Selection Form, EMEDNY-401103, naming your ETIN?" **Not answered yet:** Stedi is checking.
- **Q-STEDI-4** (no rule; the weekly test claims, [#4192](https://github.com/markgoho/doula-cloud/issues/4192)): "Do you bill a claim submitted with a test API key? Your price list says test mode is free, and your page on claim submission billing makes no exception for tests. What is the fair use limit on test claims? We send 7 a week." **Answered:** claims sent with a test key are not billed. Stedi publishes no limit, and 7 a week with some runs by hand is fine.
- **Q-STEDI-5** (E14): "For New York Medicaid eligibility checks (MCDNY), do you send your own MMIS ID in the 2100B REF segment, or does the provider's own ETIN certification have to be current? If a provider's certification lapses, do their eligibility checks stop?" Asked in the support channel on December 24, 2026.

### State Medicaid agencies

- **Q-STATE**: one question for each state: "Is this your current fee and limit for doula services, and from what date?" with the row's figures.

| State | Rows | Who to ask |
|---|---|---|
| Alaska, Hawaii, Idaho, South Carolina | X2 | Each state's Medicaid provider services: "Does Medicaid pay a doula?" |
| Arkansas | AR2 | Department of Human Services, provider assistance: is a birth limited to one in a pregnancy? |
| California | CA1 | Department of Health Care Services, the doula benefit's contact on the chart's page |
| Georgia, Iowa, Kentucky, North Carolina, North Dakota, Tennessee, Texas, West Virginia | X4, X6, X7, X11, X12, X13, X14, X16 | Each state's Medicaid provider services: "Does Medicaid pay a doula today?" |
| Alabama, Mississippi, Wyoming | X1, X9, X18 | The same question |
| Delaware | DE3 | Division of Medicaid and Medical Assistance: Delaware First Health prints T5999 HD for the incentive and HD on a visit after the birth. Does every plan, and the state, take the same? |
| Illinois | IL3 | Department of Healthcare and Family Services, 877-782-5565: are the birth and the first newborn visit each paid once in a pregnancy? |
| Louisiana | LA1 | Louisiana Medicaid provider relations: from what date are the S9445 and 99199 fees? |
| Massachusetts | MA1, MA2 | MassHealth provider services: are the rates in 101 CMR 319.03 current? |
| Minnesota | MN2 | Minnesota Health Care Programs provider help: T1033 and U4, and is it 18 sessions with the birth in them? |
| New Hampshire | NH1 | New Hampshire Medicaid provider relations |
| South Dakota | SD1 | South Dakota Medicaid provider services |
| Utah | UT1 | Utah Medicaid provider services |
| Virginia | VA1 | Department of Medical Assistance Services: do the doula codes carry HD? |

## Written answers

An answer from a payer or a state is kept here in its own words, with who sent it and when, and a rule cites it by its key. A person's name stays out; the office is enough.

<!-- from rules.json: answers -->

### DOH-2026-12-17
- **From:** New York State Medicaid, Maternal and Child Health Policy Team, by email, 2026-12-17
- **Asked:** Which of the two New York doula rates applies: does NYC or Rest of State follow the place of the service, the doula's address or where the member lives?
- **Answer:** "The Medicaid Member's zip code determines the reimbursement rate for doula services claims."
- **What is kept:** The sentence that decides the rule, as recorded when it arrived. The rest of the message is not in the repository.
- **Recorded in:** https://github.com/markgoho/doula-cloud/issues/3702

### STEDI-2026-12-24-AAA
- **From:** Stedi support, by support channel, 2026-12-24
- **Asked:** Which AAA reject reasons mean the member was not found, and which mean try again?
- **Answer:** "AAA errors 64, 65, 67, 71, and 72 indicate that the payer can't find the member with the info you've submitted, but you can 'try again' with slightly different information. AAA errors like 42 and 80 indicate an outage or timeout error on the payer's end, and should be retried after a few minutes."
- **What is kept:** The part that answers this question, word for word. The rest of the message is in the support channel.
- **Recorded in:** https://github.com/markgoho/doula-cloud/issues/4086

### STEDI-2026-12-24-277
- **From:** Stedi support, by support channel, 2026-12-24
- **Asked:** Which 277CA categories mean the claim was refused?
- **Answer:** "A3, A6, A7, and A8 mean the claim was rejected and won't move forward. Check the statuses at every level of the 277CA. A rejection at any level means the claim was rejected, even if the claim-level status shows A1 and 20."
- **What is kept:** The part that answers this question, word for word. The rest of the message is in the support channel.
- **Recorded in:** https://github.com/markgoho/doula-cloud/issues/4086

### STEDI-2026-12-24-TRN
- **From:** Stedi support, by support channel, 2026-12-24
- **Asked:** Is the trace number on the remittance always the one on the deposit?
- **Answer:** "Usually yes. The trace number in the 835 (TRN02, Check or EFT Trace Number) should match the trace number the payer sends with the deposit's record."
- **What is kept:** The part that answers this question, word for word. The rest of the message is in the support channel.
- **Recorded in:** https://github.com/markgoho/doula-cloud/issues/4086

### STEDI-2026-12-24-MC
- **From:** Stedi support, by support channel, 2026-12-24
- **Asked:** For a claim to a New York Medicaid Managed Care plan, such as Healthfirst or Fidelis, is MEDICAID the right value to send on the claim itself?
- **Answer:** "Yes, in general, we recommend sending MEDICAID for claims to Medicaid Managed Care plans like Healthfirst and Fidelis. Use Claim Filing Indicator MC (Medicaid) on the 837P. Each plan sets its own requirements so we can't guarantee every plan will accept MC. If a plan wants a different value, the 277CA rejection should flag the claim filing indicator, usually with the value it expects."
- **What is kept:** The whole message, word for word, without its links.
- **Recorded in:** https://github.com/markgoho/doula-cloud/issues/4086

### EMEDNY-2026-12-24
- **From:** eMedNY HIPAA Support, by email, 2026-12-24
- **Asked:** Does a doula claim need a billing provider taxonomy code? For a claim approved and paid at zero, which status category does the 277 return, and is a denied claim always F2? When a clearinghouse sends a real-time 270, does eMedNY also check that the provider in loop 2100B is certified to the ETIN?
- **Answer:** "Taxonomy codes are not necessary to bill. Paid claims will get a F1. Denied will get a F2. If the Provider's NPI in 2100B is not Certified with the ETIN in GS02, you will send the Service Bureau's MMIS in the 2100B REF segment."
- **What is kept:** The three answers, word for word. They came with two pictures of the REF rows of the companion guide, which are not kept.
- **Recorded in:** https://github.com/markgoho/doula-cloud/issues/4086

<!-- end -->

## How the sources are watched

`claims-sources.yml` fetches every source here and in `rates.json` each Monday, compares it with the last copy, and opens an issue that names the rules when one has changed ([`docs/environment.md`](../environment.md#the-sources-of-the-claims-rules)). No model reads anything.

It also reads these index pages, and opens an issue for a document on one that the inventory does not list:

<!-- from rules.json: indexes -->

- [eMedNY, Doula provider manual](https://www.emedny.org/ProviderManuals/Doula/)
- [New York State Medicaid Update](https://www.health.ny.gov/health_care/medicaid/program/update/main.htm)
- [New York State Department of Health, doula services](https://www.health.ny.gov/health_care/medicaid/program/doula/)
- [DC Department of Health Care Finance, publications](https://dhcf.dc.gov/publications)

<!-- end -->

These sources refuse a job, or answer it with a page that holds nothing. A person reads each one in a browser, and the api tests fail once a date has passed:

<!-- from rules.json: by-hand -->

| Source | Why a job cannot read it | Read again by |
|---|---|---|
| <https://www.medicaid.gov/medicaid/spa/downloads/AR-26-0004.pdf> | medicaid.gov answers a job with 403. | 2027-05-14 |
| <https://www.medicaid.gov/medicaid/spa/downloads/DE-25-0002.pdf> | medicaid.gov answers a job with 403. | 2027-05-14 |
| <https://www.medicaid.gov/medicaid/spa/downloads/NH-25-0015.pdf> | medicaid.gov answers a job with 403. | 2027-05-14 |
| <https://www.medicaid.gov/medicaid/spa/downloads/NJ-22-0020.pdf> | medicaid.gov answers a job with 403. | 2027-05-14 |
| <https://www.medicaid.gov/medicaid/spa/downloads/NM-24-0004.pdf> | medicaid.gov answers a job with 403. | 2027-05-14 |
| <https://www.medicaid.gov/medicaid/spa/downloads/NV-23-0016.pdf> | medicaid.gov answers a job with 403. | 2027-05-14 |
| <https://www.medicaid.gov/medicaid/spa/downloads/NV-25-0013.pdf> | medicaid.gov answers a job with 403. | 2027-05-28 |
| <https://www.medicaid.gov/medicaid/spa/downloads/OK-23-0014.pdf> | medicaid.gov answers a job with 403. | 2027-05-28 |
| <https://www.medicaid.gov/medicaid/spa/downloads/RI-21-0013.pdf> | medicaid.gov answers a job with 403. | 2027-05-28 |
| <https://www.medicaid.gov/medicaid/spa/downloads/SD-24-0017.pdf> | medicaid.gov answers a job with 403. | 2027-05-28 |
| <https://www.medicaid.gov/medicaid/spa/downloads/VA-26-0006.pdf> | medicaid.gov answers a job with 403. | 2027-05-28 |
| <https://www.nysenate.gov/legislation/laws/PBH/2504> | nysenate.gov answers a job with 403. | 2027-06-25 |
| <https://www.mass.gov/doc/rates-for-doula-services-effective-december-8-2023-0/download> | mass.gov answers a job with 403. | 2027-06-11 |
| <https://mississippitoday.org/2026/11/04/mississippi-medicaid-wont-confirm-if-it-will-use-federal-grant-to-pay-for-doulas-next-year/> | The site answers a job with 403. | 2027-06-11 |
| <https://portal.kmap-state-ks.us/Documents/Provider/Bulletins/24099%20%20-%20General%20-%20Doulas_Enrollment_and_Coverage.pdf> | The portal redirects a job without end. | 2027-06-11 |
| <https://medicaid.alabama.gov/content/2.0_Newsroom/2.7_Special_Initiatives/2.7.7_Transforming_Maternal_Health_TMaH_Model.aspx> | The site does not send its whole certificate chain, so a job cannot verify it. | 2027-06-11 |
| <https://www.lamedicaid.com/provweb1/fee_schedules/ProServLabXRayRadASC_Fee.htm> | The site does not send its whole certificate chain, so a job cannot verify it. | 2027-06-11 |
| <https://www.dhs.state.mn.us/dhs16_190890> | The site answers a job with a captcha. | 2027-06-11 |
| <https://www.dhcs.ca.gov/providers-partners/doula-services-frequently-asked-questions-doula-providers-reimbursement-faq/> | The site answers a job with an empty page. | 2027-06-25 |
| <https://www.dhcs.ca.gov/providers-partners/medi-cal-ffs-doula-billing-codes-chart/> | The site answers a job with an empty page. | 2027-06-25 |
| <https://nhmmis.nh.gov/portals/wps/portal/DocumentsandForms> | The site answers a job with an empty page. | 2027-06-25 |
| <https://wyoleg.gov/InterimCommittee/2025/10-202506235-04LSOReviewofStrategiestoImproveMaternalHealthCareAccess> | The address gives a job a page with no text. | 2027-06-25 |
| <https://stplan.dhhs.utah.gov/lookup/CoverageLookup.php> | The rates come after a form, so the page alone does not hold them. | 2027-06-25 |
| <https://dss.sd.gov/medicaid/providers/feeschedules/> | The rates are in an interactive report, so the page alone does not hold them. | 2027-06-25 |
| <https://www.in.gov/medicaid/providers/files/IHCP-Professional-Fee-Schedule-With-Cutbacks.xlsx> | Indiana issues the whole fee schedule again often, so a change says nothing about doulas. | 2027-06-25 |
| <https://www.hca.nm.gov/sites/default/files/rf/Fee%20for%20Service/Proposed%20Fee%20Schedules%20or%20Rates/Proposed%20Reproductive%20Health%20Benefits%20Rates> | hca.nm.gov answers GitHub's runners with 403. | 2027-06-25 |
| <https://npiregistry.cms.hhs.gov/api-page> | The page is drawn by a script, so a job reads an empty one. | 2027-05-14 |
| <https://www.emedny.org/hipaa/5010/edit_error/index.aspx> | It is a search form, so the page a job reads holds no edit. Search for each edit the rules cite. | 2027-03-26 |
| <https://www.nycourts.gov/reporter/files/bv/195Misc2d.pdf> | nycourts.gov answers a job with 403. A printed decision does not change; read again for later rulings on it. | 2027-06-25 |

<!-- end -->

## Sources

<!-- from rules.json: sources -->

- **FS**: eMedNY, [Doula fee schedule](https://www.emedny.org/ProviderManuals/Doula/PDFS/Doula_Fee_Schedule.xlsx)
- **PM**: eMedNY, [Doula Services Policy Manual](https://www.emedny.org/ProviderManuals/DOULA/PDFS/Doula_Policy_Guidelines.pdf), March 2026
- **BG**: eMedNY, [Doula Services Professional Billing Guidelines](https://www.emedny.org/ProviderManuals/Doula/PDFS/Doula_Billing_Guidelines.pdf), version 2024-01, November 22, 2024
- **GB**: eMedNY, [Information for All Providers, General Billing](https://www.emedny.org/ProviderManuals/AllProviders/PDFS/Information_for_All_Providers-General_Billing.pdf), June 9, 2025
- **GPOL**: eMedNY, [Information for All Providers, General Policy](https://www.emedny.org/ProviderManuals/AllProviders/PDFS/Information_for_All_Providers-General_Policy.pdf), version 2022-2, December 30, 2022
- **GP837**: eMedNY, [General Professional Billing Guidelines](https://www.emedny.org/ProviderManuals/AllProviders/General_Billing_Guidelines_Professional.pdf), version 2022-01, August 15, 2022, the entries for CLM05-3 and REF F8, and the TCN
- **ePACES**: eMedNY, [ePACES for Doula](https://www.emedny.org/training/PDF/ePACES_for_Doula.pdf), September 24, 2024
- **MIDWIFE**: eMedNY, [Midwifery Provider Policy Manual](https://www.emedny.org/ProviderManuals/Midwife/PDFS/Midwife_Manual_Policy_Section.pdf), September 2026
- **PHYSICIAN**: eMedNY, [Physician Manual Policy Guidelines](https://www.emedny.org/ProviderManuals/Physician/PDFS/Physician_Manual_Policy_Guidelines.pdf), November 2026, page 9
- **TG**: eMedNY, [Guide to Timely Billing](https://www.emedny.org/ProviderManuals/AllProviders/Guide_to_Timely_Billing.pdf), 2018
- **DF**: eMedNY, [FAQs on Delayed Claim Submission](https://www.emedny.org/ProviderManuals/AllProviders/PDFS/FAQs_on_delayed_claims.pdf), file dated January 6, 2021
- **FOD-7000**: eMedNY, [Submitting Claims over Two Years Old](https://www.emedny.org/HIPAA/QuickRefDocs/FOD-7000_Subm_Claims_over_2_Years_Old_7-15-11.pdf), version 1.11, June 9, 2025, the review form, which is later than the date in its address
- **2YR-2025**: eMedNY, [Fax and email for two-year waiver requests](https://www.emedny.org/Listserv/eMedNYGeneralUpdates/twoyearwaiver_-_6-5-25.pdf), June 5, 2025: requests must be received within 60 days of the date on the remittance advice
- **PPCF-2026**: eMedNY, [New form for pending claims and two-year waiver requests](https://www.emedny.org/Listserv/eMedNYGeneralUpdates/newFormPayerCommRequest_-_6-4-26.pdf), June 4, 2026: from July 1, 2026 a request goes with the Provider-Payer Communications Form, and the answer is a letter
- **DEF-ETIN**: eMedNY, [Default ETIN Selection Form](https://www.emedny.org/info/ProviderEnrollment/ProviderMaintForms/401103_ETINDFLT_Default_ETIN_Selection_Form.pdf), EMEDNY-401103, December 2023
- **FOD-7001**: eMedNY, [Submitting Claims over 90 Days from Date of Service](https://www.emedny.org/HIPAA/QuickRefDocs/FOD-7001_Sub_Claims_Over_90_days_Old.pdf), February 19, 2026: the 90 days are calendar days, and the code goes in CLM20
- **FOD-7005**: eMedNY, [Pended, Denied, Rejected and Missing Claims Quick Reference](https://www.emedny.org/HIPAA/QuickRefDocs/FOD-7005_Pended-Denied-Rejected-Missing_Claims_Quick_Reference.pdf), March 16, 2010
- **ED-23**: eMedNY, [Claims submitted with Delay Reason 2 or Delay Reason 3](https://www.emedny.org/listserv/PDN/Private_Duty_Nursing_Attn_Prof_Dental_Prov_Claims_Delay_Reason2_Reason3_12-05-13.pdf), December 5, 2013
- **ED-3**: eMedNY, [Claims Submitted with Delay Reason 3](https://www.emedny.org/listserv/eMedNYGeneralUpdates/Important_Claims_Submitted_with_Delay_Reason_3_-_2-13-18.pdf), February 13, 2018
- **ED-11**: eMedNY, [Edit 02166, Delay Reason 11 (Other Delay) Invalid](https://www.emedny.org/listserv/Midwife/Midwife_Edit_02166_-_Delay_Reason_11_Other_Delay_Invalid_will_pend_Prof_and_Dental_paper_claims_04-29-14.pdf), April 29, 2014
- **ED-15**: eMedNY, [Claims delayed due to Natural Disaster](https://www.emedny.org/Listserv/eMedNYGeneralUpdates/Claims_delayed_due_to_Natural_Disaster_-_5-5-23.pdf), May 5, 2023
- **ED-7**: eMedNY, [Paper Claims and Edit 02162, Delay Reason Code 7 (Third Party Processing Delay) Invalid](https://www.emedny.org/listserv/eMedNYGeneralUpdates/Paper_Claims_02162_Delay_Code7_Processing_Delay_06-13-13.pdf), June 13, 2013
- **ED-02292**: eMedNY, [New Edit 02292, Multiple Claims Submission for the Same Service](https://www.emedny.org/Listserv/eMedNYGeneralUpdates/New_Edit_02292_-_5-14-26.pdf), May 14, 2026
- **EEKB**: eMedNY, [Edit/Error Knowledge Base](https://www.emedny.org/hipaa/5010/edit_error/index.aspx), a search tool with no address for one edit, so search for its number; edit 02292 was updated November 6, 2026, 02160 and 02163 September 12, 2024, 00164 February 7, 2014 and 00725 February 4, 2014
- **FAQ**: eMedNY, [HIPAA Support FAQs](https://www.emedny.org/HIPAA/5010/FAQs/FAQs.aspx?cat=*), GB01, CP10 and "Retros 835", updated June 1, 2026
- **REMIT**: eMedNY, [Remittance Advice Guideline](https://www.emedny.org/ProviderManuals/AllProviders/General_Remittance_Guidelines.pdf), version 2013-01, July 31, 2013, the Practitioner Claim Detail
- **ETIN**: eMedNY, [ETIN](https://www.emedny.org/info/etin/)
- **TPG**: eMedNY, [Trading Partner Information Companion Guide](https://www.emedny.org/HIPAA/5010/transactions/eMedNY_Trading_Partner_Information_CG.pdf), version 3.1.2, July 7, 2026
- **OSC**: New York State Comptroller, [audit 2024-S-34](https://www.osc.ny.gov/files/state-agencies/audits/pdf/sga-2026-24s34.pdf), September 25, 2026
- **OPR**: eMedNY, [OPR providers must revalidate for claims to be paid](https://www.emedny.org/Notice/OPR_Providers_Must_Revalidate_For_Claims_To_Be_Paid_-_2-16-17.pdf), February 16, 2017
- **OSC-72**: New York State Comptroller, [audit 2019-S-72](https://www.osc.ny.gov/files/state-agencies/audits/pdf/sga-2022-19s72.pdf)
- **PAE**: eMedNY, [Pre-Adjudication Edits on Rejected Claims](https://itf.www.emedny.org/Listserv/eMedNYGeneralUpdates/Pre-Adjudication_Edits_On_Rejected_Claims_-_8-13-14.pdf), August 13, 2014, "Invalid Provider and ETIN Combination - 837P"
- **BAT**: eMedNY, [Announcement of Requirement for Certified ETIN on All Batch Submissions](https://itf.www.emedny.org/Listserv/eMedNYGeneralUpdates/Annou_Req_Cert_ETIN_All_Batch_Sub6-3-11.pdf), June 3, 2011
- **SED-19-01**: New York State Education Department, [Medicaid Alert 19-01](https://www.oms.nysed.gov/medicaid/medicaid_alerts/alerts_2019/19_01.html), January 24, 2019, for school services
- **MU-2010**: New York State Department of Health, [Medicaid Update](https://www.health.ny.gov/health_care/medicaid/program/update/2010/2010-06.htm), June 2010, Vol. 26 No. 8
- **MU-2018**: New York State Department of Health, [Medicaid Update](https://healthweb-back.health.ny.gov/health_care/medicaid/program/update/2018/2018-09.htm), September 2018
- **x12-CG**: eMedNY, [Transaction Information Companion Guide](https://www.emedny.org/HIPAA/5010/transactions/eMedNY_Transaction_Information_CAQH-CORE_CG_X12_version_5010.pdf), version 5.2.1, July 7, 2026
- **MC**: eMedNY, [Managed Care Information](https://www.emedny.org/ProviderManuals/AllProviders/PDFS/Information_for_All_Providers_Managed_Care_Information.pdf)
- **DM**: New York State Department of Health, [Doula provider manual](https://www.health.ny.gov/health_care/medicaid/redesign/doulapilot/provider_manual.htm)
- **TH**: New York State Department of Health, [Telehealth Policy Manual](https://www.health.ny.gov/health_care/medicaid/redesign/telehealth/docs/provider_manual.pdf), July 2026
- **CMS-POS**: Centers for Medicare & Medicaid Services, [Place of Service Code Set](https://www.cms.gov/medicare/coding-billing/place-of-service-codes/code-sets)
- **HUD**: HUD, [USPS ZIP Code Crosswalk](https://www.huduser.gov/portal/datasets/usps_crosswalk.html), ZIP to county, 2026 quarter 3, read through its API
- **ZIP**: New York State, [ZIP Codes-County FIPS Cross-Reference](https://data.ny.gov/d/juva-r6g2), 2007
- **NUCC**: National Uniform Claim Committee, [taxonomy code set](https://www.nucc.org/images/stories/CSV/nucc_taxonomy_261.csv)
- **CSC**: X12, [claim status category codes](https://x12.org/codes/claim-status-category-codes)
- **ST-EL**: Stedi, [Send eligibility checks](https://www.stedi.com/docs/healthcare/send-eligibility-checks)
- **ST-TR**: Stedi, [Eligibility troubleshooting](https://www.stedi.com/docs/healthcare/eligibility-troubleshooting)
- **ST-RE**: Stedi, [Resubmit or cancel claims](https://www.stedi.com/docs/healthcare/resubmit-cancel-claims)
- **ST-PAY**: Stedi, [public payer list](https://payers.us.stedi.com/2024-04-01/public/payers)
- **ST-ST**: Stedi, [Check claim status](https://www.stedi.com/docs/healthcare/check-claim-status)
- **ST-CL**: Stedi, [Submit professional claims](https://www.stedi.com/docs/healthcare/submit-professional-claims)
- **ST-CR**: Stedi, [Create a professional claim](https://www.stedi.com/docs/healthcare/api-reference/post-create-professional-claim-json)
- **ST-277**: Stedi, [Get 277CA Report](https://www.stedi.com/docs/healthcare/api-reference/get-healthcare-reports-277)
- **ST-RCR**: Stedi, [Receive claim responses](https://www.stedi.com/docs/healthcare/receive-claim-responses)
- **ST-RS**: Stedi, [Claim responses](https://www.stedi.com/docs/healthcare/claim-responses-overview)
- **ST-STC**: Stedi, [Service type codes](https://www.stedi.com/docs/healthcare/eligibility-stc-procedure-codes)
- **SO**: New York State Department of Health, [Statewide Standing Order](https://www.health.ny.gov/health_care/medicaid/program/doula/doula_standing_order.htm), June 10, 2026
- **540.6**: New York State, [18 NYCRR 540.6](https://regs.health.ny.gov/content/section-5406-billing-medical-assistance)
- **PHL2504**: New York State, [Public Health Law § 2504](https://www.nysenate.gov/legislation/laws/PBH/2504), in the State Senate's copy
- **MINOR-FAQ**: New York State Department of Health, [Guidance on a Minor's Ability to Consent to Services](https://www.health.ny.gov/professionals/hospital_administrator/letters/2023/docs/2023_runaway_homeless_youth_faq.pdf), June 2023
- **504.3**: New York State, [18 NYCRR 504.3](https://www.law.cornell.edu/regulations/new-york/18-NYCRR-504.3), in Cornell's copy
- **CHRISLEX**: New York State Supreme Court, Westchester County, [Matter of Chrislex Staffing Ltd. v New York State Department of Health](https://www.nycourts.gov/reporter/files/bv/195Misc2d.pdf), March 10, 2003, 195 Misc 2d 465, pages 466 to 474
- **517.3**: New York State, [18 NYCRR 517.3](https://www.law.cornell.edu/regulations/new-york/18-NYCRR-517.3), in Cornell's copy
- **447.15**: Federal, [42 CFR 447.15](https://www.ecfr.gov/current/title-42/section-447.15)
- **447.10**: Federal, [42 CFR 447.10](https://www.ecfr.gov/current/title-42/section-447.10)
- **455.410**: Federal, [42 CFR 455.410](https://www.ecfr.gov/current/title-42/section-455.410)
- **CARC**: X12, [claim adjustment reason codes](https://x12.org/codes/claim-adjustment-reason-codes)
- **RARC**: X12, [remittance advice remark codes](https://x12.org/codes/remittance-advice-remark-codes)
- **X12-1423**: X12, [Request for Interpretation 1423, 835 CLP02 Claim Status Code 4](https://x12.org/resources/requests-for-interpretation/rfi-1423-835-clp02-claim-status-code-4)
- **ST-NPI**: Stedi, [Claim edit: Invalid NPI](https://www.stedi.com/changelog/claim-edit-invalid-npi)
- **NPPES**: CMS, [NPPES NPI Registry API](https://npiregistry.cms.hhs.gov/api-page), version 2.1
- **HIP-DOULA**: EmblemHealth, [Resources for Doula Service Providers](https://www.emblemhealth.com/content/dam/emblemhealth/pdfs/provider/toolkit/welcome-to-emblemhealth/doula-provider-resources-deck-emblemhealth.pdf)
- **HIP-TF**: EmblemHealth, [Claims Submission - Timely Filing](https://www.emblemhealth.com/providers/claims-corner/submissions/claims-submission-timely-filing)
- **HIP-CC**: EmblemHealth, [Corrected Claim Submission policy](https://www.emblemhealth.com/content/dam/emblemhealth/pdfs/provider/reimbursement-policies/corrected-claim-submission-reimbursement-policy-emblemhealth.pdf)
- **METRO-DOULA**: MetroPlusHealth, [letter to doula and OB/GYN providers](https://metroplus.org/press/re-doula-services/), August 25, 2025
- **METRO-CLAIMS**: MetroPlusHealth, [Claims page](https://metroplus.org/providers/claims/)
- **METRO-MANUAL**: MetroPlusHealth, [Provider Manual](https://metroplus.org/wp-content/uploads/2026/07/H0423_PRV26_3833_C-06162026-PRV-26073_Jun26-Provider-Manual_R8_UA.pdf), June 2026
- **UHC-ERA**: UnitedHealthcare, [EDI ERA payer list for affiliates](https://www.uhcprovider.com/content/dam/provider/docs/public/resources/edi/EDI-ERA-Payer-List-for-Affiliates-Strategic-Alliances.pdf)
- **UHC-NY**: UnitedHealthcare Community Plan, [2027 care provider manual for New York](https://www.uhcprovider.com/content/dam/provider/docs/public/admin-guides/comm-plan/NY-UHCCP-Dual-LTC-CHIP-Care-Provider-Manual.pdf)
- **FIDELIS**: Fidelis Care, [2027 Provider Manual, Medicaid](https://www.fideliscare.org/Portals/0/Providers/ProviderManuals/Provider-Manual-Medicaid-English.pdf)
- **HEALTHFIRST**: Healthfirst, [New York Provider Manual](https://assets.healthfirst.org/pdf_9432a72611d0176a1f6a5503a1d88d94/), November 2, 2026
- **ANTHEM-TF**: Anthem, [Claims Timely Filing policy, New York Medicaid](https://providers.anthem.com/docs/gpp/NY_ABC_CAID_RP_ClaimsTimelyFiling.pdf)
- **ANTHEM-CC**: Anthem, [Corrected Claims policy, New York Medicaid](https://providers.anthem.com/docs/gpp/NY_ABC_CAID_RP_CorrectedClaims.pdf)
- **HIGHMARK**: Highmark Blue Cross Blue Shield, [2026 Medicaid Managed Care provider manual](https://providerpublic.mybcbswny.com/docs/gpp/NYNY_NYW_ProviderManual.pdf)
- **MVP**: MVP Health Care, [Provider Policies effective January 1, 2027](https://www.mvphealthcare.com/-/media/project/mvp/healthcare/documents/provider-policies-and-payment-policies/2027/january/mvp-provider-policies-effective-january-1-2027.pdf)

<!-- end -->

<!-- from rules.json: links -->

[FS]: https://www.emedny.org/ProviderManuals/Doula/PDFS/Doula_Fee_Schedule.xlsx
[PM]: https://www.emedny.org/ProviderManuals/DOULA/PDFS/Doula_Policy_Guidelines.pdf
[BG]: https://www.emedny.org/ProviderManuals/Doula/PDFS/Doula_Billing_Guidelines.pdf
[GB]: https://www.emedny.org/ProviderManuals/AllProviders/PDFS/Information_for_All_Providers-General_Billing.pdf
[GPOL]: https://www.emedny.org/ProviderManuals/AllProviders/PDFS/Information_for_All_Providers-General_Policy.pdf
[GP837]: https://www.emedny.org/ProviderManuals/AllProviders/General_Billing_Guidelines_Professional.pdf
[ePACES]: https://www.emedny.org/training/PDF/ePACES_for_Doula.pdf
[MIDWIFE]: https://www.emedny.org/ProviderManuals/Midwife/PDFS/Midwife_Manual_Policy_Section.pdf
[PHYSICIAN]: https://www.emedny.org/ProviderManuals/Physician/PDFS/Physician_Manual_Policy_Guidelines.pdf
[TG]: https://www.emedny.org/ProviderManuals/AllProviders/Guide_to_Timely_Billing.pdf
[DF]: https://www.emedny.org/ProviderManuals/AllProviders/PDFS/FAQs_on_delayed_claims.pdf
[FOD-7000]: https://www.emedny.org/HIPAA/QuickRefDocs/FOD-7000_Subm_Claims_over_2_Years_Old_7-15-11.pdf
[2YR-2025]: https://www.emedny.org/Listserv/eMedNYGeneralUpdates/twoyearwaiver_-_6-5-25.pdf
[PPCF-2026]: https://www.emedny.org/Listserv/eMedNYGeneralUpdates/newFormPayerCommRequest_-_6-4-26.pdf
[DEF-ETIN]: https://www.emedny.org/info/ProviderEnrollment/ProviderMaintForms/401103_ETINDFLT_Default_ETIN_Selection_Form.pdf
[FOD-7001]: https://www.emedny.org/HIPAA/QuickRefDocs/FOD-7001_Sub_Claims_Over_90_days_Old.pdf
[FOD-7005]: https://www.emedny.org/HIPAA/QuickRefDocs/FOD-7005_Pended-Denied-Rejected-Missing_Claims_Quick_Reference.pdf
[ED-23]: https://www.emedny.org/listserv/PDN/Private_Duty_Nursing_Attn_Prof_Dental_Prov_Claims_Delay_Reason2_Reason3_12-05-13.pdf
[ED-3]: https://www.emedny.org/listserv/eMedNYGeneralUpdates/Important_Claims_Submitted_with_Delay_Reason_3_-_2-13-18.pdf
[ED-11]: https://www.emedny.org/listserv/Midwife/Midwife_Edit_02166_-_Delay_Reason_11_Other_Delay_Invalid_will_pend_Prof_and_Dental_paper_claims_04-29-14.pdf
[ED-15]: https://www.emedny.org/Listserv/eMedNYGeneralUpdates/Claims_delayed_due_to_Natural_Disaster_-_5-5-23.pdf
[ED-7]: https://www.emedny.org/listserv/eMedNYGeneralUpdates/Paper_Claims_02162_Delay_Code7_Processing_Delay_06-13-13.pdf
[ED-02292]: https://www.emedny.org/Listserv/eMedNYGeneralUpdates/New_Edit_02292_-_5-14-26.pdf
[EEKB]: https://www.emedny.org/hipaa/5010/edit_error/index.aspx
[FAQ]: https://www.emedny.org/HIPAA/5010/FAQs/FAQs.aspx?cat=*
[REMIT]: https://www.emedny.org/ProviderManuals/AllProviders/General_Remittance_Guidelines.pdf
[ETIN]: https://www.emedny.org/info/etin/
[TPG]: https://www.emedny.org/HIPAA/5010/transactions/eMedNY_Trading_Partner_Information_CG.pdf
[OSC]: https://www.osc.ny.gov/files/state-agencies/audits/pdf/sga-2026-24s34.pdf
[OPR]: https://www.emedny.org/Notice/OPR_Providers_Must_Revalidate_For_Claims_To_Be_Paid_-_2-16-17.pdf
[OSC-72]: https://www.osc.ny.gov/files/state-agencies/audits/pdf/sga-2022-19s72.pdf
[PAE]: https://itf.www.emedny.org/Listserv/eMedNYGeneralUpdates/Pre-Adjudication_Edits_On_Rejected_Claims_-_8-13-14.pdf
[BAT]: https://itf.www.emedny.org/Listserv/eMedNYGeneralUpdates/Annou_Req_Cert_ETIN_All_Batch_Sub6-3-11.pdf
[SED-19-01]: https://www.oms.nysed.gov/medicaid/medicaid_alerts/alerts_2019/19_01.html
[MU-2010]: https://www.health.ny.gov/health_care/medicaid/program/update/2010/2010-06.htm
[MU-2018]: https://healthweb-back.health.ny.gov/health_care/medicaid/program/update/2018/2018-09.htm
[x12-CG]: https://www.emedny.org/HIPAA/5010/transactions/eMedNY_Transaction_Information_CAQH-CORE_CG_X12_version_5010.pdf
[MC]: https://www.emedny.org/ProviderManuals/AllProviders/PDFS/Information_for_All_Providers_Managed_Care_Information.pdf
[DM]: https://www.health.ny.gov/health_care/medicaid/redesign/doulapilot/provider_manual.htm
[TH]: https://www.health.ny.gov/health_care/medicaid/redesign/telehealth/docs/provider_manual.pdf
[CMS-POS]: https://www.cms.gov/medicare/coding-billing/place-of-service-codes/code-sets
[HUD]: https://www.huduser.gov/portal/datasets/usps_crosswalk.html
[ZIP]: https://data.ny.gov/d/juva-r6g2
[NUCC]: https://www.nucc.org/images/stories/CSV/nucc_taxonomy_261.csv
[CSC]: https://x12.org/codes/claim-status-category-codes
[ST-EL]: https://www.stedi.com/docs/healthcare/send-eligibility-checks
[ST-TR]: https://www.stedi.com/docs/healthcare/eligibility-troubleshooting
[ST-RE]: https://www.stedi.com/docs/healthcare/resubmit-cancel-claims
[ST-PAY]: https://payers.us.stedi.com/2024-04-01/public/payers
[ST-ST]: https://www.stedi.com/docs/healthcare/check-claim-status
[ST-CL]: https://www.stedi.com/docs/healthcare/submit-professional-claims
[ST-CR]: https://www.stedi.com/docs/healthcare/api-reference/post-create-professional-claim-json
[ST-277]: https://www.stedi.com/docs/healthcare/api-reference/get-healthcare-reports-277
[ST-RCR]: https://www.stedi.com/docs/healthcare/receive-claim-responses
[ST-RS]: https://www.stedi.com/docs/healthcare/claim-responses-overview
[ST-STC]: https://www.stedi.com/docs/healthcare/eligibility-stc-procedure-codes
[SO]: https://www.health.ny.gov/health_care/medicaid/program/doula/doula_standing_order.htm
[540.6]: https://regs.health.ny.gov/content/section-5406-billing-medical-assistance
[PHL2504]: https://www.nysenate.gov/legislation/laws/PBH/2504
[MINOR-FAQ]: https://www.health.ny.gov/professionals/hospital_administrator/letters/2023/docs/2023_runaway_homeless_youth_faq.pdf
[504.3]: https://www.law.cornell.edu/regulations/new-york/18-NYCRR-504.3
[CHRISLEX]: https://www.nycourts.gov/reporter/files/bv/195Misc2d.pdf
[517.3]: https://www.law.cornell.edu/regulations/new-york/18-NYCRR-517.3
[447.15]: https://www.ecfr.gov/current/title-42/section-447.15
[447.10]: https://www.ecfr.gov/current/title-42/section-447.10
[455.410]: https://www.ecfr.gov/current/title-42/section-455.410
[CARC]: https://x12.org/codes/claim-adjustment-reason-codes
[RARC]: https://x12.org/codes/remittance-advice-remark-codes
[X12-1423]: https://x12.org/resources/requests-for-interpretation/rfi-1423-835-clp02-claim-status-code-4
[ST-NPI]: https://www.stedi.com/changelog/claim-edit-invalid-npi
[NPPES]: https://npiregistry.cms.hhs.gov/api-page
[HIP-DOULA]: https://www.emblemhealth.com/content/dam/emblemhealth/pdfs/provider/toolkit/welcome-to-emblemhealth/doula-provider-resources-deck-emblemhealth.pdf
[HIP-TF]: https://www.emblemhealth.com/providers/claims-corner/submissions/claims-submission-timely-filing
[HIP-CC]: https://www.emblemhealth.com/content/dam/emblemhealth/pdfs/provider/reimbursement-policies/corrected-claim-submission-reimbursement-policy-emblemhealth.pdf
[METRO-DOULA]: https://metroplus.org/press/re-doula-services/
[METRO-CLAIMS]: https://metroplus.org/providers/claims/
[METRO-MANUAL]: https://metroplus.org/wp-content/uploads/2026/07/H0423_PRV26_3833_C-06162026-PRV-26073_Jun26-Provider-Manual_R8_UA.pdf
[UHC-ERA]: https://www.uhcprovider.com/content/dam/provider/docs/public/resources/edi/EDI-ERA-Payer-List-for-Affiliates-Strategic-Alliances.pdf
[UHC-NY]: https://www.uhcprovider.com/content/dam/provider/docs/public/admin-guides/comm-plan/NY-UHCCP-Dual-LTC-CHIP-Care-Provider-Manual.pdf
[FIDELIS]: https://www.fideliscare.org/Portals/0/Providers/ProviderManuals/Provider-Manual-Medicaid-English.pdf
[HEALTHFIRST]: https://assets.healthfirst.org/pdf_9432a72611d0176a1f6a5503a1d88d94/
[ANTHEM-TF]: https://providers.anthem.com/docs/gpp/NY_ABC_CAID_RP_ClaimsTimelyFiling.pdf
[ANTHEM-CC]: https://providers.anthem.com/docs/gpp/NY_ABC_CAID_RP_CorrectedClaims.pdf
[HIGHMARK]: https://providerpublic.mybcbswny.com/docs/gpp/NYNY_NYW_ProviderManual.pdf
[MVP]: https://www.mvphealthcare.com/-/media/project/mvp/healthcare/documents/provider-policies-and-payment-policies/2027/january/mvp-provider-policies-effective-january-1-2027.pdf
[DOH-2026-12-17]: #doh-2026-12-17
[STEDI-2026-12-24-AAA]: #stedi-2026-12-24-aaa
[STEDI-2026-12-24-277]: #stedi-2026-12-24-277
[STEDI-2026-12-24-TRN]: #stedi-2026-12-24-trn
[STEDI-2026-12-24-MC]: #stedi-2026-12-24-mc
[EMEDNY-2026-12-24]: #emedny-2026-12-24

<!-- end -->
