# `/compare/honeybook` — DoulaCloud and HoneyBook

**Rewritten 2026-12-25 under [ADR-0088](../adr/0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md).** First written 2026-12-11 on [#3085](https://github.com/markgoho/doula-cloud/issues/3085), under [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md), "A rival's name on a comparison page". It names the tool it compares, which that ADR allows in this document and in the page source under `site/src/routes/compare/` and nowhere else.

**The reader:** a doula comparing by this tool's name. **Where the page starts:** weighs DoulaCloud. **Where it ends:** ready to try it, or gone to HoneyBook for a good reason.

The founder has not read this version aloud yet.

The page's strings are in `site/src/routes/compare/honeybook/comparison.ts`, and the shared text around them is in `site/src/routes/compare/Comparison.svelte`. The Credit price is printed from `creditPriceForCopy` (#1841), and so is each break-even count, so "$20" below stands for the price in force.

**Facts rechecked each quarter, next by 2027-03-25.** A fact that has changed is corrected, and one that can no longer be found is taken off the page and this table.

## What each outside fact rests on

Every fact is from HoneyBook's own public page, first read on 2026-12-11 and read again on 2026-12-25. No fact had changed. No review of it and no note of ours is a source.

| Fact on the page | Page | Checked |
|---|---|---|
| Starter is $29 a month billed yearly, and the page also shows $30 a month for it | https://www.honeybook.com/pricing | 2026-12-25 |
| As many clients and projects as you need with any plan | https://www.honeybook.com/pricing | 2026-12-25 |
| Free trial of 30 days, no credit card required | https://www.honeybook.com/pricing | 2026-12-25 |
| Starter includes proposals and contracts with eSignatures, and invoices on one-time, recurring or custom schedules | https://www.honeybook.com/pricing | 2026-12-25 |
| Contracts "created by attorneys specifically for doulas", and templates for doula invoices, contracts, proposals, questionnaires and emails | https://www.honeybook.com/doula-business-software | 2026-12-25 |
| Scheduler listed under Essentials (Premium includes Essentials), not Starter, "Set and share your availability so clients can book your time" | https://www.honeybook.com/pricing | 2026-12-25 |
| Customizable intake form, embedded or sent directly. Live lead forms up to 2, up to 10, unlimited by plan | https://www.honeybook.com/doula-business-software ; https://www.honeybook.com/pricing | 2026-12-25 |
| Client portal on Starter, "a dedicated page to access files and project details" | https://www.honeybook.com/pricing | 2026-12-25 |
| Team members: Essentials up to 2, Premium unlimited, Starter none listed | https://www.honeybook.com/pricing | 2026-12-25 |
| App for iOS and Android | https://www.honeybook.com/doula-business-software | 2026-12-25 |
| Card fees: "Card fees start at 2.7% + 10¢" and "Fees starting at 2.9% + 25¢", bank transfer 1.5%. The page gives two card rates | https://www.honeybook.com/pricing | 2026-12-25 |
| "Currently, HoneyBook itself isn't HIPAA-compliant." | https://help.honeybook.com/en/articles/8474713-hipaa-compliance-and-honeybook | 2026-12-25 |

**Left off, and why.** The monthly-billing prices ($36, $59, $129) appear on the pricing page with no label saying what they are. The Essentials and Premium prices appear at two amounts each. The name of its payment processor is on no page read. Whether it can serve work other than a doula's, and its automatic payment reminders, were in the research and did not appear on the pages read again.

## What the page says about DoulaCloud, and where trunk shows it

| Line | Where |
|---|---|
| Contract written once, signed online; birth plan as a PDF; visits with notes; on-call view; messages thread; invoices paid by card to the practice's own Stripe account; client signs in from an emailed link; ask another doula; a link for your website to take a client | [`home-page.md`](home-page.md), "What DoulaCloud does" |
| A client can't book a visit or fill in an intake form, and there's no app in an app store | `home-page.md`, "What DoulaCloud doesn't have" |
| No monthly fee, same price for every practice, every feature included, three free Credits, sales tax where it applies | [`pricing-page.md`](pricing-page.md) |
| Signs a BAA with a practice covered by HIPAA, from the Terms of 2027-01-01. Until December 31, 2026 the line is: "DoulaCloud doesn't sign a business associate agreement (BAA) and makes no HIPAA claim." It changes with the Terms in force at the build ([#3484](https://github.com/markgoho/doula-cloud/issues/3484)). | [`terms-of-service-page.md`](terms-of-service-page.md), "HIPAA and insurance billing" |

## Other strings

| Where | Words |
|---|---|
| `<title>` | DoulaCloud and HoneyBook for doulas — DoulaCloud |
| Meta description | Who should pick HoneyBook and who should pick DoulaCloud, and what each costs for the births you take in a year. Every fact about HoneyBook is from its own pages. |

## On the day DoulaCloud opens

| Here | From that day |
|---|---|
| ", and it opens in January 2027" | Cut, in the first screen and in the meta description |
| **Join the waitlist** | **Take my first three births free**, to signup |
| The waitlist panel | Heading "Try it on your next three births". "You can set up your practice without a credit card. Add your next client and start there." The same button |
| "You want to start today. DoulaCloud opens in January 2027." | Cut |

---

# Who should pick HoneyBook, and who should pick DoulaCloud

HoneyBook charges by the month, busy or not. DoulaCloud is $20 for each birth you take on. Which one costs less depends on how many births you take in a year.

I'm Mark, and I built DoulaCloud, so check what I say. Everything here about HoneyBook is from its own public pages, with a link to each.

DoulaCloud is software for running a doula practice, and it opens in January 2027.

**[Join the waitlist]**, to the form at the foot of the page

## Pick HoneyBook if

- You take on 18 births a year or more, and price is what decides it. (In your first year, 21, because three are free.)
- You want a client to book a time with you. Its scheduler starts on the Essentials plan.
- You want a client to fill in an intake form online.
- You want an app from an app store. It has one for iOS and Android.
- You want to start today. DoulaCloud opens in January 2027.

## Pick DoulaCloud if

- There are months when you don't take on anyone. You won't be charged for those.
- You have a backup, and you want to see who's on call for each birth and which days nobody is. [On call and backups](doula-on-call-schedule.md)
- You want payments due by the week of pregnancy, such as a retainer now and the rest at 36 weeks. [Getting paid](doula-payment-schedule.md)
- You want the birth plan on the same record as the contract, your visit notes, the messages and the invoices.
- You send births to contractors, and you want each contractor to see the fee in writing before accepting. [Working with contractors](contractor-doulas-page.md)

HoneyBook lists up to 2 team members on Essentials and unlimited on Premium. On DoulaCloud, adding another doula to your practice doesn't change what you pay.

HoneyBook may do some of these too. I only read the pages linked here, so ask them about the one you need.

## What a year costs

Count the births you took on last year. At $20 each, six births is $120 and twelve is $240.

- HoneyBook Starter at $29 a month billed yearly: $348 a year. Up to 17 births a year cost less on DoulaCloud. From 18 births a year DoulaCloud costs the same or more. [HoneyBook pricing](https://www.honeybook.com/pricing), checked on December 25, 2026.
- HoneyBook Starter at $30 a month, as listed on its pricing page: $360 a year. Up to 17 births a year cost less on DoulaCloud. From 18 births a year DoulaCloud costs the same or more. [HoneyBook pricing](https://www.honeybook.com/pricing), checked on December 25, 2026.

These are list prices before tax. Your first three births on DoulaCloud are free, so in your first year take $60 off the DoulaCloud side.

## What HoneyBook says about itself

- The Starter plan is $29 a month billed yearly. The same page also shows $30 a month for Starter, so it lists two figures. [HoneyBook pricing](https://www.honeybook.com/pricing), checked on December 25, 2026.
- The page says you can add as many clients and projects as you need with any of its plans, so the price follows the plan and not the number of clients. [HoneyBook pricing](https://www.honeybook.com/pricing), checked on December 25, 2026.
- HoneyBook offers a free trial of 30 days, with no credit card required. [HoneyBook pricing](https://www.honeybook.com/pricing), checked on December 25, 2026.
- Starter includes proposals and contracts, and invoices and payments. The page also lists eSignatures on contracts and forms, and invoices on one-time, recurring or custom schedules. [HoneyBook pricing](https://www.honeybook.com/pricing), checked on December 25, 2026.
- Its page for doulas says its contracts are "created by attorneys specifically for doulas", and it offers templates for doula invoices, contracts, proposals, questionnaires and emails. [HoneyBook for doulas](https://www.honeybook.com/doula-business-software), checked on December 25, 2026.
- A scheduler is listed under the Essentials plan, described as "Set and share your availability so clients can book your time." [HoneyBook pricing](https://www.honeybook.com/pricing), checked on December 25, 2026.
- HoneyBook offers an intake form you can customize, embed on your site, or send to clients directly. [HoneyBook for doulas](https://www.honeybook.com/doula-business-software), checked on December 25, 2026.
- Live lead forms are up to 2 on Starter, up to 10 on Essentials and unlimited on Premium. [HoneyBook pricing](https://www.honeybook.com/pricing), checked on December 25, 2026.
- The client portal is on Starter and is described as a dedicated page to access files and project details. [HoneyBook pricing](https://www.honeybook.com/pricing), checked on December 25, 2026.
- Essentials lists up to 2 team members and Premium lists unlimited. Starter lists none. [HoneyBook pricing](https://www.honeybook.com/pricing), checked on December 25, 2026.
- HoneyBook has an app for iOS and Android. [HoneyBook for doulas](https://www.honeybook.com/doula-business-software), checked on December 25, 2026.
- The page gives two card rates, "Card fees start at 2.7% + 10¢" and "Fees starting at 2.9% + 25¢", and a bank transfer fee of 1.5%. [HoneyBook pricing](https://www.honeybook.com/pricing), checked on December 25, 2026.
- Its help article says, "Currently, HoneyBook itself isn't HIPAA-compliant." [HIPAA compliance and HoneyBook](https://help.honeybook.com/en/articles/8474713-hipaa-compliance-and-honeybook), checked on December 25, 2026.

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
| Pick HoneyBook if | It comes first, and it is true. A doula who should pick HoneyBook finds out in a minute. The break-even count is the lowest price HoneyBook lists |
| Pick DoulaCloud if | Each line is one job, with the page about it. Nothing says HoneyBook can't do the job, because only the pages listed were read |
| What a year costs | The arithmetic on both sides of the line, printed from the Terms |
| What HoneyBook says about itself | Each fact beside its source and its date, as ADR-0069 asks |
| What DoulaCloud doesn't do | Its own heading, so someone skimming sees it |
