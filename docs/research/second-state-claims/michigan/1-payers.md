# Michigan 1: Payers and clearinghouse ids

For [Payers and clearinghouse ids (#4537)](https://github.com/markgoho/doula-cloud/issues/4537). Everything here was read on December 24, 2026. Quotes keep the source's words; line breaks are dropped and `[...]` marks words left out.

Michigan pays doulas in two ways: the state itself, for a Client with no plan, and nine Medicaid health plans. The nine are the ones on [Medicaid Health Plan Doula Contacts](https://www.michigan.gov/mdhhs/-/media/Project/Websites/mdhhs/Maternal-and-Infant-Health/Doula-Initiative-RG/Special-Projects-Contact-List-11-05-26.pdf), revised November 5, 2026, and every one of them is in Stedi's list. The state contract lists "Doula services" among the services every plan must cover ([FY26 Comprehensive Health Care Program contract](https://www.michigan.gov/mdhhs/-/media/Project/Websites/mdhhs/Assistance-Programs/Medicaid-BPHASA/Other-Prov-Specific-Page-Docs/FY26-CHCP-Clean-Contract-Final.pdf), file dated March 2, 2026), so all nine pay doulas.

**In the repository:** [`clearinghouse-payer-coverage.md`](../../clearinghouse-payer-coverage.md) had the duals plan's id for HAP CareSource. It has had the Medicaid one, `MIMCDCS1`, since December 24, 2026 ([PR 4622](https://github.com/markgoho/doula-cloud/pull/4622)). No Michigan plan is in `rates.json`.

## What Stedi supports

"Enroll" means Stedi's list says enrollment is required before the first one. This comes from [Stedi's public payer list](https://payers.us.stedi.com/2024-04-01/public/payers), live list, no date.

| Payer | Name in Stedi | Stedi id | Claims | Eligibility | Claim status | Remittances |
|---|---|---|---|---|---|---|
| Fee-for-service (the state) | Medicaid Michigan | `D00111` | enroll | enroll | enroll | enroll |
| Aetna Better Health of Michigan | Aetna Better Health Michigan | `128MI` | yes | yes | yes | enroll |
| Blue Cross Complete of Michigan | Blue Cross Complete of Michigan | `32002` | yes | yes | yes | enroll |
| HAP CareSource | CareSource of Michigan Medicaid | `MIMCDCS1` | yes | yes | yes | enroll |
| McLaren Health Plan | McLaren Medicaid/Healthy Michigan Plan | `3833C` | yes | yes | no | enroll |
| Meridian Health Plan of Michigan | Meridian (Michigan) | `MHPMI` | yes | yes | yes | enroll |
| Molina Healthcare of Michigan | Molina Healthcare Michigan | `MLNMI` (the manual's `38334` is listed as an alias) | yes | yes | yes | enroll |
| Priority Health Choice | Priority Health | `38217` | yes | yes | yes | enroll |
| UnitedHealthcare Community Plan | UnitedHealthcare Community Plan - Michigan, Utah | `95467` | yes | yes | yes | enroll |
| Upper Peninsula Health Plan | Upper Peninsula Health Plan | `38337` | yes | enroll | no | enroll |

Remittances need enrollment at every one. That is a step for each Practice, once for each payer.

## Deadlines and records

| Payer | Time to file | Records kept |
|---|---|---|
| Fee-for-service (the state) | 12 months, corrections included | 7 years |
| Aetna Better Health of Michigan | 365 days. Corrections: 180 days from the payment or denial. After other insurance: 365 days from its remittance. | 10 years from the end of the contract |
| Blue Cross Complete of Michigan | 365 days | 10 years |
| HAP CareSource | 365 days, corrections included, or 120 days from the other insurer's payment date | 10 years |
| McLaren Health Plan | 1 year, corrections included | 10 years |
| Meridian Health Plan of Michigan | 365 days. Corrections: 365 days from the visit or 120 days from the last decision. | 10 years (state contract) |
| Molina Healthcare of Michigan | 365 days, corrections included | 10 years |
| Priority Health Choice | 12 months, corrections included | 11 years on its website, 10 in its PDF manual |
| UnitedHealthcare Community Plan | Not published: set in each provider's agreement | 10 years |
| Upper Peninsula Health Plan | 365 days, corrections included | 10 years |

## The evidence, payer by payer

### Fee-for-service (the state)

The state's own name for its system is CHAMPS. Every Stedi transaction needs enrollment, and the Practice has to choose the clearinghouse in CHAMPS first.

- "within 12 months from the date of service (DOS)" ([Michigan Medicaid Provider Manual](https://www.mdch.state.mi.us/dch-medicaid/manuals/MedicaidProviderManual.pdf), October 1, 2026, General Information for Providers 11.3)
- "retained for a period of not less than seven years from the DOS" ([Michigan Medicaid Provider Manual](https://www.mdch.state.mi.us/dch-medicaid/manuals/MedicaidProviderManual.pdf), October 1, 2026, General Information for Providers 14.1)

### Aetna Better Health of Michigan

The manual lists doula services as covered and has no doula billing section.

- "Payer ID: 128MI" ([Aetna Better Health of Michigan Provider Manual](https://www.aetnabetterhealth.com/content/dam/aetna/medicaid/michigan/provider/pdf/abhmi_provider_manual_medicaid.pdf), file dated December 2, 2026, Claims)
- "New Claim Submissions – Providers have 365 days from the date service to submit a new claim." ([Aetna Better Health of Michigan Provider Manual](https://www.aetnabetterhealth.com/content/dam/aetna/medicaid/michigan/provider/pdf/abhmi_provider_manual_medicaid.pdf), file dated December 2, 2026, Claims)
- "Providers have 180 days from the date of payment or denial to resubmit a corrected version of a" ([Aetna Better Health of Michigan Provider Manual](https://www.aetnabetterhealth.com/content/dam/aetna/medicaid/michigan/provider/pdf/abhmi_provider_manual_medicaid.pdf), file dated December 2, 2026, Claims)

### Blue Cross Complete of Michigan

**Conflict inside one manual:** 32002 for remittances, 00710 inside the claim. Question 10. Remittances come through ECHO Health. A Doula registers with the plan at 1-888-312-5713.

- "Professional claims must report payer ID 00710 in loop 2010BB NM109" ([Blue Cross Complete of Michigan Provider Manual](https://www.mibluecrosscomplete.com/amslibs/content/dam/microsites/blue-cross-complete/provider/bcc-provider-manual.pdf), file dated November 17, 2026, Electronic claims)
- "All Blue Cross Complete claims must report a claim filing indicator/source of payment code ‘HM’ in loop 2000B SBR09" ([Blue Cross Complete of Michigan Provider Manual](https://www.mibluecrosscomplete.com/amslibs/content/dam/microsites/blue-cross-complete/provider/bcc-provider-manual.pdf), file dated November 17, 2026, Electronic claims)
- "the Blue Cross Complete payer ID: 32002" ([Blue Cross Complete of Michigan Provider Manual](https://www.mibluecrosscomplete.com/amslibs/content/dam/microsites/blue-cross-complete/provider/bcc-provider-manual.pdf), file dated November 17, 2026, Electronic remittances)
- "12 total visits from a doula during the pregnancy and postpartum periods, and one visit for birth" ([Blue Cross Complete of Michigan Provider Manual](https://www.mibluecrosscomplete.com/amslibs/content/dam/microsites/blue-cross-complete/provider/bcc-provider-manual.pdf), file dated November 17, 2026, Doula services)

### HAP CareSource

`MIMCDCS1` is the Medicaid plan. `MIMCRCS1` is the plan for people with Medicare and Medicaid. The 2024 manual still shows six visits and the old rates; it is older than the state's 12.

- "Use Availity clearinghouse CS Payer ID: MIMCDCS1 (Medicaid) or MIMCRCS1 (MI Health Link)" ([HAP CareSource Provider Manual](https://www.caresource.com/documents/mi-multi-p-2462851-mmp-and-medicaid-hap-caresource-provider-manual.pdf), effective October 1, 2024, Section 5)
- "Health partners have 365 days from the date of service to submit a corrected claim." ([HAP CareSource Medicaid FAQs for providers (web page)](https://www.caresource.com/mi/providers/education/faqs/medicaid/), no date printed)
- "All medical records must be retained for at least 10 years." ([HAP CareSource Provider Manual](https://www.caresource.com/documents/mi-multi-p-2462851-mmp-and-medicaid-hap-caresource-provider-manual.pdf), effective October 1, 2024)

### McLaren Health Plan

**Conflict:** six visits here, 12 in the state's manual. Question 6.

- "McLaren Medicaid/Healthy Michigan Plan – 3833C" ([McLaren Health Plan Provider Manual](https://www.mclaren.org/Uploads/Public/Documents/HealthPlan/documents/MHP%20Documents/provider-manual.pdf), file dated December 17, 2026, Claims)
- "Claims must be submitted and received by MHP no later than one (1) year or 365 days from the" ([McLaren Health Plan Provider Manual](https://www.mclaren.org/Uploads/Public/Documents/HealthPlan/documents/MHP%20Documents/provider-manual.pdf), file dated December 17, 2026, Claims)
- "Doula services may include a maximum of six total visits during" ([McLaren Health Plan Provider Manual](https://www.mclaren.org/Uploads/Public/Documents/HealthPlan/documents/MHP%20Documents/provider-manual.pdf), file dated December 17, 2026, Doula services)
- "All medical records must be retained for at least 10 years" ([McLaren Health Plan Provider Manual](https://www.mclaren.org/Uploads/Public/Documents/HealthPlan/documents/MHP%20Documents/provider-manual.pdf), file dated December 17, 2026, Medical records)

### Meridian Health Plan of Michigan

Wants the rendering provider's taxonomy on every claim, matching what it has on file. Its 2024 claims manual is the newest we could date.

- "Payer ID: MHPMI" ([Meridian Claims Provider Manual (Michigan)](https://mimeridian.com/content/dam/centene/meridian/mi/pdf/Claims-Provider-Manual-MI-2024.pdf), October 1, 2024, Payer IDs)
- "A claim can be resubmitted within 365 days from DOS or 120 days from last date of adjudication/remit" ([Meridian Claims Provider Manual (Michigan)](https://mimeridian.com/content/dam/centene/meridian/mi/pdf/Claims-Provider-Manual-MI-2024.pdf), October 1, 2024, Timely filing)

### Molina Healthcare of Michigan

No doula section in the manual.

- "As a reminder, Molina's Payer ID is 38334." ([Molina Healthcare of Michigan Medicaid Provider Manual](https://www.molinahealthcare.com/-/media/Project/PWS/Healthcare/PDF/PDF/Providers/MI/2026-MI-Medicaid-manual-October-2026-FINAL-R.pdf), October 2026, Claims)
- "Corrected Claims must be sent within 365 calendar days from the date of service." ([Molina Healthcare of Michigan Medicaid Provider Manual](https://www.molinahealthcare.com/-/media/Project/PWS/Healthcare/PDF/PDF/Providers/MI/2026-MI-Medicaid-manual-October-2026-FINAL-R.pdf), October 2026, Corrected claims)

### Priority Health Choice

**Conflict on records:** the PDF file is dated later (December 17, 2026) than the page (April 28, 2026). Keeping 11 years satisfies both.

- "You must complete billing, including resolving all claim discrepancies, within 12 months of the date of service." ([Priority Health, Claim deadlines and timely filing (web page)](https://www.priorityhealth.com/provider/manual/billing/claim-deadlines), updated June 20, 2025)
- "Medical records must be retained for a minimum of 11 years in accordance with state and federal law." ([Priority Health, Practitioner office documentation (web page)](https://www.priorityhealth.com/provider/manual/standards/records/practitioner-office), updated April 28, 2026)
- "Medical records must be retained for a minimum of 10 years" ([Priority Health Medicaid Provider Manual (PDF)](https://www.priorityhealth.com/provider/manual), file dated December 17, 2026)

### UnitedHealthcare Community Plan

**Conflict:** the plan prints 87726, which Stedi lists as a different payer, plain "UnitedHealthcare". Question 9. The manual has a full doula section, and says births may be in "birthing centers", which the state does not pay for.

- "Our payer ID is 87726" ([UnitedHealthcare Community Plan of Michigan Care Provider Manual](https://www.uhcprovider.com/content/dam/provider/docs/public/admin-guides/comm-plan/MI-UHCCP-Care-Provider-Manual.pdf), file dated December 8, 2026, Claims)
- "timely filing limit, refer to your Provider Agreement" ([UnitedHealthcare Community Plan of Michigan Care Provider Manual](https://www.uhcprovider.com/content/dam/provider/docs/public/admin-guides/comm-plan/MI-UHCCP-Care-Provider-Manual.pdf), file dated December 8, 2026, Claims)
- "Procedure code: S9445, bill 1 unit per date of service" ([UnitedHealthcare Community Plan of Michigan Care Provider Manual](https://www.uhcprovider.com/content/dam/provider/docs/public/admin-guides/comm-plan/MI-UHCCP-Care-Provider-Manual.pdf), file dated December 8, 2026, Chapter 4, Doula care)

### Upper Peninsula Health Plan

No doula section in the manual.

- "National Electronic Insurance Code (NEIC) # 38337" ([Upper Peninsula Health Plan Provider Manual](https://www.uphp.com/wp-content/uploads/providers/UPHPProviderManual.pdf), file dated January 7, 2026, Claims)
- "Claims, including corrected claims, must be sent to UPHP within 365 days from the date of service" ([Upper Peninsula Health Plan Provider Manual](https://www.uphp.com/wp-content/uploads/providers/UPHPProviderManual.pdf), file dated January 7, 2026, Claims)

## Unknown

- **How Stedi's enrollment for the state's own claims works, step by step.** Stedi's list says only that it is needed and has several steps. We searched Stedi's public documentation and found no Michigan page. Question 11.
- **Which counties each plan serves today.** The state's list by county is dated January 10, 2025: [Medicaid Health Plan Service Area Listing](https://www.michigan.gov/mdhhs/-/media/Project/Websites/mdhhs/Folder2/Folder14/Folder1/Folder114/MHP_Service_Area_Listing.pdf), January 10, 2025. The contact list above is newer and names the same nine plans.

## Also checked

The state publishes a person to write to for doula questions at each plan. Those are named people's addresses, so this document links the list instead of copying it: [Medicaid Health Plan Doula Contacts](https://www.michigan.gov/mdhhs/-/media/Project/Websites/mdhhs/Maternal-and-Infant-Health/Doula-Initiative-RG/Special-Projects-Contact-List-11-05-26.pdf), revised November 5, 2026.
