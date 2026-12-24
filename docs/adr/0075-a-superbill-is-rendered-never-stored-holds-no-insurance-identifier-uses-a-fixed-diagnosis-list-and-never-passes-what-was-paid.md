# A Superbill is rendered and never stored, holds no insurance identifier, uses a fixed diagnosis list, and never passes what was paid

Status: accepted, 2026-12-13. Decided on [Spec: Superbill, a coded receipt a Client sends to their own insurer (#3378)](https://github.com/markgoho/doula-cloud/issues/3378), recorded by [#3388](https://github.com/markgoho/doula-cloud/issues/3388), under [Superbill export (#3374)](https://github.com/markgoho/doula-cloud/issues/3374).

A Superbill is the Practice's itemized, coded receipt for care a Client has already paid for. A Client sends it to their own insurer, or to an HSA or FSA administrator, to ask for money back. DoulaCloud sends nothing to a payer. The document pairs a Client's name with a diagnosis code, a provider's NPI and a dollar amount, so four choices are costly to reverse once a Practice has issued one: how it is kept, what identifiers it holds, which diagnosis codes it can carry, and how much it may claim.

**A Superbill's PDF is rendered on every request from columns frozen when it was issued, and is never written to object storage. DoulaCloud stores no insurer, member ID, group number or policyholder before the claims work (#335) brings a business associate agreement; the PDF carries labeled blanks instead. A line's diagnosis code comes from a fixed list of four (Z32.2, Z32.3, Z33.1, Z39.2), with no free entry. The charges on an Engagement's issued Superbills never pass what the Client has paid on that Engagement, net of Refunds and reversed Payments, and the server enforces it.**

## The decisions

### 1. Rendered on every request from frozen columns, never stored

Everything the PDF prints is frozen on the `superbills`, `superbill_lines` and `superbill_payments` rows at issue: the reference, issue date and issuer; the Client's name, date of birth and address; each line's date, service type, codes, modifier, units, place of service, charge and doula, with that doula's name, NPI and certification; the Practice's billing details; the amount paid; and the Payments that make it up, each standing Payment with its day, method and amount and each Refund with its day and amount; and, when each was chosen, the Contract's price, the hours given with the Contract's hourly rate, and the date of the birth. A draft reads those facts live. Staff and the Client are served the same document for the same Superbill.

The frozen columns carry the immutability, not a stored file. That is what lets the four lifecycle rules hold with no second copy to chase:

- **Erasure** ([ADR-0027](0027-erasure-redacts-in-place-and-shreds-the-key.md)) clears the Client's frozen name, date of birth and address on every Superbill of that Client, in the same redaction that clears the Client row. The document is refused from then on, for Staff and for the Client. The rows stay as the Practice's financial record of dates, codes, Payments and amounts. A stored PDF is a file in a bucket that this redaction would have to find and destroy, and the pairing of a name with a diagnosis code is exactly what Erasure exists to remove.
- **A merge** ([ADR-0040](0040-a-client-record-merges-and-the-engagement-moves-with-her.md)) moves the Superbill with its Engagement and leaves its frozen text alone.
- **Staff login deletion** ([ADR-0033](0033-staff-login-deletion-is-immediate-and-redacts-the-person.md)) clears the NPI and certification on the Staff row. The name and NPI frozen on an issued line stay, by that ADR's rule that work a person is named on keeps resolving.
- **An edit to the Client record after issue** changes nothing on an issued Superbill. A wrong address is fixed by voiding and issuing again.

The Birth Plan is rendered the same way, for the same reason: what the document says is its own record, and a PDF is a view of it. The Contract's Signed PDF is stored because the signature is the evidence and the rendering is what the Client agreed to. A Superbill's evidence is its rows.

Rejected: **store the PDF at issue, as a Signed PDF is.** It gives a byte-identical copy by construction, and it would put a PHI-bearing file outside the row that Erasure and merge already handle, so each of those would need a second path to a bucket. A rendered document read from frozen columns is as immutable as the columns, and a change to the layout fixes every copy a Practice downloads from then on, where a stored one would keep the old layout. The cost is that a later template change alters the look of an old Superbill but never its facts; the spec accepts that.

**The Payments** (amended 2026-12-22, [#3980](https://github.com/markgoho/doula-cloud/issues/3980)). Employer programs ask for an itemized invoice and for proof that it was paid (`docs/research/doula-reimbursement-beyond-medicaid.md`, §8). None read says a receipt must print a day and a method; printing them is what makes the document readable as a receipt. The day is the Practice's calendar day. The method is Check, Bank transfer, Cash or Other for a Payment recorded by hand, and Card or Bank debit for one made on the pay page, from the type Stripe reports for that PaymentIntent, stored on the Payment when it is recorded. Only the type is stored: no card digits and no bank name. Where Stripe names neither type, or could not be asked, the line reads "Online payment", which is true of every Payment made there. A Refund is its own line, dated and negative. A reversed Payment and its reversal are both left out, because that money never arrived, and the recorder's note is never printed. The total is labeled as paid for the whole course of care, because it covers the Engagement and not this Superbill's lines alone. The document states these facts and never says a program will accept them. A Superbill issued before this has no Payment rows and prints the total alone.

**The Contract's price** (amended 2026-12-23, [#3982](https://github.com/markgoho/doula-cloud/issues/3982)). One employer's page for Carrot, a benefit that pays a member back for doula care, asks for the total contract cost (`docs/research/doula-reimbursement-beyond-medicaid.md`, §6). What is still to pay is printed beside it on the founder's decision of 2026-12-23; no page of Carrot's or an employer's that was read asks for it. An Owner or Admin chooses to print the two when preparing the Superbill, and they are off unless chosen, because an insurer does not need them.

- **What is frozen.** The choice, and the signed Contract's price at issue (`superbills.include_contract_price` and `contract_price_cents`). The second line has no column: it is the frozen price less the frozen amount paid, so the page always adds up. A draft shows both live.
- **What the second line means.** "Contract price not paid" is the Contract's price less the total paid printed above it, net of Refunds. It is arithmetic and not a demand. A Refund raises it, and an Invoice that is written off, void or never raised is in it, whether or not the Client will ever be asked for that money. "Left to pay" was not used because it would be false in those cases, and "balance" is a word no Client reads (`GLOSSARY.md`, **Invoice**).
- **When it is refused**, on saving the choice and again on issue: there is no signed Contract; the Engagement has a Medicaid Payer on any date, the test an Invoice is refused by, because the price is then not the Client's to pay (42 CFR 447.15); Payments were kept on an earlier, voided Contract, because the total paid covers the whole Engagement and the subtraction would be wrong; or more was paid than the price. The Superbill can always be issued without the price.

Rejected: **the unpaid amount from the Invoices' statuses** (what is left to bill, plus what is owed). It is nearer to what a Client will be asked for, but it needs a line for what was refunded and one for what was written off before the page adds up, and a Client is not told that an Invoice was written off.

**The hours, the rate and the date of the birth** (amended 2026-12-23, [#4328](https://github.com/markgoho/doula-cloud/issues/4328)). An Owner or Admin can choose to print, on a Superbill with a postpartum line, the hours given with the Contract's hourly rate, and the date of the birth. Each is off unless chosen, and no screen says a payer asks for either.

- **What is frozen.** On the Superbill, both choices, the signed Contract's own daytime and overnight rates (`include_hours`, `contract_hourly_cents`, `contract_overnight_hourly_cents`) and the day (`include_birth_date`, `birth_date`). On each postpartum line, the length of its Visit and whether it was overnight (`visit_minutes`, `visit_overnight`; the second is empty where the Contract does not tell the two apart). The total has no column: it is the lines added up, and each line prints its own length, so the page adds up.
- **Where the hours come from.** The length recorded on each Visit on the document, counted as [ADR-0084](0084-postpartum-care-is-sold-with-a-birth-at-one-price-or-by-the-hour.md) counts it. Nobody types them, and a line's units are never read as hours.
- **A postpartum line with no hours stops the issue.** That is a Visit with no length, a line not from a Visit, or a Visit the record does not hold as postpartum care. The prepare and check pages name each one, no total is shown, and the issue is refused. The draft still saves, because a missing length is entered on the Visit, away from the lines.
- **The rate is not a charge.** Hours times the rate can come to more than was paid, so the product is never printed. The rate sits in a block of its own under what was paid, away from the charges, labeled "Contract rate", over "The Contract rate is not a charge. Each charge is on its own line under Services." The paid rule in section 4 is unchanged.
- **When there is no rate.** A Contract at one flat price, or with hours included with a birth, has none, and the hours print alone. So they do when Medicaid is a Payer, when there is no signed Contract, and when the money was paid on an earlier Contract, which are the cases that refuse the Contract's price. The Practice's own rate today is never read.
- **The date of the birth is its own choice.** It is a fact about the baby and not about the hours, it can be wanted without them, and a missing length must not hold it back. It prints first under Services, labeled "Date of the birth", so that it is not read as the Patient's "Date of birth". It is offered and printed only while a live birth is recorded. After a loss, or with no outcome recorded, it is not offered, and a choice made earlier is dropped with no message ([ADR-0015](0015-three-facts-on-an-engagement-the-person-lives-in-the-login.md)). The Engagement holds one day however many babies were born, so twins born on two days print the one day it holds.
- **Erasure** leaves the day and the lengths on the row, as it leaves the Visits and the Engagement's own day. The document is refused from then on.
- **One issued before this** has none of it, and renders the file it did. A test holds a stored one against today's renderer, less the two timestamps every download writes.

Rejected: **one choice for all three**, for the reasons above. **Freeze a total**, a second copy that could disagree with the lines. **Print the total and say a length is missing**, which sends a payer a number known to be short.

Sources: #3378, "Stored, or rendered"; the Birth Plan and Contract entries in `GLOSSARY.md`.

### 2. No insurance identifier is stored before #335

DoulaCloud does not store a Client's insurer, member ID, group number or policyholder. The PDF carries a labeled blank line for the member ID and the group number, and the Client writes them in before sending it.

UnitedHealthcare's 2024 out-of-network Medical Claim Form asks the member for the ID and group on the form itself, and lists what the Superbill must carry: patient name, ICD-10 diagnosis codes, procedure codes with modifiers, units, the billed amount per code and a place-of-service code. It asks for the provider's name, NPI, tax ID and address. GEHA wants the plan ID on the itemized bill. A write-in blank serves both.

An insurance identifier makes the Client's record a health-plan record. The claims work (#335) is where a Practice sends a standard electronic transaction and becomes a covered entity, and it is where a business associate agreement with the clearinghouse arrives. A PDF handed to the Client is not such a transaction, so this feature does not change a Practice's status (an inference from `docs/research/stripe-invoice-line-item-phi-risk.md`, not a legal opinion). Until #335, the data stays in Cloud SQL, inside the executed Google Cloud BAA, and holds no payer identifier.

Rejected: **store the insurer and member ID now, so the PDF prints them.** The Client can write two numbers on a PDF in a minute, and a Client who changes plans leaves a stale identifier behind. It would also put an insurance identifier in the database a release or more before the agreement that is meant to cover it. #335 reuses the NPI and certification on Staff, the Practice's billing details, the code vocabulary and the line shape, and decides about the identifier with a payer's rules in hand.

Sources: #3378, "The Client's details" and "HIPAA"; UnitedHealthcare's 2024 out-of-network Medical Claim Form, and GEHA's itemized-bill rule from `docs/research/doula-reimbursement-beyond-medicaid.md`.

### 3. The diagnosis code comes from a fixed list of four

A line carries one of Z32.2, Z32.3, Z33.1 or Z39.2. There is no free entry. The defaults are Z32.2 for a prenatal visit and for labor and birth support, and Z39.2 for a postpartum visit. Z32.2 is "Encounter for childbirth instruction", Z32.3 is "Encounter for childcare instruction", Z33.1 is "Pregnant state, incidental", and Z39.2 is "Encounter for routine postpartum follow-up".

No payer source read sets a national rule. Three Medicaid programs publish one each, and they differ:

| Program | Prenatal | Labor and birth | Postpartum |
| --- | --- | --- | --- |
| New York | Z32.2 | Z32.2 | Z32.3 |
| Washington | Z32.2 | Z37.9 | Z39.2 |
| Michigan | Z33.1 | Z33.1 | Z39.2 |

Z32.2 is the prenatal code two of the three programs use, and New York's for labor. Z39.2 is the postpartum code two of the three use. Each default is an "encounter for" code. It states why the meeting took place and is not a finding about the Client, which is the answer to "a doula does not diagnose". Z37.9 ("Outcome of delivery, unspecified") is left off the list because it records a clinical outcome, and a Doula entering it would be stating one.

Rejected:

- **Free entry of any ICD-10 code.** A Doula could then type a diagnosis, which is the thing the product must never ask of one, and a typo reads as a medical claim. A Practice that needs a fifth code asks for it, and a change to the list is a code change with a review.
- **One code per state's program.** Only three programs were read, all Medicaid, and a Client's commercial insurer or HSA administrator is not a state program. The list keeps the three programs' codes that state a reason for the visit and carries the default two of them agree on.
- **No diagnosis code.** UnitedHealthcare lists ICD-10 diagnosis codes as required content on a Superbill, and all three Medicaid programs read publish one.

Not read: any commercial insurer's rule on which diagnosis code it accepts for a doula. All three tables are Medicaid's. The Z33.1 descriptor comes from a code index and Z32.3's from its category title, not from the CMS tabular list; Z32.2, Z39.2 and Z37.9 are from CMS listings. The list is where a better source lands as a code change.

Sources: #3378, "Diagnosis code" and "Further Notes"; Michigan MDHHS bulletin MMP 24-40; Washington HCA Birth Doula Services billing guide (1 July 2026); New York's codes from `docs/research/ny-medicaid-claims-route.md`. The procedure codes ride [ADR-0074](0074-payer-rates-codes-and-limits-are-one-effective-dated-file-owned-by-the-api.md)'s file; the diagnosis list is not payer data and is a constant of the Superbill.

### 4. The charges never pass what the Client has paid

The charges on an Engagement's issued Superbills, with the one being issued, must not pass what the Client has paid on that Engagement's Invoices, net of Refunds and reversed Payments. A draft claims nothing, so another draft never blocks an issue and never makes an issued Superbill out of date; a voided one has stopped claiming. The spec wrote "Superbills that are not void", which reads drafts in; issued is what it meant, since only an issued Superbill states anything to a payer. The amount paid is the sum of the same rows the document lists, read once when it is issued, so the list and the rule cannot disagree. Issuing is refused past that, by the BFF, with a structured error. It is the boundary that can enforce it, and a screen's own sum is a warning at most.

A Superbill is a receipt. A receipt for money the Practice did not receive is a false statement on a document a Client mails to an insurer, and the Practice's name is on it. The Engagement is the unit, not the Contract or the Invoice, because a payer cares about the care and not about how the Practice split its bills. A Practice that bills by hand and one that bills by card are held to the same rule, because both record a Payment.

The rule can later become untrue without anyone touching a Superbill. A Refund or a reversed Payment can leave an issued Superbill stating more than the Client has now paid. That condition is **out of date**. It is derived on read and never stored, as Overdue is ([ADR-0038](0038-overdue-is-derived-and-notifies-nobody.md)), so a Refund recorded in any of its paths, including one made in Stripe's own Dashboard, is covered with no second place to update. While it holds, the Client's download is refused with a line telling them to ask their doula for a new one, and Staff sees the prompt to void and reissue.

Rejected:

- **Warn and allow the issue.** A warning leaves it to a tired Owner to notice, and the document would say something untrue. The refusal is a hard block with no override, because a Superbill that claims more than was paid has no honest use.
- **Cap at the Contract's price.** A Client may have paid only a retainer. The price is what was agreed, and the paid amount is what was received.
- **Split a package price across lines by formula.** The Contract holds one price and no breakdown, and how a Doula values a birth against a visit is the Doula's own call. Staff enters each charge, and the prepare screen shows the amount paid, the amount on lines and what is left.
- **Store an out-of-date flag.** It would need updating on every Refund and every reversal in every path, and a missed one would let a Client send an overstated receipt.

Sources: #3378, "The paid rule" and "Out of date"; [ADR-0038](0038-overdue-is-derived-and-notifies-nobody.md).

## Consequences

- The build tickets of #3378 write the frozen columns on the issued Superbill and its lines in the same transaction as the issue, and the PDF renderer reads only those columns for an issued Superbill.
- The Erasure sweep, merge and Staff login deletion each gain a Superbill step, tested in the handler suite.
- A later wish for the PDF to print an insurer or member ID is a new decision, made with #335's agreement in hand.
- A fifth diagnosis code, or a diagnosis list per payer, is a change to this ADR.
- The PDF is titled "Superbill" and uses "Provider", "Patient", "Diagnosis" and "Place of service", the words a payer's form uses. The `GLOSSARY.md` entry for **Superbill** records that exception to the **Doula** entry's avoid list, and no screen or line says a payer will pay.
