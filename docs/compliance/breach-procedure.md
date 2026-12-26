# Breach and security incident procedure

**Drafted 2026-12-15. Decisions recorded 2026-12-17.**

**Adopted by:** Mark Goho for Elephantine LLC (operating DoulaCloud) **on:** 2026-12-17 **Effective:** 2026-12-17

Implements 45 CFR 164.308(a)(6)(i) and (ii) (security incident procedures: identify, respond, mitigate, document) and the business associate's duty in 164.410 to notify the covered entity of a breach of unsecured protected health information. The Practice's business associate agreement (drafted on [#3409](https://github.com/markgoho/doula-cloud/issues/3409)) promises to follow it. DoulaCloud is the business associate; each Practice that is a covered entity is the party that notifies its Clients, HHS and the media (164.404, 164.406, 164.408). DoulaCloud's duty ends at telling the Practice, promptly and with what the Practice needs to do those things.

## The clocks

| Clock | Source | Length | Starts | DoulaCloud's own limit |
| --- | --- | --- | --- | --- |
| DoulaCloud to Practice | 45 CFR 164.410(b): "without unreasonable delay and in no case later than 60 calendar days after discovery of a breach" | 60 calendar days | Discovery (below) | **30 calendar days** to notify, as the Terms of 2026-12-26 promise (the Practice BAA). Internal target: **10 calendar days**. Never plan to the 60 |
| Stedi to DoulaCloud | Stedi BAA v2.1: security incidents "without unreasonable delay, no later than 5 business days"; breaches "no later than 5 business days after a determination of a Breach is made" (`docs/research/hipaa-role-on-the-claims-route.md`) | 5 business days | Stedi's determination | Not ours to shorten. We plan for it |
| Google Cloud to DoulaCloud | Google's BAA terms (not read in detail for this draft; the founder reads the Console copy when adopting) | | | Same planning as Stedi |

**Discovery** is "the first day on which such breach is known to the business associate or, by exercising reasonable diligence, would have been known", and a business associate "shall be deemed to have knowledge" if any "employee, officer, or other agent" knows (164.410(a)(2), read 2026-12-15). Whether Stedi is DoulaCloud's agent under federal common law is not settled. The safe reading is that it might be, so this procedure budgets as if Stedi's discovery is DoulaCloud's.

### Why the clocks fit inside the 60-day limit

The worst case, if Stedi's knowledge counts as ours:

| Step | Calendar days from Stedi's discovery |
| --- | --- |
| Stedi determines a breach and takes its full 5 business days to tell DoulaCloud | up to 7, or 11 across a long weekend or holiday |
| DoulaCloud notifies the Practice within 30 calendar days of discovery (the Terms promise); the internal target is 10 | up to 41 |
| Legal outer limit, 164.410(b) | 60 |

That leaves at least 19 days. If Stedi tells DoulaCloud sooner, the margin only grows. The Practice's own 60 days to notify Clients (164.404(b)) runs from when the Practice discovers the breach, which is when DoulaCloud tells it, unless DoulaCloud is its agent; the 10-day internal target keeps the Practice's window largely intact, and the 30-day promise is measured from DoulaCloud's discovery and does not wait for the investigation to finish.

## Definitions the procedure uses

- **Security incident:** an attempted or successful unauthorized access, use, disclosure, modification or destruction of information, or interference with system operations (45 CFR 164.304).
- **Breach:** an acquisition, access, use or disclosure of PHI not permitted by the Privacy Rule that compromises its security or privacy (164.402). It is presumed unless a documented risk assessment shows a low probability the PHI was compromised, weighing the nature and extent of the PHI, the unauthorized person, whether it was actually acquired or viewed, and how far it was mitigated (164.402(2)). The Practice, as the covered entity, makes the final determination; DoulaCloud reports when in doubt.
- **Unsecured PHI:** PHI not rendered unusable, unreadable or indecipherable to unauthorized persons by encryption or destruction as HHS guidance specifies (164.402). Data that an attacker could read in the clear is unsecured; ciphertext whose key was not exposed is not.
- **Burden of proof:** DoulaCloud must be able to show that a notice was given or that a use or disclosure was not a breach (164.414(b)), so the incident record is complete.

## Roles

The founder is the incident lead for every role: detect, decide, notify, document. Agents may help read logs and draft the notice; they never send it, and they never hold a notice's recipient list outside the founder's session (ADR-0049: a person answers).

## Procedure

### 1. Detect (day 0)

Sources: an alert from `terraform/monitoring.tf`; the weekly activity review (security policies, P4); a report from a Practice, a Client or `hello@doula.cloud`; a vendor notice (Stedi, Google, Mailgun, Stripe, GitHub); a leaked key seen in a repo, ticket or transcript; a lost or stolen workstation; an agent that put real data where it does not belong.

The founder opens an incident record in a private place the same day (a private repository file or issue; **never** a public issue, a PR, a ticket body or a transcript with PHI in it). The record holds: ID, the day and time of **discovery**, the source, the first facts, and a log line for every later act with its time.

### 2. Contain (same day, target within 4 hours of awareness)

Whatever stops it first, and no sooner than preserves the evidence:

- **Credential exposed:** rotate the secret in Secret Manager, redeploy, revoke sessions (`DELETE FROM` sessions for the person or all; ADR-0004), disable the login in Identity Platform.
- **Staff or operator account taken:** end the sessions, clear the second factor, force a reset (ADR-0026); preserve the Activity and `operator_acts` rows.
- **Wrong disclosure to a Client or third party:** recall what is recallable; ask the recipient in writing to delete.
- **Card page changed or a card details leak suspected** (PCI DSS 12.10.1; *drafted 2026-12-26, for the founder to confirm*): stop the page that shows Stripe's card form from taking payments, keep a copy of the page and its scripts as they were, and tell Stripe the same day (step 5). DoulaCloud never holds a card number, so what is at risk is what a person typed while the page was changed.
- **Vendor incident:** ask the vendor for scope in writing; stop sending it data if the scope is unknown.
- **Cloud SQL or bucket exposure:** close the path (authorized networks, bucket IAM); snapshot the state first.

### 3. Assess (by day 5)

1. What data, whose, how many Practices and Clients (the Activity log and database answer this; Stedi's records for transactions).
2. Was it unsecured PHI? Was it acquired or viewed?
3. Apply the four factors in 164.402(2) and write the reasoning in the record.
4. Decide: **report** or **no report**. When the data is a Practice's PHI and the answer is not clearly "low probability", report. A security incident that is not a breach is still reported if the BAA says so (164.314(a)(2)(i)(C)): the BAA's wording on attempted but unsuccessful incidents (pings, failed logins) should state a standing notice so they do not each need a message.

### 4. Notify each affected Practice (target within 10 calendar days of discovery)

- To: the Practice's Owner, by email to the address on the account, and by the in-product notice. The email is content-free (ADR-0009, ADR-0012): it says that there is a security notice from DoulaCloud and to sign in. **The detail goes in the product or on a call, not in the email.**
- Content (164.410(c)): the identification of each individual whose unsecured PHI was, or is reasonably believed to have been, accessed, acquired, used or disclosed; and, as available, what the Practice needs for its own notice to Clients under 164.404(c): what happened and the dates of the breach and of discovery; the types of information; what the individual should do to protect herself; what DoulaCloud is doing to investigate, mitigate and prevent recurrence; and contact for questions.
- If facts are incomplete at day 10, notify with what is known and send the rest "promptly" as it arrives (164.410(c)(2)). **Do not wait for the full investigation.**
- If the breach began at Stedi or another vendor, DoulaCloud relays what the vendor reported and says so.
- A law-enforcement request to delay is honored only in writing, or for a day if oral, and for the period it states (164.412). The founder records it.

### 5. Report onward

- Stedi: if DoulaCloud caused the incident, or the incident touches Stedi-held data, the founder notifies Stedi as a courtesy through security@stedi.com. Stedi BAA v2.1 (read 2026-12-17) sets no customer deadline for reporting an incident or breach to Stedi; it requires prompt notice of third-party claims and governmental proceedings (defense of claims), and treats unsuccessful security incidents as already noticed.
- Stripe (*drafted 2026-12-26, for the founder to confirm*): for anything that touches the page with Stripe's card form, a Stripe key or the Stripe account, the founder contacts Stripe support from the Dashboard the same day and follows what Stripe asks for. Each Practice whose Clients could have paid on that page is told, as in step 4.
- State law: New York General Business Law 899-aa(3) (read 2026-12-17) obliges a business that maintains computerized records containing private information it does not own to notify the owner or licensee immediately, and in no case more than 30 days after discovery, when unauthorized access or acquisition is known or reasonably suspected. The Practice then carries its own state notices (Attorney General, Department of State, State Police, and for a covered entity the 899-aa HIPAA path). A Practice in another state carries its own state's law. DoulaCloud does not give legal advice to a Practice; it hands over facts.
- Insurer: the founder tells the cyber or professional-liability carrier if one exists (not read; `docs/research/small-saas-insurance-facts.md` holds the founder's research).

### 6. Recover and fix

Restore from backup if data was altered or destroyed (security policies, P10). Fix the cause in code or terraform through the normal pull request. Add a test where a test would have caught it. Update the [risk analysis](risk-analysis.md) with a new or changed finding.

### 7. Document and close

- Keep the incident record, the assessment, the notices and the dates for **six years** (164.316(b)(2)(i); 164.530(j) for notices the Practice relies on).
- Within 30 days of closing, review: what was slow, which control failed, what changes.
- Close the record only when every notice is sent, every fix has a pull request, and the risk analysis is updated.

## Contacts to keep current (the founder fills these in at adoption)

| Who | How | Where it is kept |
| --- | --- | --- |
| Incident lead | Mark Goho, founder | |
| Stedi security | security@stedi.com | Stedi BAA v2.1 notice address |
| Google Cloud | Cloud Console support | |
| Stripe | Support, from the signed-in Dashboard | |
| Mailgun | | |
| Counsel, if engaged for one hour (#383) | | |
| Practice Owner notice addresses | Practice account | The database |

## Test it

A tabletop run once a year and before the first covered Practice: pick one scenario (a leaked Mailgun key; a Staff session stolen; Stedi reports a breach on day 6) and walk steps 1 to 7 with the clock. The result is a dated record. The first run is owed before the first real eligibility check.
