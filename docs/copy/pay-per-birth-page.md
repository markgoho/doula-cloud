# `/pay-per-birth` — paying by the birth

**Draft of 2026-12-10, written on [#3088](https://github.com/markgoho/doula-cloud/issues/3088), under [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md). Rewritten in the founder's own voice after pass two, the same day.** It is a job page, one of the search pages: a doula or an agency owner who searches for how to pay for practice software without a monthly fee lands here. The page is in our words, not a doula's, because no doula has been heard ([ADR-0066](../adr/0066-positioning-proceeds-before-the-calls-and-no-primary-buyer-is-named.md)); it is rewritten in hers once an interview supplies them.

**This page departs from [`docs/marketing/message.md`](../marketing/message.md) by the founder's read-aloud on 2026-12-10.** He read the first version aloud, struck lines that sounded generated, and ruled that this page does not carry the fixed sentences, "the one sentence", the agreement's two sentences and the refund sentence included. `message.md` itself is not changed here; whether its sentences change is a separate decision. The rewrite follows the voice drawn from his own email: short sentences joined by "and", "but" or "so", the concrete event in place of an abstraction, a price said flatly, contractions, and no sentence that says what he does not do.

The price is printed from `creditPrice` in `site/src/lib/legal.ts` ([#1841](https://github.com/markgoho/doula-cloud/issues/1841)), never typed, and shown as a whole-dollar price. "$20" and "$40" below stand for it and for twice it. `site/src/lib/creditPriceCopies.spec.ts` holds this document to the price of the newest version of the Terms.

## Why this address

`/pay-per-birth`. It says how the price works, in the words the page uses. It was `/pay-per-client` until 2026-12-23, chosen because a doula might search for "pay per client"; no search data ever showed that. The founder changed it, because a search result shows the address and it repeated the idea #4022 removed. The old address redirects here (`firebase.json`).

## Layout

Drawn as `/pricing` is, with the same receipt (`PriceBill`) beside the opening lines, since 2026-12-23 ([ADR-0072](../adr/0072-a-site-page-is-a-wide-column-and-only-its-prose-is-held-to-the-measure.md)'s amendment of that day).

## The page's other strings

| Where | Words |
|---|---|
| `<title>` | Doula software you pay for by the birth \| DoulaCloud |
| Meta description | DoulaCloud is software for running a doula practice, and it opens in January 2027. $20 for each birth you take on. Your first three are free. |
| Last line | Last updated, then the date the page changed (the search page frame's own) |

The page has no sources block: every fact on it is DoulaCloud's own, so none is read from an outside page.

---

# Doula software you pay for by the birth

DoulaCloud is software for running a doula practice. $20 for each birth you take on. If you don't take on anyone that month, you won't be charged.

DoulaCloud opens in January 2027.

## What $20 buys

Each birth you take on uses one Credit, and a Credit is $20. One Credit covers that birth, with the visits before and after it.

You use the Credit the day you start work with a client. If a client comes back for another baby, that's a new Credit. Twins are one birth, so that's one Credit. Postpartum care you sell and start on its own is a new Credit too.

Sales tax is added where it applies.

## Buying Credits

Buy Credits whenever you need them, one at a time or a few at once. I won't charge your card unless you buy one.

Say you take on two births in a month once your first three are used. That's two Credits, $40.

## The price is flat

It's $20 a birth whatever you charge. The price isn't a percentage of your fee.

## Card payments

When a client pays you by card, the card processor charges you [its fee](https://stripe.com/pricing?utm_source=doula.cloud&utm_medium=referral).

## Adding doulas to your practice

The price is for each birth, so adding another doula to your practice doesn't change what you pay. Every feature is included.

## Your first three births are free

Every new practice starts with three Credits. You can set up your practice without a credit card, and I'll only ask for one when you buy your first Credit.

## If you change your mind

I'll refund any Credit you've bought and haven't used, up to three years after the day you bought it. Just email me, you don't need a reason.

I'm Mark. If you email [hello@doula.cloud](mailto:hello@doula.cloud), you're emailing me.

Credits never expire, and the three years only applies to refunds. Free Credits and Credits you've already used can't be refunded. The whole rule is on [the support page](support-page.md).

Put your name down and I'll write to you when it opens.

[The waitlist card, headed "Join the waitlist": the home page's own, with its fields and its fine print. Its heading is the last section's heading.]

---

## What the founder struck on 2026-12-10, and what replaced it

| The line | His note | What replaced it |
|---|---|---|
| "You pay $20 for each client you take on, and nothing in a month when you take on none." | The "You…, and nothing in a" shape reads as generated | "Each new client is $20. If you don't take on anyone that month, you won't be charged." |
| "It opens in January 2027." | Opening with "It" reads as generated | "DoulaCloud opens in January 2027." |
| "Adding a client costs nothing." | "Costs nothing" reads as generated | Cut |
| "…you're charged nothing in between." | Same | "I won't charge your card unless you buy one." |
| The heading "Adding a doula adds no charge" | Same | "Adding doulas to your practice", and a body that says the price is per client |
| "You don't need a card to set up your practice, and I don't ask for one until you buy a Credit." | Both halves read as generated | "You can set up your practice without a credit card, and I'll only ask for one when you buy your first Credit." |
| "To ask, email me. I don't need a reason." | | "Just email me, you don't need a reason." |

The rest of the page was swept against the voice profile's list of tells, and these also changed: the headline's "by the client, not by the month" pair, the heading "There's no subscription" (it defined the page by what it is not), the list of "the visits before the birth, the birth, and the visits after it", and "Only the refund has a three-year limit".

## Why each part is there

| Part | What it is doing | The record |
|---|---|---|
| The headline and title | Names the thing a doula is looking for, in plain words, as she would type it | [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md), item 1; `copy-review.md`, R13 |
| "$20 for each birth you take on. If you don't take on anyone that month, you won't be charged." | The price said flatly, and that a month with no new client has no charge. No subscription, no minimum, no recurring charge | The Terms of Service, "What a Credit costs"; [ADR-0042](../adr/0042-a-practice-pays-per-engagement-and-doula-cloud-is-paid-when-the-doula-is.md), "One Credit per Engagement, and no recurring charge" |
| "DoulaCloud opens in January 2027." | So nobody reads "$20 for each birth" as "you can start today". The site's teaser says the same | `docs/copy/home-page.md`; `site/src/routes/+page.svelte` |
| "Each birth you take on uses one Credit, and a Credit is $20. One Credit covers that birth, with the visits before and after it." | What a Credit pays for, in plain words beside "Credit" the first time the page uses it. One Engagement is one Client and one birth, and a Visit's type is derived inside it | `GLOSSARY.md`, **Credit**, **Engagement**; `copy-review.md`, R14 |
| "You use the Credit the day you start work with a client." | A Credit locks when the Engagement is created | `api/internal/billing/billing.go`, `ConsumeCredit`, which runs in the transaction that creates the Engagement |
| "If a client comes back for another baby, that's a new Credit. Twins are one birth, so that's one Credit. Postpartum care you sell and start on its own is a new Credit too." | A Client who comes back for another baby starts a new Engagement, and so does postpartum care sold and started on its own | [#4022](https://github.com/markgoho/doula-cloud/issues/4022); `GLOSSARY.md`, **Engagement**; [ADR-0015](../adr/0015-three-facts-on-an-engagement-the-person-lives-in-the-login.md) |
| "Sales tax is added where it applies." | A price page that left it out would show a total the checkout does not | The Terms, "plus sales tax where it applies"; `api/internal/billing/purchase.go` computes it |
| "Buy Credits whenever you need them, one at a time or a few at once. I won't charge your card unless you buy one." | No subscription: the card is charged at a purchase and never in between | The Terms; ADR-0042; `api/internal/billing/purchase.go`, a Stripe Checkout Session |
| "Say you take on two births in a month once your first three are used. That's two Credits, $40." | Arithmetic: two Credits. It says nothing about how many clients a doula has. The page prints $40 as twice the price | `pricing-page.md`, which carries the same arithmetic |
| "It's $20 a birth whatever you charge. The price isn't a percentage of your fee." | The price does not move with what the doula charges ([#3945](https://github.com/markgoho/doula-cloud/issues/3945)). The denial is about the price, not about the founder | ADR-0042, "A Practice pays one flat price for each Engagement"; the Terms, "What a Credit costs" |
| "When a client pays you by card, the card processor charges you its fee." | Its own section, straight after the flat price, so "flat" is not read as covering the card processor's fee. The rate is the processor's to change, so the page links to it and types none. The processor is not named in the words | The Terms, "Your practice is the merchant" and "Stripe"; `pricing-page.md`, which links the same page |
| "The price is for each birth, so adding another doula to your practice doesn't change what you pay. Every feature is included." | Answers the seat question. A Credit belongs to the Practice, and the only price in the code is a Credit's: the purchase takes a count of Credits, and a count of Staff there only sets the tax share | The Terms: "That is the one price, and every feature is included in it"; ADR-0042, "One price, every feature, nothing sold beside it"; `GLOSSARY.md`, **Credit**; `purchase.go` |
| "Every new practice starts with three Credits. You can set up your practice without a credit card, and I'll only ask for one when you buy your first Credit." | The signup bonus is three Credits granted with the Practice, and the card is taken at the first purchase, by Stripe Checkout | `api/internal/staffauth/signup.go` (the `signup_bonus` row, quantity 3); ADR-0042, "Three free Credits, and the card at the first purchase" |
| "I'll refund any Credit you've bought and haven't used, up to three years after the day you bought it. Just email me, you don't need a reason." | The refund rule, in the founder's words | `support-page.md`; `api/internal/billing/refund.go`, `RefundWindowYears = 3` |
| "I'm Mark. If you email hello@doula.cloud, you're emailing me." | The founding fact, so the doula who reads "email me" knows whose inbox it is. The address is a mailto link, as in the Terms | `message.md`, "The guide"; ADR-0044 |
| "Credits never expire, and the three years only applies to refunds. Free Credits and Credits you've already used can't be refunded." | The Credit entry's own facts and the support page's two limits | `GLOSSARY.md`, **Credit**; `support-page.md`; `refund.go`, `ErrNothingRefundable` |
| "Put your name down and I'll write to you when it opens." | The site's one ask while the product has not opened. The card is the home page's | `site/src/routes/+page.svelte`; `WaitlistCard.svelte` |

**Not on the page, and why.**

- **Nothing about free Credits for each further doula.** It is decided and not built ([ADR-0067](../adr/0067-credits-arrive-with-each-doula-who-takes-an-engagement-and-beta-has-no-end-date.md)). "Your first three births are free" is the Practice's grant.
- **No other tool's name, no other tool's price, and no comparison** ([ADR-0048](../adr/0048-nothing-holds-a-practice-here-but-the-next-family.md)). The page says what DoulaCloud charges and stops.
- **No "the only", "the first", "unlike" or "all in one"** (R4), and no adjective about the product (R3).
- **No claim about how a doula feels about monthly fees** (R6). No doula has said it.
- **No founding grant.** It is withdrawn, and there was no pilot (ADR-0067).
