# What New York's Medicaid Managed Care plans publish about claims

Read on December 26, 2026, for [Send the drafted claims questions, and settle 28 inferred rules before 2027-03-31 (#4086)](https://github.com/markgoho/doula-cloud/issues/4086). It answers part of **Q-PLAN** and the two open points of **Q-STEDI-1** in [`claims-rules-provenance.md`](claims-rules-provenance.md) from the plans' own published pages. **Nobody was contacted.**

Every plan puts its own contract first: the numbers below hold where the contract does not say otherwise. So they are a safe thing to show a Practice as the plan's published rule, and not proof of what a Practice signed.

## The two open points of Q-STEDI-1

**HIP's id covers its Medicaid members.** HIP's own guide for doulas says it covers doula care for members of Medicaid, its Health and Recovery Plan, its dual-eligible plan and the Essential Plan, and gives one id for the claims: "EDI/Payor ID: 55247" ([HIP-DOULA] slides 6 and 15). That is the id in `rates.json`.

**UnitedHealthcare's remittances for the New York plan do not go through 04567.** UnitedHealthcare's list of remittance ids gives 04567 to its Community Plans in other states, New York not among them, and gives "UnitedHealthcare Community Plan / NY" the id `NYU01` ([UHC-ERA]). In Stedi's payer list `NYU01` is another name for 87726, the id in `rates.json`, and 04567 is a separate row ([ST-PAY]). So an enrollment under 87726 is the one to make. That Stedi's enrollment under 87726 reaches the New York remittances is read from those two lists together. Neither says it in words.

## Codes and limits: Q-PLAN, rules M3 and M4

Two plans publish a doula table, and both match New York's own rules.

| Plan | Codes | Diagnosis | Limit | Source |
|---|---|---|---|---|
| HIP / EmblemHealth | T1032, T1033, no modifier shown | Z32.2 or Z32.3 for a visit, Z32.2 for a birth | 8 visits of at least 30 minutes and 1 birth in a pregnancy | [HIP-DOULA] slide 14 |
| MetroPlusHealth | T1032, T1033, no modifier shown | the same | the same | [METRO-DOULA] |

- HIP's table prints what it pays: $93.75 a visit and $750 a birth, New York City's Medicaid prices.
- MetroPlusHealth pays for a birth as the state does, only when a licensed perinatal services provider was there.
- UnitedHealthcare's manual has no table and sends doulas to the state's manual ([UHC-NY], "Doula services").
- Neither table says one visit a day. That part of M4 is still read from the state's manual.
- Nothing about codes or limits was found for the other nine.

## When a claim is due: Q-PLAN, rule M5

| Plan | First claim, from the date of service | A corrected claim | Source |
|---|---|---|---|
| Anthem (HealthPlus) | 90 days | 60 days from the explanation of payment | [ANTHEM-TF], [ANTHEM-CC] |
| Fidelis Care | 90 days | 60 days from the remittance advice | [FIDELIS] section 12 |
| Healthfirst | The contract's window, and never more than 180 days | Inside the same window as a first claim | [HEALTHFIRST] 17.3 and 17.6 |
| Highmark Western and Northeastern New York | 120 days | 90 days from the explanation of payment | [HIGHMARK] claims information |
| HIP / EmblemHealth | 120 days | 100 days more than a first claim: 220 days from the date of service | [HIP-TF], [HIP-CC] |
| MetroPlusHealth | 90 days | None found. An appeal is due 45 days from the payment or the denial | [METRO-CLAIMS] |
| MVP Health Care | 180 days | 180 days from the denial or the wrong payment | [MVP] "Timely Claims Submission Reminder" |
| CDPHP | "established filing limits", with no number | An adjustment is asked for within 6 months of the decision | [CDPHP-9], [CDPHP-10] |
| UnitedHealthcare Community Plan | The contract's window | The contract's window | [UHC-NY] claims chapters |
| Excellus | None found. The manual on its site is from August 2022, before the plans paid doulas | None found | |
| Independent Health | None found | None found | |
| Molina | Not read: its site refuses an automated reader | Not read | |

UnitedHealthcare's manual prints 120 days once, in its chapter on mental health and substance use. It is not about doulas, so it is not in the table.

## Correcting a denied claim: Q-PLAN, rule M6

New York fee-for-service wants a denied claim sent again as an original, frequency 1. **Plans do not work that way.** A denied claim that was processed is replaced, frequency 7, with the plan's own claim number.

| Plan | What it says | Source |
|---|---|---|
| HIP / EmblemHealth | A corrected claim is for one that was already paid, went to the deductible or copayment, or was denied. Frequency 7, and 8 to void | [HIP-CC] |
| UnitedHealthcare Community Plan | A corrected claim replaces one already processed or denied. A denied claim sent again as a new one is rejected as a duplicate | [UHC-NY] claim correction and reconsideration |
| Healthfirst | A claim it accepted, then paid or denied, is corrected with frequency 7. One it rejected before that is sent again as new | [HEALTHFIRST] 17.6 |
| MVP Health Care | A frequency code adjusts a claim already approved or denied, and 7 is the replacement | [MVP] pages 73 and 74 |
| Anthem, Highmark | Frequency 7 for a replacement. They do not say "denied" in so many words | [ANTHEM-CC], [HIGHMARK] |
| Fidelis Care | Resubmission code 7 on the paper form, for any change to a claim it has decided | [FIDELIS] section 12 |

MVP wants a void and a new claim, not a replacement, when the billing provider, the member or the payer changes ([MVP] page 74).

No plan was found that limits how many times a claim can be corrected.

## A doula in a group: Q-PLAN, rule M8

MetroPlusHealth lets a doula-only group be the billing provider when the doula who gave the care is enrolled in Medicaid and affiliated with that group. It pays only a doula who is enrolled in fee-for-service Medicaid and has a contract with the plan ([METRO-DOULA]). So for that plan the tie is the state's own affiliation. Nothing was found for the others.

## How long records are kept: Q-PLAN, rule M7

`rates.json` says 10 years from the service for every plan. No plan was found that asks for more for an adult.

| Plan | An adult | A minor | Source |
|---|---|---|---|
| Healthfirst | 10 years after the last visit | **10 years from the age of majority** | [HEALTHFIRST] medical records |
| Fidelis Care | 10 years | **6 years from the age of majority** | [FIDELIS] section 3 |
| MetroPlusHealth | 6 years | **6 years after majority** | [METRO-MANUAL] medical records |
| Anthem, Highmark, HIP, UnitedHealthcare | 6 years | 3 years after majority, or 6 years from the service if that is later | [ANTHEM], [HIGHMARK], [HIP-MR], [UHC-NY] |

**Two points do not fit rule M7.** Its note gives a minor 10 years from the service, or 3 years after majority if that is later. A Client who was 16 at the Visit has to be kept to 28 at Healthfirst and to 24 at MetroPlusHealth. Ten years from the service ends at 26, which is too soon for Healthfirst. For a Client under 14 at the Visit it is too soon for Fidelis Care and MetroPlusHealth as well. And Healthfirst counts from the last visit, not from each one, so care that runs for a year is kept up to a year longer.

## What this settles, and what is still open

| Rule | Now |
|---|---|
| M12 | HIP's id is settled by its own guide. UnitedHealthcare's remittance id is settled by its own list |
| M3 | Settled for HIP and MetroPlusHealth |
| M4 | Settled for HIP and MetroPlusHealth, except one visit a day |
| M5 | Seven plans publish a window, and the file holds it since [#4882](https://github.com/markgoho/doula-cloud/issues/4882) |
| M6 | A processed claim is replaced with frequency 7 at HIP, UnitedHealthcare, Healthfirst and MVP, denied ones included |
| M7 | Long enough for an adult, except that Healthfirst counts from the last visit. Too short for a minor at Healthfirst, and for one under 14 at Fidelis Care and MetroPlusHealth |
| M8 | Settled for MetroPlusHealth |

These rules live in `api/internal/payerrates/rules.json` and `rates.json`. They went in with [Put what New York's Medicaid plans publish about deadlines, corrections and records into the claims rules (#4882)](https://github.com/markgoho/doula-cloud/issues/4882).

**No published answer was found for** Q-DOH-1, 2, 5 and 8, Q-EMED-4, 5, 7, 10, 12, 14 and 18, Q-STEDI-3 and Q-STEDI-5. The state's doula manual is still the edition of March 2026, eMedNY's page of messages to doulas says "No Communications at this time", and the July and August 2026 Medicaid Updates say nothing about doula billing. No later issue was found at the addresses tried.

## Sources

Read on December 26, 2026. "File" is the date inside the PDF.

- [HIP-DOULA]: Resources for Doula Service Providers, EmblemHealth, file September 5, 2025. Its slides carry the footer "Confidential Information- Do not distribute", though the plan posts them on its public site. This document links to it and copies only the billing facts.
- [HIP-TF]: Claims Submission - Timely Filing, EmblemHealth, reviewed September 4, 2024
- [HIP-CC]: Corrected Claim Submission policy, EmblemHealth, file November 21, 2025
- [HIP-MR]: Medical Records Guidelines, EmblemHealth provider manual, file December 21, 2026
- [METRO-DOULA]: letter to doula and OB/GYN providers, MetroPlusHealth, August 25, 2025
- [METRO-CLAIMS]: Claims page, MetroPlusHealth, no date
- [METRO-MANUAL]: Provider Manual, MetroPlusHealth, June 2026, page 140
- [UHC-ERA]: EDI ERA payer list for affiliates, UnitedHealthcare, file November 23, 2026
- [UHC-NY]: 2027 care provider manual for New York, UnitedHealthcare Community Plan, file December 22, 2026
- [FIDELIS]: 2027 Provider Manual, Medicaid, Fidelis Care, file December 23, 2026, pages 34, 43 and 75 to 80
- [HEALTHFIRST]: New York Provider Manual, Healthfirst, updated November 2, 2026, pages 52, 139 and 143
- [ANTHEM]: 2026 New York Medicaid provider manual, Anthem, file February 18, 2026, pages 12, 122 and 190
- [ANTHEM-TF]: Claims Timely Filing policy, Anthem New York Medicaid, file April 8, 2026
- [ANTHEM-CC]: Corrected Claims policy, Anthem New York Medicaid, file January 12, 2026
- [HIGHMARK]: 2026 Medicaid Managed Care provider manual, Highmark Blue Cross Blue Shield, file March 24, 2026, pages 12, 98 and 135
- [MVP]: Provider Policies effective January 1, 2027, MVP Health Care, file October 27, 2026, pages 71 to 74
- [CDPHP-9]: Provider Office Administrative Manual, section 9, CDPHP, revised July 2024
- [CDPHP-10]: the same manual, section 10, revised January 2025
- [ST-PAY]: Stedi's public payer list, live

[HIP-DOULA]: https://www.emblemhealth.com/content/dam/emblemhealth/pdfs/provider/toolkit/welcome-to-emblemhealth/doula-provider-resources-deck-emblemhealth.pdf
[HIP-TF]: https://www.emblemhealth.com/providers/claims-corner/submissions/claims-submission-timely-filing
[HIP-CC]: https://www.emblemhealth.com/content/dam/emblemhealth/pdfs/provider/reimbursement-policies/corrected-claim-submission-reimbursement-policy-emblemhealth.pdf
[HIP-MR]: https://www.emblemhealth.com/content/dam/emblemhealth/pdfs/provider-manual/medical-records-guidelines.pdf
[METRO-DOULA]: https://metroplus.org/press/re-doula-services/
[METRO-CLAIMS]: https://metroplus.org/providers/claims/
[METRO-MANUAL]: https://metroplus.org/wp-content/uploads/2026/07/H0423_PRV26_3833_C-06162026-PRV-26073_Jun26-Provider-Manual_R8_UA.pdf
[UHC-ERA]: https://www.uhcprovider.com/content/dam/provider/docs/public/resources/edi/EDI-ERA-Payer-List-for-Affiliates-Strategic-Alliances.pdf
[UHC-NY]: https://www.uhcprovider.com/content/dam/provider/docs/public/admin-guides/comm-plan/NY-UHCCP-Dual-LTC-CHIP-Care-Provider-Manual.pdf
[FIDELIS]: https://www.fideliscare.org/Portals/0/Providers/ProviderManuals/Provider-Manual-Medicaid-English.pdf
[HEALTHFIRST]: https://assets.healthfirst.org/pdf_9432a72611d0176a1f6a5503a1d88d94/
[ANTHEM]: https://providers.anthem.com/docs/gpp/NY_ABC_CAID_ProviderManual.pdf
[ANTHEM-TF]: https://providers.anthem.com/docs/gpp/NY_ABC_CAID_RP_ClaimsTimelyFiling.pdf
[ANTHEM-CC]: https://providers.anthem.com/docs/gpp/NY_ABC_CAID_RP_CorrectedClaims.pdf
[HIGHMARK]: https://providerpublic.mybcbswny.com/docs/gpp/NYNY_NYW_ProviderManual.pdf
[MVP]: https://www.mvphealthcare.com/-/media/project/mvp/healthcare/documents/provider-policies-and-payment-policies/2027/january/mvp-provider-policies-effective-january-1-2027.pdf
[CDPHP-9]: https://www.cdphp.com/-/media/files/providers/poam/section-9-claim-submission.pdf
[CDPHP-10]: https://www.cdphp.com/~/media/files/providers/poam/section-10-claim-payment-provider-appeals.pdf
[ST-PAY]: https://payers.us.stedi.com/2024-04-01/public/payers
