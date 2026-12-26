# `/pricing` — what DoulaCloud costs

**Rewritten 2026-12-25 under [ADR-0088](../adr/0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md).** First written 2026-12-06 on [#868](https://github.com/markgoho/doula-cloud/issues/868). The founder has not read this version aloud yet.

**The reader:** a doula who has nearly decided. **Where the page starts:** weighs DoulaCloud. **Where it ends:** ready to try it.

The page inventory, the header, the footer and how the price is printed are in [`home-page.md`](home-page.md).

## Constraints the copy is written under

- **It agrees with the Terms of Service.** Every fact here is in [`terms-of-service-page.md`](terms-of-service-page.md), "What a Credit costs", "Refunds" and "Your practice is the merchant". The Terms bind, and this page is the plain account of them. A change to one is checked against the other.
- **The price is the first line** under the page's heading ([ADR-0042](../adr/0042-a-practice-pays-per-engagement-and-doula-cloud-is-paid-when-the-doula-is.md)).
- **The price is printed, never typed** ([#1841](https://github.com/markgoho/doula-cloud/issues/1841)). "$60", "$120", "$240" and "$800" below are three, six, twelve and forty Credits, and the page works each out.
- **What a Credit covers is said in the agreement's sentence,** and since 2026-12-22 (#4022) the copy says "birth" for what is paid for, never "family" or "client" (`message.md`, "The price is said per birth").
- **The refund is the support page's rule.** This page gives the short form and links to [`/support`](support-page.md) for the whole of it.

## The page's other strings

| Where | Words |
|---|---|
| `<title>` | What DoulaCloud costs — DoulaCloud |
| Meta description | $20 for each birth you take on. Your first three are free. There's no monthly fee. |
| `og:title` | What DoulaCloud costs |
| `og:description` | The meta description |

The social card is the home page's.

## On the day DoulaCloud opens

| Here | From that day |
|---|---|
| ", and it opens in January 2027" | Cut, in the first screen and in the meta description |
| **Join the waitlist** | **Take my first three births free**, to signup |
| The waitlist panel | Heading "Try it on your next three births". "You can set up your practice without a credit card. Add your next client and start there." The same button |
| "I'll only ask for a credit card when you buy your first Credit." | Stays |

---

# $20 a birth, and your first three are free

There's no monthly fee and no plan to pick. You pay when you take on a birth, and not in a month when you don't take on anyone.

DoulaCloud is software for running a doula practice in the United States, and it opens in January 2027. [What it does](home-page.md)

**[Join the waitlist]**, to the form at the foot of the page

Beside it, the bill, the same one the [home page](home-page.md) carries.

## What $20 covers

A Credit is $20. One Credit covers one birth, with the visits before and after it. Sales tax is added where it applies.

Each of these is one Credit:

- **Birth care.** It starts when you're hired and goes through your last visit after the birth.
- **Birth care and postpartum care.** Put both in one contract, or add the postpartum care to it later, even if your visits had ended. Your client signs for the added care online. Add it within a year of the birth, and it's all one Credit.
- **Postpartum care on its own.** You start after the birth, for as many visits, weeks or hours as you and your client agree on. Adding more later doesn't use another Credit, up to a year after the birth.

More visits don't cost extra, and twins count as one birth.

You choose how many weeks your care usually runs after a birth, and you can set a different number for one client. Nothing closes after that, so you can still message and invoice your client.

Adding a client is free, so you can add someone who's still deciding. Once you're hired, you add the birth or the postpartum care, and you use the Credit that day, even if the birth is months away.

Adding another doula to your practice doesn't change what you pay, and neither does what you charge. Every feature is included, from the contract and the birth plan to invoices.

## When it's another $20

A past client's next baby uses another Credit. If you're partway through with a client when you join, adding that care uses a Credit too.

## Your first three births are free

A new practice starts with three free Credits. You can use them for births or for postpartum care on its own. I'll only ask for a credit card when you buy your first Credit.

## What a year costs

Six births is $120. Twelve is $240. In your first year, take $60 off, because three are free.

An agency with 40 births a year pays $800, whether it has two doulas or fourteen.

You buy Credits when you need them, one at a time or a few at once. I won't charge your card unless you buy one.

[DoulaCloud compared with other tools](site-sections.md)

## Medicaid billing for New York doulas, included in the price

New York Medicaid pays a doula up to $1,500 for one pregnancy in New York City, and up to $1,350 in the rest of the state. You have to send claims to get it, and DoulaCloud is built to send them.

It isn't on yet. After DoulaCloud opens, I'll turn it on for one practice at a time. If you want it early, write to me at [hello@doula.cloud](mailto:hello@doula.cloud). If you bill Medicaid in another state, tell me which one, because that's how I'll pick the next.

Once it's on, you can:

- **Check that Medicaid covers your client** before you bill, and see which plan it is.
- **Start the claim from your visits.** The dates and the billing codes are already filled in. If the claim goes to the state and not to a health plan, you also see what it should pay.
- **See what happened to it:** paid, or denied and why. For a claim to the state, you also see the last day you can fix it.

You don't pay extra for a claim, a coverage check, or sending a denied claim again. Each doula has to be enrolled in New York Medicaid and sign a form for the state every year. A practice can bill as a group.

[How to bill New York Medicaid from DoulaCloud](doula-medicaid-billing.md)

## What your clients pay goes to you

To take card payments, you connect your own Stripe account. When a client pays your invoice, the money goes there, and I don't take any of it. Stripe charges you [its fee](https://stripe.com/pricing?utm_source=doula.cloud&utm_medium=referral) on each payment.

## If the price goes up

If the price of a Credit rises, I'll email you at least 60 days before, with the reason. A rise doesn't change Credits you've already bought.

## If you change your mind

I'll refund any Credit you've bought and haven't used, up to three years after the day you bought it. Just email me, you don't need a reason.

The three years is for the refund. Credits don't expire.

Free Credits can't be refunded, and neither can a Credit you've used. The rule is on [the support page](support-page.md).

You can download everything and delete your practice yourself, without a call. If you want a refund, ask before you delete.

## Questions about DoulaCloud

Three questions to press and a link to ask another. The words are in [`ask-page.md`](ask-page.md), under "Questions to press" (#4586).

Put your name down and I'll write to you when it opens. You're only joining the waitlist. When it opens, you can set up your practice without a credit card.

Or write to me at [hello@doula.cloud](mailto:hello@doula.cloud).

[The waitlist card, headed "Join the waitlist"]

---

## Why each part is there

| Part | What it is doing | The record |
|---|---|---|
| The headline | The price and the offer, first | [ADR-0042](../adr/0042-a-practice-pays-per-engagement-and-doula-cloud-is-paid-when-the-doula-is.md); ADR-0088 |
| "A Credit is $20. One Credit covers one birth…" | The agreement's sentence, word for word. It puts plain words beside "Credit" | `message.md`; the Terms |
| The three kinds of care | The founder's rule of 2026-12-25: one client, one birth, one stretch of care is one Credit, whether it starts before the birth or after. Each case is named because a doula reads for the one that is theirs | `GLOSSARY.md`, **Engagement**; [ADR-0084](../adr/0084-postpartum-care-is-sold-with-a-birth-at-one-price-or-by-the-hour.md); [ADR-0090](../adr/0090-one-birth-is-one-engagement-and-later-care-for-it-is-added-to-the-contract.md) |
| "You choose how many weeks…" | The founder's rule: each Practice sets its own stretch of care. It is a guide, and nothing locks when it is over | ADR-0090; `api/internal/carelength` |
| "Adding a client is free… Once you're hired, you add the birth or the postpartum care, and you use the Credit that day, even if the birth is months away." | A Credit locks when the Engagement is created, and not before | `GLOSSARY.md`, **Credit** |
| "twins are one birth" | A Credit is for the Engagement, however many babies are born | [#4022](https://github.com/markgoho/doula-cloud/issues/4022) |
| "Adding another doula… neither does what you charge" | No seat price and no percentage | [#3766](https://github.com/markgoho/doula-cloud/issues/3766); [#3945](https://github.com/markgoho/doula-cloud/issues/3945) |
| When it's another $20 | Each is its own Engagement. | #4022; [ADR-0015](../adr/0015-three-facts-on-an-engagement-the-person-lives-in-the-login.md) |
| What a year costs | Arithmetic, printed from the price | ADR-0088 |
| Medicaid billing for New York doulas | What the price includes that a doula would otherwise pay for by the claim | [`medicaid-billing.md`](medicaid-billing.md) |
| What your clients pay goes to you | The Practice is the merchant, and Stripe's fee is said before it is met on a statement | The Terms, "Your practice is the merchant" |
| If the price goes up; If you change your mind | The Terms' promises, in the first person | The Terms; [`support-page.md`](support-page.md) |

**Not on the page, and why.**

- **No table of plans,** because there is one price.
- **No other tool's price.** The page links the three comparisons, where each price has its source and its date.
- **No sentence about a discount, a limit or a date** ([ADR-0047](../adr/0047-a-doula-sees-what-moves-her-and-her-own-words-do-the-moving.md)).
- **Nothing about free Credits for each further doula.** It is decided and not built ([ADR-0067](../adr/0067-credits-arrive-with-each-doula-who-takes-an-engagement-and-beta-has-no-end-date.md)).
