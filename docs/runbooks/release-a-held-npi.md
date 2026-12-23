# Runbook: release a held NPI and EIN, DoulaCloud support action

Stedi keeps one provider record for each NPI and EIN: "Each provider record must have a unique `npi` and `taxId` combination." (Create Provider, read 2026-12-23). The first Practice to enroll with a pair holds it ([#3859](https://github.com/markgoho/doula-cloud/issues/3859)): DoulaCloud marks the record with that Practice's id, in a contact named `DoulaCloud Practice <practice id>`, and refuses any other Practice. This is how support moves a pair to the Practice it belongs to. Decided on [#3917](https://github.com/markgoho/doula-cloud/issues/3917).

**When this applies.** An Owner contacts support after "DoulaCloud cannot enroll this NPI and EIN for your Practice", and says both are right. A deleted Practice's record keeps its mark, so an Owner who left and came back with a new Practice meets this too.

## Required proof

All three, from the Owner who asks:

1. **Who they are.** The live video call and photo ID of [MFA recovery](mfa-recovery-support.md), matched against the verified representative of the asking Practice's Stripe Connect account.
2. **That the EIN is theirs.** The IRS letter that assigned or confirms it (CP 575 or 147C), with the business name and EIN readable.
3. **That the NPI is theirs.** The NPI's public entry at [npiregistry.cms.hhs.gov](https://npiregistry.cms.hhs.gov/) names that business, or that person where the NPI is a person's. The entry alone proves nothing, because anyone can read it. If it names someone else, they correct it at NPPES first.

An email, or knowing the NPI and EIN, is not proof. If one of the three is missing, stop.

## Tell the Practice that holds it

Find the holder from the mark (step 2 below). If that Practice is live, write to its Owners before you change anything: the pair is claimed by another business with its IRS letter, and they have five business days to send their own. Do not name the asking Practice. If both send a letter, change nothing and take it to the founder.

If the holder is deleted, or the asking Owner also owned it, there is nobody to wait for.

## Move it

These calls use the production Stedi key. Put it in the shell from Secret Manager for the one session, never in a file or a message.

1. Find the record: `GET https://enrollments.us.stedi.com/2024-09-01/providers?providerNpis=<npi>&providerTaxIds=<ein>`.
2. Read it: `GET .../providers/<provider id>`. Keep the whole answer until you finish. The contact whose `organizationName` starts `DoulaCloud Practice ` names the holder. A record with no such contact was made by hand, and is released the same way.
3. Look for its enrollments in Stedi's portal.
   - **None.** `DELETE .../providers/<provider id>`. Stedi: "Providers can only be deleted if they have no associated enrollments." The asking Practice's next Start enrollment registers the pair as its own. Go to step 5.
   - **Some.** Go to step 4.
4. Move the mark: `POST .../providers/<provider id>` with the whole record. Stedi: "Calling this endpoint completely overwrites the previous request record", so send every field from step 2 and change only these: the business name and contact details become the asking Practice's, and the mark becomes `DoulaCloud Practice <asking practice id>`. The NPI and tax ID cannot be changed, and do not need to be.
5. Ask the Owner to press **Start enrollment** again.

Enrollments made under the holder stay at Stedi and stay on the holder's screen. Stedi's reference does not say what it does with a second request for the same provider, payer and transaction. If the new request is refused as a repeat, ask Stedi support to cancel the old one.

After the move the former holder is refused with the same message, on its next enrollment. Nothing else of theirs changes.

## Record it

Keep one support mail thread for each release. Reply on it with the date, who did it, the provider id, the two Practice ids, which proof was seen, and what the holder answered. Do not attach the ID or the IRS letter, and delete both once the match is made. Nothing about a release goes in GitHub or in either Practice's Activity.

## Sources

Read 2026-12-23: Stedi's [Create Provider](https://www.stedi.com/docs/healthcare/api-reference/post-enrollment-create-provider), [Update Provider](https://www.stedi.com/docs/healthcare/api-reference/post-enrollment-update-provider) and [Delete Provider](https://www.stedi.com/docs/healthcare/api-reference/delete-enrollment-provider). No release has been done yet, so these steps are untried.
