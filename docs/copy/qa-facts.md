# What the Q&A may say about DoulaCloud

<!-- The Facts file (#4569, ADR-0085). The Q&A at /ask answers from these lines and the site's published pages, and from nothing else. Each line is one fact a doula could check, and the comment after it names the files on trunk it was checked against, never another copy document. `app/src/lib/qaFacts.usage.spec.ts` fails on a line with no source and on a source that is gone. The comments are taken out before a model reads the file. -->

<!-- A thing no line and no page mentions gets "the site doesn't say", so a missing feature a doula would ask about needs a line in "What it does not do today". Work behind a Flag is "not today" until the Flag is removed. A change here goes through copy review (docs/agents/copy-review.md), and the test set in qa-questions.md is run again. -->

## What DoulaCloud is

- DoulaCloud is software for running a doula practice, for one doula or a team. <!-- source: site/src/routes/+page.svelte, api/internal/staffauth/invite.go -->
- DoulaCloud runs in the browser, on a phone or a computer, and you can add it to a phone's Home Screen. <!-- source: app/static/manifest.webmanifest, site/src/routes/support/+page.svelte -->
- DoulaCloud is for practices in the United States. <!-- source: site/src/lib/legalTexts/TermsOfService20261226.svelte -->
- DoulaCloud keeps its data in the United States, on Google Cloud. <!-- source: terraform/cloud_sql.tf, site/src/lib/legalTexts/PrivacyPolicy20261226.svelte -->

## Who builds it

- Mark builds DoulaCloud in Rochester, New York. <!-- source: site/src/routes/+page.svelte -->
- Mark builds and runs DoulaCloud alone. <!-- source: docs/adr/0049-doula-cloud-is-one-person-by-design-and-no-night-needs-him.md -->

## What it does today

### Clients and care

- A practice writes its contract once, and each client signs it online. The person who sent it gets an email when the client signs. <!-- source: api/internal/contracts/template.go, api/internal/contracts/sign.go, api/internal/staffnotice/staffnotice.go -->
- A practice can email a client a reminder about an unsigned contract, once a day at most. <!-- source: api/internal/contracts/remind.go -->
- A practice writes the birth plan. The client can read it and download it as a PDF, but can't change it. A client can send the practice a message asking for a change. <!-- source: api/internal/plans/instance.go, api/internal/plans/pdf.go, api/internal/plans/mount.go, api/internal/message/create.go -->
- A practice can choose the questions on its birth plans. <!-- source: api/internal/plans/template.go -->
- A practice schedules visits and keeps notes on each one. <!-- source: api/internal/visit/schedule.go, api/internal/visit/notes.go -->
- A client can ask for a visit, and the practice adds it to the schedule. <!-- source: api/internal/visitrequest/portal.go, api/internal/visitrequest/answer.go -->
- A practice can add its own questions to a client's record. <!-- source: api/internal/clientfieldtemplate/template.go -->
- A client signs in from a link in an email and sees the contract, birth plan, visits, messages and invoices. <!-- source: api/internal/portalinvite/invite.go, app/src/routes/portal/(authenticated)/engagements/[engagementId]/+page.svelte -->
- A client can share the birth plan and visits with one support person. <!-- source: api/internal/supportperson/supportperson.go -->
- A practice and its client write to each other in one thread for each birth, and can attach a picture or a PDF. <!-- source: api/internal/message/create.go -->
- A client gets an email about a new contract. Once a client accepts the practice's invitation, the client also gets an email about a new invoice, and when an upcoming visit is added or its day or time changes. A client can also turn on browser notifications for new messages. <!-- source: api/internal/visitrequest/notice.go, api/internal/visit/create.go, api/internal/visit/schedule.go, api/internal/contractnotice/contractnotice.go, api/internal/invoicenotice/invoicenotice.go, api/internal/push/recipient.go -->
- A practice can put a request link on its website. A family opens it and sends a name and an email address. <!-- source: api/internal/requestlink/requestlink.go, api/internal/consultationrequest/handler.go -->

### Working with other doulas

- For each birth, the On call screen shows who is on call and which days nobody is. <!-- source: api/internal/oncall/roster.go, api/internal/oncall/coverage.go -->
- Two doulas can share a birth's on-call days, as a primary and a backup or by alternating nights or weeks. <!-- source: api/internal/oncall/days.go, app/src/lib/onCallDays.ts -->
- A practice offers a birth to another doula, who accepts or declines. <!-- source: api/internal/offer/create.go, api/internal/offer/decide.go -->
- To add a doula, employee or contractor, an owner or admin sends an invitation by email. <!-- source: api/internal/staffauth/invite.go -->
- A contractor sees only the births that contractor has accepted, and the pay agreed for each one. A contractor who is also an owner or an admin sees every client in the practice. <!-- source: api/internal/offer/list.go, docs/adr/0008-employment-type-gates-the-practice-attachment-gates-the-engagement.md -->
- A contractor can't see the price on a client's contract or the amounts on the invoices, unless that contractor is also an owner or an admin. <!-- source: api/internal/payments/invoice.go, api/internal/contracts/price.go -->
- A practice records what it paid a contractor, by what method and on what day. <!-- source: api/internal/feepayment/feepayment.go -->

### Money from clients

- A client pays an invoice by card or from a bank account, and the money goes to the practice's own Stripe account. <!-- source: api/internal/payments/client_pay.go, api/internal/payments/connect.go -->
- DoulaCloud doesn't take a cut of what a client pays. Stripe charges the practice its fee on each payment. <!-- source: api/internal/payments/client_pay.go, site/src/routes/pricing/+page.svelte -->
- A practice can record a check, cash or bank transfer against an invoice. <!-- source: api/internal/payments/manual_payment.go -->
- A practice can bill a contract's price in one payment, in 2 or 3 equal payments, or as a first payment and the rest. Each is an invoice with its own due day. <!-- source: app/src/lib/invoicePlan.svelte.ts, api/internal/payments/payment_schedule.go -->
- DoulaCloud can email a client a reminder 3 days before an invoice is due, 3 days after if it isn't paid, or both. The practice chooses, and can also send a reminder by hand. A paid invoice gets none. A client gets at most one email a day about paying. <!-- source: api/internal/invoicereminder/invoicereminder.go, api/internal/payments/remind.go -->
- A practice can make a superbill, an itemized receipt that a client can send to an insurer. <!-- source: api/internal/superbill/issue.go, api/internal/superbill/portal.go -->

### A practice's records

- An owner can download the practice's records as one ZIP file. It includes spreadsheets (CSV), signed contracts as PDFs, and the files attached to messages. <!-- source: api/internal/export/entities.go, api/internal/export/storedfiles.go -->
- An owner can delete the practice without a call. The owner has to download the practice's records first, and can undo the deletion for 30 days. <!-- source: api/internal/practicedeletion/deletion.go -->
- With no signal, you can still read the records of the clients you're caring for. Your phone or computer keeps an encrypted copy. <!-- source: app/src/lib/deviceCopy.ts, app/src/lib/deviceStore.ts -->
- With no signal, you can add a visit, write its notes, change its day, time or place, and write a message. Your phone or computer keeps an encrypted copy. Once the signal is back and you have DoulaCloud open, your visits are saved and your messages are sent. <!-- source: app/src/lib/unsentWrites.svelte.ts, app/src/lib/deviceStore.ts -->
- Every connection to DoulaCloud is encrypted, and Google Cloud encrypts the data it stores. <!-- source: site/src/lib/legalTexts/PrivacyPolicy20261226.svelte -->
- Each person at a practice can turn on a second step for signing in, a code from an authenticator app. <!-- source: app/src/lib/mfaChallenge.ts, site/src/lib/legalTexts/PrivacyPolicy20261226.svelte -->
- If HIPAA covers a practice, DoulaCloud signs a business associate agreement (BAA) with it. The agreement is in the Terms of Service, which every practice that signs up agrees to. <!-- source: site/src/lib/legalTexts/TermsOfService20261226.svelte -->

## What it does not do today, and what it does instead

- DoulaCloud has no app in an app store. It runs in the browser. <!-- source: app/static/manifest.webmanifest, site/src/routes/support/+page.svelte -->
- A client can't book a visit or a consultation. A client asks for a visit, and the practice adds it to the schedule. <!-- source: api/internal/visitrequest/visitrequest.go -->
- A client can't fill in an intake form. The practice fills in the client's record. <!-- source: api/internal/client/create.go, api/internal/consultationrequest/handler.go -->
- DoulaCloud doesn't send text messages. A client gets emails, and can turn on browser notifications. <!-- source: api/internal/push/push.go, app/src/lib/contactDetails.ts -->
- DoulaCloud doesn't send a client a reminder before a visit. A client who has accepted the practice's invitation gets an email when an upcoming visit is added or its day or time changes. <!-- source: api/internal/visitrequest/notice.go, api/internal/visit/schedule.go -->
- DoulaCloud doesn't sync with Google Calendar or any other calendar. Visits are on DoulaCloud's own Schedule screen. <!-- source: api/internal/visit/practice_list.go, app/src/routes/practices/[practiceId]/schedule/ScheduleScreen.svelte -->
- DoulaCloud doesn't track contractions. A doula can write them in a visit's notes. <!-- source: api/internal/visit/notes.go -->
- DoulaCloud has no video calls. A doula makes the call in another app and keeps the visit in DoulaCloud. <!-- source: api/internal/visit/create.go, api/internal/visit/type.go -->
- DoulaCloud has no security certification, such as SOC 2. <!-- source: docs/compliance/risk-analysis.md, docs/compliance/security-policies.md -->
- DoulaCloud doesn't import clients from another tool. A practice adds each client. <!-- source: api/internal/client/create.go, app/src/routes/practices/[practiceId]/clients/new/name/+page.svelte -->
- DoulaCloud's screens are in English only. <!-- source: app/src/app.html -->
- Only part of DoulaCloud works offline. With no signal, you can't add a client, send a contract or an invoice, record a payment, or attach a file to a message. You can still read the records of the clients you're caring for, write visit notes and write messages. <!-- source: app/src/lib/unsentWrites.svelte.ts, docs/adr/0059-going-offline-is-adopted-for-its-principles-and-the-app-is-offline-maybe-by-launch.md -->
- DoulaCloud doesn't add a late fee to an unpaid invoice. The practice sees which invoices are overdue. <!-- source: api/internal/overdue/overdue.go, api/internal/payments/client_pay.go -->
- DoulaCloud doesn't pay doulas. A practice pays its doulas itself and can record what it paid a contractor. <!-- source: api/internal/feepayment/feepayment.go -->
- DoulaCloud doesn't make tax forms, such as a 1099. The practice has its record of what it paid each contractor. <!-- source: api/internal/feepayment/feepayment.go -->
- DoulaCloud's Medicaid billing is built for New York Medicaid. It isn't on for any practice today. Mark turns it on for one practice at a time after DoulaCloud opens, and a practice that wants it can write to hello@doula.cloud. <!-- source: docs/flags.md, api/internal/medicaidbilling/medicaidbilling.go -->
- With Medicaid billing on, a practice checks a client's coverage, starts a claim from the visits, sends it to New York Medicaid, and sees whether it was paid or denied. Claims and coverage checks are included in the price of a Credit. Each doula has to be enrolled in New York Medicaid. <!-- source: api/internal/claim/claim.go, GLOSSARY.md -->
- DoulaCloud doesn't send claims to Medicaid in another state. A doula who bills Medicaid in another state can tell Mark which one at hello@doula.cloud. <!-- source: api/internal/claim/rules.go -->
- DoulaCloud doesn't send claims to a private insurer. A practice can make a superbill, and the client sends it to the insurer. <!-- source: docs/flags.md, api/internal/medicaidbilling/medicaidbilling.go, api/internal/superbill/issue.go -->
- DoulaCloud doesn't connect to an AI assistant. <!-- source: docs/flags.md, api/internal/assistant/assistant.go -->
- After a practice erases a client, the practice's ZIP file leaves out that client's signed contracts and message attachments. <!-- source: api/internal/export/storedfiles.go -->

## What is intended

<!-- Only a line the founder has approved, one by one, and never a date (ADR-0085). None is approved yet, so the Q&A says nothing about plans. -->

## Price

- One Credit costs $20 and covers one birth, however many babies, with the visits before and after it. <!-- source: site/src/lib/legal.ts, api/internal/billing/creditprice.go -->
- Sales tax is added where it applies. <!-- source: api/internal/billing/purchase.go -->
- Birth care and postpartum care for the same birth use one Credit together, even when the client asks for the postpartum care after the birth. Care can be added up to one year after the birth, also when the care had ended. <!-- source: docs/adr/0090-one-birth-is-one-engagement-and-later-care-for-it-is-added-to-the-contract.md -->
- A practice sets how many weeks its care usually runs after a birth, from 1 to 52. It starts at 6 weeks for birth care and 12 weeks for postpartum care, and an owner or an admin can change it for one client. It's a guide: nothing closes when the time is up, and it never uses a Credit. Care can start as early in the pregnancy as the practice likes. <!-- source: api/internal/carelength/handlers.go, docs/adr/0090-one-birth-is-one-engagement-and-later-care-for-it-is-added-to-the-contract.md -->
- An owner or an admin adds the later care to the signed contract, at one price or by the hour. It counts once the client signs for it online. <!-- source: docs/adr/0090-one-birth-is-one-engagement-and-later-care-for-it-is-added-to-the-contract.md -->
- Postpartum care sold on its own uses one Credit. A past client's next baby uses another. <!-- source: site/src/lib/legalTexts/TermsOfService20261226.svelte, api/internal/engagement/kind.go -->
- Adding a client uses no Credit. Adding care for a birth uses one, and so does adding postpartum care sold on its own. The Credit is used the day the care is added, which can be months before the birth. <!-- source: api/internal/client/create.go, api/internal/engagementrequest/approve.go, api/internal/billing/billing.go -->
- A new practice gets three free Credits, once. You don't need a card until you buy a Credit. <!-- source: api/internal/staffauth/signup.go, site/src/lib/legalTexts/TermsOfService20261226.svelte -->
- There's no monthly fee. A practice that takes on nobody in a month pays nothing that month. <!-- source: site/src/lib/legalTexts/TermsOfService20261226.svelte -->
- Adding a doula to a practice doesn't change the price. <!-- source: api/internal/billing/billing.go -->
- A Credit includes every feature. <!-- source: site/src/routes/pricing/+page.svelte -->
- The price isn't a percentage of what a practice charges. <!-- source: api/internal/billing/creditprice.go -->
- Credits don't expire. <!-- source: site/src/lib/legalTexts/TermsOfService20261226.svelte -->
- You can get a refund on a Credit you bought and haven't used, at the price you paid, for three years after you buy it. <!-- source: api/internal/billing/refund.go -->
- If you delete your practice, you lose any Credits you haven't used. If you want a refund, ask for it before you delete the practice. <!-- source: site/src/lib/legalTexts/TermsOfService20261226.svelte -->
- Free Credits and used Credits aren't refunded. <!-- source: api/internal/billing/refund.go -->
- If the price of a Credit rises, each owner gets an email at least 60 days before. A rise doesn't change a Credit already bought. <!-- source: site/src/lib/legalTexts/TermsOfService20261226.svelte -->
- There's no discount for buying several Credits. <!-- source: api/internal/billing/purchase.go -->

## Beta

- DoulaCloud opens in January 2027 as a beta. <!-- source: site/src/routes/+page.svelte -->
- The beta has no end date. <!-- source: docs/adr/0067-credits-arrive-with-each-doula-who-takes-an-engagement-and-beta-has-no-end-date.md -->
- You can join the waitlist on the home page. <!-- source: site/src/routes/+page.svelte, site/src/lib/components/WaitlistCard.svelte -->

## Where to ask

- If you email hello@doula.cloud, you're emailing Mark. <!-- source: site/src/routes/support/+page.svelte, docs/adr/0049-doula-cloud-is-one-person-by-design-and-no-night-needs-him.md -->
