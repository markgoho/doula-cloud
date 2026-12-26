# `/terms` — the Terms of Service a Practice agrees to

The copy below is **final and verbatim**. It was written on [Publish the Terms of Service and the Privacy Policy at /terms and /privacy (#1556)](https://github.com/markgoho/doula-cloud/issues/1556), from the two research files ADR-0053 names and the ADRs each clause cites below. The decisions no record held before 2026-09-28 are [ADR-0054](../adr/0054-the-terms-hold-the-refund-rule-a-dispute-goes-to-court-and-only-an-owner-agrees.md)'s.

The copy below is the version of 2026-12-26 ([#3409](https://github.com/markgoho/doula-cloud/issues/3409)), a material change: the 2026-10-03 text with HIPAA and insurance billing rewritten, the business associate agreement, and the Stripe services a covered practice does not use. Its text is `site/src/lib/legalTexts/TermsOfService20261226.svelte`, shown at `/terms/2026-12-26`, and at `/terms` from its date. The version of 2026-10-03 is `site/src/lib/legalTexts/TermsOfService20261003.svelte`, at `/terms/2026-10-03`, and git holds its copy in this file. Both are shown by `site/src/lib/components/LegalPage.svelte` (#1816). The spec beside `site/src/routes/terms/+page.svelte` asserts the sentences every version keeps, and `site/src/lib/legalTexts/TermsOfService.svelte.spec.ts` the sentences of one version that do legal work, by their words.

**Its date.** It was written for January 1, 2027 (#3409). On 2026-12-25 the founder asked for changes to take effect at once until a customer signs up (ADR-0053, "Until the first customer"), so it is dated the day after that. It is material, and it went out with no 30 days of email: every Owner there was is the founder, on a Practice for testing. A Practice that signs up agrees to it at signup.

Do not reword a clause without reading its row under [Why each clause says what it says](#why-each-clause-says-what-it-says). Several read like ordinary prose while they do legal work, and a sentence removed because it looked redundant can be the one a court reads.

## Where it lives, and how it is served

- URL: `https://doula.cloud/terms`
- **Indexed.** No `noindex`, a canonical address, and an entry in `sitemap.xml`. A Practice has to be able to find what she agreed to.
- Linked from the site footer on every page of the site, and from the agreement sentence on `/signup` ([#1547](https://github.com/markgoho/doula-cloud/issues/1547)), which opens it in a new tab.
- Reachable with no password, no cookie and no JavaScript.

## Constraints the copy is written under

- **Each sentence is true of the product as built today.** A sentence that could not be checked against the code or an ADR was not written (ADR-0054).
- **A new version is two edits in one commit:** this document and the page, and an entry in `api/internal/legal/history.json`, which the site and the BFF both read ([#2189](https://github.com/markgoho/doula-cloud/issues/2189)).
- **The Refunds section is `/support`'s in substance.** Change both or neither (ADR-0054). `/pilot-terms`, which repeated it word for word, was removed on 2026-12-10 (#3136).
- **The word "arbitration" is not on the page.** The spec fails if it is (ADR-0054).
- **Connect Terms §3.4(b)** forbids holding DoulaCloud out as a payment facilitator, intermediary or aggregator. Those words are not on the page either.
- **No capitals-only paragraph.** The warranty and liability clauses are in plain sentences.
- **The product name is a token.** Every mention goes through `PRODUCT_NAME` in `site/src/lib/product.ts`, so [#1463](https://github.com/markgoho/doula-cloud/issues/1463) stays a one-edit change.

---

# Terms of Service

These terms are the agreement between your practice and Elephantine LLC, a New York limited liability company that operates DoulaCloud. In them, “we” and “us” mean Elephantine LLC, and “you” means your practice.

Your practice agrees to these terms when its Owner creates it, by pressing Create your Practice under the sentence that links them. The Owner agrees for the practice, and must have the authority to do so.

This version takes effect on December 26, 2026. The history of every version is at the end of this page.

## What DoulaCloud is

DoulaCloud is software a doula practice uses to run its business: its clients, engagements, visits, plans, contracts, invoices and messages. It is offered to practices in the United States.

## What a Credit costs

One Credit starts one engagement: a single client relationship centered on one birth, however many babies, from intake through the end of care. Birth and postpartum engagements cost the same.

Care you add for the same client and the same birth, up to one year after that birth, is part of the same engagement and uses no other Credit. Care for another birth is another engagement.

A Credit costs **$20.00**, plus sales tax where it applies. That is the one price, and every feature is included in it.

There is no subscription, no minimum and no recurring charge. You buy Credits when you want them and are charged nothing in between. Credits do not expire, and the oldest are spent first.

If the price of a Credit ever rises, we email each Owner at least 60 days before, with the reason. A rise never changes a Credit you already bought: it keeps the price you paid for it, and until the new price starts you can buy as many Credits as you like at the old one.

When you buy Credits, Stripe takes the payment for us. We never see or store your card number.

## Refunds

Credits given free of charge are not refundable.

Purchased Credits that have not been spent can be refunded within three years of the date they were bought, at the price paid for them and together with any sales tax charged on them, to the original payment method. A Credit already used to start an engagement has been spent, and is not refundable. To ask for a refund, email us. We do not need a reason.

If you dispute a purchase of Credits with your bank or card company, we remove that purchase's unspent Credits, and you cannot start a new engagement until the dispute closes. Engagements you have already started carry on. If your money is returned to you, those Credits stay removed. If it is not, we put them back, at the same price and with the same refund date.

## Your practice is the merchant

DoulaCloud is not a payment service. When your practice invoices a client, your practice is the merchant: it holds its own agreement with Stripe, the money is paid into its own account, and it is responsible for the care it provides and for what it charges. We never receive or hold your practice's money, and we take no part of any payment a client makes to you.

## Stripe

Payment processing services for your practice are provided by Stripe and are subject to the [Stripe Connected Account Agreement](https://stripe.com/connect-account/legal/full), which includes the Stripe Terms of Service. That agreement is between your practice and Stripe. Stripe asks your Owner to accept it on Stripe's own pages, when your practice is connected to Stripe, and Stripe can change it from time to time.

You agree to give accurate and complete information about your practice, and you authorize us to share it, and information about the payments your practice takes through DoulaCloud, with Stripe. Stripe tells us whether your practice's account can take payments.

Stripe processes your data as [Stripe's Privacy Policy](https://stripe.com/privacy) explains.

## Leaving

You can leave at any time, and you take everything with you.

**Export.** An Owner can download everything your practice has put into DoulaCloud as one archive, in formats you can open without DoulaCloud. Take it before you start deletion: the archive cannot be downloaded while deletion is under way.

**Deletion.** An Owner can delete your practice from its settings, with no call and no reason asked. Deletion starts a 30-day window. During it, the practice is locked for everyone, and an Owner can restore it. We email each Owner 7 days before the window ends. When it ends, the practice is closed. Each client's name, contact details, address and date of birth are erased, with that client's answers to your practice's questions, your practice's notes on the client's page, and everything kept for a Medicaid claim.

**Credits when you leave.** Ask us for a refund of your unspent purchased Credits before you start deletion, as Refunds above says. A Credit still unspent when deletion finishes ends with the practice.

**What stays after deletion.** The rest of your practice's records stay with us, and nobody at your practice can open them: its visits and visit notes, plans, messages and files, contracts, invoices and payments. They stay as they were written, even where they name a client. A signed contract keeps the client's name, signature and IP address.

**If an Owner has agreed to the business associate agreement in DoulaCloud**, your practice's records of care are erased as well when deletion finishes: its visits and visit notes, plans, messages and files, and the words, signatures and signed copies of its contracts. What stays is the amounts, dates and status of its contracts, invoices and payments, with no client's name in them, and our own records below.

We also keep our own records of your practice: its name and details, the Credits it bought and spent, the record of what was done and by whom, with each client's details made unreadable, and the record of when your practice agreed to these terms and to the Privacy Policy. We keep them for our accounts and taxes, and to answer a question or a dispute about your practice after it has gone. Your practice's Stripe account is its own, and deletion does not close it.

Nothing in these terms is there to make leaving cost you more.

## What your practice is responsible for

Your practice is responsible for the care it gives, for what it charges its clients, and for what it tells its clients about the records it keeps on them. DoulaCloud gives no medical advice, and it is not responsible for the care your practice gives.

Your practice decides what it records about its clients and who on its staff can see it. It must have the right to put that information into DoulaCloud, and it must answer a client who asks to see, correct or erase their record.

Each person at your practice must keep their sign-in details private. Tell us at once if you think someone else has used them.

## What DoulaCloud must not be used for

Do not use DoulaCloud to:

- break the law, or help someone else break it;
- store information about a person that your practice has no right to hold;
- send messages a person has not agreed to receive, or harass anyone;
- try to reach data that is not your practice's, or test, break or overload the security of DoulaCloud;
- resell DoulaCloud, or copy it.

If a practice does any of these, we can suspend or close its access. Unless the law or someone's safety stops us, we tell its Owners first and give them time to download their export.

## HIPAA and insurance billing

A practice becomes a covered entity under HIPAA the first time it sends a transaction electronically, such as an eligibility check that asks Medicaid or an insurer whether a client is covered, or a claim. That is true whether it sends it through DoulaCloud or any other way, and in whatever electronic format. A practice that bills only its clients, and sends no such transaction, is not a covered entity.

If your practice is a covered entity, we are its business associate (a company that handles health information for it), and the business associate agreement below applies. It is part of these terms, and it applies only to the extent your practice is a covered entity. It binds us from the date this version takes effect or the date your practice becomes a covered entity, whichever is later, whether or not an Owner has agreed to this version yet. Your practice does not need to tell us first.

An Owner agrees to the business associate agreement in DoulaCloud before your first electronic eligibility check or claim through DoulaCloud. We send none for your practice until an Owner has.

## The Stripe services a covered practice does not use

A practice that is a covered entity under HIPAA must not use Stripe Invoicing, Stripe Billing or Stripe Tax for its clients, or raise an invoice to a client from its own Stripe Dashboard. Invoices to clients are raised in DoulaCloud, and Stripe takes only the payment.

Stripe's terms bar these Stripe services in connection with protected health information, and we have promised Stripe that the practices connected through DoulaCloud honor that bar (Stripe Service Terms, Stripe Invoicing section 3, as last modified on November 18, 2025).

## Business associate agreement

This agreement is between your practice, as a covered entity, and Elephantine LLC, as its business associate. Words it uses that HIPAA's rules define, such as protected health information, breach, security incident and subcontractor, mean what they mean in 45 CFR parts 160, 162 and 164. Where it and the rest of these terms differ about protected health information, this agreement wins.

**What we may do with protected health information.** We create, receive, keep and send it only to provide DoulaCloud to your practice, as these terms describe: its records of clients, visits, plans, contracts, invoices and messages, and the eligibility checks, claims and remittances DoulaCloud handles for it. We may also use it for our own proper management and administration, and to carry out our legal responsibilities. We disclose it for those only where the law requires it. Otherwise, the person who receives it must first promise us in writing to keep it confidential, to use it only for the reason we gave it, and to tell us of any breach of that confidence. Apart from our own management and administration as allowed above, we never use or disclose it in a way that would break HIPAA's Privacy Rule if your practice did it. We use and disclose only the minimum necessary, and we never sell it.

**Safeguards.** We protect electronic protected health information as the Security Rule (45 CFR part 164, subpart C) requires of a business associate, with administrative, physical and technical safeguards.

**Telling your practice what went wrong.** We tell your practice's Owners of any use or disclosure of its protected health information that this agreement does not allow, and of any security incident, without unreasonable delay after we discover it. For a breach of unsecured protected health information, we tell them no later than 30 calendar days after we discover it, with the name of each person affected, as far as we can identify them, and what else 45 CFR 164.410 asks for, as we learn it. This paragraph is already notice of the attempts that reach no protected health information, such as pings, port scans and failed sign-ins, and we do not report each one.

**Our subcontractors.** Before a subcontractor creates, receives, keeps or sends protected health information for us, it agrees in writing to the same restrictions and conditions that bind us here. Google Cloud, where DoulaCloud runs and keeps its data, has signed that agreement. The clearinghouse that carries eligibility checks and claims to payers signs it before it carries any.

**Stripe.** We may disclose protected health information to Stripe as a payment processor, only to the extent needed to process a client's payment to your practice, and only the minimum necessary (45 CFR 164.502(b)). Stripe does not act as our subcontractor when it processes a payment, an activity that 42 U.S.C. 1320d-8 excepts from HIPAA's business associate rules (78 FR 5575).

**A client's access, corrections and accounting.** Your practice can see and correct its clients' records in DoulaCloud, and download them, at any time. Where your practice needs something from us to answer a client under 45 CFR 164.524, 164.526 or 164.528, we give it to your practice, make the correction it asks for, or give it what it needs to account for our disclosures, within 5 business days of its asking. When your practice directs us to, we send a copy straight to the client or to the person the client names.

**Your practice's duties that we carry out.** Where we carry out a duty your practice has under HIPAA's Privacy Rule, we do it as the Rule requires of your practice.

**Transactions.** When we send an eligibility check, a claim or another standard transaction for your practice, we comply with 45 CFR part 162, and we require our subcontractors to comply too.

**The Secretary.** We make our internal practices, books and records about protected health information available to the Secretary of Health and Human Services, to determine whether your practice complies with HIPAA.

**Ending the agreement.** If we break a material term of this agreement, your practice may end these terms, and Leaving says how it takes everything with it. However these terms end, your Owners can download the export first. When your practice is deleted, we destroy what Leaving says is erased. That includes your practice's records of care where an Owner has agreed to this agreement in DoulaCloud. We do not return or destroy the records that Leaving says stay, or our backups until they expire. The protections of this agreement continue for any protected health information in them for as long as we hold them, and we use it only for the reason it is kept.

**How it is read.** We are not your practice's agent. This agreement is read so that it complies with HIPAA's rules as amended from time to time, including the Privacy Rule changes published on November 19, 2026 (91 FR 74848).

## When these terms change

We decide for each new version whether the change is material. A material change is a change to what your practice pays, what it gets, or what happens to its data. A corrected typing error is not.

For a material change, we email each Owner at least 30 days before the new version takes effect, and say what changes. After that date, the first Owner who signs in is asked to agree to the new version. Your practice works as usual until then.

A change never applies to a dispute, a claim or a purchase that came before it.

If you do not want to agree to a change, you can leave before it takes effect, with your export and a refund of your unspent purchased Credits.

A change that is not material, such as a clearer sentence or a new postal address, takes effect on the date of its version. The history below records every version.

## Warranty

We work to keep DoulaCloud running and your data safe, and we fix what goes wrong. We cannot promise that it will never be unavailable or never have an error. DoulaCloud is provided as it is, and we give no warranty beyond what these terms say, except where the law does not allow us to leave one out.

Keep your own copy of what matters to your practice. The export is there for that.

## Liability

Neither your practice nor we are responsible to the other for a loss that could not reasonably have been foreseen, or for lost profits or lost business.

Our total liability to your practice for all claims about DoulaCloud is limited to the amount your practice paid us in the 12 months before the claim arose, or $100, whichever is more.

These limits do not apply to a refund we owe you, or where the law does not allow them.

## Disputes

These terms are governed by the law of the State of New York.

A lawsuit about these terms or about DoulaCloud goes to the state or federal courts for Monroe County, New York, and your practice and we both agree to those courts.

Nothing in these terms takes away your right to go to court, on your own or together with others. Before either of us goes to court, we ask that you write to us first, so that we can try to put it right.

## Everything else

These terms and the [Privacy Policy](/privacy) are the whole agreement between your practice and us about DoulaCloud. If a court finds that part of them cannot be enforced, the rest stays in force. If we do not enforce a term at once, we have not given it up.

## Contact us

Email [hello@doula.cloud](mailto:hello@doula.cloud). That address reaches a person.

## Version history

1. December 26, 2026. A material change. Adds a business associate agreement for a practice that is a covered entity under HIPAA, says a practice is covered from its first electronic eligibility check or claim, and says a covered practice does not use Stripe Invoicing, Billing or Tax for its clients. Says that care added for the same birth, up to one year after it, uses no other Credit. Says what happens to Credits when a purchase of them is disputed.
2. October 3, 2026. Not a material change. Writes the name of the product as one word, DoulaCloud.
3. September 29, 2026. Not a material change. First version.

---

## Why each clause says what it says

One row per section, in page order. "Checked" names the code a sentence was read against, where one exists.

| Section | What the clause does | The record or source |
| --- | --- | --- |
| Opening | Names the parties. The agreement is with the Practice, made by its Owner, and not with each Staff member. "Doing business as" is left out because the assumed name is not filed. | ADR-0053 (a Practice agrees through its Owner); ADR-0054 (only an Owner agrees); #403 open. The entity is on the public register, and no formation document is in the repository. |
| Opening | States the date the version takes effect, and points at the history. | ADR-0053 (a version is a date). Printed from `site/src/lib/legal.ts`, which reads `api/internal/legal/history.json`. |
| What DoulaCloud is | Says what is being agreed to, and limits the offer to the United States. | ADR-0027, ADR-0031 and ADR-0033 put every non-US jurisdiction out of scope. |
| What a Credit costs | The fee disclosure the Stripe Connected Account Agreement asks for: "fees imposed by a Stripe Connect Platform … should be made clear to User in User's Platform Provider Agreement". One price, every feature, no subscription, no minimum, no recurring charge. | `signup-agreement-requirements.md` §1, quoting `stripe-platform-production-requirements.md` §3; ADR-0042 (one price, every feature). Checked: `docs/environment.md` "The price of a Credit". The version's own entry in `api/internal/legal` states the price as `CreditPriceCents`, and that is the authority: checkout charges it, and the Stripe Price is matched to it, not the other way round (#1834). `site/src/lib/legalTexts.svelte.spec.ts` fails when this sentence and that entry disagree. |
| What a Credit costs | Care added for a birth that already has care uses no other Credit, up to 365 days after the pregnancy ended. Added on 2026-12-26, the version's own date. | ADR-0090, decided from the founder's words of 2026-12-25. |
| What a Credit costs | Credits do not expire, and the oldest are spent first. | `GLOSSARY.md` **Credit**. |
| What a Credit costs | A rise is emailed 60 days ahead with its reason, never touches a bought Credit, and leaves the old price open until it starts. The 60 days are longer than the 30 days a material change gets, and the longer promise stands. | ADR-0042, "A price rise never touches a bought Credit" and its consequences. |
| What a Credit costs | Stripe takes the payment for Credits, and no card number reaches DoulaCloud. | Checked: the Credit purchase is a Stripe Checkout Session (`api/internal/billing`), and `docs/environment.md` "No PHI reaches Stripe". |
| Refunds | The refund rule, the same in substance as the `/support` copy, under a heading that names it. The Terms are its binding home. | ADR-0042 ("The refund of an unspent Credit is the only guarantee"); #390; ADR-0054. |
| Refunds | A disputed purchase loses its unspent Credits and pauses new engagements until the dispute closes, so a person cannot take the money back and keep the Credits. Care already started is never interrupted. Added on 2026-12-23, before the version's date. | #4320, decided by the founder on 2026-12-23. Checked: `api/internal/billing/dispute.go`. |
| Your practice is the merchant | The Practice is the merchant, and DoulaCloud holds no money. Written so as never to call DoulaCloud a payment facilitator, intermediary or aggregator. | Connect Terms §3.4(b), as `support-page.md` applies it. Checked: `docs/environment.md` "DoulaCloud takes no per-transaction cut: there is no `ApplicationFeeAmount` anywhere". |
| Stripe | Names and links the Stripe Connected Account Agreement, says Stripe captures its acceptance, carries Stripe's model consent to share information, and links Stripe's Privacy Policy. | `signup-agreement-requirements.md` §1: Stripe's hosted onboarding captures the acceptance (verified in the Sandbox on #421), and "You must disclose that to your accounts by providing them with a link to that policy". ADR-0007 (hosted onboarding). |
| Leaving | Export as one archive readable without DoulaCloud, taken before deletion because the export route is not one of the deletion window's exemptions. | ADR-0048 (a Practice can leave at any time with everything she put in, in a form she can read without DoulaCloud; the restore screen says the archive comes first). Checked: `api/internal/export` writes one archive with a README. |
| Leaving | Deletion is the Owner's, from settings, with no call: a 30-day locked window an Owner can restore, a reminder 7 days before the end, then each Client's own details erased and everything kept for a Medicaid claim ([#4609](https://github.com/markgoho/doula-cloud/issues/4609)). | ADR-0031. Checked: `api/internal/practicedeletion/outbox.go`, `api/internal/client/datamap.go`. ADR-0048 refuses a call before deletion. |
| Leaving | Unspent Credits are forfeited when deletion finishes, so the Terms tell her to ask for the refund first. Without this sentence the Terms would promise a refund on leaving that the product does not give. | ADR-0031, "Finalization cascades every Client's own erasure, and forfeits the balance". |
| Leaving | Where an Owner has agreed to the business associate agreement in DoulaCloud, the records of care are erased too, and only amounts, dates and status stay ([#4696](https://github.com/markgoho/doula-cloud/issues/4696)). A practice covered only by what it does elsewhere has agreed to nothing in DoulaCloud, so its records stay and the agreement's protections continue. | ADR-0031, amendment of 2026-12-25 on #4696. Checked: `erase_records_of_care()` in `api/db/migrations`, `claimsagreement.Covered`, `api/internal/client/datamap.go`. |
| Leaving | What stays after deletion, and why: the practice's records of care and of money, locked, and our own records. The same list as the Privacy Policy of 2026-12-26 (#4609; the founder chose this over erasing them, 2026-12-25). | ADR-0031, "What survives finalization, table by table" (the `practices` row is locked, not scrubbed; the ledger's forfeit row); ADR-0022 and ADR-0027 (the activity log stays, a Client's diffs shredded); ADR-0053 (the agreement row survives deletion). |
| Leaving | "Nothing in these terms is there to make leaving cost you more." | ADR-0048, which tests any contract term whose reason is to make leaving cost more. |
| What your practice is responsible for | The line between the tool and the care; the Practice's duty to its Clients about their records; keeping sign-in details private. | The Practice decides about a Client's record (ADR-0027: erasure is an Owner's act on a Client's request). |
| What DoulaCloud must not be used for | A short list, and the right to close a Practice that breaks it, with notice and time to export unless the law or safety forbids. | The time to export follows ADR-0048. |
| HIPAA and insurance billing | A Practice becomes covered the first time it sends a transaction electronically, an eligibility check or a claim among them, through DoulaCloud or any other way and in whatever electronic format, and a cash-only Practice is not covered. The 2026-10-03 version said "first electronic claim"; an eligibility check is itself a covered transaction, and so is a claim status inquiry, so the trigger is named by its class with the two a doula sends as examples. It says "a transaction", not "a standard transaction": the rule keys on the kind of transmission, and a "standard transaction" is one that complies with the standard, so the narrower phrase told a Practice that types a claim into a plan's portal, or sends one in another electronic format, that it was not covered. Corrected on 2026-12-17, before the version started, on the founder's choice (ADR-0053, 2026-12-17 amendment). | 45 CFR 160.103 ("Covered entity" (3): "in connection with a transaction"; "Transaction" (6)); 162.103 ("Standard transaction"); 162.923(b) (direct data entry uses the standard's data content, not its format); 162.1201; CMS Covered Entity Charts, endnote 2. `docs/research/hipaa-role-on-the-claims-route.md`, "The trigger is the first eligibility check, not the first claim". |
| HIPAA and insurance billing | The BAA is part of the Terms, for every Practice, scoped "to the extent your practice is a covered entity", and binds DoulaCloud from the later of this version's date and the day the Practice becomes covered, whether or not an Owner has agreed to this version yet: one start date, so the agreement screen (ADR-0053) and the agreement in Billing setup (#3461) gate what DoulaCloud sends and never when its duties begin. No "tell us": a Practice that already bills Medicaid through ePACES or a plan portal is covered before it says so, and the wording must not wait on it (#3409's comment). | #335, 2026-12-06 and 2026-12-15 (the BAA is in the Terms each Owner accepts); `hipaa-role-on-the-claims-route.md`, "What (A) must contain", scope clause, and "A Practice that is not a covered entity", recommendation. |
| HIPAA and insurance billing | An Owner agrees to the BAA in DoulaCloud before the first eligibility check or claim through DoulaCloud, and DoulaCloud sends none until then. A promise of a server refusal, not a description of a screen. | #3461, "BAA and consent" (refusal points on every eligibility check, enrollment and claim); `hipaa-role-on-the-claims-route.md` (a block, not a warning). ADR-0053 (only an Owner agrees). |
| The Stripe services a covered practice does not use | A covered Practice must not use Stripe Invoicing, Billing or Tax for its Clients or raise an invoice from its own Stripe Dashboard. The comment's "bills insurance, or is otherwise a covered entity" became "is a covered entity", the same trigger as the section before it: a Practice that bills on paper is not covered. Every connected account keeps `Dashboard: full`, so this clause is what closes the one route left. Stripe takes "only the payment", not "only the card payment", because ADR-0076 also takes a bank payment. | ADR-0076, decision 3; #3409's comment of the clause's words; Stripe Service Terms, Stripe Invoicing §3 (last modified 2025-11-18); `docs/research/stripe-invoices-for-a-covered-practice.md`. |
| Business associate agreement | The agreement itself. Each paragraph is one term the regulations require; the table below maps them. | 45 CFR 164.504(e), 164.314(a), 162.923(c); `hipaa-role-on-the-claims-route.md`, "What (A), the Practice's BAA, must contain". |

### The business associate agreement, term by term

Each row is one term `hipaa-role-on-the-claims-route.md` lists for agreement (A), the paragraph that holds it, and the choice made where the rule leaves one.

| Term the rule asks for | Rule | Paragraph | Choice made |
| --- | --- | --- | --- |
| Permitted uses and disclosures; nothing the Practice could not do itself | 164.504(e)(2)(i) | What we may do | The product as the Terms and Privacy Policy describe it, plus eligibility, claims and remittances. "Minimum necessary" (164.502(b)) and "never sell" (164.502(a)(5)(ii)) are stated, though the contract need not repeat them. |
| Management and administration; legal responsibilities; the conditions on a disclosure for them | 164.504(e)(2)(i)(A), (e)(4) | What we may do | Taken, with the written-assurance condition of (e)(4)(ii)(B) in full. Data aggregation is not taken: nothing needs it. |
| No use or disclosure beyond the contract or the law | 164.504(e)(2)(ii)(A) | What we may do | |
| Safeguards; the Security Rule | 164.504(e)(2)(ii)(B); 164.314(a)(2)(i)(A) | Safeguards | |
| Report a use or disclosure not allowed, a security incident, a breach of unsecured PHI | 164.504(e)(2)(ii)(C); 164.314(a)(2)(i)(C); 164.410 | Telling your practice | **30 calendar days** for a breach. 164.410(b) allows 60. The clearinghouse promises DoulaCloud 5 business days (Stedi BAA v2.1), so 30 leaves DoulaCloud about three weeks of its own, and leaves the Practice at least 30 of its own 60 days to tell its Clients (164.404(b)). Unsuccessful attempts are noticed once, in the paragraph, the usual way, because 164.304 counts an attempt as a security incident. |
| Subcontractors bound to the same restrictions | 164.504(e)(2)(ii)(D); 164.502(e)(1)(ii); 164.314(a)(2)(i)(B) | Our subcontractors | Names Google Cloud, whose BAA is in force since 2026-10-05 (#546). The clearinghouse is named by role and promised, not claimed: Stedi's BAA is accepted at its production upgrade, which has not happened (ADR-0054: true as built). |
| Disclosure to Stripe as a payment processor | 164.502(a)(3); 164.506(c)(1); 42 U.S.C. 1320d-8; 78 FR 5575 | Stripe | The clause recorded on #335 (from #3411 and ADR-0076), with "a card payment" widened to "a client's payment" for ADR-0076's bank payment, "Stripe, Inc." made "Stripe" because a US connected account's contracting Stripe entity is not fixed here, and "is not our subcontractor" made "does not act as our subcontractor when it processes a payment", which claims only the payment exception and not a view of Stripe's own status. |
| Access, amendment, accounting of disclosures | 164.504(e)(2)(ii)(E)–(G); 164.524, 164.526, 164.528 | A client's access | **5 business days.** The amended Privacy Rule (91 FR 74848; compliance 2027-07-19) gives the Practice 15 calendar days to answer an access request; 5 business days leaves it more than half. A copy goes straight to the Client or their designee on the Practice's direction, as amended 164.502(a)(4)(ii) allows. Most of it is self-serve: Staff see and correct a record, and an Owner downloads the export. |
| Carry out a Privacy Rule duty the way the Practice must | 164.504(e)(2)(ii)(H) | Your practice's duties | |
| Books and records to the Secretary | 164.504(e)(2)(ii)(I) | The Secretary | |
| Comply with Part 162 and flow it down | 162.923(c) | Transactions | |
| Termination on a material violation | 164.504(e)(2)(iii) | Ending the agreement | No cure period, though the rule allows one: the Practice can end the Terms at once, and leaving already costs nothing (ADR-0048). |
| Return or destroy at termination; protections continue where infeasible | 164.504(e)(2)(ii)(J) | Ending the agreement | Return is ADR-0048's export, destruction is ADR-0031's erasure cascade. However the Terms end, including when DoulaCloud closes a Practice under the misuse section, the Owners can download the export first. It says plainly what is not destroyed: the records Leaving lists as staying, and backups until they expire. Where an Owner has accepted the agreement in DoulaCloud, the records of care are destroyed too (#4696). Until #4609 the clause said every client's record was erased, which the product does not do. |
| Scope | Inference, after Stedi's BAA v2.1 | HIPAA and insurance billing | "Only to the extent your practice is a covered entity", so one text sits in every Practice's Terms without calling a cash-only Practice covered. |
| Independent contractor, not agent | 164.402 and 164.404(a)(2) (discovery by an agent is imputed); 45 CFR 160.402(c) | How it is read | Stated, so a breach DoulaCloud discovers is not taken as discovered by the Practice on the same day. |
| Written to the amended Privacy Rule | 91 FR 74848 (2026-11-19); amended 164.532(e) | How it is read | An agreement signed after 2026-11-19 gets none of the transition grace, so it is written to the amended rule from the start. |
| When these terms change | DoulaCloud decides materiality; the definition of material; 30 days' email notice; the first Owner at next sign-in is asked; the Practice works as usual. | ADR-0053. `changed-terms-notice-and-assent.md` §1 (_Douglas_: posting alone does not bind), Determination (direct notice, 30 days). |
| When these terms change | No retroactive effect on a dispute, a claim or a purchase; she can leave first with her export and her refund. No "at any time", and no duty to check the page. | `changed-terms-notice-and-assent.md` §4 (_Harris v. Blockbuster_: a change power with no savings clause, no notice period and no way to leave is illusory); §6 (Stripe's "check the page regularly" sentence is what _Douglas_ rejects). |
| Warranty | Plain words, no capitals-only paragraph, and the export named as her backup. | Spec #1556, "Warranty and liability, in plain words". |
| Liability | Excludes unforeseeable and consequential loss; caps liability at 12 months' fees or $100; never caps a refund owed. The $100 floor keeps the cap from being zero for a Practice that has paid nothing yet. | Spec #1556. The refund carve-out keeps ADR-0042's guarantee whole. |
| Disputes | New York law; the state or federal courts for Monroe County; no clause that takes away a court or a claim brought together with others, said in words that never use the word "arbitration". | ADR-0054, decided by the founder on 2026-09-28. The spec fails if "arbitration" appears. |
| Everything else | Whole agreement with the Privacy Policy; severability; no waiver by delay. | Ordinary contract terms, kept short. |
| Contact us | An address that reaches a person. No postal address yet. | #402 open; when it lands, a new version that is not material adds the address. |
| Version history | Every version, its material flag and one line of what changed. | ADR-0053; `site/src/lib/legal.ts`. |
