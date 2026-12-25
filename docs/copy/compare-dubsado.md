# `/compare/dubsado` — DoulaCloud and Dubsado

**Rewritten 2026-12-25 under [ADR-0088](../adr/0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md).** First written 2026-12-11 on [#3085](https://github.com/markgoho/doula-cloud/issues/3085), under [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md), "A rival's name on a comparison page". It names the tool it compares, which that ADR allows in this document and in the page source under `site/src/routes/compare/` and nowhere else.

**The reader:** a doula comparing by this tool's name. **Where the page starts:** weighs DoulaCloud. **Where it ends:** ready to try it, or gone to Dubsado for a good reason.

The founder has not read this version aloud yet.

The page's strings are in `site/src/routes/compare/dubsado/comparison.ts`, and the shared text around them is in `site/src/routes/compare/Comparison.svelte`. The Credit price is printed from `creditPriceForCopy` (#1841), and so is each break-even count, so "$20" below stands for the price in force.

**Facts rechecked each quarter, next by 2027-03-25.** A fact that has changed is corrected, and one that can no longer be found is taken off the page and this table.

## What each outside fact rests on

Every fact is from Dubsado's own public page, first read on 2026-12-11 and read again on 2026-12-25. No fact had changed.

| Fact on the page | Page | Checked |
|---|---|---|
| Starter $335 a year, Premier $525 a year, no monthly price listed | https://www.dubsado.com/pricing | 2026-12-25 |
| Both plans manage an unlimited number of clients and projects | https://www.dubsado.com/pricing | 2026-12-25 |
| Free trial of 21 days with full access to Premier | https://www.dubsado.com/pricing | 2026-12-25 |
| Scheduling and booking on Premier and not Starter, calendar sync on both | https://www.dubsado.com/pricing | 2026-12-25 |
| Lead capture forms: 1 active on Starter, unlimited on Premier | https://www.dubsado.com/pricing | 2026-12-25 |
| Client portal and mobile app on both plans | https://www.dubsado.com/pricing | 2026-12-25 |
| 3 additional users are free, then 4 to 10 users $25 a month, 11 to 20 $45, 21 to 30 $60 | https://www.dubsado.com/pricing | 2026-12-25 |
| "Form & email templates" on both plans | https://www.dubsado.com/pricing | 2026-12-25 |

**Left off, and why.** Which payment processors it supports and what Dubsado Payments charges are on its help center, not on a page read again, and the processor list is not on its pricing page. Whether contracts carry an e-signature, whether it is HIPAA compliant (the help article returned 401 and was never read), and its page for doulas were not read again, so none is stated. Questionnaires and automated emails are not on its pricing page, so neither is stated.

## What the page says about DoulaCloud, and where trunk shows it

| Line | Where |
|---|---|
| Contract, birth plan, visits, on-call view, messages, invoices, client sign-in link, ask another doula, a link for your website | [`home-page.md`](home-page.md), "What DoulaCloud does" |
| A client can't book a visit or fill in an intake form, and there's no app in an app store | `home-page.md`, "What DoulaCloud doesn't have" |
| No monthly fee, three free Credits, every feature included, sales tax where it applies | [`pricing-page.md`](pricing-page.md) |
| Signs a BAA with a practice covered by HIPAA, from the Terms of 2027-01-01; the wording and its switch are in [`compare-honeybook.md`](compare-honeybook.md) | [`terms-of-service-page.md`](terms-of-service-page.md), "HIPAA and insurance billing" |

## Other strings

| Where | Words |
|---|---|
| `<title>` | DoulaCloud and Dubsado for doulas — DoulaCloud |
| Meta description | Who should pick Dubsado and who should pick DoulaCloud, and what each costs for the births you take in a year. Every fact about Dubsado is from its own pages. |

## On the day DoulaCloud opens

| Here | From that day |
|---|---|
| ", and it opens in January 2027" | Cut, in the first screen and in the meta description |
| **Join the waitlist** | **Take my first three births free**, to signup |
| The waitlist panel | Heading "Try it on your next three births". "You can set up your practice without a credit card. Add your next client and start there." The same button |
| "You want to start today. DoulaCloud opens in January 2027." | Cut |

---

# Who should pick Dubsado, and who should pick DoulaCloud

Dubsado charges by the year, busy or not. DoulaCloud is $20 for each birth you take on. Which one costs less depends on how many births you take in a year.

I'm Mark, and I built DoulaCloud, so check what I say. Everything here about Dubsado is from its own public pages, with a link to each.

DoulaCloud is software for running a doula practice, and it opens in January 2027.

**[Join the waitlist]**, to the form at the foot of the page

## Pick Dubsado if

- You take on 17 births a year or more, and price is what decides it. (In your first year, 20, because three are free.)
- You want a client to book a time with you. Its scheduler is on the Premier plan.
- You want forms a client fills in online. Starter has 1 active lead capture form, and Premier has no limit.
- You want a mobile app. Both plans include one.
- You want to start today. DoulaCloud opens in January 2027.

## Pick DoulaCloud if

- There are months when you don't take on anyone. You won't be charged for those.
- You have a backup, and you want to see who's on call for each birth and which days nobody is. [On call and backups](doula-on-call-schedule.md)
- You want payments due by the week of pregnancy, such as a retainer now and the rest at 36 weeks. [Getting paid](doula-payment-schedule.md)
- You want the birth plan on the same record as the contract, your visit notes, the messages and the invoices.
- You send births to contractors, and you want each contractor to see the fee in writing before accepting. [Working with contractors](contractor-doulas-page.md)

Dubsado includes 3 additional users, then charges $25 a month for 4 to 10. On DoulaCloud, adding another doula to your practice doesn't change what you pay.

Dubsado may do some of these too. I only read the pages linked here, so ask them about the one you need.

## What a year costs

Count the births you took on last year. At $20 each, six births is $120 and twelve is $240.

- Dubsado Starter: $335 a year. Up to 16 births a year cost less on DoulaCloud. From 17 births a year DoulaCloud costs the same or more. [Dubsado pricing](https://www.dubsado.com/pricing), checked on December 25, 2026.
- Dubsado Premier: $525 a year. Up to 26 births a year cost less on DoulaCloud. From 27 births a year DoulaCloud costs the same or more. [Dubsado pricing](https://www.dubsado.com/pricing), checked on December 25, 2026.

These are list prices before tax. Your first three births on DoulaCloud are free, so in your first year take $60 off the DoulaCloud side.

## What Dubsado says about itself

- The Starter plan is $335 a year and the Premier plan is $525 a year. The page lists no monthly price. [Dubsado pricing](https://www.dubsado.com/pricing), checked on December 25, 2026.
- Both plans manage an unlimited number of clients and projects, so the price follows the plan and not the number of clients. [Dubsado pricing](https://www.dubsado.com/pricing), checked on December 25, 2026.
- The free trial lasts 21 days, with full access to the Premier plan. [Dubsado pricing](https://www.dubsado.com/pricing), checked on December 25, 2026.
- Scheduling and booking are on Premier and not on Starter. Both plans sync with your calendar. [Dubsado pricing](https://www.dubsado.com/pricing), checked on December 25, 2026.
- Lead capture forms are 1 active form on Starter and unlimited on Premier. [Dubsado pricing](https://www.dubsado.com/pricing), checked on December 25, 2026.
- Both plans include a client portal and a mobile app. [Dubsado pricing](https://www.dubsado.com/pricing), checked on December 25, 2026.
- The page says 3 additional users are free, then lists 4 to 10 users at $25 a month, 11 to 20 at $45 and 21 to 30 at $60. [Dubsado pricing](https://www.dubsado.com/pricing), checked on December 25, 2026.
- Both plans list "Form & email templates". [Dubsado pricing](https://www.dubsado.com/pricing), checked on December 25, 2026.

I check these facts again every three months, next by March 25, 2027.

## What DoulaCloud does

- You write your contract once. Each client signs it online.
- You write the birth plan. Your client downloads it as a PDF.
- You set every payment for a birth at once. Each is due on a date or in a week of pregnancy.
- You schedule each visit and keep notes on it.
- A client can ask for a visit, and you add it to the schedule.
- For each birth, you see who's on call and which days nobody is.
- You and your client write to each other in one thread.
- Your client pays your invoice by card or from a bank account. The money goes to your own Stripe account. Stripe charges you its fee on each payment.
- Your client signs in from a link in an email and sees the contract, birth plan, visits, messages and invoices.
- You can ask another doula in your practice to take a client. That doula accepts or declines.
- You get a link to put on your website. A family uses it to send you a name and an email address, and can add a phone number and a message.
- You sell postpartum care by the hour, and you and your client both see how many hours are left.
- DoulaCloud doesn't sign a business associate agreement (BAA) and makes no HIPAA claim.

## What DoulaCloud doesn't do

- DoulaCloud doesn't send texts, remind a client about a late invoice, or sync with your calendar.
- A client can't book a visit or fill in an intake form, and there's no app in an app store. DoulaCloud runs in the browser, on your phone or your computer.
- You can't import clients from another tool. Start with your next client.

## If you change your mind

I'll refund any Credit you've bought and haven't used, up to three years after the day you bought it. Just email me, you don't need a reason. A Credit is what pays for one birth.

You can download everything and delete your practice yourself, without a call. If you want a refund, ask before you delete. [How paying by the birth works](pay-per-birth-page.md)

Put your name down and I'll write to you when it opens. You're only joining the waitlist. When it opens, you can set up your practice without a credit card.

[The waitlist card, headed "Join the waitlist"]

---

## Why each part is there

| Part | What it is doing |
|---|---|
| Pick Dubsado if | It comes first, and it is true. A doula who should pick Dubsado finds out in a minute. The break-even count is the lowest price Dubsado lists |
| Pick DoulaCloud if | Each line is one job, with the page about it. Nothing says Dubsado can't do the job, because only the pages listed were read |
| What a year costs | The arithmetic on both sides of the line, printed from the Terms |
| What Dubsado says about itself | Each fact beside its source and its date, as ADR-0069 asks |
| What DoulaCloud doesn't do | Its own heading, so someone skimming sees it |
