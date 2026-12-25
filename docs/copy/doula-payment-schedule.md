# `/doula-payment-schedule`: getting paid

**Written 2026-12-25 under [ADR-0088](../adr/0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md).** The founder has not read it aloud yet.

**The reader:** a solo birth doula, alone or with a backup. **Where the page starts:** feels the problem. **Where it ends:** ready to try it, at the waitlist until DoulaCloud opens and at signup from then.

The price is printed from `creditPrice` in `site/src/lib/legal.ts`, never typed.

**The voice.** The founder's, in the first person. No pronoun stands for a doula or a Client.

**Why this address.** It says what the page is about in words a doula might search for. No search data has been read for it.

## What the page may say, checked against trunk on 2026-12-25

| The fact | Where it was read |
|---|---|
| A retainer at signing and the rest between 34 and 38 weeks is what many doulas do. It answers the question a doula brings to a search, before the page says anything about software | The founder's private reading of what doulas say in public, 2026-12-25, as shared practice and with nobody quoted |
| Two to twelve invoices are set up in one step on a signed Contract, each with an amount and a due day, by an owner or admin | `GLOSSARY.md`, **Payment schedule**; `api/internal/payments/payment_schedule.go` |
| A due day is a date, or a week of pregnancy from 20 to 42 worked out from the due date | `api/internal/payments/invoice_due.go` |
| One email tells the client about all of them. It gives no amount, no client name and no practice name | `api/internal/invoicenotice/invoicenotice.go` |
| The client pays by card or from a bank account, on the practice's own Stripe account, and DoulaCloud takes no cut | `api/internal/payments/client_pay.go`; `docs/copy/pricing-page.md` |
| Stripe asks about the business and reviews it before payments are on | `docs/journeys/solo-birth-doula.md`, Stage 7 |
| A check, cash or bank transfer is recorded by hand | `api/internal/payments/manual_payment.go` |
| Late invoices are listed on the first screen, with the days late | `app/src/lib/overview.ts` |
| Nothing is emailed about a late or coming invoice | [ADR-0038](../adr/0038-overdue-is-derived-and-notifies-nobody.md) |
| A payment is an invoice's whole amount | `GLOSSARY.md`, **Invoice** |
| A client whose care Medicaid pays for can't have a payment schedule. Left off the page | `GLOSSARY.md`, **Payment schedule** |

## Other strings

| Where | Words |
|---|---|
| `<title>` | Doula payment schedules and invoices — DoulaCloud |
| Meta description | Set every payment for a birth at once, such as a retainer now and the rest at 36 weeks. DoulaCloud is software for running a doula practice, and it opens in January 2027. |

## On the day DoulaCloud opens

| Here | From that day |
|---|---|
| ", and it opens in January 2027" in the first screen | Cut. The button becomes **Take my first three births free**, to signup |
| The waitlist panel | Heading "Try it on your next three births". "You can set up your practice without a credit card. Add your next client and start there." The same button |
| ", and it opens in January 2027" in the meta description | Cut |

---

# Asking to be paid shouldn't feel like begging

You typed the text about the balance at 11 p.m., and then you deleted it. You'll see your client on Thursday, so you'll bring it up then.

It's easier to talk about money once, on the day you both sign. That day, you set every payment in DoulaCloud, and when each one is due. Your client gets one email about all of them.

DoulaCloud is software for running a doula practice, and it opens in January 2027.

**[Join the waitlist]**, to the form at the foot of the page.

## Ask once, at the start

Money is hardest to bring up a few weeks before the birth, with someone whose living room you've been sitting in. 

Many doulas ask for a retainer when the contract is signed, and the rest between 34 and 38 weeks.

Say your fee is $1,200. You could set $400 due now and $800 due at 36 weeks. DoulaCloud uses the due date to work out which day that is.

You can set 2 to 12 payments for a birth, each due on a date or in a week of pregnancy, from 20 weeks to 42. Each one is its own invoice, next to the contract and the birth plan.

## When a payment is late

When you sign in, the first screen lists late invoices and how many days late each one is.

DoulaCloud doesn't send your client a reminder, before the due day or after it. You'd still write that text yourself. Your client will already have the amount and the day it was due.

## What your client gets

Your client gets one email with a link to the new invoices, and signs in to see each amount and the day it's due. Your client pays there, by card or from a bank account.

The email doesn't give the amount or your name, in case someone else reads it. Tell your client to expect an email from DoulaCloud.

## Where the money goes

What your client pays in DoulaCloud goes to your own Stripe account. You connect it once, and Stripe asks about your business and checks it before you can take payments. DoulaCloud doesn't take a cut. Stripe charges you [its fee](https://stripe.com/pricing?utm_source=doula.cloud&utm_medium=referral) on each payment.

If a client pays you another way, by check, cash or a transfer straight to you, you record it and the invoice is marked paid.

## What it doesn't do

DoulaCloud doesn't charge a saved card on the due date. Your client opens the invoice and pays it.

Your client can't pay part of an invoice. For smaller payments, set up more of them.

You can't set up payments until your client has signed the contract.

## What it costs

A Credit is $20, and one Credit covers one birth. Your first three births are free. There's no monthly fee, and sales tax is added where it applies.

If you leave, you can download everything and delete your practice yourself.

[How paying by the birth works](/pay-per-birth)

Put your name down and I'll write to you when it opens. You're only joining the waitlist. When it opens, you can set up your practice without a credit card.

[The waitlist card, headed "Join the waitlist", as on `/pay-per-birth`.]

---

## Why each part is there

| Part | What it is doing |
|---|---|
| The headline and the deleted text | How asking feels, and the moment it is put off again. No blame falls on the reader |
| Ask once, at the start | The other way: every payment agreed on the day of signing, with an example. $1,200 is made up and is not advice on a fee |
| What your client gets | What happens on the client's side, and why the email says so little |
| When a payment is late | The limit that matters most to this reader, said flatly, and high on the page: the first lines are about a text this reader hates writing, so the page can't wait to say it won't be written for anyone |

**Never on this page:** "never chase a payment again", or any promise that a client will pay on time.
