# `/compare/honeybook` — HoneyBook or DoulaCloud

**Rewritten 2026-12-25, the second time that day,** after the founder read the version before it: "I really don't like our comparison pages, can we overhaul those? I don't like how much we're sending our potential people to these other sites." First written 2026-12-11 on [#3085](https://github.com/markgoho/doula-cloud/issues/3085). [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md), as amended 2026-12-25, allows the tool's name here and in the page source under `site/src/routes/compare/` and nowhere else. No private research is cited here.

**The reader:** a doula who typed this tool's name into a search box. **Where the page starts:** looks at tools. **Where it ends:** ready to try DoulaCloud on the next client, or writing to the founder about Medicaid billing.

**The argument:** A birth has no fixed date, and someone else may have to go. Software for every small business is built around a booking. Then Medicaid billing, which is part of the price here.

**What it leaves out, and where that is.** The founder read the version of earlier that day and ruled: "there shouldn't be anything feature or price based that leads people to our competitors". So the count of births at which the other tool costs less, and the list of what DoulaCloud doesn't have, are not here. What DoulaCloud doesn't do is on [`pay-per-birth-page.md`](pay-per-birth-page.md), and the page links there in those words. Nothing here says that DoulaCloud is cheaper, because for a doula with many births it isn't.

The Medicaid section is shared, and its record is [`medicaid-billing.md`](medicaid-billing.md). The title names the search, "HoneyBook alternative for doulas", and one sentence under the headline says what DoulaCloud is in the words a search answer can lift.

The founder has not read this version aloud yet.

The page's strings are in `site/src/routes/compare/honeybook/comparison.ts` and `comparison.ts` above it, and the shared text is in `site/src/routes/compare/Comparison.svelte`. The Credit price is printed from `creditPriceForCopy` (#1841), so "$20" below stands for the price in force.

## What each outside fact rests on

The page links to none of these. Every fact is from HoneyBook's own public page. **Rechecked each quarter, next by 2027-03-26.** A fact that has changed is corrected, and one that can no longer be found is taken off the page and this table.

| Fact on the page | Page | Checked |
|---|---|---|
| Lowest listed price $30 a month billed yearly, which is $360 | https://www.honeybook.com/pricing | 2026-12-26 |
| For small businesses: its pricing page groups wedding and portrait photographers, florists, consultants, and doulas | https://www.honeybook.com/pricing | 2026-12-26 |
| Team members start on Essentials, the plan above Starter | https://www.honeybook.com/pricing | 2026-12-26 |
| Its page for doulas covers contracts, invoices and booking, and the words "on call" and "backup" are not on it | https://www.honeybook.com/doula-business-software | 2026-12-26 |
| The words "Medicaid" and "insurance" are on neither page | https://www.honeybook.com/pricing ; https://www.honeybook.com/doula-business-software | 2026-12-26 |

## What the page says about DoulaCloud

Each line is on [`doula-on-call-schedule.md`](doula-on-call-schedule.md), [`doula-payment-schedule.md`](doula-payment-schedule.md), [`contractor-doulas-page.md`](contractor-doulas-page.md), [`pricing-page.md`](pricing-page.md) or [`home-page.md`](home-page.md), with where trunk shows it.

## Other strings

| Where | Words |
|---|---|
| `<title>` | HoneyBook alternative for doulas — DoulaCloud |
| Meta description | What a birth needs from your software, what it costs by the birth, and Medicaid billing for New York. DoulaCloud and HoneyBook, for doulas. |

## On the day DoulaCloud opens

| Here | From that day |
|---|---|
| ", and it opens in January 2027" | Cut |
| **Join the waitlist** | **Take my first three births free**, to signup |
| The waitlist panel | Heading "Try it on your next three births". "You can set up your practice without a credit card. Add your next client and start there." The same button |

---

# A wedding has a date. A birth doesn't.

HoneyBook works for all kinds of small businesses, such as wedding photographers, florists, consultants and doulas.

You're on call for weeks, for a day nobody can name, and sometimes your backup is the one who goes. DoulaCloud is built for that.

DoulaCloud is a HoneyBook alternative made for doulas, and it opens in January 2027.

**[Join the waitlist]**, to the form at the foot of the page

## What a birth needs

HoneyBook's page for doulas doesn't mention being on call or having a backup. DoulaCloud starts there.

- **You see who's on call** for each birth, and which days nobody is.
- **Your backup has one screen to read:** your client's phone number, new messages, your notes from the last visit, and the birth plan. [On call and backups](doula-on-call-schedule.md)
- **Payments follow the pregnancy.** You can make the retainer due now and the rest due at 36 weeks. DoulaCloud works out the day from the due date. [Getting paid](doula-payment-schedule.md)
- **Everything for one birth is together:** the contract your client signs online, the birth plan, your visit notes, the messages and the invoices.

## Medicaid billing for New York doulas, included in the price

New York Medicaid pays a doula up to $1,500 for one pregnancy in New York City, and up to $1,350 in the rest of the state. You have to send claims to get it, and DoulaCloud is built to send them.

Medicaid billing isn't on yet. After DoulaCloud opens, I'll turn it on for one practice at a time. If you want it early, write to me at [hello@doula.cloud](mailto:hello@doula.cloud). If you bill Medicaid in another state, tell me which one, because that's how I'll pick the next.

Once it's on, you can:

- **Check that Medicaid covers your client** before you bill, and see which plan it is.
- **Start the claim from your visits.** The dates and the billing codes are already filled in. If the claim goes to the state and not to a health plan, you also see what it should pay.
- **See what happened to it:** paid, or denied and why. For a claim to the state, you also see the last day you can fix it.

You don't pay extra for a claim, a coverage check, or sending a denied claim again. Each doula has to be enrolled in New York Medicaid and sign a form for the state every year. A practice can bill as a group.

[How to bill New York Medicaid from DoulaCloud](doula-medicaid-billing.md)

HoneyBook's pricing page and its page for doulas don't mention Medicaid or insurance claims.

## You pay for births, not months

DoulaCloud is $20 for each birth you take on. If you don't take on anyone in a month, you won't be charged.

That covers the contract, the birth plan, on-call days, messages and invoices, for you and every doula in your practice, and New York Medicaid claims once I've turned them on for you.

Six births is $120 a year. In your first year it's $60, because your first three are free. Postpartum care you sell on its own counts as a birth.

HoneyBook's lowest price is $30 a month, billed yearly. That's $360 a year, whether you take on ten births or none.

If there are two of you, HoneyBook's team members start on its Essentials plan, which costs more. On DoulaCloud, another doula in your practice doesn't change the price.

## Try it on your next client

You can't import clients from another tool, and you don't have to move everything over. Let the births you have now finish where they are, and start with your next client.

I'm Mark, and I built DoulaCloud. You buy a Credit for each birth, and it's spent once you use it. I'll refund any you've bought and haven't used, up to three years after the day you bought it.

You can download everything and delete your practice yourself, without a call. If you want a refund, ask before you delete. [What DoulaCloud does and doesn't do](pay-per-birth-page.md)

What this page says about HoneyBook is from its own website, checked on December 26, 2026. Prices are before tax. I check this page again every three months.

Put your name down and I'll write to you when it opens. You're only joining the waitlist. When it opens, you can set up your practice without a credit card.

[The waitlist card, headed "Join the waitlist"]

## Questions about DoulaCloud

Three questions to press and a link to ask another. The words are in [`ask-page.md`](ask-page.md), under "Questions to press" (#4586).
