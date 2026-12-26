# `/compare/doulado` — Doulado or DoulaCloud

**Rewritten 2026-12-25, the second time that day,** after the founder read the version before it: "I really don't like our comparison pages, can we overhaul those? I don't like how much we're sending our potential people to these other sites." First written 2026-12-11 on [#3085](https://github.com/markgoho/doula-cloud/issues/3085). [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md), as amended 2026-12-25, allows the tool's name here and in the page source under `site/src/routes/compare/` and nowhere else. No private research is cited here.

**The reader:** a doula who typed this tool's name into a search box. **Where the page starts:** looks at tools. **Where it ends:** ready to try DoulaCloud on the next client, or writing to the founder about Medicaid billing.

**The argument:** It is made for doulas, so the argument is the price: a quiet month, and what a claim costs to send. Nothing says it lacks an on-call calendar, because it has one.

**What it leaves out, and where that is.** The founder read the version of earlier that day and ruled: "there shouldn't be anything feature or price based that leads people to our competitors". So the count of births at which the other tool costs less, and the list of what DoulaCloud doesn't have, are not here. What DoulaCloud doesn't do is on [`pay-per-birth-page.md`](pay-per-birth-page.md), and the page links there in those words. Nothing here says that DoulaCloud is cheaper, because for a doula with many births it isn't.

The Medicaid section is shared, and its record is [`medicaid-billing.md`](medicaid-billing.md). The title names the search, "Doulado alternative for doulas", and one sentence under the headline says what DoulaCloud is in the words a search answer can lift.

The founder has not read this version aloud yet.

The page's strings are in `site/src/routes/compare/doulado/comparison.ts` and `comparison.ts` above it, and the shared text is in `site/src/routes/compare/Comparison.svelte`. The Credit price is printed from `creditPriceForCopy` (#1841), so "$20" below stands for the price in force.

## What each outside fact rests on

The page links to none of these. Every fact is from Doulado's own public page. **Rechecked each quarter, next by 2027-03-26.** A fact that has changed is corrected, and one that can no longer be found is taken off the page and this table.

| Fact on the page | Page | Checked |
|---|---|---|
| Starter $19 a month, Premium $29 a month, 2 months free on an annual plan and no annual price listed. The page works out ten months of each | https://doulado.co/ | 2026-12-26 |
| An on-call calendar | https://help.doulado.co/ (On-Call Schedule, On-Call Windows) | 2026-12-26 |
| Contracts as document templates; invoices | https://doulado.co/ | 2026-12-26 |
| Teams are on Premium | https://doulado.co/ | 2026-12-26 |
| No refund once a payment has been made; cancel or pause at any time | https://doulado.co/ | 2026-12-26 |
| Claims, coverage checks and payment notices need the Premium or Impact plan, and cost $1.00 each | https://help.doulado.co/article/280-claims-setup-getting-started | 2026-12-26 |
| It bills Medicaid and private insurance across the country. The page says it sends claims, and the reader learns that ours start with New York | https://doulado.co/ | 2026-12-26 |

## What the page says about DoulaCloud

Each line is on [`doula-on-call-schedule.md`](doula-on-call-schedule.md), [`doula-payment-schedule.md`](doula-payment-schedule.md), [`contractor-doulas-page.md`](contractor-doulas-page.md), [`pricing-page.md`](pricing-page.md) or [`home-page.md`](home-page.md), with where trunk shows it.

## Other strings

| Where | Words |
|---|---|
| `<title>` | Doulado alternative for doulas — DoulaCloud |
| Meta description | What you pay by the birth and by the month, what it costs to send a Medicaid claim, and what your backup sees. DoulaCloud and Doulado. |

## On the day DoulaCloud opens

| Here | From that day |
|---|---|
| ", and it opens in January 2027" | Cut |
| **Join the waitlist** | **Take my first three births free**, to signup |
| The waitlist panel | Heading "Try it on your next three births". "You can set up your practice without a credit card. Add your next client and start there." The same button |

---

# Pay for the births you take on, not the months between them

Doulado charges by the month. If you bill insurance, it charges another $1 for each claim, each coverage check and each electronic payment notice.

DoulaCloud charges for each birth. Once New York Medicaid billing is on, claims are part of that price.

DoulaCloud is a Doulado alternative that you pay for by the birth, and it opens in January 2027.

**[Join the waitlist]**, to the form at the foot of the page

## When you can't be there

Doulado has teams and an on-call calendar. In DoulaCloud, it works like this.

- **You ask a backup, with the fee in writing.** The other doula sees what you'll pay before saying yes, makes a free sign-in, and pays nothing. [Working with contractors](contractor-doulas-page.md)
- **Your backup has one screen to read:** your client's phone number, new messages, your notes from the last visit, and the birth plan. [On call and backups](doula-on-call-schedule.md)
- **You see who's on call** for each birth, and which days nobody is.

## Medicaid billing for New York doulas, included in the price

New York Medicaid pays a doula up to $1,500 for one pregnancy in New York City, and up to $1,350 in the rest of the state. You have to send claims to get it, and DoulaCloud is built to send them.

Medicaid billing isn't on yet. After DoulaCloud opens, I'll turn it on for one practice at a time. If you want it early, write to me at [hello@doula.cloud](mailto:hello@doula.cloud). If you bill Medicaid in another state, tell me which one, because that's how I'll pick the next.

Once it's on, you can:

- **Check that Medicaid covers your client** before you bill, and see which plan it is.
- **Start the claim from your visits.** The dates and the billing codes are already filled in. If the claim goes to the state and not to a health plan, you also see what it should pay.
- **See what happened to it:** paid, or denied and why. For a claim to the state, you also see the last day you can fix it.

You don't pay extra for a claim, a coverage check, or sending a denied claim again. Each doula has to be enrolled in New York Medicaid and sign a form for the state every year. A practice can bill as a group.

[How to bill New York Medicaid from DoulaCloud](doula-medicaid-billing.md)

On Doulado, claims need at least the Premium plan, at $29 a month, before the $1 charges.

## You pay for births, not months

DoulaCloud is $20 for each birth you take on. If you don't take on anyone in a month, you won't be charged.

That covers the contract, the birth plan, on-call days, messages and invoices, for you and every doula in your practice, and New York Medicaid claims once I've turned them on for you.

Six births is $120 a year. In your first year it's $60, because your first three are free. Postpartum care you sell on its own counts as a birth.

Doulado starts at $19 a month, or $228 a year. Pay for the year up front and two months are free, which works out to $190. You can pause or cancel anytime.

If there are two of you, Doulado's teams are on its Premium plan. On DoulaCloud, another doula in your practice doesn't change the price.

## Try it on your next client

You can't import clients from another tool, and you don't have to move everything over. Let the births you have now finish where they are, and start with your next client.

I'm Mark, and I built DoulaCloud. You buy a Credit for each birth, and it's spent once you use it. I'll refund any you've bought and haven't used, up to three years after the day you bought it. Doulado says it doesn't refund a payment once it's made.

You can download everything and delete your practice yourself, without a call. If you want a refund, ask before you delete. [What DoulaCloud does and doesn't do](pay-per-birth-page.md)

What this page says about Doulado is from its own website, checked on December 26, 2026. Prices are before tax. I check this page again every three months.

Put your name down and I'll write to you when it opens. You're only joining the waitlist. When it opens, you can set up your practice without a credit card.

[The waitlist card, headed "Join the waitlist"]

## Questions about DoulaCloud

Three questions to press and a link to ask another. The words are in [`ask-page.md`](ask-page.md), under "Questions to press" (#4586).
