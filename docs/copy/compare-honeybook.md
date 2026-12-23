# `/compare/honeybook` — DoulaCloud and HoneyBook

**Draft of 2026-12-11, written on [#3085](https://github.com/markgoho/doula-cloud/issues/3085), under [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md), "A rival's name on a comparison page".** It is a comparison page, one of the search pages. It names the tool it compares, which the ADR allows in this document and in the page source under `site/src/routes/compare/` and nowhere else. The page is in our words, not a doula's, because no doula has been heard ([ADR-0066](../adr/0066-positioning-proceeds-before-the-calls-and-no-primary-buyer-is-named.md)).

**Pass two, the founder's read-aloud, is deferred by the founder on 2026-12-11 to after deploy and is not yet done.**

The page's strings are in `site/src/routes/compare/honeybook/comparison.ts`, and the shared text around them is in `site/src/routes/compare/Comparison.svelte`. The Credit price is printed from `creditPriceForCopy` (#1841), and so is each break-even count, so "$20" below stands for the price in force.

**Facts rechecked each quarter, next by 2027-03-11.** A fact that has changed is corrected, and one that can no longer be found is taken off the page and this table.

## What each outside fact rests on

Every fact is from HoneyBook's own public page, read on 2026-12-11. No review of it and no note of ours is a source.

| Fact on the page | Page | Checked |
|---|---|---|
| Starter is $29 a month billed yearly, and the page also shows $30 a month for it | https://www.honeybook.com/pricing | 2026-12-11 |
| As many clients and projects as you need with any plan | https://www.honeybook.com/pricing | 2026-12-11 |
| Free trial of 30 days, no credit card required | https://www.honeybook.com/pricing | 2026-12-11 |
| Starter includes proposals and contracts with eSignatures, and invoices on one-time, recurring or custom schedules | https://www.honeybook.com/pricing | 2026-12-11 |
| Contracts "created by attorneys specifically for doulas", and templates for doula invoices, contracts, proposals, questionnaires and emails | https://www.honeybook.com/doula-business-software | 2026-12-11 |
| Scheduler listed under Essentials (Premium includes Essentials), not Starter, "Set and share your availability so clients can book your time" | https://www.honeybook.com/pricing | 2026-12-11 |
| Customizable intake form, embedded or sent directly. Live lead forms up to 2, up to 10, unlimited by plan | https://www.honeybook.com/doula-business-software ; https://www.honeybook.com/pricing | 2026-12-11 |
| Client portal on Starter, "a dedicated page to access files and project details" | https://www.honeybook.com/pricing | 2026-12-11 |
| Team members: Essentials up to 2, Premium unlimited, Starter none listed | https://www.honeybook.com/pricing | 2026-12-11 |
| App for iOS and Android | https://www.honeybook.com/doula-business-software | 2026-12-11 |
| Card fees: "Card fees start at 2.7% + 10¢" and "Fees starting at 2.9% + 25¢", bank transfer 1.5%. The page gives two card rates | https://www.honeybook.com/pricing | 2026-12-11 |
| "Currently, HoneyBook itself isn't HIPAA-compliant." | https://help.honeybook.com/en/articles/8474713-hipaa-compliance-and-honeybook | 2026-12-11 |

**Left off, and why.** The monthly-billing prices ($36, $59, $129) appear on the pricing page with no label saying what they are. The Essentials and Premium prices appear at two amounts each. The name of its payment processor is on no page read. Whether it can serve work other than a doula's, and its automatic payment reminders, were in the research and did not appear on the pages read again.

## What the page says about DoulaCloud, and where trunk shows it

| Line | Where |
|---|---|
| Contract written once, signed online; birth plan as a PDF; visits with notes; on-call view; messages thread; invoices paid by card to the practice's own Stripe account; client signs in from an emailed link; ask another doula; a link for your website to take a client | [`home-page.md`](home-page.md), "What DoulaCloud does" |
| A client can't book a visit or fill in an intake form, and there's no app in an app store | `home-page.md`, "What DoulaCloud doesn't have" |
| No monthly fee, same price for every practice, every feature included, three free Credits, sales tax where it applies | [`pricing-page.md`](pricing-page.md) |
| Signs a BAA with a practice covered by HIPAA, from the Terms of 2027-01-01. Until December 31, 2026 the line is: "DoulaCloud doesn't sign a business associate agreement (BAA) and makes no HIPAA claim." It changes with the Terms in force at the build ([#3484](https://github.com/markgoho/doula-cloud/issues/3484)). | [`terms-of-service-page.md`](terms-of-service-page.md), "HIPAA and insurance billing" |

---

# DoulaCloud and HoneyBook for a doula practice

This page sets DoulaCloud beside HoneyBook. Everything about HoneyBook is from its own public pages, and each line says which page and the day I read it. HoneyBook is open today. DoulaCloud opens in January 2027.

I'm Mark, and I built DoulaCloud. Facts rechecked each quarter, next by March 11, 2027.

## What HoneyBook says about itself

- The Starter plan is $29 a month billed yearly. The same page also shows $30 a month for Starter, so it lists two figures. HoneyBook pricing, checked on December 11, 2026.
- The page says you can add as many clients and projects as you need with any of its plans, so the price follows the plan and not the number of clients. HoneyBook pricing, checked on December 11, 2026.
- HoneyBook offers a free trial of 30 days, with no credit card required. HoneyBook pricing, checked on December 11, 2026.
- Starter includes proposals and contracts, and invoices and payments. The page also lists eSignatures on contracts and forms, and invoices on one-time, recurring or custom schedules. HoneyBook pricing, checked on December 11, 2026.
- Its page for doulas says its contracts are "created by attorneys specifically for doulas", and it offers templates for doula invoices, contracts, proposals, questionnaires and emails. HoneyBook for doulas, checked on December 11, 2026.
- A scheduler is listed under the Essentials plan, described as "Set and share your availability so clients can book your time." HoneyBook pricing, checked on December 11, 2026.
- HoneyBook offers an intake form you can customize, embed on your site, or send to clients directly. HoneyBook for doulas, checked on December 11, 2026.
- Live lead forms are up to 2 on Starter, up to 10 on Essentials and unlimited on Premium. HoneyBook pricing, checked on December 11, 2026.
- The client portal is on Starter and is described as a dedicated page to access files and project details. HoneyBook pricing, checked on December 11, 2026.
- Essentials lists up to 2 team members and Premium lists unlimited. Starter lists none. HoneyBook pricing, checked on December 11, 2026.
- HoneyBook has an app for iOS and Android. HoneyBook for doulas, checked on December 11, 2026.
- The page gives two card rates, "Card fees start at 2.7% + 10¢" and "Fees starting at 2.9% + 25¢", and a bank transfer fee of 1.5%. HoneyBook pricing, checked on December 11, 2026.
- Its help article says, "Currently, HoneyBook itself isn't HIPAA-compliant." HIPAA compliance and HoneyBook, checked on December 11, 2026.

## What DoulaCloud does

- $20 for each birth you take on. That's one Credit, and there is no monthly fee. Sales tax is added where it applies.
- You write your contract once. Each client signs it online.
- You write the birth plan. Your client downloads it as a PDF.
- You schedule each visit and keep notes on it.
- A client can ask for a visit, and you add it to the schedule.
- For each birth, you see who's on call and which days nobody is.
- You and your client write to each other in one thread.
- Your client pays your invoice by card or from a bank account. The money goes to your own Stripe account. Stripe charges you its fee on each payment.
- Your client signs in from a link in an email and sees the contract, birth plan, visits, messages and invoices.
- You can ask another doula in your practice to take a client. That doula accepts or declines.
- You get a link to put on your website. A family uses it to send you a name and an email address, and can add a phone number and a message.
- A client can't book a visit or fill in an intake form, and there's no app in an app store. DoulaCloud runs in the browser, on your phone or your computer.
- If HIPAA covers your practice, the Terms of Service include a business associate agreement (BAA).

## Where HoneyBook is the better pick

HoneyBook is open today and you can start with it now. DoulaCloud opens in January 2027.

Its scheduler, on the Essentials plan, lets a client book a time with you. A client can also fill in an intake form online. DoulaCloud has a request link for your website. A client can't pick a time or fill in an intake form.

HoneyBook has an app for iOS and Android. DoulaCloud has no app in an app store and runs in the browser.

You get a free trial of 30 days. DoulaCloud gives a new practice its first three Credits free.

A flat price can be cheaper than a price for each birth. Here is the arithmetic at $20 a Credit.

- HoneyBook Starter at $29 a month billed yearly is $348 a year. Up to 17 births a year cost less on DoulaCloud. From 18 births a year DoulaCloud costs the same or more. HoneyBook pricing, checked on December 11, 2026.
- HoneyBook Starter at $30 a month, as listed on its pricing page, is $360 a year. Up to 17 births a year cost less on DoulaCloud. From 18 births a year DoulaCloud costs the same or more. HoneyBook pricing, checked on December 11, 2026.

These are list prices before tax. Your first three births are free. You get them once. In your first year, add three births to each count above.

## Where DoulaCloud may fit

$20 for each birth you take on. If you don't take on anyone in a month, you won't be charged. [More on the price](/pay-per-birth).

HoneyBook's pricing page lists team members by plan, with none on Starter, up to 2 on Essentials and unlimited on Premium. In DoulaCloud, adding another doula to your practice doesn't change what you pay.

Here is more of what DoulaCloud does.

- **Birth plans.** You write the birth plan. Your client downloads it as a PDF.
- **Your client's side.** Your client signs in from a link in an email and sees the contract, birth plan, visits, messages and invoices.
- **On call.** For each birth, you see who's on call and which days nobody is. [How on-call works](/doula-on-call-schedule).
- **Working with other doulas.** You can ask another doula in your practice to take a client. That doula accepts or declines.
- **Contractors.** A contractor sees only the births you offered and that contractor accepted, plus the agreed fee. A contractor can't see the price on the client's contract or invoices. [More on working with contractor doulas](/contractor-doulas).
- **Paying a contractor.** You can record what you paid a contractor, by what method and on what day. DoulaCloud sends no money to a doula.

Put your name down and I'll write to you when DoulaCloud opens.

**Why this section is longer (#3085).** The founder read the live pages and found it too thin. Each list line is the home page's own line word for word ([`home-page.md`](home-page.md), "What DoulaCloud does"), except the two contractor lines, which restate [`contractor-doulas-page.md`](contractor-doulas-page.md) (the table of what the page may say: a contractor reads only the births accepted and the agreed fee, never what the Practice charges the Client; the Practice can record the fee paid; DoulaCloud pays no doula). The line before the list sets the other tool's own team or user fact, already sourced above, beside what DoulaCloud charges for another doula. It says nothing about what the other tool lacks.

## Sources

The search page frame lists each source below the page with the day it was checked: HoneyBook pricing, HoneyBook for doulas, and HIPAA compliance and HoneyBook, all on 2026-12-11.
