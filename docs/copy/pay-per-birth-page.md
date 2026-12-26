# `/pay-per-birth` — paying by the birth

**Rewritten 2026-12-25 under [ADR-0088](../adr/0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md).** The first version was written on 2026-12-10 for [#3088](https://github.com/markgoho/doula-cloud/issues/3088) and reworded by the founder the same day. What he struck then still binds the words, and is kept at the end. He has not read this version aloud yet.

**The reader:** a solo birth doula, alone or with a backup, who has looked at a monthly plan or pieced free tools together. The search ad sends this reader here.

**Where the page starts:** looking at tools. **Where it ends:** ready to try it, at the waitlist until DoulaCloud opens and at signup from then.

The price is printed from `creditPrice` in `site/src/lib/legal.ts` ([#1841](https://github.com/markgoho/doula-cloud/issues/1841)), never typed, and shown as a whole-dollar price. "$20", "$120" and "$240" below stand for it, six of it and twelve of it. `site/src/lib/creditPriceCopies.spec.ts` holds this document to the price of the newest version of the Terms.

## Why this address

`/pay-per-birth`. It says how the price works, in the words the page uses. It was `/pay-per-client` until 2026-12-23, chosen because a doula might search for "pay per client"; no search data ever showed that. The founder changed it, because a search result shows the address and it repeated the idea #4022 removed. The old address redirects here (`firebase.json`).

## Layout

Drawn as `/pricing` is, with the same receipt (`PriceBill`) beside the opening lines, since 2026-12-23 ([ADR-0072](../adr/0072-a-site-page-is-a-wide-column-and-only-its-prose-is-held-to-the-measure.md)'s amendment of that day).

## The page's other strings

| Where | Words |
|---|---|
| `<title>` | Doula software you pay for by the birth — DoulaCloud |
| Meta description | DoulaCloud is software for running a doula practice, and it opens in January 2027. $20 for each birth you take on. Your first three are free. |
| Last line | Last updated, then the date the page changed (the search page frame's own) |

The title stays plain, because it is what a search shows and what the ad's reader expects to find. The headline is the page's `headline` in `search.ts`.

## On the day DoulaCloud opens

| Here | From that day |
|---|---|
| "DoulaCloud opens in January 2027." in the first screen | Cut. The button above the fold becomes **Take my first three births free**, to signup |
| The waitlist panel | Heading "Try it on your next three births". "You can set up your practice without a credit card. Add your next client and start there." The same button |
| ", and it opens in January 2027" in the meta description | Cut |

---

# Stop paying for doula software in the months you don't take on a birth

A subscription charges you for August whether you worked in August or not.

DoulaCloud is $20 for each birth you take on. If you don't take on anyone that month, you won't be charged. Your first three births are free.

DoulaCloud opens in January 2027.

**[Join the waitlist]**, to the form at the foot of the page.

## Free tools work until you need one thing fast

Maybe you skipped the subscription and pieced it together. The contract is in one app and the invoice is in another. The birth plan is a PDF in your email, and your notes are on paper.

Then it's 3 a.m., your client is in labor, and you're looking for the birth plan.

## Everything for one birth, together

Each birth has one record, and you can open it on your phone. The contract, the birth plan, your visits and notes, the messages and the invoices are all on it.

A backup who takes over has one screen to read: who's on call, new messages from your client, your notes from the last visit, and the birth plan. Your backup pays nothing to cover a birth for you, even if your backup runs a separate business.

## What $20 buys

A Credit is $20. One Credit covers one birth, with the visits before and after it. Twins are one birth.

You use the Credit the day you add a birth for a client who's hired you, even if the birth is months away. If you add postpartum care within a year of the birth, that birth's Credit still covers it. If a client comes back for another baby, that's a new Credit. If you only do the postpartum care, that's one Credit too.

It's $20 a birth whatever you charge. Adding another doula to your practice doesn't change what you pay, and every feature is included.

## Card fees and sales tax

When a client pays you by card, the card processor charges you [its fee](https://stripe.com/pricing?utm_source=doula.cloud&utm_medium=referral). Sales tax is added to a Credit where it applies.

## What a year costs

Count the births you took on last year and multiply by $20. Six births is $120. Twelve is $240.

As far as I know, DoulaCloud is the only doula software that charges by the birth.

## What it doesn't do

DoulaCloud doesn't send texts or sync with your calendar. A client can't book a visit or fill in an intake form.

You can't import clients from a spreadsheet or another tool, so start with your next client. Adding a birth for a client you're already working with uses a Credit, so you may want to keep those clients where they are now.

DoulaCloud runs in the browser on your phone or your computer. There's no app in an app store.

## If you change your mind

I'll refund any Credit you've bought and haven't used, up to three years after the day you bought it. Just email me, you don't need a reason.

Credits never expire, and the three years only applies to refunds. Free Credits and Credits you've already used can't be refunded. The whole rule is on [the support page](support-page.md).

You can download everything and delete your practice yourself, without a call. If you want a refund, ask before you delete.

## I'm Mark

I built DoulaCloud in Rochester, New York. If you email [hello@doula.cloud](mailto:hello@doula.cloud), you're emailing me.

Put your name down and I'll write to you when it opens. You can set up your practice without a credit card, and your first three births are free.

[The waitlist card, headed "Join the waitlist": the home page's own, with its fields and its fine print. Its heading is the last section's heading.]

---

## Why each part is there

| Part | What it is doing | The record |
|---|---|---|
| The headline and the August line | The complaint this reader arrives with: a monthly charge in a month with no work. The thing at fault is the billing, never the reader | ADR-0088 |
| "$20 for each birth you take on. If you don't take on anyone that month, you won't be charged. Your first three births are free." | The price in the first screen | [ADR-0042](../adr/0042-a-practice-pays-per-engagement-and-doula-cloud-is-paid-when-the-doula-is.md); the Terms |
| Free tools work until you need one thing fast | The other way of solving it, and where it gives out. "Maybe", because not every reader did this | ADR-0088 |
| Everything for one birth, together | One Engagement is one record: `GLOSSARY.md`, **Engagement**. The one screen is the handoff page | `app/src/routes/practices/[practiceId]/engagements/[engagementId]/handoff/` |
| What $20 buys | What a Credit covers, when it is used and what makes a new one ([#4022](https://github.com/markgoho/doula-cloud/issues/4022)). The flat price ([#3945](https://github.com/markgoho/doula-cloud/issues/3945)), the seat question, the card processor's fee and sales tax are kept from the first version | `GLOSSARY.md`, **Credit**; ADR-0042; the Terms; `api/internal/billing/` |
| "As far as I know, DoulaCloud is the only doula software that charges by the birth." | The one "only" on the page. **Checked 2026-12-25** by a web search for doula software with no monthly fee, which found no other; [#995](https://github.com/markgoho/doula-cloud/issues/995) found none on 2026-09-08. The founder knows of none | ADR-0088, which says when it is checked again |
| What it doesn't do | What is missing, said before signup | `qa-facts.md`, "What it does not do today" |
| If you change your mind | The refund in the founder's words, leaving with everything, and whose inbox it is | `support-page.md`; `api/internal/billing/refund.go`; [ADR-0031](../adr/0031-practice-deletion-is-a-thirty-day-window-then-the-erasure-cascade.md); [ADR-0044](../adr/0044-the-founder-goes-where-doulas-already-gather-and-the-site-is-arrived-at.md) |

**Not on the page, and why.**

- **Nothing about free Credits for each further doula.** It is decided and not built ([ADR-0067](../adr/0067-credits-arrive-with-each-doula-who-takes-an-engagement-and-beta-has-no-end-date.md)).
- **No other tool's name and no other tool's price.** The comparison pages do that.
- **No promise that a doula stops chasing payments.** DoulaCloud can email two reminders for each invoice ([ADR-0038](../adr/0038-overdue-is-derived-and-notifies-nobody.md)), and the client still decides when to pay.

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
