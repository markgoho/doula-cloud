# `/compare/dubsado` — Dubsado or DoulaCloud

**Rewritten 2026-12-25, the second time that day,** after the founder read the version before it: "I really don't like our comparison pages, can we overhaul those? I don't like how much we're sending our potential people to these other sites." First written 2026-12-11 on [#3085](https://github.com/markgoho/doula-cloud/issues/3085). [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md), as amended 2026-12-25, allows the tool's name here and in the page source under `site/src/routes/compare/` and nowhere else. No private research is cited here.

**The reader:** a doula who typed this tool's name into a search box. **Where the page starts:** looks at tools. **Where it ends:** ready to try DoulaCloud on the next client, or sure that Dubsado fits better.

**The one argument:** A workflow moves a client from one step to the next. The hard part of a birth is the night someone else has to go.

The founder has not read this version aloud yet.

The page's strings are in `site/src/routes/compare/dubsado/comparison.ts` and `comparison.ts` above it, and the shared text is in `site/src/routes/compare/Comparison.svelte`. The Credit price is printed from `creditPriceForCopy` (#1841), and so is the break-even count, so "$20" below stands for the price in force.

## What each outside fact rests on

The page links to none of these. Every fact is from Dubsado's own public page. **Rechecked each quarter, next by 2027-03-25.** A fact that has changed is corrected, and one that can no longer be found is taken off the page and this table.

| Fact on the page | Page | Checked |
|---|---|---|
| Lowest listed price $335 a year | https://www.dubsado.com/pricing | 2026-12-25 |
| Made for creative businesses, and names web designers, florists and wedding planners | https://www.dubsado.com/ | 2026-12-25 |
| Workflows; proposals, contracts and invoices | https://www.dubsado.com/ | 2026-12-25 |
| A client portal and a mobile app on both plans; forms; 3 additional users free, then paid | https://www.dubsado.com/pricing | 2026-12-25 |
| Clients book a time, on Premier | https://www.dubsado.com/pricing | 2026-12-25 |
| The words "on call" and "backup" are on neither page | https://www.dubsado.com/ ; https://www.dubsado.com/pricing | 2026-12-25 |

## What the page says about DoulaCloud

Each line is on [`doula-on-call-schedule.md`](doula-on-call-schedule.md), [`doula-payment-schedule.md`](doula-payment-schedule.md), [`contractor-doulas-page.md`](contractor-doulas-page.md), [`pricing-page.md`](pricing-page.md) or [`home-page.md`](home-page.md), with where trunk shows it.

## Other strings

| Where | Words |
|---|---|
| `<title>` | Dubsado or DoulaCloud for doulas — DoulaCloud |
| Meta description | What a birth needs from your software, what a year costs, and when to pick Dubsado instead of DoulaCloud. |

## On the day DoulaCloud opens

| Here | From that day |
|---|---|
| ", and it opens in January 2027" | Cut |
| **Join the waitlist** | **Take my first three births free**, to signup |
| The waitlist panel | Heading "Try it on your next three births". "You can set up your practice without a credit card. Add your next client and start there." The same button |

---

# Your client is in labor, and you're at another birth

Your backup needs a phone number, the birth plan, and what you talked about at the last visit.

Dubsado is made for creative businesses, such as web designers, florists and wedding planners. Its workflows move a client from one step to the next. DoulaCloud is made for doulas.

DoulaCloud is software for running a doula practice, and it opens in January 2027.

**[Join the waitlist]**, to the form at the foot of the page

## What a birth needs

Dubsado has contracts, invoices and a client portal. Its home page and pricing page don't mention being on call or having a backup.

- **Your backup has one screen to read:** your client's phone number, new messages, your notes from the last visit, and the birth plan. [On call and backups](doula-on-call-schedule.md)
- **You see who's on call** for each birth, and which days nobody is.
- **Payments follow the pregnancy.** You can make the retainer due now and the rest due at 36 weeks. DoulaCloud works out the day from the due date. [Getting paid](doula-payment-schedule.md)
- **Everything for one birth is together:** the contract your client signs online, the birth plan, your visit notes, the messages and the invoices.

## You pay for births, not months

DoulaCloud is $20 for each birth you take on. If you don't take on anyone in a month, you won't be charged.

Six births is $120 a year. In your first year it's $60, because your first three are free.

Dubsado's lowest price is $335 a year, whether you take on two births or twenty.

Dubsado includes 3 more users. After that, you pay extra. On DoulaCloud, adding another doula to your practice doesn't change what you pay.

## Try it on your next client

You can't import clients from another tool. Let the births you have now finish where they are, and move over with your next client.

I'm Mark, and I built DoulaCloud. You buy a Credit for each birth, and it's spent once you use it. I'll refund any you've bought and haven't used, up to three years after the day you bought it.

You can download everything and delete your practice yourself, without a call. If you want a refund, ask before you delete. [How paying by the birth works](pay-per-birth-page.md)

## When to pick Dubsado instead

If you take on 17 births a year or more, and price is what decides it, Dubsado costs less. In your first year it costs less from 20, because your first three here are free. Postpartum care you sell on its own counts as a birth.

Also pick Dubsado if you want clients to book a time with you or fill in a form online, or you want a mobile app. DoulaCloud doesn't have those.

DoulaCloud also doesn't send texts, remind a client about a late invoice, or sync with your calendar. It runs in the browser, on your phone or your computer.

What this page says about Dubsado is from its own website, checked on December 25, 2026. Prices are before tax. I check this page again every three months.

Put your name down and I'll write to you when it opens. You're only joining the waitlist. When it opens, you can set up your practice without a credit card.

[The waitlist card, headed "Join the waitlist"]
