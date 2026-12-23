# What backs each claims rule: a quoted source, a written answer, or an inference

**Read 2026-12-22, for [#3704](https://github.com/markgoho/doula-cloud/issues/3704)**, the first piece of [#3703](https://github.com/markgoho/doula-cloud/issues/3703). Line numbers are trunk at `ecbf4ce15`.

## How to read the tables

**Where** is a path under `api/internal/` and a line. `rates.json` is `api/internal/payerrates/rates.json`.

**Tag** says what backs the rule as the code applies it:

- **quoted**: the sentence that states the deciding fact was read in this pass, and is in the row.
- **answered**: the payer or program answered in writing, and the answer is in the row.
- **inferred**: no source states it. The row says what was found, and the question is in [Questions to ask](#questions-to-ask). A rule that a source contradicts is also inferred, because nothing backs it; its note says **Wrong** and names the ticket.
- **inferred, not read**: the source the file cites could not be opened by an automated reader in this pass. An earlier pass read it in a browser ([`medicaid-doula-fees.md`](medicaid-doula-fees.md)), and that reading is not a quotation.

**Scope** says what happens to the rule in another state:

- **generic**: it holds for any professional claim to any payer, or is DoulaCloud's reading of a national standard.
- **data**: it differs by payer, and it is already a value in `rates.json`.
- **hardcoded**: it differs by payer, and it is written in Go. Another state needs a code change.

`[...]` in a quote marks words left out. Quotes keep the source's words, drop its line breaks and page headers, and join a table cell that wraps.

## Counts

| Table | Rules | quoted | answered | inferred | inferred, not read | Wrong |
|---|---|---|---|---|---|---|
| New York fee-for-service | 59 | 44 | 1 | 14 | 0 | 1 |
| New York Managed Care | 12 | 4 | 0 | 8 | 0 | 0 |
| Eligibility | 13 | 9 | 0 | 4 | 0 | 0 |
| Sending, responses and money | 14 | 11 | 0 | 3 | 0 | 0 |
| Reason codes | 37 | 37 | 0 | 0 | 0 | 0 |
| States with a rate | 60 | 35 | 0 | 17 | 8 | 15 |
| States with no rate | 18 | 6 | 0 | 9 | 3 | 0 |
| **All** | **213** | **146** | **1** | **55** | **11** | **16** |

"Wrong" is a part of "inferred". The 37 reason codes are translations of X12's list, so read the quoted total with them set aside: 109 of 176.

## New York Medicaid, fee-for-service

### Codes, rates and regions

| # | Rule | Where | Source | Quote | Tag | Scope | Note |
|---|---|---|---|---|---|---|---|
| N1 | A perinatal visit is T1032 | rates.json:895 | [FS] | "Perinatal Service: Prenatal or postpartum doula support (minimum of 30 minutes)", in the T1032 row | quoted | data | |
| N2 | The birth is T1033 | rates.json:901 | [FS] | "Labor and Delivery: In-person doula support during labor and birth (no time minimum, must be present for the birth)", in the T1033 row | quoted | data | |
| N3 | T1032 pays $93.75 in NYC and $84.37 elsewhere | rates.json:898-899 | [FS] | "NYC: $93.75 per visit Rest of State: $84.37 per visit" | quoted | data | |
| N4 | T1033 pays $750 in NYC and $675 elsewhere | rates.json:904-905 | [FS] | "NYC: $750.00 Rest of State: $675.00" | quoted | data | |
| N5 | The rates start 2024-03-01 | rates.json:898-905 | [PM] §13.6, §4 | none that dates the rates; the manual dates the benefit | inferred | data | The benefit began on that date. The fee schedule carries no effective date for either price. Q-DOH-4 |
| N6 | The Client's ZIP picks the region, not the Practice's | rates.json:910, payerrates/claimsfacts.go:131-148, claim/draft.go:112-115 | Email from the Maternal and Child Health Policy Team, 2026-12-17 | "The Medicaid Member's zip code determines the reimbursement rate for doula services claims." | answered | data | [#3702](https://github.com/markgoho/doula-cloud/issues/3702) |
| N7 | Which ZIPs are NYC | rates.json, `regionRule` | [HUD], and [ZIP] for the 27 ZIPs HUD leaves out | none; both files list counties, not prices | inferred | data | From HUD's 2026 quarter 3 since [#3709](https://github.com/markgoho/doula-cloud/issues/3709), compared with HUD's newest quarter each month by `nyc-zips.yml` ([#3892](https://github.com/markgoho/doula-cloud/issues/3892)). A ZIP in several counties goes to the one with the most residential addresses; that rule is ours. Q-DOH-2 |
| N8 | Any other ZIP is Rest of State | rates.json:910 | [FS] | "Rest of State" | inferred | data | The two prices leave no third place inside the state. A Client living outside New York is not addressed. Q-DOH-2 |
| N9 | No modifier on either code | rates.json:895, 901 | [BG] | "If the Procedure Code requires the addition of modifiers" | inferred | data | The fee schedule prints no modifier. Nothing says none is needed. Q-EMED-1 |

### Limits

| # | Rule | Where | Source | Quote | Tag | Scope | Note |
|---|---|---|---|---|---|---|---|
| N10 | 8 perinatal visits and 1 birth in a pregnancy | rates.json:896, 902; claim/check.go:213-223 | [PM] §13 | "The Medicaid-enrolled doula services provider may be reimbursed for up to eight perinatal visits and one labor and delivery encounter per pregnancy." | quoted | data | |
| N11 | A new pregnancy starts the count again | claim/check.go:229-244 | [PM] §4 | "their eligibility for doula services will start over with the new pregnancy but unused perinatal visits from the prior pregnancy will not carry over" | quoted | data | How the code decides two Engagements are one pregnancy is ours: see [Our own choices](#our-own-choices) |
| N12 | A perinatal visit is at least 30 minutes | rates.json:896, claim/check.go:206-212 | [PM] §13.2.1 | "Each perinatal visit must be at least 30 minutes of direct interaction with the Medicaid member to be reimbursed." | quoted | data | |
| N13 | A visit that is not kept is not paid (shown as a warning) | rates.json:931 | [PM] §13.2.1 | "Reimbursement is not available for doula service visits/appointments that are not kept." | quoted | data | |
| N14 | Two visits in a day are paid only as one perinatal visit and one birth (shown as a warning) | rates.json:932 | [PM] §13.2.3 | "Multiple visits are not allowed in the same day except for the following instances: A perinatal doula visit occurs early in the day, and a Labor & Delivery doula visit occurs later in the day" | quoted | data | The manual lists the reverse order too. The code could check this and only warns, on every Claim |
| N15 | A birth by video or phone is not sent | rates.json, `placesOfService` | [PM] §11 | "Must be provided to the Medicaid member in-person except in extenuating circumstances, such as illness, emergency or precipitous birth, in which case the current telehealth policy will apply." | quoted | data | The Visit can say it, and its Claim line is blocked with the exception named (it was a warning until [#3865](https://github.com/markgoho/doula-cloud/issues/3865)). Sending one under the exception is [#4018](https://github.com/markgoho/doula-cloud/issues/4018) |
| N16 | A licensed practitioner attended the birth, and the doula attests to it | claim/check.go:141-143 | [PM] §13.2.2 | "A licensed perinatal services provider must be in attendance for the doula to be reimbursed." | quoted | hardcoded | Asked of every payer's birth line |
| N17 | The 12 services that are not covered | rates.json:916-929 | [PM] §9 | "Group doula services or group classes", one of the manual's 12 | quoted | data | All 12 were compared with the manual's list and match |
| N18 | Only what is in `limits` is counted. A yearly limit, a shared pool and a dollar cap are never checked | claim/check.go:213-223 | none | none | inferred | hardcoded | Harmless for New York, whose limits are all per pregnancy. Every state with a yearly or pooled limit needs it. [#3872](https://github.com/markgoho/doula-cloud/issues/3872) |

### What goes on a line

| # | Rule | Where | Source | Quote | Tag | Scope | Note |
|---|---|---|---|---|---|---|---|
| N19 | Z32.2 and Z32.3 are the only diagnoses | claim/claim.go:40-41, claim/correct.go:33 | [BG] | "Include ICD-10-CM diagnosis code Z32.2 or Z32.3 as appropriate." | quoted | hardcoded | Michigan asks for Z33.1 and Z39.2, Washington for Z39.2 after the birth |
| N20 | Z32.2 before and at the birth, Z32.3 after | claim/draft.go:119, 125-127 | [FS] | the T1033 row prints "Z32.2"; the T1032 row prints both | inferred | hardcoded | The birth is stated. "As appropriate" for a visit is our reading of the ICD-10 titles, childbirth instruction and childcare instruction. Oklahoma prints the same split. Q-DOH-4 |
| N21 | Units are 1 on every line | claim/draft.go:118 | [BG] | "Enter '1' as the number of units." | quoted | hardcoded | Wrong for a payer that bills by 15 minutes, as 17 payers in the file do |
| N23 | A Visit at the Client's home is place of service 12 | rates.json, `placesOfService` | [BG] | "(E.g. 12 - patient's home)" | quoted | data | A Visit says where it happened, and a Claim is refused until it does. Built by [#3865](https://github.com/markgoho/doula-cloud/issues/3865) |
| N24 | An office is 11, a hospital 21 with the Client admitted and 22 without, a birth center 25, and anywhere else 99 | rates.json, `placesOfService` | [PM] | "Medicaid reimbursement is available for doula services provided in the hospital, clinic, or community settings." | inferred | data | New York prints no code for these. They are the national definitions in the [CMS place of service code set][CMS-POS]. Built by [#3865](https://github.com/markgoho/doula-cloud/issues/3865) |
| N25 | A correction may name any place the payer's file names, 02 and 10 among them | claim/correct.go, claim/view.go | [TH] | "On professional claims, place of service (POS) "02", "10", or "11" must be coded to document the location of the NYS Medicaid member during the telehealth visit." | quoted | data | Built by [#3865](https://github.com/markgoho/doula-cloud/issues/3865) |
| N26 | A perinatal visit by video or phone is place 10 with the Client at home and 02 away from it, with modifier 95 for video and 93 for phone | rates.json, `placesOfService` | [PM], [TH] | "Can be administered in-person or via telehealth according to current Medicaid telehealth policy."; "95 and GT indicate audio-visual telehealth. Both modifiers are allowable per NYS Medicaid FFS guidance"; "All audio-only claims and encounters must include the "93" or "FQ" modifier unless modifiers are not allowable" | quoted | data | The manual says "must" for the place and for the phone modifier, and "allowable" for the video one. No source names T1032 beside a modifier, and a plan may add to the rule: Q-DOH-3. A phone visit shows a warning with the manual's conditions for one. Built by [#3865](https://github.com/markgoho/doula-cloud/issues/3865) |
| N27 | The Visit that was still going on the day the pregnancy ended is the birth, whichever day it started, unless a Staff member gave it a type | claim/service.go:41-66, visit/type.go:83-98 | [FS], [DM] | "must be present for the birth"; "The period of attendance at delivery is limited to the visit which results in the actual delivery of the infant." | inferred | hardcoded | The sources name the visit that results in the delivery, and nothing on a Visit says that. The times are our stand-in, and a Staff member can say otherwise on the Visit. The second quote is from the pilot's manual. Built by [#3870](https://github.com/markgoho/doula-cloud/issues/3870) |
| N28 | The date of service is the day the Visit starts, in the Practice's time zone; for a birth that started on an earlier day, it is the day of the birth | visit/type.go:54-60, claim/service.go:41-66 | [BG] | "Enter the date on which the service was rendered in the format MM/DD/YY." | inferred | generic | One date and no range: the guidelines leave the from-and-through fields blank for a doula. No source says which day a birth that crosses midnight takes. The day of the birth is chosen because T1033 is paid for being present at the birth. The draft names both days, and a denial over the date of service is shown as one. Built by [#3870](https://github.com/markgoho/doula-cloud/issues/3870). Q-EMED-4 |
| N29 | The charge is the rate we expect to be paid | claim/submission.go:270-273 | [BG] | "The Amount Charged may not exceed the provider's customary charge for the procedure." | inferred | generic | **Wrong**: [#3705](https://github.com/markgoho/doula-cloud/issues/3705) |
| N30 | The taxonomy is 374J00000X | claim/submission.go:21-23 | [NUCC] | "Nursing Service Related Providers", "Doula", in the 374J00000X row | inferred | generic | The code means doula. That New York wants a taxonomy on the claim, or this one from a group, is not stated. Delaware's plan and Illinois print the same code. Q-EMED-3 |
| N31 | One line for each Visit, and the doula's NPI on each | claim/submission.go:274-281 | [PM] §13.1.2 | "The Medicaid provider number of the doula who provided the services; and, The Medicaid provider number of the group" | quoted | generic | The sentence is about a group. For an individual doula the billing provider is the doula, and the line names no other: N37. Until the send the line names the doula the Visit is with now, on a correction too, because a replacement states the whole claim again; a withdrawal names the doula of the version it withdraws. [#4079](https://github.com/markgoho/doula-cloud/issues/4079) |
| N32 | Medicaid is billed as the first payer | clearinghouse/stedi.go:544 | [BG] | "Providers of doula services are not required to bill other insurance or Medicare before Medicaid." | quoted | hardcoded | The same document says "Medicaid is always the payer of last resort." 18 NYCRR 540.6(e)(7) agrees with the first sentence for prenatal care. The code tells no payer about other coverage |
| N33 | The provider accepts assignment, and signatures are on file | clearinghouse/stedi.go:548-551 | [447.15] | "accept, as payment in full, the amounts paid by the agency" | quoted | generic | Assignment is quoted. The signatures are the Practice's to keep; #3461 records the choice |

### Who may bill

| # | Rule | Where | Source | Quote | Tag | Scope | Note |
|---|---|---|---|---|---|---|---|
| N34 | A Practice that bills as a group is the billing provider, with the group's NPI and EIN | claim/submission.go:257-260 | [PM] §13.1.2 | "The Medicaid-enrolled doula-only group or multi-professional group may serve as the billing provider when the doula providing the services is enrolled in Medicaid and affiliated with that group." | quoted | generic | |
| N35 | The doula has an active enrollment on the date of service | programenrollment/programenrollment.go:166-181, claim/check.go:121-132 | [PM] §13.3.1 | "All doulas must be enrolled in Medicaid as a fee-for-service/billing provider to bill Medicaid for their services" | quoted | generic | 42 CFR 455.410(b) asks the same of every state |
| N36 | Where the Practice bills as a group, the doula is affiliated with it | rates.json:917, programenrollment/programenrollment.go:213 | [PM] §13.1.2 | "affiliated with that group" | quoted | data | The Practice bills as a group when its billing NPI is no member's own NPI, never by how many doulas it has. [#3869](https://github.com/markgoho/doula-cloud/issues/3869) |
| N37 | A doula who bills as an individual needs no group, and is the billing provider on the claim | programenrollment/biller.go, claim/submission.go:285 | [PM] §13.1.1 | "The enrolled doula is the billing provider." | quoted | data | Known by the billing NPI being that doula's own. Changes [#3382](https://github.com/markgoho/doula-cloud/issues/3382) §1, item 2. [#3869](https://github.com/markgoho/doula-cloud/issues/3869) |
| N37a | An individual doula's NPI bills only for that doula's own Visits | rates.json:918, programenrollment/programenrollment.go:213 | [PM] §13.4, §13.3.2 | "they are required to have rendered the service, certify as such, and utilize their individual provider number"; "An individual's Medicaid provider number may not be used to bill for services performed by other group members." | quoted | data | A second doula's Visit is held back until the Practice enters a group's NPI. [#3869](https://github.com/markgoho/doula-cloud/issues/3869) |
| N38 | Revalidation is due on a date the Practice enters | programenrollment/programenrollment.go:179-180 | [PM] §18.4 | "every five years" | quoted | generic | The code asks for the date and assumes no interval |
| N39 | A Certification Statement lasts one year | programenrollment/programenrollment.go, `DueOn` | [ETIN] | "ETIN certifications need to be certified every year."; "the new certification date will be 1 year from the date on the form" | quoted | hardcoded | The year runs from the form's "As of" date, or from the day it is processed where that is blank, so the screen asks for the earlier of that date and the date signed. No source says whether the anniversary itself is still good: the code takes it as the last good day. Q-EMED-2 |
| N40 | The statement must be current on the day a Claim, a correction, a withdrawal or a status check is sent, whatever the date of service | rates.json, `certificationStatement`; programenrollment/programenrollment.go, `statementReason`; claim/statement.go | [ETIN], [TPG] §3.2 | "In order to have access to any electronic transaction with eMedNY, the ETIN has to be up to date and active."; "NYS DOH requires the Billing Provider to be currently certified with the ETIN submitted in NM109 of loop 1000A." | quoted | data | Was wrong until [#3867](https://github.com/markgoho/doula-cloud/issues/3867), which reverses [#3382](https://github.com/markgoho/doula-cloud/issues/3382) §1, item 3. eMedNY has a second edit that this does not cover: "one edit requires the ETIN and provider combination on a claim to be valid on the date of service" ([OSC], page 11). One stored date cannot show a gap between two statements: [#4000](https://github.com/markgoho/doula-cloud/issues/4000). Q-EMED-7 |
| N41 | Only the doula's own statement is checked, not the group's | claim/statement.go, claim/check.go | [TPG] §2.2.2, [OSC] | "A notarized Certification Statement must be submitted for each enrolled Provider ID and ETIN combination."; "If the rendering provider's ETIN is present on the claim and passes the affiliation check, the billing provider's ETIN affiliation does not need to pass the check." | inferred | hardcoded | A group signs its own as well. What a lapsed group statement does while the doula's is current is not settled: the guide asks for a certified billing provider, and the audit says the edit can pass without one. For an individual the doula is the billing provider. [#3999](https://github.com/markgoho/doula-cloud/issues/3999). Q-EMED-2 |
| N42 | A contractor's work is billed through the group like an employee's | programenrollment/programenrollment.go:166-194 (no check on employment type) | [PM] §13.3.1 | "Members of the group will either be owners, members or managing employees." | inferred | hardcoded | See [A contractor in a group](#a-contractor-in-a-group). Q-DOH-1 |
| N43 | The doula needs an NPI on file | claim/check.go:133-135 | [PM] §13.3.2 | "Where a group provider number is used on the Medicaid claim, the individual provider of care must be identified." | quoted | generic | |
| N44 | From 2024-06-10 the standing order stands in for a recommendation; before it, a written one is needed | rates.json:915, payerrates/claimsfacts.go:152, claim/send.go:207-217 | [PM] §12.3 | "A standing order for doula services has been issued as of June 10, 2024 by the New York State Commissioner of Health." | quoted | data | |

### Time limits, corrections and records

| # | Rule | Where | Source | Quote | Tag | Scope | Note |
|---|---|---|---|---|---|---|---|
| N45 | A Claim goes within 90 days of the date of service | rates.json:913, payerrates/claimsfacts.go:168 | [BG] | "claims must be submitted within 90 days of the Date of Service unless acceptable circumstances for the delay can be documented." | quoted | data | |
| N46 | After 90 days a Claim or a correction goes only with a delay reason code the sender chose, and that reason has its own days: 30 for 1, 4 and 8, 60 for 9 | rates.json, `lateClaims`; claim/late.go | [GB], [DF], [TG] | "HIPAA mandates that any claim submitted beyond the timely filing limit must include a numeric delay reason code."; "It is the provider's responsibility to determine and report the appropriate delay reason code." | quoted | data | Was wrong until [#3864](https://github.com/markgoho/doula-cloud/issues/3864). 1 is for a first claim only, 9 is "invalid for adjustments" and not for a claim denied for lateness. 2, 3, 11 and 15 are not sent, because [DF] (2021) has them on paper; 7 may go electronically with the other payer's decision date, which a Claim here does not hold, so it is not sent either; 5, 6 and 10 do not fit a doula's electronic claim. "If none of the acceptable delay reasons apply, the claim is not payable." Q-EMED-8, Q-EMED-9 |
| N47 | Nothing is payable after 24 months | rates.json, `filing`; claim/late.go, `windowOf` | [GB] | "All claims must be finally submitted to the fiscal agent and be payable within two years from the date the care, services or supplies were furnished" | quoted | data | |
| N48 | A returned claim is corrected within 60 days | rates.json:913, payerrates/claimsfacts.go:185 | [GB] | "it must be corrected and resubmitted within 60 days of the date of notification to the provider" | quoted | data | |
| N49 | The 60 days run from the day of the payment decision | claim/status.go, claim/correct.go | [TG] | "(date of the remittance)" | quoted | data | The guide says it beside the 60 days. [GB] says "the date of notification". A denied Claim sent again as an original keeps the same 60 days |
| N50 | Two corrections, then no more | rates.json:913, claim/correct.go:97-106 | [GB] | "Claims not correctly resubmitted within 60 days, or those continuing to not be payable after the second resubmission, are neither valid nor enforceable." | quoted | data | |
| N51 | What counts as one of the two | claim/correct.go, `correctionsSpent` | [GB] | "If a claim is returned to a provider due to data insufficiency or claiming errors (rejected or denied), it must be corrected and resubmitted within 60 days" | inferred | hardcoded | Each resend the clearinghouse accepted counts, a denied Claim sent again as an original included. The rule is written for those. Whether an adjustment to a paid claim uses one is not stated, and it is counted. Q-EMED-5 |
| N52 | A Claim over two years old names the Two Year Claim Review, what it is for, and its 60 days. Any other Claim that ran out of days or tries says no review is on record | rates.json, `lateReview`; claim/late.go, `reviewOf` | [GB] | "The Department will only consider claims over two years old for payment if the provider can produce documentation verifying that the cause of the delay was the result of errors by the Department"; "within 60 days of the date on the remittance advice" | quoted | data | Was wrong until [#3866](https://github.com/markgoho/doula-cloud/issues/3866), which reverses [#3383](https://github.com/markgoho/doula-cloud/issues/3383). [DF]: "There is no appeal process." The review wants the state's own denial first, and DoulaCloud does not send a Claim that old |
| N53 | A denied Claim goes again as a new original, frequency 1, with no payer number | rates.json, `afterDenial`; claim/decision.go | [FAQ] | "Claims that were denied or rejected due to billing error should be corrected and rebilled as original claims." | quoted | data | [GP837] agrees: "Leave this field blank when submitting an original claim or resubmission of a denied claim." Built by [#3863](https://github.com/markgoho/doula-cloud/issues/3863) on 2026-12-22, which reversed [#3383](https://github.com/markgoho/doula-cloud/issues/3383) |
| N54 | A Claim paid in part goes again as frequency 7 | claim/correct.go:268 | [TG] | "Only previously paid claims can be adjusted" | quoted | hardcoded | |
| N55 | A correction or a withdrawal names the last paid version's number | claim/decision.go, `lastPaid` | [DF] | "Provider-initiated adjustments would use the most recent paid TCN number." | quoted | generic | After a denied adjustment too: "You would adjust the original paid claim TCN number since that is the only paid claim in eMedNY." A number from an acknowledgment is never used. Built by [#3863](https://github.com/markgoho/doula-cloud/issues/3863) |
| N56 | Only a Claim with a payment standing, even one of zero, can be withdrawn with frequency 8 | claim/decision.go, `canVoid` | [TG] | "Only previously paid claims can be voided" | quoted | generic | [DF]: "a provider can void any paid claim even if the paid amount is zero". Built by [#3863](https://github.com/markgoho/doula-cloud/issues/3863). The payment still stands when a later correction came back undecided, so that Claim can be withdrawn too ([#4080](https://github.com/markgoho/doula-cloud/issues/4080)) |
| N57 | A Claim refused before the payer decided it goes again as frequency 1, with the same control number | claim/refile.go:25-76 | [ST-RE] | "Same PCN as original submission", in the row for "Pre-adjudication (all payers)"; "Professional/Dental: 1 (Admit thru Discharge Claim)" for the frequency code | quoted | generic | |
| N58 | Records are kept 6 years from the latest of the last date of service, the last day the Claim was sent, and the date of payment | rates.json, `retention`; client/erasehold.go | 18 NYCRR 517.3(b)(1); [GPOL] | "for a period of six years from the date the care, services or supplies were furnished or billed, whichever is later"; "for six years following the date of payment" | quoted | data | Read again 2026-12-22 for [#3919](https://github.com/markgoho/doula-cloud/issues/3919), which reverses part of [#3479](https://github.com/markgoho/doula-cloud/issues/3479): a Claim no payer accepted counted from the service alone. The regulation was read in Cornell's copy; the state's page refused an automated request. 517.3(c): notice of an audit "shall toll the six-year period", so no timer erases. What counts as billed is in [Our own choices](#our-own-choices) |
| N59 | The Client is never billed the difference | payments/medicaid_block.go | [PM] §13.2.3 | "Medicaid providers are not allowed to balance bill Medicaid members; reimbursement received through Medicaid is considered payment in full for services rendered." | quoted | generic | 42 CFR 447.15 says it for every state |

## New York Medicaid Managed Care, 12 plans

`rates.json` lines 953 (CDPHP), 980 (Excellus), 1007 (Fidelis Care), 1034 (Healthfirst), 1061 (Anthem, as `healthplus`), 1089 (Highmark Western New York), 1117 (HIP), 1144 (Independent Health), 1171 (MetroPlus), 1198 (Molina), 1225 (MVP), 1252 (UnitedHealthcare).

**Are fee-for-service rates applied to plan members? No.** Every plan's `rates` list is empty, `inherit` copies no rate, and `RateOn` finds none. The line shows that no rate is on file. What the code does copy from fee-for-service is the codes, the limits and the regions, and that is the inference below. A line with no rate goes out with a charge of $0 ([#3705](https://github.com/markgoho/doula-cloud/issues/3705)).

| # | Rule | Where | Source | Quote | Tag | Scope | Note |
|---|---|---|---|---|---|---|---|
| M1 | A plan member's care is billed to the plan | claim/draft.go:25-35 | [PM] §4 | "Doula providers are required to bill the individual's MMC plan for covered doula services on and after April 1, 2025, and will continue to bill FFS only when the Medicaid member is enrolled in FFS." | quoted | data | A Claim made before the Payer changed gives up its Visits to a new Claim to the plan, once nothing is waiting on the first payer and no payment of its stands: claim/nextpayer.go, [#4080](https://github.com/markgoho/doula-cloud/issues/4080) |
| M2 | The plan's rate is not known | payerrates/payerrates.go:38, 302-309 | [PM] §15 | "The plan will reimburse no less than the FFS equivalent until 12 months after the end of the pregnancy" | quoted | data | That floor covers only members who were already receiving care before 2025-04-01. For everyone else the contract sets the rate |
| M3 | Each plan takes T1032 and T1033 with no modifier | rates.json:953-1278 | [PM] §18.3 | "providers must contact the member's MMC plan for billing instructions that apply on and after April 1, 2025." | inferred | data | Q-PLAN |
| M4 | Each plan pays for 8 visits and 1 birth, 30 minutes at least | rates.json:953-1278, payerrates/claimsfacts.go:273-297 | [PM] §4 | "New York State Medicaid covers doula services for Medicaid fee-for-service (FFS) and Medicaid Managed Care (MMC) members" | inferred | data | The benefit is the same. That no plan has a rule of its own is not stated. Q-PLAN |
| M5 | A plan has no filing window on file, so no deadline is shown | payerrates/claimsfacts.go:303-312 | none | none | inferred | data | Right to leave blank. Each plan's window has to be asked for. Q-PLAN |
| M6 | A denied plan Claim is not sent again until the plan's rule is in the file; a paid one is replaced, with no limit on tries | claim/decision.go, `resendOf` | [ST-RE] | "Resubmission requirements can vary by payer. Always confirm this guidance with the payer's companion guide." | inferred | data | No plan's rule was found, and a wrong guess is a second denial, so the Claim says what to ask the plan. Built by [#3863](https://github.com/markgoho/doula-cloud/issues/3863). Q-PLAN |
| M7 | Records are kept 10 years from the service | rates.json, `retention` on each plan | [DM] | "MMC plans may require in-network Doulas to maintain medical records for ten years after the date of service" | inferred | data | "May require": each plan's contract sets the period, and none has been read. The page refused an automated request on 2026-12-22 ([#3919](https://github.com/markgoho/doula-cloud/issues/3919)), so the quote is from an earlier pass. For a minor: 10 years, or 3 years after majority if later. Q-PLAN |
| M8 | The doula needs an enrollment with the plan, with the group's NPI on it where the Practice bills as a group | rates.json:917, programenrollment/programenrollment.go:213 | [PM] §15 | the plan pays only where the doula is enrolled in fee-for-service, contracted with the plan, and billing the plan | inferred | data | The contract is stated. That the plan ties the doula to the group by NPI is not. Q-PLAN |
| M9 | A plan Claim does not need the New York Certification Statement | rates.json, `certificationStatement` on `medicaid-ny` only | [ETIN], [PM] §15 | "any electronic transaction with eMedNY"; "The doula, doula-only group, or multi-professional group is required to begin billing the MMC member's plan" | inferred | data | Was wrong until [#3867](https://github.com/markgoho/doula-cloud/issues/3867). No source says a plan's Claim depends on it, and a plan's Claim does not go to eMedNY. No source says in so many words that it does not |
| M10 | A Claim to a plan needs a live claims enrollment at the clearinghouse only where the plan asks for one | rates.json, `clearinghouse.transactionSupport` on each payer | [ST-PAY] | `professionalClaimSubmission`: `SUPPORTED` for 11 of the 12, `ENROLLMENT_REQUIRED` for Independent Health; `claimPayment`: `ENROLLMENT_REQUIRED` for all 12 | quoted | data | Was wrong for 11 plans until [#3868](https://github.com/markgoho/doula-cloud/issues/3868), which also stopped asking the 12 for an eligibility enrollment and 11 for a status one. Compared with the list each week by `payer-support.yml`. A send with no live remittance enrollment needs the sender's statement; that rule is ours |
| M11 | The clearinghouse id for Highmark is 246, for Anthem 803, for MVP 14165 | rates.json:1061-1116, 1225-1251 | [ST-PAY] | "Highmark Blue Cross Blue Shield (NY) - Medicaid and CHP"; "MVP Medicaid Managed Care"; 803 lists `MEDICAID` in its programs and New York as its state | quoted | data | Settles whether Highmark is 246 or 55204: 55204 is not the Medicaid id |
| M12 | The id for the other 9: 141641028, 10323, 11315, 80141, 55247, 95308, 13265, 16146, 87726 | rates.json, `clearinghouse` on each plan | [ST-PAY] | "CDPHP", "Excellus BlueCross BlueShield", "Fidelis Care", "Healthfirst" and so on | inferred | data | The carrier is right. The list does not say the id takes its Medicaid members: 7 of the 9 list no program, and Excellus and UnitedHealthcare list only `COMMERCIAL`. Q-STEDI-1 |

## Eligibility

| # | Rule | Where | Source | Quote | Tag | Scope | Note |
|---|---|---|---|---|---|---|---|
| E1 | Coverage is asked for on the date of service | engagement/eligibility.go:277-287, clearinghouse/stedi.go:203-206 | [ST-EL], [x12-CG] | "NYSDOH expects to receive Date of Service (DoS)"; "When checking eligibility for today, omit the date properties to ensure consistent behavior across payers." | quoted | generic | Fixed by [#3862](https://github.com/markgoho/doula-cloud/issues/3862). The date goes in `encounter.dates.service.start`, and is left out when it is today. New York answers a request with no date "for the current DoS" |
| E2 | Coverage is checked for each date before a Claim goes | claim/send.go, claim/check.go:151-187 | [x12-CG] | "NYSDOH expects to receive Date of Service (DoS)" | quoted | generic | |
| E3 | The question is about service type 30, general coverage | clearinghouse/stedi.go:200-211 | [ST-STC] | "These STCs are supported by all payers and are a good fall back when a payer doesn't support a more specific STC." | quoted | generic | An answer to 30 says the person is covered. It does not say doula care is. Stedi suggests BT, BU, BV and 1 for T1032 and T1033. Q-STEDI-2 |
| E4 | The New York eligibility id is MCDNY | rates.json:909 | [ST-PAY] | "Medicaid New York", in the MCDNY row | quoted | data | |
| E5 | An active plan in the answer is the plan to bill | engagement/eligibility.go:335-375 | [x12-CG] | "the entity identified here is a Managed Care Plan", where EB01 is U and NM101 is Y2 | quoted | data | |
| E6 | A plan's name in the answer matches ours when one contains the other, from 8 letters | engagement/eligibility.go:323-325, 406-423 | none | none | inferred | generic | Our matching rule. The first real answer from each plan will show its spelling. Q-STEDI-2 |
| E7 | Reject codes 58, 64-68 and 71-75 mean the details do not match a member | engagement/eligibility.go:331 | [ST-EL] | none that lists all eleven | inferred | generic | X12's AAA03 list is sold, not published. Q-STEDI-2 |
| E8 | Reject codes 42, 79 and 80 mean try again later | engagement/eligibility.go:389 | [ST-EL] | none that lists all three | inferred | generic | Q-STEDI-2 |
| E9 | The Client's name and birth date go out as the payer last spelled them | claim/subscriber.go:30-68 | none | none | inferred | generic | Follows from how a payer matches a member. No source states it. Q-STEDI-2 |
| E10 | A Practice needs a live eligibility enrollment for New York Medicaid, and for none of the 12 plans | rates.json, `clearinghouse.transactionSupport` | [ST-PAY] | MCDNY: `ENROLLMENT_REQUIRED` for eligibility, status, claims and payment; the 12 plans: `eligibilityCheck` `SUPPORTED` | quoted | data | |
| E11 | A plan member whose plan is not known is checked with the state program | engagement/eligibility.go:434-448 | [x12-CG] | "the entity identified here is a Managed Care Plan", in the state's own answer | quoted | generic | |
| E12 | A check about a date after the current month waits for that month | engagement/eligibility.go:213-220, 268-271 | [x12-CG], [ST-EL] | "Eligibility requests for dates in subsequent months will not be allowed."; "Payers aren't required to support dates outside these ranges." | quoted | generic | Built by [#3887](https://github.com/markgoho/doula-cloud/issues/3887). New York states it as a rule and Stedi as advice for every payer. Stedi names CMS as a payer that answers further ahead; no payer in `rates.json` is known to. The month is the Practice's |
| E13 | Reject codes 57, 62 and 63 mean the payer does not answer about that date | engagement/eligibility.go:327-329 | [ST-TR] | "Date of Service Not Within Allowable Inquiry Period"; "The payer doesn't support the date(s) of service you provided." | quoted | generic | Stedi's fix for 57, "Invalid/Missing Date(s) of Service", names the same range of dates |

## Sending, responses and money

| # | Rule | Where | Source | Quote | Tag | Scope | Note |
|---|---|---|---|---|---|---|---|
| S1 | The New York claims id is MCDNY | rates.json:909 | [ST-PAY] | "Medicaid New York", in the MCDNY row | quoted | data | |
| S2 | A correction or a void has a control number of its own | claim/correct.go:268-303 | [ST-RE] | "Use a new, unique PCN for adjudication non-Medicare resubmissions." | quoted | generic | |
| S3 | The control number is 16 characters | claim/claim.go:221-235 | [ST-RE] | "Keep it 17 characters or less." | quoted | generic | New York allows 20 |
| S4 | 835 claim status 22 is a reversal, and the payment that replaces it can be in the same remittance | claim/responses.go | [FAQ] | "The CLP segment contains 22 (Reversal) in CLP02" | quoted | generic | Both are kept. A reversal frees the Visits only of a Claim that was withdrawn |
| S5 | A Claim paid nothing is a denial when the payer says so, by claim status 4 or a claim status answer of F2, and paid at zero on F1 | claim/decision.go, `verdictOf` | [CSC] | "Finalized/Denial-The claim/line has been denied" | quoted | generic | Not by the 835 alone: eMedNY's [sample files](https://www.emedny.org/HIPAA/5010/5010_sample_files/index.aspx) carry denials under status 1, 2 and 3. Until the payer says, the Claim is "Not paid" and offers Check status. Built by [#3863](https://github.com/markgoho/doula-cloud/issues/3863). Q-EMED-6 |
| S6 | Adjustment 45 is the contract write-off, not a problem | claim/status.go:47 | [CARC] | "Charge exceeds fee schedule/maximum allowable or contracted/legislated fee arrangement." | quoted | generic | |
| S7 | A deposit is matched to its remittance by trace number | claimmoney/claimmoney.go:190-202 | none | none | inferred | generic | The CORE operating rules require it of a health plan. The rule text was not read. Q-STEDI-2 |
| S8 | Claim status is asked for in a window of 30 days | claim/checkstatus.go:27, 107-109 | [ST-ST] | "Keep the date range to 30 days or less." | quoted | generic | HIP takes no status check at all, so none is offered: [#3868](https://github.com/markgoho/doula-cloud/issues/3868) |
| S9 | A Claim to a plan is filed as Medicaid coverage | claim/submission.go:27-32 | [ST-CL] | "Pick the type that best matches the plan and payer." | inferred | generic | `MEDICAID` is defined only as "Medicaid". That it is right for a plan run by a commercial carrier is our reading. Q-STEDI-2 |
| S10 | Status answers and remittances come under the claims id | payerenrollment/payerenrollment.go:133 | [ST-PAY] | each payer has one id, with eligibility, claim status, claims and payment listed under it | quoted | generic | The list is data, and the row for each of the 13 payers was read |
| S11 | An acknowledgment in category A3, A4, A6, A7, A8 or E is a refusal, and anything else means the payer has the Claim | clearinghouse/clearinghouse.go:406-417 | [ST-RS] | "A 277CA rejection indicates that the claim never made it to the adjudication step." | inferred | generic | What a refusal means is stated. Which categories are one is from X12's list, not read. Q-STEDI-2 |
| S12 | A response finds its Claim by the patient control number | claim/responses.go:55-87 | [ST-RE] | "The payer returns this value in related transactions, such as the 277CA claim acknowledgment and 835 Electronic Remittance Advice (ERA), so you can correlate responses with the original claim." | quoted | generic | |
| S13 | A payment finds its line by the line's control number | claim/responses.go:337-349 | [ST-CL] | "We strongly recommend it so you can match the 277CA and 835 ERA to the right line." | quoted | generic | |
| S14 | A line takes four modifiers at most | claim/correct.go:40, 57 | [ST-CR] | "Up to four modifier codes" | quoted | generic | |

### Reason codes in plain words

`rates.json:1761-1797`. Each plain sentence was compared with X12's own. All are generic.

| # | Code | X12's words | Tag | Note |
|---|---|---|---|---|
| C1 | 4 | "The procedure code is inconsistent with the modifier used." | quoted | |
| C2 | 5 | "The procedure code/type of bill is inconsistent with the place of service." | quoted | |
| C3 | 11 | "The diagnosis is inconsistent with the procedure." | quoted | |
| C4 | 16 | "Claim/service lacks information or has submission/billing error(s)." | quoted | |
| C5 | 18 | "Exact duplicate claim/service" | quoted | |
| C6 | 22 | "This care may be covered by another payer per coordination of benefits." | quoted | |
| C7 | 24 | "Charges are covered under a capitation agreement/managed care plan." | quoted | "Send the claim to the plan" is our advice, and [PM] §4 backs it |
| C8 | 26 | "Expenses incurred prior to coverage." | quoted | |
| C9 | 27 | "Expenses incurred after coverage terminated." | quoted | |
| C10 | 29 | "The time limit for filing has expired." | quoted | |
| C11 | 31 | "Patient cannot be identified as our insured." | quoted | |
| C12 | 45 | "Charge exceeds fee schedule/maximum allowable or contracted/legislated fee arrangement." | quoted | |
| C13 | 50 | "These are non-covered services because this is not deemed a 'medical necessity' by the payer." | quoted | |
| C14 | 96 | "Non-covered charge(s)." | quoted | |
| C15 | 97 | "The benefit for this service is included in the payment/allowance for another service/procedure that has already been adjudicated." | quoted | |
| C16 | 109 | "Claim/service not covered by this payer/contractor. You must send the claim/service to the correct payer/contractor." | quoted | |
| C17 | 119 | "Benefit maximum for this time period or occurrence has been reached." | quoted | |
| C18 | 140 | "Patient/Insured health identification number and name do not match." | quoted | |
| C19 | 151 | "Payment adjusted because the payer deems the information submitted does not support this many/frequency of services." | quoted | |
| C20 | 170 | "Payment is denied when performed/billed by this type of provider." | quoted | |
| C21 | 177 | "Patient has not met the required eligibility requirements." | quoted | |
| C22 | 185 | "The rendering provider is not eligible to perform the service billed." | quoted | |
| C23 | 204 | "This service/equipment/drug is not covered under the patient's current benefit plan" | quoted | |
| C24 | 252 | "An attachment/other documentation is required to adjudicate this claim/service." | quoted | |
| C25 | B7 | "This provider was not certified/eligible to be paid for this procedure/service on this date of service." | quoted | |
| C26 | M51 | "Missing/incomplete/invalid procedure code(s)." | quoted | |
| C27 | M76 | "Missing/incomplete/invalid diagnosis or condition." | quoted | |
| C28 | M77 | "Missing/incomplete/invalid/inappropriate place of service." | quoted | |
| C29 | MA130 | "Your claim contains incomplete and/or invalid information, and no appeal rights are afforded because the claim is unprocessable. Please submit a new claim with the complete/correct information." | quoted | "A new claim" is frequency 1, which is what a denied Claim goes as for New York since [#3863](https://github.com/markgoho/doula-cloud/issues/3863) |
| C30 | N20 | "Service not payable with other service rendered on the same date." | quoted | |
| C31 | N30 | "Patient ineligible for this service." | quoted | |
| C32 | N211 | "Alert: You may not appeal this decision." | quoted | |
| C33 | N216 | "We do not offer coverage for this type of service or the patient is not enrolled in this portion of our benefit package." | quoted | |
| C34 | N257 | "Missing/incomplete/invalid billing provider/supplier primary identifier." | quoted | |
| C35 | N290 | "Missing/incomplete/invalid rendering provider primary identifier." | quoted | |
| C36 | N362 | "The number of Days or Units of Service exceeds our acceptable maximum." | quoted | |
| C37 | N382 | "Missing/incomplete/invalid patient identifier." | quoted | |

## Every other state

No Claim is drafted for these payers: only a payer with a `clearinghouse` entry can be billed, and only New York's have one. The site's fee pages, the calculators and the app read these rows. All are **data**, and the sources are the `sources` of each row in `rates.json`.

A row with two parts has two lines, so a quoted rate is not lent to a limit nobody wrote down.

### States with a rate

| # | Rule | Where | Quote | Tag | Note |
|---|---|---|---|---|---|
| AZ1 | T1032 $16.28 for 15 minutes, T1033 $781.32, from 2026-10-01 | rates.json:33 | "T1032 Services performed by a doula birth worker, per 15 minutes $ 16.28 T1033 Services performed by a doula birth worker, per diem $ 781.32" | quoted | |
| AZ2 | One birth in a pregnancy, and no limit on T1032 | rates.json:33 | "per 15 minutes (up to 2 hours)"; "per diem (once per day, once every 9 months)" | inferred | **Wrong**. [#3871](https://github.com/markgoho/doula-cloud/issues/3871), [#3872](https://github.com/markgoho/doula-cloud/issues/3872) |
| AR1 | 59409 $468.55, 59514 $325.45, 59612 $527.78, 59620 $546.50, all HD, from 2026-03-01 | rates.json:60 | "59409 HD $468.55 59514 HD $325.45 59612 HD $527.78 59620 HD $546.50" | quoted | 59899 HD is left out on purpose: the schedule gives no unit |
| AR2 | One birth in a pregnancy | rates.json:60 | none | inferred | Q-STATE |
| CA1 | Nine services and their rates and limits, from 2024-01-01 | rates.json:97 | none | inferred, not read | The chart returned an empty page. Q-STATE |
| CO1 | T1032 $24.50, T1033 $882, from 2026-07-01 | rates.json:159 | "T1032 [...] 24.5"; "T1033 [...] 882" | quoted | |
| CO2 | 12 units before, 12 after and 1 birth, each in a pregnancy | rates.json:159 | "There is a limit of 12 units of service per member during a 12-month period (period starts at the time of the first doula claim)." | inferred | **Wrong**: 12 months, not a pregnancy. [#3871](https://github.com/markgoho/doula-cloud/issues/3871) |
| CT1 | T1033 $100 a visit, T1033 HD $800 for the birth, from 2025-01-01 | rates.json:194 | "T1033 Services performed $100.00"; "T1033-HD* Services $800.00" | quoted | |
| CT2 | 4 visits and 1 birth | rates.json:194 | "four (4) total antepartum or postpartum visits" | quoted | |
| DE1 | T1032 $15.83, T1033 $477, $100 incentive, as two plans pay it | rates.json:220 | "Attendance at delivery T1033 $477 1 $477 (Flat Fee)"; "T1032 $15.83 6 $95"; "Incentive Payment $100 1 $100" | quoted | The state posts no rate |
| DE2 | 18 units before and 18 after | rates.json:220 | "Max of three (3) prenatal visits up to 90 minutes" | quoted | 3 visits of 6 units. The 5 more after a recommendation are left out |
| DE3 | The incentive is T5999 HD, and a visit after the birth carries HD | rates.json:220 | none | inferred | Neither is in the text read from the five sources the row cites. An earlier pass read them in a browser and may have seen more. Q-STATE, [#3873](https://github.com/markgoho/doula-cloud/issues/3873) |
| DC1 | 99600 HD $107.89; 59400, 59514, 59612 HD $762.98; 99199 HD $13.48; 99199 HD U8 $100, for 2026 | rates.json:260 | "99600 – HD Perinatal Doula Support Visit $105.05 $107.89" | quoted | The rates end 2026-12-31 |
| DC2 | 12 visits in all, 24 units a visit after the birth, when the incentive is paid | rates.json:289-293 | "The District will pay for up to 12 total visits"; "One postpartum visit cannot be longer than 24 units, which equals 6 hours." | quoted | Recorded as unmodeled, so it only warns |
| IL1 | S9445 and S9444 $15, HQ $5, 594xx and 596xx $720, 59430 and 99381 $50, T1032 $15 | rates.json:363 | "S9445** 02/01/24 15.00 8 120.00" | quoted | |
| IL2 | Those rates start 2026-05-01 | rates.json:363 | "02/01/24", the date on each row | inferred | **Wrong**: May 2026 is when the daily limits began. [#3874](https://github.com/markgoho/doula-cloud/issues/3874) |
| IL3 | No limit on the 15-minute services | rates.json:363 | "Effective May 1, 2026, the Department will implement limits on the number of daily units for doula services" | inferred | **Wrong**. [#3874](https://github.com/markgoho/doula-cloud/issues/3874) |
| KS1 | T1032 $15, T1033 $500, T1032 TS $15; 28 units, 1 birth, 25 units; from 2024-05-01 | rates.json:450 | none | inferred, not read | The bulletin site sent the reader to a sign-in. Our own record says coverage starts 2024-07-01 and the birth is once in 280 days, and the file says neither. [#3871](https://github.com/markgoho/doula-cloud/issues/3871) |
| LA1 | S9445 $69.69 and 99199 $459, from 2026-07-01 | rates.json:497 | none | inferred, not read | The site's certificate failed. Our own record gives a fee date of 2026-01-01. Q-STATE |
| LA2 | 8 visits and 1 birth | rates.json:497 | "1. five prenatal visits for up to 90 minutes each; 2. three postpartum visits for up to 90 minutes each" | quoted | The file does not keep the split of 5 and 3 |
| MD1 | T1032 $16.62, T1032 U9 $19.62, T1033 $800, from 2023-07-01 | rates.json:541 | "Prenatal service visits (15 min/unit) T1032 $16.62 4 Attendance at delivery (flat rate) T1033 $800 1 Postpartum service visit (15 min/unit) T1032 U9 $19.62 4" | quoted | |
| MD2 | 32 units shared before and after, and 1 birth | rates.json:541 | "a birthing parent can use any combination of prenatal and postpartum visits, up to a maximum of eight visits. Each perinatal visit is 60 minutes" | quoted | 8 visits of 4 units |
| MA1 | 99600 $100, 99600 TF $150, 99199 $900, from 2023-12-08 | rates.json:572 | none | inferred, not read | The site refused the reader. The $800 cap on visits is not in the file. [#3872](https://github.com/markgoho/doula-cloud/issues/3872) |
| MI1 | S9445 HD $100 and T1033 HD $1,500, from 2024-10-01 | rates.json:603 | "S9445 HD Prenatal: 12 Total Visits $100"; "T1033 HD Z33.1 1 Visit $1500" | quoted | |
| MI2 | 12 visits and 1 birth | rates.json:603 | "The total number of covered doula visits is increased to 12 per pregnancy." | quoted | |
| MN1 | $100 a visit and $1,400 for the birth, from 2024-01-01 | rates.json:630 | "$100 per prenatal or postpartum visit and $1,400 for attending and providing doula services at birth" | quoted | |
| MN2 | T1033 and T1033 U4; 17 visits | rates.json:630 | none | inferred, not read | The manual sits behind a bot check. Q-STATE |
| MO1 | S9445 TH and TS $75, S9443 $50, S9482 $25, T1033 $800, T1032 $5, from 2024-10-01 | rates.json:672 | "S9445 TH classified, 60+ minutes Six $75.00 session"; "S9482 stabilization navigation 15+ minutes by phone; up $25.00" | quoted | |
| MO2 | 6 sessions shared, 2, 10, 1, 95 units | rates.json:672 | "Six combined", in the S9445 TS row | quoted | The least minutes for each are left out. [#3872](https://github.com/markgoho/doula-cloud/issues/3872) |
| MT1 | T1032 $17.01 and T1033 $745.25, from 2026-07-01 | rates.json:719 | "Reimbursed at $17.01 per 15 minutes (1 unit)"; "Reimbursed at $745.25 per visit" | quoted | |
| MT2 | 36 units before, 12 after and 1 birth, each in a pregnancy | rates.json:719 | "Limited to six antepartum visits and two postpartum visits per 12-month period"; "Limited to one per-diem labor and delivery visit per 12-month period" | inferred | **Wrong**: 12 months, not a pregnancy. Only the 48 units in all are per pregnancy. [#3871](https://github.com/markgoho/doula-cloud/issues/3871) |
| NV1 | S9445 $100, births $900, and 10% more outside urban Washoe and Clark, from 2023-10-01 | rates.json:766 | "Codes 59409, 59514, 59612 and 59620; $900.00 ii. Code S9445; $100.00 iii. A 10 percent increase to rates identified in i.-ii." | quoted | |
| NV2 | No modifier | rates.json:766 | "These codes should be billed with the U1 modifier." | inferred | **Wrong**. [#3876](https://github.com/markgoho/doula-cloud/issues/3876) |
| NV3 | 6 visits in a pregnancy | rates.json:766 | "Four (4) visits during the prenatal, antepartum, and/or postpartum period up to 90 days postpartum" | inferred | **Wrong**: 4, and 2 more on conditions. [#3876](https://github.com/markgoho/doula-cloud/issues/3876) |
| NH1 | T1032 $12.50 and T1033 $500, 32 units and 1 birth, from 2025-10-01 | rates.json:797 | none | inferred, not read | The rates sit in an interactive portal. The State Plan gives "up to 8 visits per pregnancy". Q-STATE |
| NJ1 | $16.62 for 15 minutes, $500 for the birth, $100 incentive, from 2022-07-01 | rates.json:824 | "at $16.62 per unit rate"; "Reimbursement for attendance during delivery is set at a flat rate of $500.00" | quoted | |
| NJ2 | The codes are not known | rates.json:824 | "99600 HD U7 Initial prenatal service 6 units+ (90 minutes) $99.72" | inferred | **Wrong**: the row's own second source lists every code. [#3875](https://github.com/markgoho/doula-cloud/issues/3875) |
| NM1 | T1032 U1 $25, T1033 U3 $1,500, T1032 U2 $25, from 2026-01-01 | rates.json:856 | "T1032 Services performed by a Doula Birth U1 [...] 1 unit = 15 min $25.00" | quoted | The document's address says "Proposed" |
| NM2 | 36 units a year of U1, and no limit on U2 | rates.json:856 | "Max of 8 units per day"; "Max of 36 units per Calendar year", in the U2 row too | inferred | **Wrong** for U2 and for the day. [#3872](https://github.com/markgoho/doula-cloud/issues/3872) |
| OH1 | T1032 $12.50 and T1033 $600, from 2026-01-01 | rates.json:1309 | "T1032 – Services provided by a doula birth worker, per 15 min unit: $12.50 per unit" | quoted | The date is the document's. The rule took effect 2024-10-03 |
| OH2 | 48 units in a pregnancy | rates.json:1309 | "provided in fifteen-minute units up to a maximum of forty-eight units" | quoted | |
| OH3 | One birth in a pregnancy | rates.json:1309 | "T1033 can be billed once per ten (10) months" | inferred | **Wrong**. [#3871](https://github.com/markgoho/doula-cloud/issues/3871) |
| OK1 | 59899 $64.45, 59409 $468.55, 59514 $325.45, 59612 $527.78, 59620 $546.50, all HD, from 2023-07-01 | rates.json:1336 | "59899 Prenatal & Postpartum Visit Billing Codes 99215 $ 161.13 $ 64.45 8 $ 515.60 59409 Labor & Delivery (VAGINAL DELIVERY ONLY) 59409 $ 720.84 $ 468.55" | quoted | What the state proposed in 2023. The same amounts as Arkansas's, and both sources print them |
| OK2 | 8 visits and 1 birth | rates.json:1336 | "The limit of this code is 8 per member per pregnancy. All other codes are based off the same procedure code and are limited to one per member per delivery." | quoted | The 60 minutes a visit needs are left out. [#3872](https://github.com/markgoho/doula-cloud/issues/3872) |
| OR1 | T1033 HD $1,505, T1033 $215, T1033 22 $645, from 2025-01-01 | rates.json:1379 | "T1033 HD Global doula benefit with support at delivery $1505.00" | quoted | |
| OR2 | 1 package and 4 more visits; no limit on single visits or on a birth alone | rates.json:1379 | "Bill once for each visit actually provided (up to two prenatal and two postpartum visits)." | inferred | **Wrong** for single visits. [#3872](https://github.com/markgoho/doula-cloud/issues/3872) |
| PA1 | T1032 U7 and U8 $100, U9 $175, T1033 $1,000, from 2025-01-01 | rates.json:1415 | "T1032 U7 Doula Services (Prenatal visit) $100.00 Combined limit of 12 visits per calendar" | quoted | |
| PA2 | 12 visits a year shared, and 1 birth a year | rates.json:1415 | "Limit one per [...] pregnancy", in the T1033 row | inferred | **Wrong** for the birth. [#3877](https://github.com/markgoho/doula-cloud/issues/3877) |
| PA3 | No limit on U9 | rates.json:1415 | "2 total [...] other services [...] per calendar year" | inferred | **Wrong**. [#3877](https://github.com/markgoho/doula-cloud/issues/3877) |
| RI1 | S9445 $100, 59510 $900, S9446 $100, from 2023-07-01 | rates.json:1451 | "The rate per visit is $100."; "Labor and Delivery: The rate is $900." | quoted | |
| RI2 | The birth is 59510 | rates.json:1451 | "59400 – Routine obstetric care including antepartum care, vaginal delivery" | inferred | **Wrong**: 59510 is the cesarean code, and 59400 is the vaginal one. [#3878](https://github.com/markgoho/doula-cloud/issues/3878) |
| RI3 | 3 before, 1 birth, up to 7 after, 7 in all | rates.json:1451 | "a Doula Provider may claim up to seven (7) post-natal visits" | quoted | The 60 minutes a visit needs are left out. [#3872](https://github.com/markgoho/doula-cloud/issues/3872) |
| SD1 | T1032 $17.32 and T1033 $616.01, from 2026-07-01 | rates.json:1496 | none | inferred, not read | The rates sit in an interactive report. Q-STATE |
| SD2 | One birth, and no other limit | rates.json:1496 | "Medicaid covers a maximum of $1,800 of doula services per pregnancy." | inferred | **Wrong**: the cap is not in the file, not even as unmodeled. [#3872](https://github.com/markgoho/doula-cloud/issues/3872) |
| UT1 | T1032 $11.59 and T1033 $834.28; 32 units and 1 birth a year; from 2026-04-01 | rates.json:1555 | none | inferred, not read | The lookup is a form. Q-STATE |
| VA1 | 99600, 59425, 59430 $14.99; births $350; 99199 $50 | rates.json:1598 | "LABOR SUPPORT, VAGINAL BIRTH", "DOULA", "000350.00", in the 59409 row | quoted | The state's file has these rows with no HD. Q-STATE |
| VA2 | Those rates start 2022-01-01 | rates.json:1598 | "are set as of January 1, 2022, and are effective for services on or after that date" | quoted | |
| VA3 | 6 units first, then 12 before and 24 after, and 2 incentives | rates.json:1598 | "with up to four visits during pregnancy and up to six visits in the 12 months postpartum"; "all other visits have a maximum capacity of four (4) units" | quoted | 1 visit of 6, 3 of 4, 6 of 4 |
| WA1 | 59899 U1 $750, T1032 $25, T1033 $750, from 2025-01-01 | rates.json:1641 | "59899 [...] U1 [...] 750 [...] Prenatal Intake" | quoted | |
| WA2 | 80 units | rates.json:1641 | "A maximum of 20 hours (80 units) is available across the prenatal and postpartum periods." | quoted | 6 of them are only for after the birth, and that is left out. [#3872](https://github.com/markgoho/doula-cloud/issues/3872) |

### States with no rate

| # | Rule | Where | Quote | Tag | Note |
|---|---|---|---|---|---|
| X1 | Alabama does not pay | rates.json:5 | none | inferred, not read | Q-STATE |
| X2 | Alaska, Hawaii, Idaho and South Carolina are not settled | rates.json:20, 337, 350, 1483 | none | inferred | The file says `unconfirmed`, which is what is known. Q-STATE |
| X3 | Florida does not pay; a plan may | rates.json:307 | "The Managed Care Plan shall provide the following expanded benefits" | quoted | Doula Services is in that list |
| X4 | Georgia does not pay | rates.json:322 | "This bill would create a pilot program to provide coverage for doula care for pregnant Medicaid recipients." | inferred | As Iowa. Q-STATE |
| X5 | Indiana does not pay | rates.json:420 | "T1032 [...] SV DOULA BRTH WRK PER 15 MIN [...] NOCOV [...] Non Covered Services" | quoted | |
| X6 | Iowa does not pay | rates.json:435 | "MEDICAID REIMBURSEMENT FOR MATERNITY CARE [...] INCLUDING DOULA CARE." | inferred | A bill that was introduced. It shows there was no coverage then, and does not say so now. Q-STATE |
| X7 | Kentucky does not pay | rates.json:481 | "Last Action 01/30/26: to Health Services (H)" | inferred | As Iowa. One plan offers doula care as an extra. Q-STATE |
| X8 | Maine is not yet live | rates.json:525 | "planned start" of "January 1, 2028" | quoted | |
| X9 | Mississippi does not pay | rates.json:657 | none | inferred, not read | The news site refused the reader. Q-STATE |
| X10 | Nebraska is not yet live | rates.json:751 | "No later than January 1, 2029, the department shall reimburse a provider for doula services." | quoted | |
| X11 | North Carolina does not pay | rates.json:1279 | "Ref To Com On Rules and Operations of the Senate on 3/25/2025" | inferred | As Iowa. Q-STATE |
| X12 | North Dakota does not pay | rates.json:1294 | "Second reading, failed to pass, yeas 19 nays 26" | inferred | As Iowa. The bill failed in April 2025. Q-STATE |
| X13 | Tennessee does not pay | rates.json:1524 | "adds doula services [...] to the list of services that may be provided as medical assistance under the TennCare program" | inferred | As Iowa. The summary read is of the bill as introduced. Q-STATE |
| X14 | Texas does not pay | rates.json:1539 | "Last Action: 11/09/2026 H Filed", "Relating to Medicaid coverage and reimbursement of doula services." | inferred | As Iowa. Q-STATE |
| X15 | Vermont is not yet live | rates.json:1582 | "the Department of Vermont Health Access shall seek a state plan amendment" | quoted | |
| X16 | West Virginia does not pay | rates.json:1673 | "File a state plan amendment to extend Medicaid coverage to include doula services." | inferred | As Iowa. Q-STATE |
| X17 | Wisconsin does not pay | rates.json:1688 | "Doula services aren't covered by Wisconsin Medicaid – known as BadgerCare – as of April 2026." | quoted | A news report that names the state's Department of Health Services |
| X18 | Wyoming does not pay | rates.json:1703 | none | inferred, not read | Q-STATE |

## Our own choices

These are DoulaCloud's design. No payer states them and none needs to, so they are outside the counts and the numbering has gaps where a rule moved here.

| Choice | Where | Recorded in |
|---|---|---|
| One payer on a Claim | claim/draft.go:269 | [#3461](https://github.com/markgoho/doula-cloud/issues/3461) |
| At most 50 Visits on a Claim | claim/claim.go:45 | [#3461](https://github.com/markgoho/doula-cloud/issues/3461) |
| Two Engagements are one pregnancy when their end or due dates are within 300 days | claim/check.go:37, 229-244 | the code; it only decides what "the same pregnancy" means |
| A Visit is on one Claim at a time, and is freed when the Claim is withdrawn or reversed | claim/draft.go:239-248, claim/responses.go:180-185, 307-312 | [#3383](https://github.com/markgoho/doula-cloud/issues/3383) |
| A Visit in the future cannot be billed | claim/draft.go:235 | [#3461](https://github.com/markgoho/doula-cloud/issues/3461) |
| Enrollment with the clearinghouse is tested on the day of sending | payerenrollment/payerenrollment.go:160-168 | [#3382](https://github.com/markgoho/doula-cloud/issues/3382) |
| An unmodeled limit warns and never refuses | claim/check.go:96-98 | [ADR-0074](../adr/0074-payer-rates-codes-and-limits-are-one-effective-dated-file-owned-by-the-api.md) |
| The first code of a service is the one billed | claim/draft.go:106, 117 | the code; New York has one code for each service |
| A payment is compared with our rate on the date of service. A plan line has none, so any payment above zero reads as paid | claim/status.go:400-406, claimmoney/claimmoney.go:329-342 | [#3383](https://github.com/markgoho/doula-cloud/issues/3383) |
| No Claim without the business associate agreement | claim/check.go:74-80 | [#3409](https://github.com/markgoho/doula-cloud/issues/3409) |
| No Claim without the Client's ZIP, or without a rate from a payer that prints one | claim/check.go:189-201 | [#3702](https://github.com/markgoho/doula-cloud/issues/3702) |
| A correction's units are 1 to 99 | claim/correct.go:31, 39 | [#3383](https://github.com/markgoho/doula-cloud/issues/3383) |
| A member ID is up to 64 letters, digits or dashes. New York's is 8 characters, "in the format AANNNNNA", and that is not checked | engagement/payer.go:495-502 | the code |
| A date due is shown 60 days ahead | billingneeds/billingneeds.go:183-200 | [#3382](https://github.com/markgoho/doula-cloud/issues/3382) |
| A Superbill offers T1032, T1033, S9445, 99600 and 59899, with no rate and no limit | rates.json:1717-1754 | [ADR-0075](../adr/0075-a-superbill-is-rendered-never-stored-holds-no-insurance-identifier-uses-a-fixed-diagnosis-list-and-never-passes-what-was-paid.md) |
| A Claim is billed on each day it was sent, or queued to be. One rejected, denied, corrected, withdrawn or reversed was billed; one the clearinghouse refused, or whose send never got through, was not. A remittance that paid nothing counts like a payment. A Claim the payer has never decided has no end date; one decided once and then sent again has one, from its last send | client/erasehold.go | [#3919](https://github.com/markgoho/doula-cloud/issues/3919) |
| The idempotency key is the control number and the version | claim/subscriber.go:16-21 | [#3474](https://github.com/markgoho/doula-cloud/issues/3474) |

## A contractor in a group

A Practice whose doulas are 1099 contractors is the open question in [`ny-medicaid-claims-route.md`](ny-medicaid-claims-route.md), number 3. This pass looked again and it is still open.

- **The manual, §13.3.1:** "Members of the group will either be owners, members or managing employees." A contractor is not an owner or a managing employee. "Members" is not defined.
- **The manual, §13.4:** payment may go to "The group which employs the doula; or, The group in which the doula is a member." The second half does not ask for employment.
- **The manual, §13.3.1:** the "compensation agreement between the group and its members must be in writing". A written contract with a contractor could be that agreement.
- **Federal, 42 CFR 447.10(g):** payment may go to "The employer of the practitioner, if the practitioner is required as a condition of employment to turn over his fees to the employer", or to "A foundation, plan, or similar organization operating an organized health care delivery system, if the practitioner has a contract under which the organization submits the claim." The second is a route for a contractor, if a Practice is such an organization.

So a contractor who has joined the group in eMedNY, with a written agreement, looks payable through the group. That is a reading, not a rule. The code asks for the group link and does not ask about employment, which fits the reading. Q-DOH-1 settles it.

## New York only, or any state

| Table | generic | data | hardcoded |
|---|---|---|---|
| New York fee-for-service | 13 | 34 | 12 |
| New York Managed Care | 0 | 12 | 0 |
| Eligibility | 10 | 3 | 0 |
| Sending, responses and money | 13 | 1 | 0 |
| Reason codes | 37 | 0 | 0 |
| States with a rate | 0 | 60 | 0 |
| States with no rate | 0 | 18 | 0 |
| **All** | **73** | **128** | **12** |

What another state's Claim needs that is Go today, and not data:

1. **Units.** Always 1 (N21). Seventeen payers in the file pay by 15 minutes.
2. **Which code.** Always the first (`claim/draft.go:106, 117`). DC, Illinois, Nevada and Virginia have a code for each kind of birth.
3. **Which service.** Only `perinatal` and `birth` are drafted (N27). Other states name a visit before and a visit after the birth, an intake, an incentive, a group session.
4. **Diagnosis.** Z32.2 and Z32.3 only (N19, N20).
5. **Place of service**: the map is in the rates file, and New York's is the only one in it (N15, N23 to N26).
6. **Limits by the year, by the day, by a pool or by dollars** (N18).
7. **Program rules by jurisdiction:** which payer asks for a Certification Statement is in the rates file (N40, M9), and so is the group link (N36, N37a). That a statement lasts one year is still Go (N39).
8. **The birth attestation** (N16).
9. **Medicaid billed first** (N32).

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
| [The group's own Certification Statement is recorded, and checked before a claim is sent (#3999)](https://github.com/markgoho/doula-cloud/issues/3999) | N41 |
| [New York: care given while the Certification Statement had lapsed is named before a claim is sent (#4000)](https://github.com/markgoho/doula-cloud/issues/4000) | N40 |
| [New York: an eligibility check says when the Certification Statement has lapsed (#4001)](https://github.com/markgoho/doula-cloud/issues/4001) | N40 |
| [A claim to a plan that needs no claims enrollment is not held up for one (#3868)](https://github.com/markgoho/doula-cloud/issues/3868) | M10 |
| [A doula who bills New York as an individual is not asked for a group (#3869)](https://github.com/markgoho/doula-cloud/issues/3869) | N36, N37, N37a, M8 |
| [A birth that crosses midnight is billed as the birth (#3870)](https://github.com/markgoho/doula-cloud/issues/3870) | N27, N28 |
| [A limit can be once in 9 or 10 months, 280 days or 12 months from the first claim (#3871)](https://github.com/markgoho/doula-cloud/issues/3871) | AZ2, CO2, KS1, MT2, OH3 |
| [State limits the rates file leaves out are in it, or recorded as unmodeled (#3872)](https://github.com/markgoho/doula-cloud/issues/3872) | N18, AZ2, MA1, MO2, NM2, OK2, OR2, PA1, RI3, SD2, WA2 |
| [Delaware: the incentive code and the postpartum modifier have a source, or are taken out (#3873)](https://github.com/markgoho/doula-cloud/issues/3873) | DE3 |
| [Illinois: the rates start when the fee schedule says, and the daily limits are in the file (#3874)](https://github.com/markgoho/doula-cloud/issues/3874) | IL2, IL3 |
| [New Jersey: the doula codes are in the file (#3875)](https://github.com/markgoho/doula-cloud/issues/3875) | NJ2 |
| [Nevada: the doula codes carry U1, and two of the six visits are conditional (#3876)](https://github.com/markgoho/doula-cloud/issues/3876) | NV2, NV3 |
| [Pennsylvania: the birth is once in a pregnancy, and other services are twice a year (#3877)](https://github.com/markgoho/doula-cloud/issues/3877) | PA2, PA3 |
| [Rhode Island: a vaginal birth is 59400 (#3878)](https://github.com/markgoho/doula-cloud/issues/3878) | RI2 |

Already filed: [A claim's charge is the Practice's customary charge (#3705)](https://github.com/markgoho/doula-cloud/issues/3705), N29; [The NYC ZIP list comes from HUD's crosswalk (#3709)](https://github.com/markgoho/doula-cloud/issues/3709), N7, built 2026-12-22.

## Questions to ask

Drafted, and **none sent**. Each names the rows it settles.

### New York State Department of Health, Maternal and Child Health Policy Team

MaternalAndChild.HealthPolicy@health.ny.gov, the contact the Doula Policy Manual gives.

- **Q-DOH-1** (N42): "Doula Policy Manual §13.3.1 says members of a doula-only group will be 'owners, members or managing employees'. Can a doula who is an independent contractor (paid on a 1099), is enrolled in Medicaid, is affiliated with the group in eMedNY and has a written agreement with it, be a member, so that the group may bill for that doula's services and be paid?"
- **Q-DOH-2** (N7, N8): "You told us on December 17 that the member's ZIP code decides the rate. Which list of ZIP codes is priced as NYC? How is a ZIP priced that crosses the city line, such as 11001 or 11040? Which rate applies to a member whose address on file is outside New York State?"
- **Q-DOH-3** (N24, N26): "We send T1032 by telehealth with place of service 10 or 02 and modifier 95 for video or 93 for audio only, as the Telehealth Policy Manual says. Does eMedNY take T1032 with those modifiers? For a doula visit that is not at the patient's home, are 11, 21, 22, 25 and 99 the places to use?" The telehealth manual's own contact is telehealth.policy@health.ny.gov, 518-473-2160.
- **Q-DOH-4** (N5, N20): "Is Z32.2 the diagnosis for a prenatal T1032 visit and Z32.3 for a postpartum one? Have the T1032 and T1033 fees been the same since March 1, 2024?"

### eMedNY Call Center

1-800-343-9000.

- **Q-EMED-1** (N9): "Do T1032 and T1033 need any modifier on a fee-for-service claim?"
- **Q-EMED-2** (N39, N41): "A doula-only group bills through a clearinghouse, and the group and each doula have signed a Certification Statement. Is a claim refused when the group's has lapsed and the doula's is current? Is a statement still good on the day one year after its As of date, or does it lapse the day before?"
- **Q-EMED-3** (N30): "Is a billing provider taxonomy code needed on an 837P for doula services, and is 374J00000X right for a doula-only group?"
- **Q-EMED-4** (N28): "A labor starts on one day and the birth is on the next. Which date of service goes on the T1033 line?"
- **Q-EMED-5** (N51): "Does an adjustment to a paid claim count toward the two resubmissions?"
- **Q-EMED-6** (S5): "In an 835 with a paid amount of zero, what tells a denied claim from one that was approved and paid at zero? Does a 276/277 status answer give F2 for the first and F1 for the second, or can it give F0 or F4 for either?"
- **Q-EMED-7** (N40): "A doula's ETIN certification lapsed for two weeks and was then renewed. Is a claim paid for a visit during those two weeks, if it is sent after the renewal?"
- **Q-EMED-8** (N46): "Your 2021 FAQ says delay reason codes 2, 3, 11 and 15 must be billed on paper for professional claims. Is that still so, or can they go on an 837P now?"
- **Q-EMED-9** (N46): "A claim was denied and more than 60 days have passed. Can it still go again with delay reason 4 or 8 if that reason's own 30 days have not ended?"

### Each Medicaid Managed Care plan

The provider line for each plan is in [MC].

- **Q-PLAN** (M3, M4, M5, M6, M7, M8): "For doula services to a Medicaid member: Which codes, modifiers and places of service do you accept? What are your visit limits? What do you pay in New York City and in the rest of the state? How long after the date of service can a claim be filed, and how long after a denial can it be corrected? Is a denied claim sent again as frequency 1 or 7? How do you link a doula to a group? How many years must a doula keep a member's records, and from which day: the service, the claim or the payment?"

### Stedi

Support, from the Practice-facing Stedi account.

- **Q-STEDI-1** (M12): "Is each of these the id for the plan's New York Medicaid Managed Care members, for claims and for eligibility: CDPHP 141641028, Excellus 10323, Fidelis Care 11315, Healthfirst 80141, HIP 55247, Independent Health 95308, MetroPlusHealth 13265, Molina 16146, UnitedHealthcare 87726? The payer list names no Medicaid program for them."
- **Q-STEDI-2** (E3, E6, E7, E8, E9, S7, S9, S11): "Which AAA reject reasons mean the member was not found, and which mean try again? How do the New York plans spell their names in a 271? Does New York Medicaid answer any service type for doula care? Is the trace number on the remittance always the one on the deposit? Which 277CA categories mean the claim was refused? Is `insuranceType` `MEDICAID` right for a Medicaid Managed Care plan?"

### State Medicaid agencies

- **Q-STATE**: one question for each state: "Is this your current fee and limit for doula services, and from what date?" with the row's figures.

| State | Rows | Who to ask |
|---|---|---|
| Alaska, Hawaii, Idaho, South Carolina | X2 | Each state's Medicaid provider services: "Does Medicaid pay a doula?" |
| Arkansas | AR2 | Department of Human Services, provider assistance: is a birth limited to one in a pregnancy? |
| California | CA1 | Department of Health Care Services, the doula benefit's contact on the chart's page |
| Georgia, Iowa, Kentucky, North Carolina, North Dakota, Tennessee, Texas, West Virginia | X4, X6, X7, X11, X12, X13, X14, X16 | Each state's Medicaid provider services: "Does Medicaid pay a doula today?" |
| Alabama, Mississippi, Wyoming | X1, X9, X18 | The same question |
| Delaware | DE3 | Division of Medicaid and Medical Assistance: which code is the incentive, and does a visit after the birth carry HD? |
| Kansas | KS1 | KMAP provider services: from what date are the rates in bulletin 24099? |
| Louisiana | LA1 | Louisiana Medicaid provider relations: from what date are the S9445 and 99199 fees? |
| Massachusetts | MA1 | MassHealth provider services: are the rates in 101 CMR 319.03 current? |
| Minnesota | MN2 | Minnesota Health Care Programs provider help: T1033 and U4, and is it 18 sessions with the birth in them? |
| New Hampshire | NH1 | New Hampshire Medicaid provider relations |
| South Dakota | SD1 | South Dakota Medicaid provider services |
| Utah | UT1 | Utah Medicaid provider services |
| Virginia | VA1 | Department of Medical Assistance Services: do the doula codes carry HD? |

## Sources

- **FS**: eMedNY, [Doula fee schedule](https://www.emedny.org/ProviderManuals/Doula/PDFS/Doula_Fee_Schedule.xlsx)
- **PM**: eMedNY, [Doula Services Policy Manual](https://www.emedny.org/ProviderManuals/DOULA/PDFS/Doula_Policy_Guidelines.pdf), March 2026
- **BG**: eMedNY, [Doula Services Professional Billing Guidelines](https://www.emedny.org/ProviderManuals/Doula/PDFS/Doula_Billing_Guidelines.pdf), January 2024
- **GB**: eMedNY, [Information for All Providers, General Billing](https://www.emedny.org/ProviderManuals/AllProviders/PDFS/Information_for_All_Providers-General_Billing.pdf), June 9, 2025
- **GPOL**: eMedNY, [Information for All Providers, General Policy](https://www.emedny.org/ProviderManuals/AllProviders/PDFS/Information_for_All_Providers-General_Policy.pdf), version 2022-2, December 30, 2022
- **GP837**: eMedNY, [General Professional Billing Guidelines](https://www.emedny.org/ProviderManuals/AllProviders/General_Billing_Guidelines_Professional.pdf), January 2022, the entries for CLM05-3 and REF F8
- **TG**: eMedNY, [Guide to Timely Billing](https://www.emedny.org/ProviderManuals/AllProviders/Guide_to_Timely_Billing.pdf), 2018
- **DF**: eMedNY, [FAQs on Delayed Claim Submission](https://www.emedny.org/ProviderManuals/AllProviders/PDFS/FAQs_on_delayed_claims.pdf), file dated January 6, 2021
- **FOD-7001**: eMedNY, [Submitting Claims over 90 Days from Date of Service](https://www.emedny.org/HIPAA/QuickRefDocs/FOD-7001_Sub_Claims_Over_90_days_Old.pdf), February 19, 2026: the 90 days are calendar days, and the code goes in CLM20
- **FAQ**: eMedNY, [HIPAA Support FAQs](https://www.emedny.org/HIPAA/5010/FAQs/FAQs.aspx?cat=*), GB01 and "Retros 835", updated June 1, 2026
- **ETIN**: eMedNY, [ETIN](https://www.emedny.org/info/etin/)
- **TPG**: eMedNY, [Trading Partner Information Companion Guide](https://www.emedny.org/HIPAA/5010/transactions/eMedNY_Trading_Partner_Information_CG.pdf), version 3.1.2, July 7, 2026
- **OSC**: New York State Comptroller, [audit 2024-S-34](https://www.osc.ny.gov/files/state-agencies/audits/pdf/sga-2026-24s34.pdf), September 25, 2026
- **x12-CG**: eMedNY, [Transaction Information Companion Guide](https://www.emedny.org/HIPAA/5010/transactions/eMedNY_Transaction_Information_CAQH-CORE_CG_X12_version_5010.pdf), version 5.2.1, July 7, 2026
- **MC**: eMedNY, [Managed Care Information](https://www.emedny.org/ProviderManuals/AllProviders/PDFS/Information_for_All_Providers_Managed_Care_Information.pdf)
- **DM**: New York State Department of Health, [Doula provider manual](https://www.health.ny.gov/health_care/medicaid/redesign/doulapilot/provider_manual.htm)
- **TH**: New York State Department of Health, [Telehealth Policy Manual](https://www.health.ny.gov/health_care/medicaid/redesign/telehealth/docs/provider_manual.pdf), July 2026
- **CMS-POS**: Centers for Medicare & Medicaid Services, [Place of Service Code Set](https://www.cms.gov/medicare/coding-billing/place-of-service-codes/code-sets)
- **HUD**: HUD, [USPS ZIP Code Crosswalk](https://www.huduser.gov/portal/datasets/usps_crosswalk.html), ZIP to county, 2026 quarter 3, read through its API
- **ZIP**: New York State, [ZIP Codes-County FIPS Cross-Reference](https://data.ny.gov/d/juva-r6g2), 2007
- 18 NYCRR [540.6](https://regs.health.ny.gov/content/section-5406-billing-medical-assistance), [504.3](https://www.law.cornell.edu/regulations/new-york/18-NYCRR-504.3) and [517.3](https://www.law.cornell.edu/regulations/new-york/18-NYCRR-517.3)
- **447.15**: [42 CFR 447.15](https://www.ecfr.gov/current/title-42/section-447.15); also [447.10](https://www.ecfr.gov/current/title-42/section-447.10) and [455.410](https://www.ecfr.gov/current/title-42/section-455.410)
- **NUCC**: National Uniform Claim Committee, [taxonomy code set](https://www.nucc.org/images/stories/CSV/nucc_taxonomy_261.csv)
- **CARC**: X12, [claim adjustment reason codes](https://x12.org/codes/claim-adjustment-reason-codes) and [remittance advice remark codes](https://x12.org/codes/remittance-advice-remark-codes)
- **CSC**: X12, [claim status category codes](https://x12.org/codes/claim-status-category-codes)
- **ST-EL**: Stedi, [Send eligibility checks](https://www.stedi.com/docs/healthcare/send-eligibility-checks)
- **ST-TR**: Stedi, [Eligibility troubleshooting](https://www.stedi.com/docs/healthcare/eligibility-troubleshooting)
- **ST-RE**: Stedi, [Resubmit or cancel claims](https://www.stedi.com/docs/healthcare/resubmit-cancel-claims)
- **ST-PAY**: Stedi, [public payer list](https://payers.us.stedi.com/2024-04-01/public/payers)
- **ST-ST**: Stedi, [Check claim status](https://www.stedi.com/docs/healthcare/check-claim-status)
- **ST-CL**: Stedi, [Submit professional claims](https://www.stedi.com/docs/healthcare/submit-professional-claims)
- **ST-CR**: Stedi, [Create a professional claim](https://www.stedi.com/docs/healthcare/api-reference/post-create-professional-claim-json)
- **ST-RS**: Stedi, [Claim responses](https://www.stedi.com/docs/healthcare/claim-responses-overview)
- **ST-STC**: Stedi, [Service type codes](https://www.stedi.com/docs/healthcare/eligibility-stc-procedure-codes)

[FS]: https://www.emedny.org/ProviderManuals/Doula/PDFS/Doula_Fee_Schedule.xlsx
[PM]: https://www.emedny.org/ProviderManuals/DOULA/PDFS/Doula_Policy_Guidelines.pdf
[BG]: https://www.emedny.org/ProviderManuals/Doula/PDFS/Doula_Billing_Guidelines.pdf
[GB]: https://www.emedny.org/ProviderManuals/AllProviders/PDFS/Information_for_All_Providers-General_Billing.pdf
[GPOL]: https://www.emedny.org/ProviderManuals/AllProviders/PDFS/Information_for_All_Providers-General_Policy.pdf
[GP837]: https://www.emedny.org/ProviderManuals/AllProviders/General_Billing_Guidelines_Professional.pdf
[TG]: https://www.emedny.org/ProviderManuals/AllProviders/Guide_to_Timely_Billing.pdf
[DF]: https://www.emedny.org/ProviderManuals/AllProviders/PDFS/FAQs_on_delayed_claims.pdf
[FAQ]: https://www.emedny.org/HIPAA/5010/FAQs/FAQs.aspx?cat=*
[ETIN]: https://www.emedny.org/info/etin/
[TPG]: https://www.emedny.org/HIPAA/5010/transactions/eMedNY_Trading_Partner_Information_CG.pdf
[OSC]: https://www.osc.ny.gov/files/state-agencies/audits/pdf/sga-2026-24s34.pdf
[x12-CG]: https://www.emedny.org/HIPAA/5010/transactions/eMedNY_Transaction_Information_CAQH-CORE_CG_X12_version_5010.pdf
[MC]: https://www.emedny.org/ProviderManuals/AllProviders/PDFS/Information_for_All_Providers_Managed_Care_Information.pdf
[DM]: https://www.health.ny.gov/health_care/medicaid/redesign/doulapilot/provider_manual.htm
[TH]: https://www.health.ny.gov/health_care/medicaid/redesign/telehealth/docs/provider_manual.pdf
[CMS-POS]: https://www.cms.gov/medicare/coding-billing/place-of-service-codes/code-sets
[HUD]: https://www.huduser.gov/portal/datasets/usps_crosswalk.html
[ZIP]: https://data.ny.gov/d/juva-r6g2
[447.15]: https://www.ecfr.gov/current/title-42/section-447.15
[NUCC]: https://www.nucc.org/images/stories/CSV/nucc_taxonomy_261.csv
[CARC]: https://x12.org/codes/claim-adjustment-reason-codes
[CSC]: https://x12.org/codes/claim-status-category-codes
[ST-EL]: https://www.stedi.com/docs/healthcare/send-eligibility-checks
[ST-TR]: https://www.stedi.com/docs/healthcare/eligibility-troubleshooting
[ST-RE]: https://www.stedi.com/docs/healthcare/resubmit-cancel-claims
[ST-PAY]: https://payers.us.stedi.com/2024-04-01/public/payers
[ST-STC]: https://www.stedi.com/docs/healthcare/eligibility-stc-procedure-codes
[ST-ST]: https://www.stedi.com/docs/healthcare/check-claim-status
[ST-CL]: https://www.stedi.com/docs/healthcare/submit-professional-claims
[ST-CR]: https://www.stedi.com/docs/healthcare/api-reference/post-create-professional-claim-json
[ST-RS]: https://www.stedi.com/docs/healthcare/claim-responses-overview
