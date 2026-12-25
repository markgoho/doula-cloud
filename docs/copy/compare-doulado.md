# `/compare/doulado` — Doulado or DoulaCloud

**Rewritten 2026-12-25, the second time that day,** after the founder read the version before it: "I really don't like our comparison pages, can we overhaul those? I don't like how much we're sending our potential people to these other sites." First written 2026-12-11 on [#3085](https://github.com/markgoho/doula-cloud/issues/3085). [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md), as amended 2026-12-25, allows the tool's name here and in the page source under `site/src/routes/compare/` and nowhere else. No private research is cited here.

**The reader:** a doula who typed this tool's name into a search box. **Where the page starts:** looks at tools. **Where it ends:** ready to try DoulaCloud on the next client, or sure that Doulado fits better.

**The one argument:** It is made for doulas, so the argument is the price of a quiet month, and then what a backup gets. Nothing says it lacks an on-call calendar, because it has one.

The founder has not read this version aloud yet.

The page's strings are in `site/src/routes/compare/doulado/comparison.ts` and `comparison.ts` above it, and the shared text is in `site/src/routes/compare/Comparison.svelte`. The Credit price is printed from `creditPriceForCopy` (#1841), and so is the break-even count, so "$20" below stands for the price in force.

## What each outside fact rests on

The page links to none of these. Every fact is from Doulado's own public page. **Rechecked each quarter, next by 2027-03-25.** A fact that has changed is corrected, and one that can no longer be found is taken off the page and this table.

| Fact on the page | Page | Checked |
|---|---|---|
| Starter $19 a month, Premium $29 a month, 2 months free on an annual plan and no annual price listed. The page works out ten months of each | https://doulado.co/ | 2026-12-25 |
| An on-call calendar | https://help.doulado.co/ (On-Call Schedule, On-Call Windows) | 2026-12-25 |
| Contracts as document templates; invoices | https://doulado.co/ | 2026-12-25 |
| Teams are on Premium | https://doulado.co/ | 2026-12-25 |
| No refund once a payment has been made; cancel or pause at any time | https://doulado.co/ | 2026-12-25 |
| Bills Medicaid and private insurance; booking pages, video appointments and client texts | https://doulado.co/ | 2026-12-25 |

## What the page says about DoulaCloud

Each line is on [`doula-on-call-schedule.md`](doula-on-call-schedule.md), [`doula-payment-schedule.md`](doula-payment-schedule.md), [`contractor-doulas-page.md`](contractor-doulas-page.md), [`pricing-page.md`](pricing-page.md) or [`home-page.md`](home-page.md), with where trunk shows it.

## Other strings

| Where | Words |
|---|---|
| `<title>` | Doulado or DoulaCloud for doulas — DoulaCloud |
| Meta description | What a year costs by the birth and by the month, what your backup sees, and when to pick Doulado instead of DoulaCloud. |

## On the day DoulaCloud opens

| Here | From that day |
|---|---|
| ", and it opens in January 2027" | Cut |
| **Join the waitlist** | **Take my first three births free**, to signup |
| The waitlist panel | Heading "Try it on your next three births". "You can set up your practice without a credit card. Add your next client and start there." The same button |

---

# Pay for the births you take on, not the months between them

Doulado is made for doulas too. It has contracts, invoices and an on-call calendar, and it charges by the month.

DoulaCloud is software for running a doula practice, and it opens in January 2027.

**[Join the waitlist]**, to the form at the foot of the page

## You pay for births, not months

DoulaCloud is $20 for each birth you take on. If you don't take on anyone in a month, you won't be charged.

Six births is $120 a year. In your first year it's $60, because your first three are free.

Doulado's lowest price is $19 a month. Paid for a year, with the two free months it offers, that's $190. You can pause or cancel it at any time.

If there are two of you, Doulado's teams are on its Premium plan. That's $29 a month, or $290 a year counted the same way. On DoulaCloud, adding another doula to your practice doesn't change what you pay.

## When you can't be there

Doulado has teams and an on-call calendar. In DoulaCloud, it works like this.

- **You ask a backup, with the fee in writing.** The other doula sees what you'll pay before saying yes, makes a free sign-in, and pays nothing. [Working with contractors](contractor-doulas-page.md)
- **Your backup has one screen to read:** your client's phone number, new messages, your notes from the last visit, and the birth plan. [On call and backups](doula-on-call-schedule.md)
- **You see who's on call** for each birth, and which days nobody is.

## Try it on your next client

You can't import clients from another tool. Let the births you have now finish where they are, and move over with your next client.

Doulado says it doesn't refund a payment once it's made.

I'm Mark, and I built DoulaCloud. You buy a Credit for each birth, and it's spent once you use it. I'll refund any you've bought and haven't used, up to three years after the day you bought it.

You can download everything and delete your practice yourself, without a call. If you want a refund, ask before you delete. [How paying by the birth works](pay-per-birth-page.md)

## When to pick Doulado instead

If you take on 10 births a year or more, and price is what decides it, Doulado costs less. In your first year it costs less from 13, because your first three here are free. Postpartum care you sell on its own counts as a birth.

Also pick Doulado if you bill Medicaid or private insurance, or you want booking pages, video appointments or texts to your clients. DoulaCloud doesn't have those.

DoulaCloud also doesn't remind a client about a late invoice or sync with your calendar. It runs in the browser, on your phone or your computer.

What this page says about Doulado is from its own website, checked on December 25, 2026. Prices are before tax. I check this page again every three months.

Put your name down and I'll write to you when it opens. You're only joining the waitlist. When it opens, you can set up your practice without a credit card.

[The waitlist card, headed "Join the waitlist"]
