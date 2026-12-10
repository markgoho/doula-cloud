# `/pay-per-client` — paying by the client, not by the month

**Draft of 2026-12-10, written on [#3088](https://github.com/markgoho/doula-cloud/issues/3088) from [`docs/marketing/message.md`](../marketing/message.md), under [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md).** It is not final until the founder has read it aloud ([`docs/agents/copy-review.md`](../agents/copy-review.md), pass two). It is a job page, one of the search pages: a doula or an agency owner who searches for how to pay for practice software without a monthly fee lands here. The page is in our words, not a doula's, because no doula has been heard ([ADR-0066](../adr/0066-positioning-proceeds-before-the-calls-and-no-primary-buyer-is-named.md)); it is rewritten in hers once an interview supplies them.

The price is printed from `creditPrice` in `site/src/lib/legal.ts` ([#1841](https://github.com/markgoho/doula-cloud/issues/1841)), never typed, and shown as a whole-dollar price. "$20" and "$40" below stand for it and for twice it. `site/src/lib/creditPriceCopies.spec.ts` holds this document to the price of the newest version of the Terms.

## Why this address

`/pay-per-client`. A doula who has the problem searches for "doula software pay per client" or "doula software no monthly fee", and the address says the answer in the words she would type. It is short, it names the job and not the product, and it is not taken by an existing route. The page's title carries the other words she types ("doula software", "by the month").

## The page's other strings

| Where | Words |
|---|---|
| `<title>` | Paying for doula software by the client, not by the month \| DoulaCloud |
| Meta description | DoulaCloud is software for running a doula practice, opening in January 2027. A Credit is $20 and covers your work with one client for one baby. There's no subscription, and your first three are free. |
| Last line | Last updated, then the date the page changed (the search page frame's own) |

The page has no sources block: every fact on it is DoulaCloud's own, so none is read from an outside page.

---

# Paying for doula software by the client, not by the month

DoulaCloud is software for running a doula practice. You pay $20 for each client you take on, and nothing in a month when you take on none.

It opens in January 2027.

## What $20 buys

A Credit is $20. One Credit covers your work with one client for one baby.

You use a Credit when you start work with a client. Adding a client costs nothing.

That covers the visits before the birth, the birth, and the visits after it. A client who comes back for another baby is a new Credit.

Sales tax is added where it applies.

## There's no subscription

You buy Credits when you want them, one or more at a time, and you're charged nothing in between.

Say you take on two clients in a month once your first three are used. That's two Credits, $40.

## Adding a doula adds no charge

There's one price and no plans. Adding another doula to your practice doesn't add a charge, and every feature is included.

## Your first three clients are free

You don't need a card to set up your practice, and I don't ask for one until you buy a Credit.

## If you change your mind

I'll refund any Credit you've bought and not used, for three years from the day you bought it. To ask, email me. I don't need a reason.

I'm Mark. If you email [hello@doula.cloud](mailto:hello@doula.cloud), you're emailing me.

Credits don't expire. Only the refund has a three-year limit. Free Credits can't be refunded, and neither can a Credit you've used. The whole rule is on [the support page](support-page.md).

Put your name down and I'll write to you when it opens.

[The waitlist card, headed "Join the waitlist": the home page's own, with its fields and its fine print. Its heading is the last section's heading.]

---

## Why each part is there

| Part | What it is doing | The record |
|---|---|---|
| The headline | Names the thing a doula is looking for, in plain words, as what she would type. "By the month" is her word for a seat fee | [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md), item 1; `copy-review.md`, R13 |
| The first paragraph | The one sentence, word for word, in two sentences | `message.md`, "The one sentence"; [ADR-0042](../adr/0042-a-practice-pays-per-engagement-and-doula-cloud-is-paid-when-the-doula-is.md) |
| "It opens in January 2027." | So nobody reads "you pay" as "you can pay today". The site's teaser says the same | `docs/copy/home-page.md`; `site/src/routes/+page.svelte` |
| "A Credit is $20. One Credit covers your work with one client for one baby." | The agreement's first sentence, word for word. It puts plain words beside "Credit" the first time the page uses it | `message.md`, "The plan, word for word"; `copy-review.md`, R9, R14 |
| "You use a Credit when you start work with a client. Adding a client costs nothing." | A Credit locks when the Engagement is created, and saving a Client is free | `GLOSSARY.md`, **Credit**, **Engagement**; `api/internal/billing/billing.go`, `ConsumeCredit`, which runs in the transaction that creates the Engagement |
| "That covers the visits before the birth, the birth, and the visits after it. A client who comes back for another baby is a new Credit." | One Engagement is one Client and one baby, and a Visit's type is derived inside it. A Client who comes back for another baby starts a new Engagement | `GLOSSARY.md`, **Engagement**; [ADR-0015](../adr/0015-three-facts-on-an-engagement-the-person-lives-in-the-login.md); `pricing-page.md` |
| "Sales tax is added where it applies." | A price page that left it out would show a total the checkout does not | The Terms of Service, "What a Credit costs": "plus sales tax where it applies"; `api/internal/billing/purchase.go` computes it |
| "You buy Credits when you want them, one or more at a time, and you're charged nothing in between." | No subscription, no minimum, no recurring charge | The Terms; ADR-0042, "One Credit per Engagement, and no recurring charge" |
| "Say you take on two clients in a month once your first three are used. That's two Credits, $40." | Arithmetic: two Credits. It says nothing about how many clients a doula has. The page prints $40 as twice the price | `pricing-page.md`, which carries the same sentence |
| "There's one price and no plans. Adding another doula to your practice doesn't add a charge, and every feature is included." | Answers the seat question in the words of the Terms. A Credit belongs to the Practice, and the only price in the code is a Credit's: the purchase takes a count of Credits, and a count of Staff there only sets the tax share | The Terms: "That is the one price, and every feature is included in it"; ADR-0042, "One price, every feature, nothing sold beside it"; `GLOSSARY.md`, **Credit**; `api/internal/billing/purchase.go` |
| "You don't need a card to set up your practice, and I don't ask for one until you buy a Credit." | The signup bonus is three Credits granted with the Practice, and the card is taken at the first purchase, by Stripe Checkout. The heading says "Your first three clients are free" | `api/internal/staffauth/signup.go` (the `signup_bonus` row, quantity 3); ADR-0042, "Three free Credits, and the card at the first purchase"; `message.md`, "The plan" |
| "I'll refund any Credit you've bought and not used…" | The agreement's refund sentence, word for word | `message.md`; `support-page.md`; `api/internal/billing/refund.go`, `RefundWindowYears = 3` |
| "Free Credits can't be refunded, and neither can a Credit you've used." | The support page's two limits | `support-page.md`; `refund.go`, `ErrNothingRefundable`; `GLOSSARY.md`, **Credit** |
| "I'm Mark. If you email hello@doula.cloud, you're emailing me." | The founding fact, word for word, so the doula who reads "email me" knows whose inbox it is. The address is a mailto link, as in the Terms | `message.md`, "The guide"; ADR-0044 |
| "Credits don't expire. Only the refund has a three-year limit." | The Credit entry's own sentence | `GLOSSARY.md`, **Credit** |
| "Put your name down and I'll write to you when it opens." | The site's one ask while the product has not opened. The card is the home page's | `site/src/routes/+page.svelte`; `WaitlistCard.svelte` |

**Not on the page, and why.**

- **Nothing about free Credits for each further doula.** It is decided and not built ([ADR-0067](../adr/0067-credits-arrive-with-each-doula-who-takes-an-engagement-and-beta-has-no-end-date.md)). "Your first three clients are free" is the Practice's grant.
- **No other tool's name, no other tool's price, and no comparison** ([ADR-0048](../adr/0048-nothing-holds-a-practice-here-but-the-next-family.md)). The page says what DoulaCloud charges and stops.
- **No "the only", "the first", "unlike" or "all in one"** (R4), and no adjective about the product (R3).
- **No claim about how a doula feels about monthly fees** (R6). No doula has said it.
- **No pilot.** The founding grant is withdrawn (ADR-0067).
