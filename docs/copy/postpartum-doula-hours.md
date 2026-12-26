# `/postpartum-doula-hours`: hours bought, worked and left

**Written 2026-12-25 under [ADR-0088](../adr/0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md).** The founder has not read this version aloud yet.

**The reader:** a postpartum doula who works nights and sells hours. **Where the page starts:** feels the problem. **Where it ends:** ready to try it, at the waitlist until DoulaCloud opens and at signup from then. **No postpartum doula has read it.** The first one who does outranks it.

The price is printed from `creditPrice` in `site/src/lib/legal.ts`, never typed.

## What the page may say, checked against trunk on 2026-12-25

| The fact | Where it was read |
|---|---|
| An hourly rate and an optional overnight rate. Hours times rate make the Contract's price | [ADR-0084](../adr/0084-postpartum-care-is-sold-with-a-birth-at-one-price-or-by-the-hour.md), "What is stored" and "The price" |
| Hours used come from the recorded length of each Visit, never from the calendar. The client sees the hours left | [ADR-0084](../adr/0084-postpartum-care-is-sold-with-a-birth-at-one-price-or-by-the-hour.md), "Hours used and left" |
| Added hours change the price only when the client signs for them | [ADR-0084](../adr/0084-postpartum-care-is-sold-with-a-birth-at-one-price-or-by-the-hour.md), "Hours added after the signature" |
| An invoice fills in from the hours not yet billed, and names a Visit with no length first | [ADR-0084](../adr/0084-postpartum-care-is-sold-with-a-birth-at-one-price-or-by-the-hour.md), "An Invoice filled in from the hours worked" |
| The client sees the length of each visit that used hours, beside the hours left | `GLOSSARY.md`, **Visit** (#3937) |
| A Visit is moved one at a time | `app/src/lib/components/organisms/MoveVisitDrawer.svelte` |
| A check, cash or bank transfer is recorded by hand | `api/internal/payments/manual_payment.go` |
| Several Visits are added at once, by day of the week | `engagements/[engagementId]/add-visits/+page.svelte` |
| A new practice's care plan asks for support people, special requests and getting in. The practice adds questions | `defaultCarePlanFields` in `api/internal/staffauth/signup.go`; `GLOSSARY.md`, **Care Plan** |
| The contract sections offered for postpartum care cover the shortest shift, notice to change one, hours not used, a baby who comes early or late, and sickness. Each can be changed | `app/src/lib/contractTopics.ts` |
| A practice sets its usual length of care in whole weeks, 1 to 52, and can change it for one client. It starts at 12 weeks for postpartum care | `api/internal/carelength`; [ADR-0090](../adr/0090-one-birth-is-one-engagement-and-later-care-for-it-is-added-to-the-contract.md) |
| Postpartum care has no on-call days | [`doula-on-call-schedule.md`](doula-on-call-schedule.md) |
| Postpartum care sold on its own is one Credit, however long it runs. Postpartum visits on a birth are covered by the birth's | `GLOSSARY.md`, **Credit** |

## Other strings

| Where | Words |
|---|---|
| `<title>` | Tracking hours as a postpartum doula — DoulaCloud |
| Meta description | Record each night, and you and your client both see the hours left. DoulaCloud is software for running a doula practice, births or postpartum, and it opens in January 2027. |

## On the day DoulaCloud opens

| Here | From that day |
|---|---|
| ", and it opens in January 2027" | Cut, in the first screen and in the meta description |
| **Join the waitlist** | **Take my first three births free**, to signup |
| The waitlist panel | Heading "Try it on your next three births". "You can set up your practice without a credit card. Add your next client and start there." The same button |

---

# How many hours does this family have left?

It's 6 a.m. and you're in the car, adding up the nights on your phone. The family bought 80 hours. One night ended early, and you can't remember if you counted it.

In DoulaCloud, you record how long each night was. The hours left go down, and your client sees the same number you do.

DoulaCloud is software for running a doula practice, and it opens in January 2027.

**[Join the waitlist]**, to the form at the foot of the page

## Agree on the hours first

You set your rate for an hour, and a different one for overnight if you charge more for nights. Put 80 overnight hours in the contract, and DoulaCloud works out the price.

Your client reads the hours, the rate and the price, and signs online. You don't need a due date to start.

You choose how many weeks your care usually runs after a birth, and you can set a different number for one client. You can keep messaging and invoicing after that.

DoulaCloud suggests contract wording for your shortest shift, the notice you need to change a shift, and a baby who comes early or late. You can change any of it.

## Before you drive home

Open the night on your phone, put in how long you were there, and write your notes. If the family needs something for the day, send it as a message. Your client can't read your notes.

You can add a week of nights at once, such as Monday, Wednesday and Friday from 10 p.m. to 6 a.m.

## When the hours run low

Your client can see how long each night was and how many hours are left, so asking about more hours doesn't come out of nowhere. You add the hours, and your client signs for them online. The price doesn't change until then.

## Bill for the nights you worked

If the family pays up front, send one invoice when the contract is signed. If you bill as you go, an invoice can fill itself in from the nights you haven't billed yet, at the rate in the contract. If you forgot to say how long a night was, DoulaCloud lists it before you send the invoice.

Your client pays by card or from a bank account, and the money goes to your own Stripe account. DoulaCloud doesn't take a cut. Stripe charges you [its fee](https://stripe.com/pricing?utm_source=doula.cloud&utm_medium=referral) on each payment.

If your client pays by check, cash or a transfer straight to you, you record it and the invoice is marked paid.

## Your house notes

DoulaCloud calls these the care plan. It starts with getting in, the family's support people and special requests. You add your own questions, such as how the baby eats and who to wake. If another doula in your practice takes a night, that doula reads the care plan and your last notes on one screen.

## What it doesn't do

The hours left only change when you record a night. The calendar doesn't count them for you. If the baby comes late, you move the nights yourself, one at a time.

DoulaCloud doesn't refund hours nobody used. You and your client settle that. It doesn't send texts or remind a client about a late invoice, and it doesn't track who's on call for postpartum care.

## What it costs

Postpartum care you sell on its own is $20, however many weeks or hours it runs. That's one Credit, and your first three Credits are free. There's no monthly fee, and sales tax is added where it applies.

If your practice took on the birth too, it's $20 for both. You can add the postpartum care up to a year after the birth, and your client signs for it online.

If you leave, you can download everything and delete your practice yourself.

[Pricing](pricing-page.md)

Put your name down and I'll write to you when it opens. You're only joining the waitlist. When it opens, you can set up your practice without a credit card.

[The waitlist card, headed "Join the waitlist"]

---

## Why each part is there

| Part | What it is doing |
|---|---|
| The headline | The question both sides keep asking |
| Agree on the hours first | "You don't need a due date to start" is there because most doula software asks for one first |
| Before you drive home | The two minutes on which the count depends |
| Your house notes | The reader's words first, then the name on the screen |
| What it doesn't do | The suggested contract wording is a birth's, and a doula who finds that out alone would think the page misled |
