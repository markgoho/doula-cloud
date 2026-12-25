# `/compare/doulado` — DoulaCloud and Doulado

**Rewritten 2026-12-25 under [ADR-0088](../adr/0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md).** First written 2026-12-11 on [#3085](https://github.com/markgoho/doula-cloud/issues/3085), under [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md), "A rival's name on a comparison page". It names the tool it compares, which that ADR allows in this document and in the page source under `site/src/routes/compare/` and nowhere else.

**The reader:** a doula comparing by this tool's name. **Where the page starts:** weighs DoulaCloud. **Where it ends:** ready to try it, or gone to Doulado for a good reason.

The founder has not read this version aloud yet.

The page's strings are in `site/src/routes/compare/doulado/comparison.ts`, and the shared text around them is in `site/src/routes/compare/Comparison.svelte`. The Credit price is printed from `creditPriceForCopy` (#1841), and so is each break-even count, so "$20" below stands for the price in force.

**Facts rechecked each quarter, next by 2027-03-25.** A fact that has changed is corrected, and one that can no longer be found is taken off the page and this table.

## What each outside fact rests on

Every fact is from Doulado's own public page, first read on 2026-12-11 and read again on 2026-12-25. No fact had changed.

| Fact on the page | Page | Checked |
|---|---|---|
| Starter $19 a month, Premium (the one with HIPAA compliance) $29 a month, Impact custom, annual plans with 2 months free and no annual price listed. The page works out ten months of each plan and says it assumed so | https://doulado.co/ | 2026-12-25 |
| Starter lists Unlimited Clients, Appointment Scheduling, Client Messaging, Documents & Templates, Files & Resources, Invoicing & Payments, Lead Forms | https://doulado.co/ | 2026-12-25 |
| Premium adds Claims Submission, Team Management, Booking Pages, Video Appointments, Client Text Notifications | https://doulado.co/ | 2026-12-25 |
| Bill Medicaid and private insurance for doula care, with additional fees on claim features | https://doulado.co/ | 2026-12-25 |
| The BAA article starts with subscribing to a compliant plan | https://help.doulado.co/article/47-getting-a-signed-baa | 2026-12-25 |
| Booking pages through the client portal or a direct link, on Premium | https://doulado.co/ | 2026-12-25 |
| Document templates can be sent to clients to be signed | https://doulado.co/ | 2026-12-25 |
| Accept online payments through Stripe, or record payments received outside Doulado | https://help.doulado.co/article/423-payment-processing | 2026-12-25 |

**Left off, and why.** Its free trial, per-seat team price, claim fee amounts, Stripe fee rates, mobile app and HSA or FSA acceptance are on no public page read again, so none is stated. The number of payers it reaches was in the research and did not appear on the page when read again.

## What the page says about DoulaCloud, and where trunk shows it

| Line | Where |
|---|---|
| Contract, birth plan, visits, on-call view, messages, invoices, client sign-in link, ask another doula, a link for your website | [`home-page.md`](home-page.md), "What DoulaCloud does" |
| A client can't book a visit or fill in an intake form, and there's no app in an app store | `home-page.md`, "What DoulaCloud doesn't have" |
| No monthly fee, three free Credits, every feature included, sales tax where it applies | [`pricing-page.md`](pricing-page.md) |
| Signs a BAA with a practice covered by HIPAA, from the Terms of 2027-01-01. Until December 31, 2026 the line is: "DoulaCloud doesn't sign a BAA or submit claims. Its Terms ask you to tell me before your practice sends its first electronic claim." It changes with the Terms in force at the build ([#3484](https://github.com/markgoho/doula-cloud/issues/3484)). Claims to New York Medicaid are not mentioned until [#3483](https://github.com/markgoho/doula-cloud/issues/3483)'s walk in production passes | [`terms-of-service-page.md`](terms-of-service-page.md), "HIPAA and insurance billing" |

## Other strings

| Where | Words |
|---|---|
| `<title>` | DoulaCloud and Doulado for doulas — DoulaCloud |
| Meta description | Who should pick Doulado and who should pick DoulaCloud, and what each costs for the births you take in a year. Every fact about Doulado is from its own pages. |

## On the day DoulaCloud opens

| Here | From that day |
|---|---|
| ", and it opens in January 2027" | Cut, in the first screen and in the meta description |
| **Join the waitlist** | **Take my first three births free**, to signup |
| The waitlist panel | Heading "Try it on your next three births". "You can set up your practice without a credit card. Add your next client and start there." The same button |
| "You want to start today. DoulaCloud opens in January 2027." | Cut |
| The BAA lines | They change with the Terms in force |

---

# Who should pick Doulado, and who should pick DoulaCloud

Doulado charges by the month, busy or not. DoulaCloud is $20 for each birth you take on. Which one costs less depends on how many births you take in a year.

I'm Mark, and I built DoulaCloud, so check what I say. Everything here about Doulado is from its own public pages, with a link to each.

DoulaCloud is software for running a doula practice, and it opens in January 2027.

**[Join the waitlist]**, to the form at the foot of the page

## Pick Doulado if

- You take on 10 births a year or more, and price is what decides it. (In your first year, 13, because three are free.)
- You bill Medicaid or private insurance. Its Premium plan, $29 a month, has claims submission, with a fee for each claim, and a signed business associate agreement (BAA). DoulaCloud doesn't sign a BAA or submit claims. If you send electronic claims some other way, DoulaCloud's Terms ask you to tell me before you start.
- You want a client to book a time with you. Its booking pages are on Premium.
- You want video appointments, or texts sent to your clients. Both are on Premium.
- You want to start today. DoulaCloud opens in January 2027.

## Pick DoulaCloud if

- There are months when you don't take on anyone. You won't be charged for those.
- You have a backup, and you want to see who's on call for each birth and which days nobody is. [On call and backups](doula-on-call-schedule.md)
- You want payments due by the week of pregnancy, such as a retainer now and the rest at 36 weeks. [Getting paid](doula-payment-schedule.md)
- You want the birth plan on the same record as the contract, your visit notes, the messages and the invoices.
- You send births to contractors, and you want each contractor to see the fee in writing before accepting. [Working with contractors](contractor-doulas-page.md)

Doulado lists Team Management on Premium, so if there are two of you, compare the Premium price. On DoulaCloud, adding another doula to your practice doesn't change what you pay.

Doulado may do some of these too. I only read the pages linked here, so ask them about the one you need.

## What a year costs

Count the births you took on last year. At $20 each, six births is $120 and twelve is $240.

- Doulado Starter on an annual plan, if 2 months free means paying for 10: $190 a year. Up to 9 births a year cost less on DoulaCloud. From 10 births a year DoulaCloud costs the same or more. [Doulado home page and pricing](https://doulado.co/), checked on December 25, 2026.
- Doulado Starter at $19 a month: $228 a year. Up to 11 births a year cost less on DoulaCloud. From 12 births a year DoulaCloud costs the same or more. [Doulado home page and pricing](https://doulado.co/), checked on December 25, 2026.
- Doulado Premium on an annual plan, counted the same way: $290 a year. Up to 14 births a year cost less on DoulaCloud. From 15 births a year DoulaCloud costs the same or more. [Doulado home page and pricing](https://doulado.co/), checked on December 25, 2026.
- Doulado Premium at $29 a month: $348 a year. Up to 17 births a year cost less on DoulaCloud. From 18 births a year DoulaCloud costs the same or more. [Doulado home page and pricing](https://doulado.co/), checked on December 25, 2026.

These are list prices before tax. Your first three births on DoulaCloud are free, so in your first year take $60 off the DoulaCloud side.

## What Doulado says about itself

- The Starter plan is $19 a month and the Premium plan (the one with HIPAA compliance) is $29 a month. A third plan, Impact, has custom pricing. The page mentions annual plans with 2 months free and lists no annual price. [Doulado home page and pricing](https://doulado.co/), checked on December 25, 2026.
- Starter lists Unlimited Clients, Appointment Scheduling, Client Messaging, Documents & Templates, Files & Resources, Invoicing & Payments and Lead Forms. [Doulado home page and pricing](https://doulado.co/), checked on December 25, 2026.
- Premium adds Claims Submission, Team Management, Booking Pages, Video Appointments and Client Text Notifications. [Doulado home page and pricing](https://doulado.co/), checked on December 25, 2026.
- The page says it allows you to bill Medicaid and private insurance for doula care, and that claim features carry additional fees. [Doulado home page and pricing](https://doulado.co/), checked on December 25, 2026.
- Its help article on getting a signed Business Associate Agreement (BAA) starts with subscribing to a compliant plan. [Getting a signed BAA](https://help.doulado.co/article/47-getting-a-signed-baa), checked on December 25, 2026.
- Booking pages let a client book through the client portal or a direct link. They are on Premium. [Doulado home page and pricing](https://doulado.co/), checked on December 25, 2026.
- You can send document templates to clients to sign. [Doulado home page and pricing](https://doulado.co/), checked on December 25, 2026.
- You can accept online payments through Stripe, or record payments received outside Doulado. [Payment processing](https://help.doulado.co/article/423-payment-processing), checked on December 25, 2026.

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
| Pick Doulado if | It comes first, and it is true. A doula who should pick Doulado finds out in a minute. The break-even count is the lowest price Doulado lists |
| Pick DoulaCloud if | Each line is one job, with the page about it. Nothing says Doulado can't do the job, because only the pages listed were read |
| What a year costs | The arithmetic on both sides of the line, printed from the Terms |
| What Doulado says about itself | Each fact beside its source and its date, as ADR-0069 asks |
| What DoulaCloud doesn't do | Its own heading, so someone skimming sees it |
