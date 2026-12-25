# `/pricing` — what DoulaCloud costs

**Draft of 2026-12-06, written on [#868](https://github.com/markgoho/doula-cloud/issues/868) from [`docs/marketing/message.md`](../marketing/message.md) and the Terms of Service.** It is not final until the founder has read it aloud ([`docs/agents/copy-review.md`](../agents/copy-review.md), pass two). [#284](https://github.com/markgoho/doula-cloud/issues/284) builds from it and writes no sentence of its own.

The page inventory, the header, the footer and how the price is printed are in [`home-page.md`](home-page.md).

**Reworded 2026-12-10.** The lines that sounded generated were rewritten in the founder's own voice, with the same wording as `/pay-per-birth`, `message.md` and `home-page.md`, so the pages agree. The facts did not change.

## Constraints the copy is written under

- **It agrees with the Terms of Service.** Every fact here is in [`terms-of-service-page.md`](terms-of-service-page.md), "What a Credit costs", "Refunds" and "Your practice is the merchant". The Terms bind, and this page is the plain account of them. A change to one is checked against the other.
- **The price is the first line** under the page's heading ([ADR-0042](../adr/0042-a-practice-pays-per-engagement-and-doula-cloud-is-paid-when-the-doula-is.md)).
- **The price is printed, never typed** ([#1841](https://github.com/markgoho/doula-cloud/issues/1841)). "$40" below is two Credits, and the page prints it as twice the price.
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

---

# What DoulaCloud costs

A Credit is $20. One Credit covers one birth, with the visits before and after it.

Sales tax is added where it applies.

DoulaCloud is software for running a doula practice. [What it does](home-page.md)

Beside it, the bill, the same one the [home page](home-page.md) carries.

## When you use a Credit

Adding a client doesn't use a Credit. You use one when you start work with a client.

Adding more visits doesn't cost extra. Twins are one birth, so that's one Credit.

Postpartum care you sell on its own is $20 too. If you start it separately from a birth you took on, that's another $20, even for the same baby. A past client's next baby is another $20.

## A new practice gets three free Credits

They're there when you set up your practice. You can use them for births or for postpartum care on its own. I'll only ask for a credit card when you buy your first Credit.

## Buying Credits

Buy Credits whenever you need them, one at a time or a few at once. I won't charge your card unless you buy one.

Say you take on two births in a month once your first three are used. That's two Credits, $40.

## Adding doulas to your practice

The price is for each birth, so adding another doula to your practice doesn't change what you pay.

## Every feature is included

A Credit is the same price for every practice, and it includes every feature.

## The price is flat

A Credit is $20 whatever you charge your client. The price isn't a percentage of your fee.

## What your clients pay goes to you

To take card payments, you connect your own Stripe account. When a client pays your invoice, the money goes there, and I don't take any of it. Stripe charges you [its fee](https://stripe.com/pricing?utm_source=doula.cloud&utm_medium=referral) on each payment.

## If the price goes up

If the price of a Credit rises, I'll email you at least 60 days before, with the reason. A rise doesn't change Credits you've already bought.

## Refunds

I'll refund any Credit you've bought and haven't used, up to three years after the day you bought it. Just email me, you don't need a reason.

The three years is for the refund. Credits don't expire.

Free Credits can't be refunded, and neither can a Credit you've used. The rule is on [the support page](support-page.md).

## Where DoulaCloud is offered

DoulaCloud is for practices in the United States.

## Set up your practice

Your first three Credits are free.

**[Start]**

Or write to me at hello@doula.cloud.

---

## Why each part is there

| Part | What it is doing | The record |
|---|---|---|
| "A Credit is $20. One Credit covers one birth…" | The agreement's first sentence, word for word, as the first line. It puts plain words beside "Credit" | `message.md`; ADR-0042; `copy-review.md`, R14 |
| "Adding more visits doesn't cost extra. Twins are one birth, so that's one Credit." | A Credit is for the Engagement, however many Visits it holds and however many babies are born | [#4251](https://github.com/markgoho/doula-cloud/issues/4251); [#4022](https://github.com/markgoho/doula-cloud/issues/4022); `GLOSSARY.md`, **Credit**; the Terms, "What a Credit costs" |
| "Postpartum care you sell on its own is $20 too… that's another $20, even for the same baby. A past client's next baby is another $20." | Each is its own Engagement, so nobody reads the price as per client or postpartum care as included | [#4022](https://github.com/markgoho/doula-cloud/issues/4022); [ADR-0017](../adr/0017-twelve-columns-a-practice-defined-layer-and-an-engagement-that-is-asked-for.md); [ADR-0015](../adr/0015-three-facts-on-an-engagement-the-person-lives-in-the-login.md) |
| "DoulaCloud is software for running a doula practice." | The page is indexed, so a reader may land here first. The category, in `message.md`'s words | `positioning.md`, part 5; ADR-0044 |
| When you use a Credit | A Credit locks when the Engagement is created. The Terms: "Birth and postpartum engagements cost the same". A Visit's type is derived as prenatal, birth or postpartum inside one Engagement, so one Engagement holds all three. A Client who comes back for another baby starts a new Engagement, and an Engagement declares one kind, birth or postpartum, so postpartum care sold apart is a second one only if the Practice starts it | `GLOSSARY.md`, **Credit**, **Engagement**, **Visit**; the Terms; [ADR-0015](../adr/0015-three-facts-on-an-engagement-the-person-lives-in-the-login.md) |
| A new practice gets three free Credits | Three Credits at signup, and the card at the first purchase | ADR-0042 |
| "Say you take on two births in a month once your first three are used. That's two Credits, $40…" | #868 asked what surrounds a $20 unit price so that it reads as a month's cost. This is arithmetic and says nothing about how many clients a doula has | #868, "Things to settle" |
| "Sales tax is added where it applies." | The Terms: "plus sales tax where it applies". A price page that left it out would show a total the checkout does not | The Terms |
| Adding doulas to your practice | Answers whether a second doula costs extra ([#3766](https://github.com/markgoho/doula-cloud/issues/3766)). The heading and the sentence are `/pay-per-birth`'s, word for word. "Seat" is our word and is not on the page | [`positioning.md`](../marketing/positioning.md), part 2, "No subscription, no seat price, no minimum"; ADR-0042, "One price, every feature, nothing sold beside it"; [`pay-per-birth-page.md`](pay-per-birth-page.md) |
| Every feature is included | The Terms: "That is the one price, and every feature is included in it" | The Terms; ADR-0042 |
| The price is flat | The price does not move with what the doula charges ([#3945](https://github.com/markgoho/doula-cloud/issues/3945)). It sits directly above the section that gives Stripe's fee, so "flat" is not read as covering it. It says what the price is today and promises nothing about later: a rise has its own section | ADR-0042, "A Practice pays one flat price for each Engagement"; the Terms, "What a Credit costs" |
| What your clients pay goes to you | The Practice is the merchant, and DoulaCloud takes no part of a Client's payment. Stripe's fee is said because a doula who met it first on her Stripe statement would have been told half of what she pays | The Terms, "Your practice is the merchant"; [ADR-0007](../adr/0007-connect-account-state-is-two-capabilities-and-a-requirements-list.md) |
| If the price goes up | The Terms' promise, in the first person | The Terms, "What a Credit costs" |
| Refunds | The agreement's refund sentence, word for word. Then the support page's own point that only the refund runs out and Credits do not, the two limits it states, and the link to the rule | `message.md`; [`support-page.md`](support-page.md) |
| Where DoulaCloud is offered | The Terms: "It is offered to practices in the United States" | The Terms, "What DoulaCloud is" |

**Not on the page, and why.**

- **No table of plans,** because there is one price.
- **No comparison with any other tool's price** ([ADR-0048](../adr/0048-nothing-holds-a-practice-here-but-the-next-family.md)).
- **No sentence about a discount, a limit or a date** ([ADR-0047](../adr/0047-a-doula-sees-what-moves-her-and-her-own-words-do-the-moving.md)).
- **Nothing about free Credits for each further doula.** It is decided and not built ([ADR-0067](../adr/0067-credits-arrive-with-each-doula-who-takes-an-engagement-and-beta-has-no-end-date.md)).
