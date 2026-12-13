# DoulaCloud's HIPAA role on the Stedi claims route, and the BAA chain it needs

**Checked 2026-12-13**, for [#3379](https://github.com/markgoho/doula-cloud/issues/3379), a ticket of [#335](https://github.com/markgoho/doula-cloud/issues/335). It answers the question [`claims-clearinghouses.md`](claims-clearinghouses.md) left for "HHS or a HIPAA attorney" (its Open question 6), on the route [#809](https://github.com/markgoho/doula-cloud/issues/809) chose: **Stedi, on one platform account DoulaCloud holds, with DoulaCloud owning the interface.** Under the founder's rule it is decided here from primary sources, not referred to an attorney.

Every source was read on 2026-12-13. Regulation text is the eCFR, Title 45 "up to date as of 2026-12-10", read through the eCFR versioner API. Two conventions, the same as the other claims research: **Confirmed** means a primary source says it and is cited. **Inference** means it was reasoned from cited sources and no source says it outright. hhs.gov refused automated reading (HTTP 403) on 2026-12-13, so OCR's FAQ pages are **not read**, and nothing below rests on them. HHS's own words come from the Federal Register preambles and a CMS guidance letter, which were read.

## The short version

- **DoulaCloud is a business associate of each Practice that is a covered entity. On this route it is not a health care clearinghouse. Stedi is the clearinghouse, and Stedi is DoulaCloud's subcontractor.** This holds for every transaction DoulaCloud touches: the eligibility check (270/271), the claim (837P), the two acknowledgments (999, 277CA) and the remittance (835). (Inference, from the regulation text and HHS's preamble, below.)
- **The line that keeps it so is a build rule.** DoulaCloud sends Stedi JSON and reads Stedi's JSON. Stedi turns JSON into X12 and X12 back into JSON. If DoulaCloud ever builds X12 itself (Stedi's raw-X12 endpoint) or parses the X12 Stedi returns, it does the translation itself and becomes a clearinghouse in its own right, as CMS's 2022 guidance letter describes.
- **The losing reading** is that DoulaCloud is a clearinghouse anyway, because the definition also covers anyone who "facilitates the processing" of nonstandard data "into standard data elements". It loses because HHS, answering that exact point when it wrote the definition, said an entity that does not do "format translation and data conversion" is not a clearinghouse, and gave a billing service that keys claims and reconciles payments while using a clearinghouse for translation as the example. That is what DoulaCloud does. If the losing reading were right anyway, little changes: a clearinghouse acting as a business associate has a business associate's privacy duties (§164.500(b)(1)), and the BAA chain is the same.
- **The BAA chain has three agreements, and Elephantine LLC signs all three on DoulaCloud's side:**
  1. **Practice to DoulaCloud.** The Owner accepts it inside the Terms (ADR-0053; #335, 2026-12-06). It must be in force **before the Practice's first eligibility check**, not only before its first claim, because a 270 is itself a covered transaction.
  2. **DoulaCloud to Stedi.** Stedi's BAA, version 2.1, accepted online when the Stedi account is upgraded to production, before any real person's data is sent.
  3. **DoulaCloud to Google Cloud.** Already in force: accepted 2026-10-05 in Elephantine LLC's name (#546).

  No BAA is needed between the Practice and a payer, between DoulaCloud and a payer, or between DoulaCloud and Stedi's own subcontractors.
- **A Practice that takes only cash and never sends a transaction is not a covered entity.** DoulaCloud is not its business associate, and HIPAA does not reach its records. It becomes a covered entity the moment DoulaCloud sends its first eligibility check or claim, and from then on **everything DoulaCloud holds for that Practice is protected health information**, not only the claim fields. A Practice that already bills electronically somewhere else is a covered entity today.
- **Google Cloud's BAA is unchanged.** It already names DoulaCloud's entity, and Google is DoulaCloud's subcontractor. **Stripe's no-PHI rule is unchanged and gets stricter in practice:** claim and remittance data never reaches Stripe, and Medicaid money goes from the payer to the Practice's bank, never through DoulaCloud or Stripe. **Left open:** whether a covered Practice's ordinary Stripe invoices to its Clients carry PHI (below).
- **Nothing here changes the #809 route.** It adds three build constraints: JSON-only with Stedi, a BAA gate before the first 270, and every claims service on Google's covered list. It also answers half of [#3372](https://github.com/markgoho/doula-cloud/issues/3372)'s question 5: the law needs no BAA naming each Practice (below).

## The words, from the regulation

All from 45 CFR 160.103 unless marked (eCFR, up to date as of 2026-12-10).

- **Covered entity:** "(1) A health plan. (2) A health care clearinghouse. (3) A health care provider who transmits any health information in electronic form in connection with a transaction covered by this subchapter."
- **Health care provider:** "... any other person or organization who furnishes, bills, or is paid for health care in the normal course of business." **Health care** includes "counseling, service, assessment, or procedure with respect to the physical or mental condition, or functional status, of an individual". **Inference:** a doula paid by Medicaid for perinatal visits is a health care provider. Whether a provider is _covered_ turns only on the electronic transaction.
- **Health care clearinghouse:** "a public or private entity, including a billing service, repricing company, community health management information system or community health information system, and 'value-added' networks and switches, that does either of the following functions: (1) Processes or facilitates the processing of health information received from another entity in a nonstandard format or containing nonstandard data content into standard data elements or a standard transaction. (2) Receives a standard transaction from another entity and processes or facilitates the processing of health information into nonstandard format or nonstandard data content for the receiving entity."
- **Business associate:** a person who, "on behalf of such covered entity ... creates, receives, maintains, or transmits protected health information for a function or activity regulated by this subchapter, including claims processing or administration, ... billing, benefit management, practice management, and repricing" (paragraph (1)(i)). "A covered entity may be a business associate of another covered entity" (2). It includes "A subcontractor that creates, receives, maintains, or transmits protected health information on behalf of the business associate" (3)(iii).
- **Subcontractor:** "a person to whom a business associate delegates a function, activity, or service, other than in the capacity of a member of the workforce of such business associate."
- **Transaction:** "the transmission of information between two parties to carry out financial or administrative activities related to health care", including "(1) Health care claims ... (2) Health care payment and remittance advice ... (4) Health care claim status ... (6) Eligibility for a health plan".
- **Standard transaction** (45 CFR 162.103): "a transaction that complies with an applicable standard and associated operating rules adopted under this part." **Data content** is "all the data elements and code sets inherent to a transaction, and not related to the format"; **format** is the data elements "that provide or control the enveloping or hierarchical structure".
- **Using someone else to transact** (45 CFR 162.923(c)): "A covered entity may use a business associate, including a health care clearinghouse, to conduct a transaction covered by this part", and must require it to "(1) Comply with all applicable requirements of this part. (2) Require any agent or subcontractor to comply".
- **What a clearinghouse does as a business associate** (45 CFR 162.930): it may "(b) Receive a nonstandard transaction ... from the covered entity and translate it into a standard transaction for transmission on behalf of the covered entity", and "(a) Receive a standard transaction on behalf of the covered entity and translate it into a nonstandard transaction ... for transmission to the covered entity."
- **A clearinghouse acting as a business associate** (45 CFR 164.500(b)(1)) complies only with §§164.500, 164.501, 164.502, 164.504, 164.512, 164.532 and 164.534 of the Privacy Rule, and "is prohibited from using or disclosing protected health information other than as permitted in the business associate contract". Only a clearinghouse acting "other than as a business associate" carries the whole Privacy Rule (164.500(b)(2)).

### What HHS said the clearinghouse definition means

- **Confirmed, 65 FR 50319 (Transactions Rule preamble, 2000-08-17).** Commenters asked about the definition's "reference to other entities, such as billing services". HHS answered: "If an entity does not perform the functions of format translation and data conversion, it is not considered a health care clearinghouse under our definition. Billing services, for example, are often extensions of a health care provider's office, primarily performing data entry of health care claims and reconciling the payments received from a health plan. Health care providers may use health care clearinghouses for format translation and other services a health care clearinghouse provides."
- **Confirmed, 65 FR 50353 (same rule):** "billing associates are considered to be the same as health care clearinghouses for purposes of administrative simplification if they meet the definition of a health care clearinghouse".
- **Confirmed, 65 FR 82643 (Privacy Rule preamble, 2000-12-28):** "Software vendors are business associates if they perform functions or activities on behalf of, or provide specified services to, a covered entity. The mere provision of software to a covered entity would not appear to give rise to a business associate relationship, although if the vendor needs access to the protected health information of the covered entity ..." it is one.
- **Confirmed, CMS guidance letter GL-2022-03 (2022-03-22), National Standards Group:** "a health care provider may have an arrangement with a vendor to process health information for a health care claim from the provider into the standard format to transmit to a health plan. ... In this situation, the provider is the party to the health care claims transaction and the vendor is acting as the provider's business associate. Although the vendor meets the definition of a health care clearinghouse, and therefore is a covered entity in its own right, the provider could be held responsible for the vendor's noncompliant actions or inactions while acting on the provider's behalf." The letter's vendor does the conversion into "the standard format" itself.
- **Confirmed, CMS Covered Entity Charts, endnote 2:** "If a healthcare provider uses another entity (such as a clearinghouse) to conduct covered transactions in electronic form on its behalf, the health care provider is considered to be conducting the transaction in electronic form." The clearinghouse chart asks whether the business processes "from nonstandard format or content into standard format or content", and then whether it does so "for another legal entity".

### What Stedi does, from its own docs

- **837P:** "You can submit 837P professional claims programmatically through Stedi using JSON or X12 EDI." The JSON endpoint (`claims.us.stedi.com/2025-03-07/professional-claim-submissions`) "mirrors the CMS-1500 paper form layout", and "The JSON endpoints translate your request to X12 837 EDI format before sending to the payer." A separate raw-X12 endpoint exists for anyone who needs "complete control over every X12 segment and element" (https://www.stedi.com/docs/healthcare/submit-professional-claims). The legacy JSON endpoint says the same: "Stedi translates your request to the X12 837 EDI format and sends it to the payer" (https://www.stedi.com/docs/healthcare/api-reference/post-healthcare-claims).
- **277CA and 835:** "Stedi automatically receives and processes 277CA claim acknowledgments and 835 Electronic Remittance Advice", and "you can retrieve the 277CA and 835 ERA responses from Stedi in either JSON format or X12 EDI format" (https://www.stedi.com/docs/healthcare/receive-claim-responses). The legacy claim response also carries an initial 277CA "in X12 EDI format" in an `x12` property.
- **270/271:** "Stedi translates your request to the X12 270 EDI format and sends it to the payer", and the 271 comes back "in both JSON and raw X12 EDI format" (https://www.stedi.com/docs/healthcare/api-reference/post-healthcare-eligibility).
- **999:** not found in the Stedi pages read.
- **Its own description:** "Stedi is building the world's only API-first clearinghouse" (https://trust.stedi.com/). It lists HITRUST r2, SOC 2 Type II and CAQH CORE.

## DoulaCloud's role, per transaction

In every row, the Practice is the covered entity that is party to the transaction (GL-2022-03, chart endnote 2), and the payer is a health plan.

| Transaction                                  | Adopted standard?                                                                                                      | What DoulaCloud does                                                                       | What Stedi does                                                                     | DoulaCloud's role                                                                                                                                                                                                                                                                       |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **270 out / 271 back** (eligibility)         | Yes: 005010X279, 45 CFR 162.1202                                                                                       | Sends the Client's identifiers as JSON; shows the JSON answer                               | Builds the X12 270; returns the 271 as JSON (both limbs of the clearinghouse definition) | **Business associate.** The first 270 is also what makes the Practice a covered entity.                                                                                                                                                                                                  |
| **837P out** (claim)                         | Yes: 005010X222, 45 CFR 162.1102                                                                                       | Builds the claim's content from logged care (codes, units, NPIs) and sends it as CMS-1500-shaped JSON | Translates JSON to X12 837P and sends it to the payer (limb (1))                    | **Business associate.** This is HHS's billing service, "performing data entry of health care claims" (65 FR 50319); Stedi does the "format translation".                                                                                                                               |
| **999 in** (functional acknowledgment)       | **No.** 45 CFR 162.920 incorporates no X12 999 guide (005010X231)                                                      | Not found in the Stedi pages read; if Stedi surfaces it, DoulaCloud shows the result        | Receives it                                                                          | **Business associate.** A 999 is not a standard transaction, so limb (2) cannot attach to it.                                                                                                                                                                                          |
| **277CA in** (claim acknowledgment)          | **No.** 45 CFR 162.1402 adopts only the 276/277 claim status pair, 005010X212; the 277CA is a different guide, 005010X214, not incorporated in 162.920 | Reads Stedi's JSON report; shows what was rejected and why                                 | Receives the X12; offers it as JSON                                                  | **Business associate.** Not a standard transaction, so limb (2) cannot attach.                                                                                                                                                                                                       |
| **835 in** (remittance)                      | Yes: 005010X221, 45 CFR 162.1602                                                                                       | Reads Stedi's JSON report; reconciles payments against claims and invoices                 | Receives the X12 835; translates it to JSON (limb (2))                              | **Business associate.** "Reconciling the payments received from a health plan" is the other half of HHS's billing-service example.                                                                                                                                                     |

**The losing reading, and why it loses.** The reading is that DoulaCloud is a clearinghouse in its own right, even with Stedi doing the X12. Limb (1) reaches anyone who "facilitates the processing" of "nonstandard data content into standard data elements", and data content is defined apart from format (162.103). DoulaCloud does turn "a 45-minute prenatal visit" into HCPCS T1032, ICD-10 Z32.2 and a unit count. It loses on three counts:

1. **HHS answered this question when it wrote the definition.** Billing services were named in the definition, commenters asked whether that made them clearinghouses, and HHS said no unless they "perform the functions of format translation and data conversion". A billing service that keys claims and reconciles payments, and uses a clearinghouse for translation, was HHS's example of what is _not_ one (65 FR 50319). Choosing the code for a service the doula logged is the "data entry of health care claims" in that example (inference).
2. **The regulation gives translation to the clearinghouse.** §162.930 describes the clearinghouse's job as receiving the covered entity's nonstandard data and translating "it into a standard transaction", or the reverse. On this route Stedi does both, in Stedi's own words.
3. **The CMS letter that calls a vendor a clearinghouse is about a vendor that formats the claim itself**, "into the standard format to transmit to a health plan" (GL-2022-03). DoulaCloud does not, as long as it uses the JSON endpoints.

**What would make the losing reading right: a build choice, not a legal one.** If DoulaCloud calls Stedi's raw-X12 endpoint, writes its own 837P, or parses the `x12` property or the X12 files Stedi offers, it does the "format translation" itself and is squarely the vendor in GL-2022-03 (inference). Even then the consequence is narrow:

- A clearinghouse acting as a business associate has a business associate's privacy duties (164.500(b)(1)).
- The Security Rule applies the same way to both: "A covered entity or business associate must comply" (45 CFR 164.302).
- What it adds is direct liability for the transaction standards (Part 162), which otherwise reach a business associate only through its covered entity's contract (GL-2022-03, footnote 1), and the covered-entity label itself.
- The BAA chain below is identical under both readings.

**Recommendation (inference):** keep DoulaCloud on JSON both ways. It is the reading HHS's text supports best, Stedi's newer JSON endpoint is the one Stedi recommends for new integrations, and it keeps X12 out of DoulaCloud's code.

## The BAA chain

```
                       Payer (a health plan: a covered entity)
                                     ▲  X12 837P, 270 ──▶
                                     │  ◀── 271, 999, 277CA, 835
                                     │  trading partner relationship, not a BAA
                                     ▼
                       Stedi: health care clearinghouse
                       (a subcontractor of DoulaCloud)
                                     ▲
       (B) Stedi BAA v2.1            │  JSON only, both ways
           Elephantine LLC accepts   │
           online at the production  │
           upgrade, before any real  │
           data                      │
                                     ▼
 Practice  ◀── (A) DoulaCloud BAA ──▶  DoulaCloud (Elephantine LLC)
 (a covered entity from its            business associate of each Practice
 first 270 or 837P)                                 │
   Owner accepts it in the Terms                    │  (C) Google Cloud BAA
   (ADR-0053), before the Practice's                │  accepted 2026-10-05 by
   first eligibility check                          │  Elephantine LLC (#546)
                                                    ▼
                                         Google Cloud: subcontractor
                                         (Cloud Run, Cloud SQL,
                                         Cloud Storage, Identity Platform)

 Stedi's own subcontractors: Stedi's BAA binds them; DoulaCloud signs nothing with them.
 Practice and payer: no BAA. A disclosure for payment is the Practice's own (164.506(c)(1)).
```

| Agreement                       | Covered-entity side, or upstream               | Business-associate side                     | When                                                                                     | Status on 2026-12-13                  |
| ------------------------------- | ---------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------- |
| **(A) Practice to DoulaCloud**  | The Practice, through its Owner                | Elephantine LLC (DoulaCloud)                | In force before that Practice's first real 270 or 837P                                   | Not written. Owed with claims billing (#335, 2026-12-06) |
| **(B) DoulaCloud to Stedi**     | Elephantine LLC, as Stedi's "Customer"          | Stedi                                       | At the upgrade from sandbox to production, before any real person's data reaches Stedi   | Not accepted; no Stedi account        |
| **(C) DoulaCloud to Google**    | Elephantine LLC                                | Google                                      | Before any PHI is stored                                                                 | **In force since 2026-10-05** (#546)  |

### Why each agreement is needed

- **(A).** "A covered entity may disclose protected health information to a business associate ... if the covered entity obtains satisfactory assurance", documented "through a written contract or other written agreement" meeting 164.504(e) (164.502(e)(1)(i), (e)(2)). The Security Rule says the same for electronic PHI (164.308(b)(1), (b)(3); 164.314(a)). The obligation is the Practice's. DoulaCloud supplies the agreement because it is the same for every Practice and is part of the Terms (#335, 2026-12-06).
- **(B).** "A business associate may disclose protected health information to a business associate that is a subcontractor ... if the business associate obtains satisfactory assurances, in accordance with § 164.504(e)(1)(i)" (164.502(e)(1)(ii); 164.308(b)(2)). The contract terms are the same as a covered entity's: "The requirements of § 164.504(e)(2) through (e)(4) apply ... in the same manner" (164.504(e)(5); 164.314(a)(2)(iii)).
- **(C).** The same rule, with Google as the subcontractor.

### No BAA per Practice with Stedi (answers half of #3372's question 5)

- **The Practice signs nothing with Stedi.** "A covered entity is not required to obtain such satisfactory assurances from a business associate that is a subcontractor" (164.502(e)(1)(i), last sentence; 164.308(b)(1) likewise).
- **One Stedi BAA covers every Practice.** Stedi's BAA "applies to the extent Customer is acting as a Covered Entity or Business Associate" and "where Stedi, as a result, is deemed under HIPAA to be acting as Customer's Business Associate or Subcontractor" (Stedi BAA v2.1, https://legal.stedi.com/legal/baa). Inference: one agreement, with DoulaCloud as Customer, covers Stedi's subcontractor role for all Practices, and the law asks for nothing that names each Practice.
- **Still open on #3372:** whether Stedi's _commercial_ terms want a reseller or platform agreement for one account submitting for many unrelated Tax IDs. That is a contract question for Stedi, not a HIPAA one.

### What (A), the Practice's BAA, must contain

From 45 CFR 164.504(e)(2) unless marked. DoulaCloud writes it once, and it goes into the Terms as a material change (ADR-0053).

- **Permitted uses and disclosures:** claims, eligibility, remittance and the rest of the product, on the Practice's behalf. Use for DoulaCloud's "proper management and administration" and "legal responsibilities" may be allowed (e)(2)(i)(A), (e)(4). It may not permit anything the Practice itself could not do.
- DoulaCloud will **not use or disclose** PHI beyond the contract or the law ((e)(2)(ii)(A)).
- DoulaCloud will **use appropriate safeguards and comply with the Security Rule** (subpart C) for electronic PHI ((e)(2)(ii)(B); 164.314(a)(2)(i)(A)).
- DoulaCloud will **report** any use or disclosure outside the contract, any security incident, and any breach of unsecured PHI ((e)(2)(ii)(C); 164.314(a)(2)(i)(C)). For a breach: "without unreasonable delay and in no case later than 60 calendar days after discovery" (164.410(b)). **Flow-down constraint (inference):** Stedi promises DoulaCloud a report "no later than 5 business days" after it determines a breach (Stedi BAA v2.1), so DoulaCloud's promise to a Practice must leave room for Stedi's 5 days plus DoulaCloud's own handling, and stay inside 60 days.
- DoulaCloud will **flow the same restrictions to its subcontractors** ((e)(2)(ii)(D); 164.314(a)(2)(i)(B)). Name them: Google Cloud and Stedi.
- DoulaCloud will **make PHI available for access, amendment and an accounting of disclosures** under 164.524, 164.526 and 164.528 ((e)(2)(ii)(E)–(G)). **Draft against the 2026 amendment (confirmed):** the final rule at 91 FR 74848 (2026-11-19; effective 2027-01-19, compliance 2027-07-19) cuts the covered entity's access deadline to "no later than 15 calendar days" and lets the BAA name the individual or their designee as a direct recipient (amended 164.502(a)(4)(ii)). A BAA signed after 2026-11-19 gets none of the transition grace in amended 164.532(e), so it should be written to the amended rule from the start.
- DoulaCloud will **carry out any Privacy Rule duty it takes on** the way the Practice would have to ((e)(2)(ii)(H)).
- DoulaCloud will **open its books to the Secretary** ((e)(2)(ii)(I)).
- **At termination, return or destroy** the PHI, or, if that is infeasible, extend the protections and limit further use ((e)(2)(ii)(J)). **Inference:** this is ADR-0048's exit archive (return) followed by ADR-0031's erasure cascade (destroy). Where #1094 holds claim-carried fields for the retention period, return or destruction is infeasible for those fields, and the contract's protections continue for them.
- **The Practice may terminate** if DoulaCloud violates a material term ((e)(2)(iii)).
- **Part 162 clause:** DoulaCloud will comply with the transaction standards and require its subcontractors to (162.923(c)). The Practice is answerable for DoulaCloud's and Stedi's transaction errors (GL-2022-03), so this clause is the Practice's own obligation, not an extra.
- **Scope clause (inference, borrowing Stedi's pattern):** the BAA applies "to the extent the Practice is a covered entity". It can then sit in the Terms for every Practice without claiming that a cash-only Practice is one.

### What (B), Stedi's BAA, contains, checked against 164.504(e)(5)

Stedi BAA version 2.1, "effective November 19, 2026" (https://legal.stedi.com/legal/baa, read 2026-12-13):

- **Uses:** "for or on behalf of Customer as permitted under the Agreement or this BAA", and "as necessary for the proper management and administration of Stedi" (matches (e)(2)(i)(A), (e)(4)).
- **Subcontractors:** Stedi will ensure its subcontractors agree to restrictions "at least as stringent as those found in this BAA" (matches (e)(2)(ii)(D)).
- **Reporting:** security incidents "without unreasonable delay, no later than 5 business days"; breaches "no later than 5 business days after a determination of a Breach is made" (within 164.410).
- **Termination:** Customer may terminate on a material violation not cured "within 30 days" (a cure period, which (e)(2)(iii) permits).
- **Return or destruction:** "Stedi will return or destroy all PHI received from, or created or received on behalf of Customer" (matches (e)(2)(ii)(J)).
- **What it asks of DoulaCloud:** "Customer warrants that Customer has obtained any necessary authorizations, consents, and other permissions" before sending PHI, and that PHI goes "only through the Services or other communication methods Stedi has expressly approved". **Inference:** the Practice's BAA (A) has to permit subcontracting to Stedi, or DoulaCloud cannot give that warranty.
- **Acceptance:** "This BAA takes effect on the earlier of the date Customer accepts it online" or the last signature. Stedi's account docs place it at the paid upgrade: "When you upgrade to a paid plan, you'll set up Multi-Factor Authentication (MFA) and agree to a Business Associate Agreement (BAA)." New accounts "start as free sandbox accounts, which are limited to test mode" (https://www.stedi.com/docs/healthcare/account-settings). **Inference:** the sandbox gets synthetic data only, since no BAA is in force there.
- **Not in it:** data aggregation and de-identification rights. Nothing in 164.504(e) requires either.

Stedi's terms are fixed, like Google's. DoulaCloud's promises to Practices must fit inside them, not the other way round.

## A Practice that is not a covered entity

- **Confirmed:** a provider is covered only if it "transmits any health information in electronic form in connection with a transaction" (160.103). The CMS chart stops a provider that does not transmit covered transactions electronically at "NOT a covered health care provider".
- **Confirmed:** a business associate is defined "with respect to a covered entity" (160.103, paragraph (1)). **Inference:** for a cash-only Practice that never sends a transaction, DoulaCloud is not a business associate, and HIPAA's rules do not apply to that Practice's records in DoulaCloud.
- **The trigger is the first eligibility check, not the first claim.** Eligibility is a covered transaction (160.103, item (6); 162.1201), and a provider using another entity "is considered to be conducting the transaction" (CMS chart, endnote 2). So the Terms of 2026-10-03, as #335's 2026-12-06 comment records them ("a Practice tells DoulaCloud before its first electronic claim"), should read **"before its first electronic eligibility check or claim"** (inference). Once claims ship, DoulaCloud no longer needs to be told, because it is the one sending.
- **Everything becomes PHI at once (inference).** Once the Practice is a covered entity, PHI is all of its "individually identifiable health information" (160.103), including Visits, Messages, birth plans and invoices entered long before the first claim. The BAA covers all of it, not only claim fields. The content rules that already assume this become load-bearing for that Practice: ADR-0002's and ADR-0009's no-content push and email, and ADR-0012's condition that no Notification names a Practice, which is what keeps Mailgun outside the BAA chain.
- **A Practice may already be one.** A doula who bills Medicaid today through ePACES, Office Ally or a plan portal already sends electronic transactions, so DoulaCloud is already that Practice's business associate. The 2026-10-03 Terms' "tell us" line exists for this case.
- **Recommendation (inference):** one standard for every Practice. The BAA sits in the Terms for all, scoped "to the extent the Practice is a covered entity". The server refuses a Practice's first eligibility check or claim until its Owner has accepted the Terms version that carries the BAA (a block, not a warning). DoulaCloud does not branch its security on whether a given Practice is covered.

## What the role means for the Google Cloud BAA and for Stripe

### Google Cloud (#336, #546)

- **No new agreement.** The operative acceptance is 2026-10-05, on project `elephantine-baa`, for Elephantine LLC's Business billing account (#546's resolution). The 2026-08-30 acceptance in #335's Notes was Mark Goho's personal one and is superseded. #335's Notes should cite 2026-10-05.
- **Google is DoulaCloud's subcontractor (164.502(e)(1)(ii)).** Its BAA is accepted by "the customer agreeing to the terms below ('Customer')" ([`identity-platform-tier-and-baa.md`](identity-platform-tier-and-baa.md)), which is Elephantine LLC. **Correction to #30:** #30 called DoulaCloud a "subcontractor business associate". DoulaCloud is a business associate directly of each Practice. Google and Stedi are the subcontractors.
- **Unchanged rule:** the BAA covers only listed services (#335 Notes). Every Google service the claims pipeline uses (for example the outbox's Cloud Tasks, ADR-0013) must be checked against the covered-products list before it carries claim data. That is a build-time check, not done here.

### Stripe (ADR-0002, ADR-0007, ADR-0009)

- **Unchanged rule, and now load-bearing:** no PHI to a vendor without a BAA. Stripe's Services Agreement §4.5: "User must not provide Protected Health Information to Stripe as part of Third Party Data", with PHI defined by reference to 45 CFR 160.103 ([`stripe-invoice-line-item-phi-risk.md`](stripe-invoice-line-item-phi-risk.md)).
- **No claim data in Stripe.** Payer, Medicaid ID, HCPCS and ICD-10 codes, claim number, 277CA and 835 content: none of it goes into any Stripe field.
- **Medicaid money never touches Stripe.** It moves from the payer to the Practice's bank by EFT, and the 835 says what was paid. Reconciling a paid claim against an Invoice happens inside DoulaCloud, on Google Cloud.
- **Open, not settled here: a covered Practice's own Stripe invoices.** [`stripe-invoice-line-item-phi-risk.md`](stripe-invoice-line-item-phi-risk.md) rests partly on its Q2, that HIPAA's machinery "likely does not" apply to a Practice. For a Practice that is a covered entity, that premise no longer holds. Two readings, neither tested here:
  - **PHI reaches Stripe anyway.** An invoice from a covered health care provider names the Client and the amount, and so carries payment information about health care for an identified person. ADR-0012 treated an address paired with a named Practice as PHI with no clinical text at all. On that test the "Professional services" label does not cure it, because the invoice still comes from the Practice.
  - **The payment exemption covers it.** HIPAA §1179 (42 U.S.C. 1320d-8) excludes an entity's activities in processing, billing and collecting a payment for health care when it acts as or for a financial institution. That was read only as a summary, because the page refused verbatim quotation. Whether Stripe's hosted invoicing for a Connect account falls inside it was not examined, and Stripe's Services Agreement §4.5 bars PHI either way.

  This does not change DoulaCloud's role, the BAA chain or the #809 route. It does mean "Stripe is unchanged" holds for claim data, but not yet for a covered Practice's ordinary invoices. That needs its own research before claims billing ships.

## What this leaves open

- **Not done here, owed with the build (#335, 2026-12-06):** the written risk analysis, security policies and breach procedure that the Security Rule asks of a business associate (164.302), and the text of the BAA itself. The 2025 Security Rule proposal (90 FR 898, 2025-01-06) was still only proposed on the Federal Register on 2026-12-13.
- **[#3372](https://github.com/markgoho/doula-cloud/issues/3372) question 5:** the HIPAA half is answered above (no BAA per Practice). The commercial half, a reseller agreement, still needs Stedi.
- **The 2026 Privacy Rule amendment (91 FR 74848)** changes the business associate definition only by adding telecommunications relay services ((4)(v)). It does not touch the clearinghouse definition or 164.504(e). Confirmed from its amendatory text, read 2026-12-13.

## Sources

Read 2026-12-13 unless marked.

- 45 CFR 160.102, 160.103, 162.103, 162.920, 162.923, 162.930, 162.1102, 162.1202, 162.1402, 162.1602, 164.302, 164.308, 164.314, 164.410, 164.500, 164.502, 164.504, 164.506. eCFR, Title 45 up to date as of 2026-12-10: https://www.ecfr.gov/current/title-45 (read through `https://www.ecfr.gov/api/versioner/v1/full/2026-12-10/title-45.xml?section=<n>`)
- 65 FR 50312, "Health Insurance Reform: Standards for Electronic Transactions", 2000-08-17, preamble pp. 50319, 50353: https://www.federalregister.gov/documents/full_text/text/2000/08/17/00-20820.txt
- 65 FR 82462, "Standards for Privacy of Individually Identifiable Health Information", 2000-12-28, preamble p. 82643: https://www.federalregister.gov/documents/full_text/text/2000/12/28/00-32678.txt
- 91 FR 74848, "HIPAA Privacy Rule: Changes To Support Coordinated Care and Individual Engagement and Reduce Regulatory Burdens", final rule, 2026-11-19: https://www.federalregister.gov/documents/2026/11/19/2026-23429/hipaa-privacy-rule-changes-to-support-coordinated-care-and-individual-engagement-and-reduce
- 90 FR 898, HIPAA Security Rule proposed rule, 2025-01-06 (status checked through the Federal Register API)
- CMS, GL-2022-03, "Guidance on HIPAA Covered Entities' responsibility to require that Business Associates' comply", 2022-03-22: https://www.cms.gov/files/document/guidance-letter-business-associate.pdf
- CMS, Covered Entity Charts: https://www.cms.gov/files/document/coveredentitychartspdf
- 42 U.S.C. 1320d-8 (HIPAA §1179): https://www.law.cornell.edu/uscode/text/42/1320d-8. Read as a summary only; the page refused verbatim quotation.
- Stedi BAA, version 2.1, effective 2026-11-19: https://legal.stedi.com/legal/baa
- Stedi, submit professional claims: https://www.stedi.com/docs/healthcare/submit-professional-claims
- Stedi, professional claims API reference (legacy JSON): https://www.stedi.com/docs/healthcare/api-reference/post-healthcare-claims
- Stedi, receive claim responses: https://www.stedi.com/docs/healthcare/receive-claim-responses
- Stedi, eligibility API reference: https://www.stedi.com/docs/healthcare/api-reference/post-healthcare-eligibility
- Stedi, account settings: https://www.stedi.com/docs/healthcare/account-settings
- Stedi Trust Center: https://trust.stedi.com/
- Not read (HTTP 403 to automated reading): OCR's business associate guidance and FAQs at hhs.gov. Search-result summaries of them were treated as leads only.
- Repo: [`claims-clearinghouses.md`](claims-clearinghouses.md), [`clearinghouse-payer-coverage.md`](clearinghouse-payer-coverage.md), [`identity-platform-tier-and-baa.md`](identity-platform-tier-and-baa.md), [`stripe-invoice-line-item-phi-risk.md`](stripe-invoice-line-item-phi-risk.md); ADR-0002, ADR-0004, ADR-0007, ADR-0009, ADR-0012, ADR-0048, ADR-0053; issues #30, #335, #336, #546, #809, #3372.
