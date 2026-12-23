# `/compare/doulado` — DoulaCloud and Doulado

**Draft of 2026-12-11, written on [#3085](https://github.com/markgoho/doula-cloud/issues/3085), under [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md), "A rival's name on a comparison page".** It is a comparison page, one of the search pages. It names the tool it compares, which the ADR allows in this document and in the page source under `site/src/routes/compare/` and nowhere else. The page is in our words, not a doula's, because no doula has been heard ([ADR-0066](../adr/0066-positioning-proceeds-before-the-calls-and-no-primary-buyer-is-named.md)).

**Pass two, the founder's read-aloud, is deferred by the founder on 2026-12-11 to after deploy and is not yet done.**

The page's strings are in `site/src/routes/compare/doulado/comparison.ts`, and the shared text around them is in `site/src/routes/compare/Comparison.svelte`. The Credit price is printed from `creditPriceForCopy` (#1841), and so is each break-even count, so "$20" below stands for the price in force.

**Facts rechecked each quarter, next by 2027-03-11.** A fact that has changed is corrected, and one that can no longer be found is taken off the page and this table.

## What each outside fact rests on

Every fact is from Doulado's own public page, read on 2026-12-11.

| Fact on the page | Page | Checked |
|---|---|---|
| Starter $19 a month, Premium (the one with HIPAA compliance) $29 a month, Impact custom, annual plans with 2 months free and no annual price listed | https://doulado.co/ | 2026-12-11 |
| Starter lists Unlimited Clients, Appointment Scheduling, Client Messaging, Documents & Templates, Files & Resources, Invoicing & Payments, Lead Forms | https://doulado.co/ | 2026-12-11 |
| Premium adds Claims Submission, Team Management, Booking Pages, Video Appointments, Client Text Notifications | https://doulado.co/ | 2026-12-11 |
| Bill Medicaid and private insurance for doula care, with additional fees on claim features | https://doulado.co/ | 2026-12-11 |
| The BAA article starts with subscribing to a compliant plan | https://help.doulado.co/article/47-getting-a-signed-baa | 2026-12-11 |
| Booking pages through the client portal or a direct link, on Premium | https://doulado.co/ | 2026-12-11 |
| Document templates can be sent to clients to be signed | https://doulado.co/ | 2026-12-11 |
| Accept online payments through Stripe, or record payments received outside Doulado | https://help.doulado.co/article/423-payment-processing | 2026-12-11 |

**Left off, and why.** Its free trial, per-seat team price, claim fee amounts, Stripe fee rates, mobile app and HSA or FSA acceptance are on no public page read again, so none is stated. The number of payers it reaches was in the research and did not appear on the page when read again.

## What the page says about DoulaCloud, and where trunk shows it

| Line | Where |
|---|---|
| Contract, birth plan, visits, on-call view, messages, invoices, client sign-in link, ask another doula, a link for your website | [`home-page.md`](home-page.md), "What DoulaCloud does" |
| A client can't book a visit or fill in an intake form, and there's no app in an app store | `home-page.md`, "What DoulaCloud doesn't have" |
| No monthly fee, three free Credits, every feature included, sales tax where it applies | [`pricing-page.md`](pricing-page.md) |
| Signs a BAA with a practice covered by HIPAA, from the Terms of 2027-01-01. Until December 31, 2026 the line is: "DoulaCloud doesn't sign a BAA or submit claims. Its Terms ask you to tell me before your practice sends its first electronic claim." It changes with the Terms in force at the build ([#3484](https://github.com/markgoho/doula-cloud/issues/3484)). Claims to New York Medicaid are not mentioned until [#3483](https://github.com/markgoho/doula-cloud/issues/3483)'s walk in production passes | [`terms-of-service-page.md`](terms-of-service-page.md), "HIPAA and insurance billing" |

---

# DoulaCloud and Doulado for a doula practice

This page sets DoulaCloud beside Doulado. Everything about Doulado is from its own public pages, and each line says which page and the day I read it. Doulado is open today. DoulaCloud opens in January 2027.

I'm Mark, and I built DoulaCloud. Facts rechecked each quarter, next by March 11, 2027.

## What Doulado says about itself

- The Starter plan is $19 a month and the Premium plan (the one with HIPAA compliance) is $29 a month. A third plan, Impact, has custom pricing. The page mentions annual plans with 2 months free and lists no annual price. Doulado home page and pricing, checked on December 11, 2026.
- Starter lists Unlimited Clients, Appointment Scheduling, Client Messaging, Documents & Templates, Files & Resources, Invoicing & Payments and Lead Forms. Doulado home page and pricing, checked on December 11, 2026.
- Premium adds Claims Submission, Team Management, Booking Pages, Video Appointments and Client Text Notifications. Doulado home page and pricing, checked on December 11, 2026.
- The page says it allows you to bill Medicaid and private insurance for doula care, and that claim features carry additional fees. Doulado home page and pricing, checked on December 11, 2026.
- Its help article on getting a signed Business Associate Agreement (BAA) starts with subscribing to a compliant plan. Getting a signed BAA, checked on December 11, 2026.
- Booking pages let a client book through the client portal or a direct link. They are on Premium. Doulado home page and pricing, checked on December 11, 2026.
- You can send document templates to clients to sign. Doulado home page and pricing, checked on December 11, 2026.
- You can accept online payments through Stripe, or record payments received outside Doulado. Payment processing, checked on December 11, 2026.

## What DoulaCloud does

The same list as on [the HoneyBook page](compare-honeybook.md), word for word, starting "$20 for each birth you take on."

## Where Doulado is the better pick

Doulado is open today and you can start with it now. DoulaCloud opens in January 2027.

If you bill Medicaid or private insurance, Doulado has claims submission on Premium, its HIPAA plan, and a help article on getting a signed BAA. If HIPAA covers your practice, DoulaCloud's Terms of Service include a BAA too.

Doulado has booking pages where a client picks a time, and lead forms. DoulaCloud has a request link for your website. A client can't pick a time or fill in an intake form.

Doulado Starter and Premium are flat monthly prices, and the arithmetic below shows how many births a year it takes for a flat price to cost less.

A flat price can be cheaper than a price for each birth. Here is the arithmetic at $20 a Credit.

- Doulado Starter at $19 a month, before any annual discount, is $228 a year. Up to 11 births a year cost less on DoulaCloud. From 12 births a year DoulaCloud costs the same or more. Doulado home page and pricing, checked on December 11, 2026.
- Doulado Premium at $29 a month, before any annual discount, is $348 a year. Up to 17 births a year cost less on DoulaCloud. From 18 births a year DoulaCloud costs the same or more. Doulado home page and pricing, checked on December 11, 2026.

These are list prices before tax. Your first three births are free. You get them once. In your first year, add three births to each count above.

## Where DoulaCloud may fit

$20 for each birth you take on. If you don't take on anyone in a month, you won't be charged. [More on the price](/pay-per-birth).

Doulado's pricing page lists Team Management on Premium. In DoulaCloud, adding another doula to your practice doesn't change what you pay.

Here is more of what DoulaCloud does.

- **Birth plans.** You write the birth plan. Your client downloads it as a PDF.
- **Your client's side.** Your client signs in from a link in an email and sees the contract, birth plan, visits, messages and invoices.
- **On call.** For each birth, you see who's on call and which days nobody is. [How on-call works](/doula-on-call-schedule).
- **Working with other doulas.** You can ask another doula in your practice to take a client. That doula accepts or declines.
- **Contractors.** A contractor sees only the births you offered and that contractor accepted, plus the agreed fee. A contractor can't see the price on the client's contract or invoices. [More on working with contractor doulas](/contractor-doulas).
- **Paying a contractor.** You can record what you paid a contractor, by what method and on what day. DoulaCloud sends no money to a doula.

Put your name down and I'll write to you when DoulaCloud opens.
