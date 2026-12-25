# `/compare/honeybook` — HoneyBook or DoulaCloud

**Rewritten 2026-12-25, the second time that day,** after the founder read the version before it: "I really don't like our comparison pages, can we overhaul those? I don't like how much we're sending our potential people to these other sites." First written 2026-12-11 on [#3085](https://github.com/markgoho/doula-cloud/issues/3085). [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md), as amended 2026-12-25, allows the tool's name here and in the page source under `site/src/routes/compare/` and nowhere else. No private research is cited here.

**The reader:** a doula who typed this tool's name into a search box. **Where the page starts:** looks at tools. **Where it ends:** ready to try DoulaCloud on the next client, or sure that HoneyBook fits better.

**The one argument:** A birth has no fixed date, and someone else may have to go. Software for every small business is built around a booking.

The founder has not read this version aloud yet.

The page's strings are in `site/src/routes/compare/honeybook/comparison.ts` and `comparison.ts` above it, and the shared text is in `site/src/routes/compare/Comparison.svelte`. The Credit price is printed from `creditPriceForCopy` (#1841), and so is the break-even count, so "$20" below stands for the price in force.

## What each outside fact rests on

The page links to none of these. Every fact is from HoneyBook's own public page. **Rechecked each quarter, next by 2027-03-25.** A fact that has changed is corrected, and one that can no longer be found is taken off the page and this table.

| Fact on the page | Page | Checked |
|---|---|---|
| Lowest listed price $29 a month billed yearly, which is $348 | https://www.honeybook.com/pricing | 2026-12-25 |
| For small businesses: its pricing page groups wedding and portrait photographers, florists, consultants, and doulas | https://www.honeybook.com/pricing | 2026-12-25 |
| Team members start on Essentials, the plan above Starter | https://www.honeybook.com/pricing | 2026-12-25 |
| Clients book a time through its scheduler | https://www.honeybook.com/pricing | 2026-12-25 |
| An intake form; an app for iOS and Android | https://www.honeybook.com/doula-business-software | 2026-12-25 |
| Its page for doulas covers contracts, invoices and booking, and the words "on call" and "backup" are not on it | https://www.honeybook.com/doula-business-software | 2026-12-25 |

## What the page says about DoulaCloud

Each line is on [`doula-on-call-schedule.md`](doula-on-call-schedule.md), [`doula-payment-schedule.md`](doula-payment-schedule.md), [`contractor-doulas-page.md`](contractor-doulas-page.md), [`pricing-page.md`](pricing-page.md) or [`home-page.md`](home-page.md), with where trunk shows it.

## Other strings

| Where | Words |
|---|---|
| `<title>` | HoneyBook or DoulaCloud for doulas — DoulaCloud |
| Meta description | What a birth needs from your software, what a year costs, and when to pick HoneyBook instead of DoulaCloud. |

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

DoulaCloud is software for running a doula practice, and it opens in January 2027.

**[Join the waitlist]**, to the form at the foot of the page

## What a birth needs

HoneyBook's page for doulas covers contracts, invoices and booking. It doesn't mention being on call or having a backup.

- **You see who's on call** for each birth, and which days nobody is.
- **Your backup has one screen to read:** your client's phone number, new messages, your notes from the last visit, and the birth plan. [On call and backups](doula-on-call-schedule.md)
- **Payments follow the pregnancy.** You can make the retainer due now and the rest due at 36 weeks. DoulaCloud works out the day from the due date. [Getting paid](doula-payment-schedule.md)
- **Everything for one birth is together:** the contract your client signs online, the birth plan, your visit notes, the messages and the invoices.

## You pay for births, not months

DoulaCloud is $20 for each birth you take on. If you don't take on anyone in a month, you won't be charged.

Six births is $120 a year. In your first year it's $60, because your first three are free.

HoneyBook's lowest price is $29 a month, billed yearly. That's $348 a year, whether you take on two births or twenty.

If there are two of you, HoneyBook's team members start on its Essentials plan, the next one up. On DoulaCloud, adding another doula to your practice doesn't change what you pay.

## Try it on your next client

You can't import clients from another tool. Let the births you have now finish where they are, and move over with your next client.

I'm Mark, and I built DoulaCloud. You buy a Credit for each birth, and it's spent once you use it. I'll refund any you've bought and haven't used, up to three years after the day you bought it.

You can download everything and delete your practice yourself, without a call. If you want a refund, ask before you delete. [How paying by the birth works](pay-per-birth-page.md)

## When to pick HoneyBook instead

If you take on 18 births a year or more, and price is what decides it, HoneyBook costs less. In your first year it costs less from 21, because your first three here are free. Postpartum care you sell on its own counts as a birth.

Also pick HoneyBook if you want clients to book a time with you or fill in an intake form online, or you want an app from an app store. DoulaCloud doesn't have those.

DoulaCloud also doesn't send texts, remind a client about a late invoice, or sync with your calendar. It runs in the browser, on your phone or your computer.

What this page says about HoneyBook is from its own website, checked on December 25, 2026. Prices are before tax. I check this page again every three months.

Put your name down and I'll write to you when it opens. You're only joining the waitlist. When it opens, you can set up your practice without a credit card.

[The waitlist card, headed "Join the waitlist"]
