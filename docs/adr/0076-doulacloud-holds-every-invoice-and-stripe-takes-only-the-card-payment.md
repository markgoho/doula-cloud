# DoulaCloud holds every Invoice, and Stripe takes only the card payment

Status: accepted, 2026-12-13. Decided on [Client payments leave Stripe Invoicing: DoulaCloud holds the invoice, Stripe takes the card payment (#3411)](https://github.com/markgoho/doula-cloud/issues/3411), specified in [#3417](https://github.com/markgoho/doula-cloud/issues/3417), recorded by [#3422](https://github.com/markgoho/doula-cloud/issues/3422), under [Insurance/Medicaid billing (#335)](https://github.com/markgoho/doula-cloud/issues/335). The finding behind it is `docs/research/stripe-invoices-for-a-covered-practice.md` ([#3408](https://github.com/markgoho/doula-cloud/issues/3408)).

Until now DoulaCloud sent a Client's bill through Stripe Invoicing. Stripe held one Customer per Client with her name and email, the Invoice with its line description and due date, and the Practice's by-hand payments as out-of-band payments and credit notes. Once a Practice is a HIPAA covered entity, that is protected health information: a Client's name and email, an amount and a due date, from a health care provider (45 CFR 160.103). Stripe's Invoicing terms forbid it ("User must not, and must ensure that its Connected Accounts (if applicable) do not, use the Stripe Invoicing Services in connection with Protected Health Information", Stripe Service Terms, Stripe Invoicing §3, last modified 2025-11-18), Stripe Billing, Tax and Revenue Recognition carry the same bar, and Stripe signs no BAA. HIPAA treats sending the bill and keeping the receivable as accounts receivable work, which needs a BAA (78 FR 5575; 65 FR 82495). Only the card payment is exempt (§1179; 65 FR 82476). A Practice can be covered before it tells DoulaCloud, and the pilot agency already bills Medicaid electronically (#802).

**DoulaCloud holds every Invoice for every Practice: its number, its due day, its delivery to the Client, payments and refunds made by hand, and its whole history. Stripe takes only the card payment, a PaymentIntent created as a direct charge on the Practice's connected account that carries an amount and a currency and nothing else. Stripe gets only what moving the money needs, and no Stripe product whose terms bar PHI (Invoicing, Billing, Tax, Revenue Recognition) ever carries a Client. One setup serves every Practice, covered or not.**

## The decisions

### 1. One setup for every Practice, not a second one for covered Practices

Only a covered Practice must change. Nothing branches on whether a Practice is covered, for four reasons ([#3411](https://github.com/markgoho/doula-cloud/issues/3411), decided 2026-12-13):

1. A Practice can be covered before it tells DoulaCloud.
2. Invoices sent through Stripe Invoicing before a Practice's first eligibility check stay in Stripe afterward, under one Customer per Client.
3. Two rails means every webhook, refund and reconciliation path branches on a fact that can change mid-Engagement.
4. There are no users or data to migrate before January 2027.

The cost is that DoulaCloud delivers the bill for every Practice, which settles [#946](https://github.com/markgoho/doula-cloud/issues/946) in favor of DoulaCloud delivering, in both billing modes.

Rejected: **a second rail only for covered Practices.** It is cheaper to build the day it ships and dearer from then on, and the fact that selects it is one DoulaCloud learns late.

### 2. What Stripe is sent

The card leg is one PaymentIntent per Invoice, created on the Practice's connected account when the Client first opens the pay screen. The port method takes the account, the amount in cents, the currency and an idempotency key derived from the Invoice id, and has no parameter through which a name, email, description, Customer or metadata could be passed. The adapter sets no `customer`, `description`, `receipt_email`, `metadata`, `application_fee_amount`, `transfer_data` or `on_behalf_of`. The Client pays through the Payment Element the portal already loads. DoulaCloud prefills no billing details: whatever the Payment Element asks for, the Client types into Stripe's own form, which is the consumer-conducted card transaction HHS says needs no business associate contract (65 FR 82476, 82571).

A card refund is a Refund against that PaymentIntent. A payment or refund made by hand is recorded only in DoulaCloud and sends Stripe nothing. The receipt a Client gets is DoulaCloud's, not Stripe's. [ADR-0007](0007-connect-account-state-is-two-capabilities-and-a-requirements-list.md)'s five money-flow constraints hold unchanged: the charge is direct, there is no application fee, nothing rests with the platform, and the Practice stays the merchant of record. The connected account's display name, statement descriptor, MCC and profile are unchanged, and so are the platform's own Credit purchases, which are DoulaCloud billing a Practice and keep their platform Customer.

### 3. Dashboard: full stays, and the Terms close the route

Every connected account keeps `Dashboard: full`, so an Owner can still raise a Stripe invoice from her own Dashboard. The Invoicing terms make the platform "ensure" its connected accounts do not use Invoicing with PHI, and removing DoulaCloud's own calls does not do that by itself. The Terms forbid a Practice that bills insurance from raising Stripe invoices, or using Stripe Billing or Tax, for its Clients ([#3409](https://github.com/markgoho/doula-cloud/issues/3409)), and the Connect webhook acts only on PaymentIntent and Refund events, so an Invoice event from a Practice's own Dashboard can never change a DoulaCloud Invoice.

Rejected: **an Express dashboard.** A Stripe-hosted Express dashboard would remove the hand-raised-invoice route, but it moves negative-balance liability for the connected account to the platform, which DoulaCloud's money posture ([ADR-0007](0007-connect-account-state-is-two-capabilities-and-a-requirements-list.md), `docs/research/money-transmission-posture.md`) is built to avoid. A contract clause closes the one route that remains, and the Dashboard type is out of scope of this decision.

### 4. The BAA clause

The Practice's business associate agreement with DoulaCloud (#3379's (A), owed with claims billing in #335) carries this clause:

> DoulaCloud may disclose protected health information to Stripe, Inc. as a payment processor, only to the extent needed to process a card payment on the Practice's behalf, and limited to the minimum necessary (45 CFR 164.502(b)). Stripe is not a subcontractor of DoulaCloud under this agreement, because processing a consumer's card payment is a payment activity that 42 U.S.C. 1320d-8 excepts from the business associate provisions (78 FR 5575).

DoulaCloud makes the call as the Practice's business associate, so the contract has to permit it (164.502(a)(3)). It can: the Practice itself may disclose for its own payment (164.506(c)(1)), and the contract may not authorize more than the Practice could do (164.504(e)(2)(i)). The clause is posted on #335, and the Terms clause on #3409.

### 5. Billing mode keeps a narrower meaning

Billing mode decides one thing: whether the Client is offered card payment. Each Invoice records the billing mode it was raised under, fixed at raising, in place of "a NULL Stripe invoice id means by hand". The pay, reverse and refund rules read the Invoice's own mode, never the Practice's current one, so a Practice that changes from by card to by hand does not strand a Client who is mid-payment.

### 6. Raising an Invoice is one local transaction

It claims the Practice's next number from the one per-Practice sequence (INV-0001, INV-0002, ...) for every Invoice, writes the Invoice `open` with its due day under [ADR-0038](0038-overdue-is-derived-and-notifies-nobody.md)'s rules, records `invoice_raised` Activity, and enqueues the Client's Notification. It makes no Stripe call. The `draft` status and the abandon-draft path existed only for Stripe's create-then-finalize and go. Stripe's own invoice number, the hosted invoice URL and the Stripe invoice id are dropped from the schema and every DTO.

### 7. Reversing a Payment is no longer by hand only

A by-hand Payment is reversed as a DoulaCloud-only act on any Invoice, whichever way the Practice bills, so a bounced check puts the Invoice back to Not yet paid. A card Payment is never reversed, only refunded. Recording a Payment by hand, voiding or writing off first looks at the Invoice's stored PaymentIntent: one that is processing or has succeeded refuses the act ("A payment is on its way"), and one still unfinished is canceled, carrying only its id.

### 8. Notifications and webhooks

A Client gets a content-free Practice Notification ([ADR-0009](0009-notification-is-one-term-two-voices-keyed-by-recipient.md)'s rule: no Client name, no amount, no Practice name, one link) when an Invoice is raised and when a card payment arrives. A third goes out only when the Practice asks for it, a reminder about an unpaid Invoice ([ADR-0043](0043-a-date-is-a-trigger-only-when-someone-set-it.md), amended 2026-12-25). There is no overdue mail, as [ADR-0038](0038-overdue-is-derived-and-notifies-nobody.md) holds. The Connect destination acts on `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.processing`, `payment_intent.canceled` and `refund.created`, finds each Invoice by its stored PaymentIntent id and the connected account, and never by Stripe metadata.

## What this replaces and amends

- **Replaces** [ADR-0007](0007-connect-account-state-is-two-capabilities-and-a-requirements-list.md)'s "The Invoice leg stays on v1 APIs" paragraph. There is no Invoice leg at Stripe.
- **Replaces** [ADR-0038](0038-overdue-is-derived-and-notifies-nobody.md)'s Stripe-specific parts: Stripe's `due_date`, the hosted-invoice gap, and "Stripe is sent that exact instant". The due day, the derivation of Overdue and the payment terms stand.
- **Amends** [ADR-0027](0027-erasure-redacts-in-place-and-shreds-the-key.md): a Client has no Stripe Customer, so Erasure has nothing at Stripe to delete or redact, and the Stripe Customer delete and Redaction Job acts go with it.
- **Amends** [ADR-0008](0008-employment-type-gates-the-practice-attachment-gates-the-engagement.md)'s write-table row for reversing a Payment: it reaches every Invoice, not only a by-hand one. The seat is unchanged, Owner and Admin.

## Consequences

- The build tickets of #3417 remove the per-Client Stripe Customer table, the Customer, Invoice, finalize, credit-note and redaction port methods, and the simulation clock's use of a Stripe test clock bound to a Customer. Pre-launch, so the migration drops columns and enum values outright.
- A test on the Stripe port fails if any Client-payment path creates a Customer, Invoice, invoice item or credit note, or sends a Client's name, email or a line description. An adapter test asserts the parameters of the PaymentIntent and the Refund.
- A Refund issued from a Practice's own Dashboard still reaches the record, marked as issued from Stripe.
- A later wish to send Stripe anything more about a Client is a new decision, and #335 is where a payer's or a clearinghouse's data is decided.

## Amendment, 2026-12-14: card and bank (ACH) only, set by DoulaCloud

Decided by the founder on [#3446](https://github.com/markgoho/doula-cloud/issues/3446), after the #3429 Sandbox walk showed the Payment Element offering Card, Bank, Cash App Pay, Affirm and Klarna. The PaymentIntent had been created with `automatic_payment_methods`, so Stripe offered whatever each connected account had turned on.

**The PaymentIntent is created with `payment_method_types` exactly `card` and `us_bank_account`, for every Practice, and a Practice does not manage that in its own Stripe Dashboard.** Decision 2's list of what the adapter sets is otherwise unchanged: no `customer`, `description`, `receipt_email`, `metadata`, `application_fee_amount`, `transfer_data` or `on_behalf_of`. Every connected account requests the `ach_debit_payments` merchant capability (v1's `us_bank_account_ach_payments`) when it is created.

**What a bank payment sends Stripe that a card payment does not.** Stripe's form collects the account holder's name and email for a bank payment, because ACH rules require them. That goes past decision 2's "an amount and a currency and nothing else". It is attached to the PaymentMethod on the connected account, not to a Customer or an Invoice, so it is not Stripe Invoicing and the PHI bar in Stripe's Invoicing terms does not reach it. It is a consumer-conducted funds transfer, the payment activity HIPAA excepts (42 U.S.C. 1320d-8; 78 FR 5575, "conducting a funds transfer"). The Client types both into Stripe's own form, and DoulaCloud prefills neither, as for a card.

**Why not the rest.** Affirm and Klarna are credit products that collect a Client's name, email and phone, which goes beyond payment processing, and what leaves DoulaCloud about a Client is DoulaCloud's decision, not a Dashboard toggle. Cash App Pay and every other method are out to keep one known set: every Client sees the same form and the webhook paths stay finite. Fees point the same way, about $5 for ACH (0.8%, capped at $5) against about $35 by card on a $1,200 package.

A bank payment is `processing` for days. The Invoice stays `open` with `payment_processing_since` set, and the Client reads "Your payment is on its way". A bank debit that bounces afterward sets `payment_failed_at`, and the Client reads that nothing was taken and she can pay again. Staff see both on the Engagement's Activity, and a by-hand settlement is refused while a payment is processing (decision 7).
