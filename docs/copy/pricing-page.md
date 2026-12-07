# `/pricing` — what DoulaCloud costs

**Draft of 2026-12-06, written on [#868](https://github.com/markgoho/doula-cloud/issues/868) from [`docs/marketing/message.md`](../marketing/message.md) and the Terms of Service.** It is not final until the founder has read it aloud ([`docs/agents/copy-review.md`](../agents/copy-review.md), pass two). [#284](https://github.com/markgoho/doula-cloud/issues/284) builds from it and writes no sentence of its own.

The page inventory, the header, the footer and how the price is printed are in [`home-page.md`](home-page.md).

## Constraints the copy is written under

- **It agrees with the Terms of Service.** Every fact here is in [`terms-of-service-page.md`](terms-of-service-page.md), "What a Credit costs", "Refunds" and "Your practice is the merchant". The Terms bind, and this page is the plain account of them. A change to one is checked against the other.
- **The price is the first line** under the page's heading ([ADR-0042](../adr/0042-a-practice-pays-per-engagement-and-doula-cloud-is-paid-when-the-doula-is.md)).
- **The price is printed, never typed** ([#1841](https://github.com/markgoho/doula-cloud/issues/1841)). "$40" below is two Credits, and the page prints it as twice the price.
- **What a Credit covers is said in the agreement's sentence,** and never as "a family" (`message.md`, "'Family' is loose, and the agreement is exact").
- **The refund is the support page's rule.** This page gives the short form and links to [`/support`](support-page.md) for the whole of it.

## The page's other strings

| Where | Words |
|---|---|
| `<title>` | What DoulaCloud costs |
| Meta description | A DoulaCloud Credit is $20 and covers one client engagement. There's no subscription, and a new practice starts with three free Credits. |
| `og:title` | What DoulaCloud costs |
| `og:description` | The meta description |

The social card is the home page's.

---

# What DoulaCloud costs

A Credit is $20. One Credit covers one client engagement, from intake to the end of care.

Sales tax is added where it applies.

DoulaCloud is software for running a doula practice. [What it does](home-page.md)

## When you use a Credit

You use a Credit when you start work with a client. Adding a client costs nothing.

One engagement holds the visits before the birth, the birth, and the visits after it. So a client you support through the birth and afterward is one Credit.

A birth engagement and a postpartum engagement each use one Credit. If you sell postpartum care on its own and start a second engagement for it, that's a second Credit. A client who comes back for another baby is a new engagement, and a new Credit.

## A new practice gets three free Credits

They're there when you start your practice. I don't ask for a card until you buy more.

## There's no subscription

You buy Credits when you want them, one or more at a time, and you're charged nothing in between.

Once your free Credits are used, a month when you take on two clients costs $40. A month when you take on none costs nothing.

## Every feature is included

There's one price and no plans.

## What your clients pay goes to you

To take card payments, you connect your own Stripe account. When a client pays your invoice, the money goes there, and I take no part of it. Stripe charges you [its fee](https://stripe.com/pricing) on each payment.

## If the price goes up

If the price of a Credit rises, I'll email you at least 60 days before, with the reason. A rise doesn't change Credits you've already bought.

## Refunds

Credits you've bought and not used can be refunded within three years of the day you bought them. To ask, email me. I don't need a reason.

The three years is for the refund. Credits don't expire.

Free Credits can't be refunded, and neither can a Credit you've used. The rule is on [the support page](support-page.md).

## Where DoulaCloud is offered

DoulaCloud is for practices in the United States.

## Start a practice

You don't need a card, and your first three Credits are free.

**[Start]**

Or write to me at hello@doula.cloud.

---

## Why each part is there

| Part | What it is doing | The record |
|---|---|---|
| "A Credit is $20. One Credit covers one client engagement…" | The agreement's first sentence, word for word, as the first line. It puts plain words beside "Credit" | `message.md`; ADR-0042; `copy-review.md`, R14 |
| "DoulaCloud is software for running a doula practice." | The page is indexed, so a reader may land here first. The category, in `message.md`'s words | `positioning.md`, part 5; ADR-0044 |
| When you use a Credit | A Credit locks when the Engagement is created. The Terms: "Birth and postpartum engagements cost the same". A Visit's type is derived as prenatal, birth or postpartum inside one Engagement, so one Engagement holds all three. A Client who comes back for another baby starts a new Engagement, and an Engagement declares one kind, birth or postpartum, so postpartum care sold apart is a second one only if the Practice starts it | `GLOSSARY.md`, **Credit**, **Engagement**, **Visit**; the Terms; [ADR-0015](../adr/0015-three-facts-on-an-engagement-the-person-lives-in-the-login.md) |
| A new practice gets three free Credits | Three Credits at signup, and the card at the first purchase | ADR-0042 |
| "Once your free Credits are used, a month when you take on two clients costs $40…" | #868 asked what surrounds a $20 unit price so that it reads as a month's cost. This is arithmetic and says nothing about how many clients a doula has | #868, "Things to settle" |
| "Sales tax is added where it applies." | The Terms: "plus sales tax where it applies". A price page that left it out would show a total the checkout does not | The Terms |
| Every feature is included | The Terms: "That is the one price, and every feature is included in it" | The Terms; ADR-0042 |
| What your clients pay goes to you | The Practice is the merchant, and DoulaCloud takes no part of a Client's payment. Stripe's fee is said because a doula who met it first on her Stripe statement would have been told half of what she pays | The Terms, "Your practice is the merchant"; [ADR-0007](../adr/0007-connect-account-state-is-two-capabilities-and-a-requirements-list.md) |
| If the price goes up | The Terms' promise, in the first person | The Terms, "What a Credit costs" |
| Refunds | The agreement's refund sentence, word for word. Then the support page's own point that only the refund runs out and Credits do not, the two limits it states, and the link to the rule | `message.md`; [`support-page.md`](support-page.md) |
| Where DoulaCloud is offered | The Terms: "It is offered to practices in the United States" | The Terms, "What DoulaCloud is" |

**Not on the page, and why.**

- **No table of plans,** because there is one price.
- **No comparison with any other tool's price** ([ADR-0048](../adr/0048-nothing-holds-a-practice-here-but-the-next-family.md)).
- **No sentence about a discount, a limit or a date** ([ADR-0047](../adr/0047-a-doula-sees-what-moves-her-and-her-own-words-do-the-moving.md)).
- **Nothing about free Credits for each further doula.** It is decided and not built ([ADR-0067](../adr/0067-credits-arrive-with-each-doula-who-takes-an-engagement-and-beta-has-no-end-date.md)).
