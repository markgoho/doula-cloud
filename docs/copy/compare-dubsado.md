# `/compare/dubsado` — DoulaCloud and Dubsado

**Draft of 2026-12-11, written on [#3085](https://github.com/markgoho/doula-cloud/issues/3085), under [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md), "A rival's name on a comparison page".** It is a comparison page, one of the search pages. It names the tool it compares, which the ADR allows in this document and in the page source under `site/src/routes/compare/` and nowhere else. The page is in our words, not a doula's, because no doula has been heard ([ADR-0066](../adr/0066-positioning-proceeds-before-the-calls-and-no-primary-buyer-is-named.md)).

**Pass two, the founder's read-aloud, is deferred by the founder on 2026-12-11 to after deploy and is not yet done.**

The page's strings are in `site/src/routes/compare/dubsado/comparison.ts`, and the shared text around them is in `site/src/routes/compare/Comparison.svelte`. The Credit price is printed from `creditPriceForCopy` (#1841), and so is each break-even count, so "$20" below stands for the price in force.

**Facts rechecked each quarter, next by 2027-03-11.** A fact that has changed is corrected, and one that can no longer be found is taken off the page and this table.

## What each outside fact rests on

Every fact is from Dubsado's own public page, read on 2026-12-11.

| Fact on the page | Page | Checked |
|---|---|---|
| Starter $335 a year, Premier $525 a year, no monthly price listed | https://www.dubsado.com/pricing | 2026-12-11 |
| Both plans manage an unlimited number of clients and projects | https://www.dubsado.com/pricing | 2026-12-11 |
| Free trial of 21 days with full access to Premier | https://www.dubsado.com/pricing | 2026-12-11 |
| Scheduling and booking on Premier and not Starter, calendar sync on both | https://www.dubsado.com/pricing | 2026-12-11 |
| Lead capture forms: 1 active on Starter, unlimited on Premier | https://www.dubsado.com/pricing | 2026-12-11 |
| Client portal and mobile app on both plans | https://www.dubsado.com/pricing | 2026-12-11 |
| 3 additional users are free, then 4 to 10 users $25 a month, 11 to 20 $45, 21 to 30 $60 | https://www.dubsado.com/pricing | 2026-12-11 |
| "Form & email templates" on both plans | https://www.dubsado.com/pricing | 2026-12-11 |

**Left off, and why.** Which payment processors it supports and what Dubsado Payments charges are on its help center, not on a page read again, and the processor list is not on its pricing page. Whether contracts carry an e-signature, whether it is HIPAA compliant (the help article returned 401 and was never read), and its page for doulas were not read again, so none is stated. Questionnaires and automated emails are not on its pricing page, so neither is stated.

## What the page says about DoulaCloud, and where trunk shows it

| Line | Where |
|---|---|
| Contract, birth plan, visits, on-call view, messages, invoices, client sign-in link, ask another doula, a link for your website | [`home-page.md`](home-page.md), "What DoulaCloud does" |
| A client can't book a visit or fill in an intake form, and there's no app in an app store | `home-page.md`, "What DoulaCloud doesn't have" |
| No monthly fee, three free Credits, every feature included, sales tax where it applies | [`pricing-page.md`](pricing-page.md) |
| Signs a BAA with a practice covered by HIPAA, from the Terms of 2027-01-01; the wording and its switch are in [`compare-honeybook.md`](compare-honeybook.md) | [`terms-of-service-page.md`](terms-of-service-page.md), "HIPAA and insurance billing" |

---

# DoulaCloud and Dubsado for a doula practice

This page sets DoulaCloud beside Dubsado. Everything about Dubsado is from its own public pages, and each line says which page and the day I read it. Dubsado is open today. DoulaCloud opens in January 2027.

I'm Mark, and I built DoulaCloud. Facts rechecked each quarter, next by March 11, 2027.

## What Dubsado says about itself

- The Starter plan is $335 a year and the Premier plan is $525 a year. The page lists no monthly price. Dubsado pricing, checked on December 11, 2026.
- Both plans manage an unlimited number of clients and projects, so the price follows the plan and not the number of clients. Dubsado pricing, checked on December 11, 2026.
- The free trial lasts 21 days, with full access to the Premier plan. Dubsado pricing, checked on December 11, 2026.
- Scheduling and booking are on Premier and not on Starter. Both plans sync with your calendar. Dubsado pricing, checked on December 11, 2026.
- Lead capture forms are 1 active form on Starter and unlimited on Premier. Dubsado pricing, checked on December 11, 2026.
- Both plans include a client portal and a mobile app. Dubsado pricing, checked on December 11, 2026.
- The page says 3 additional users are free, then lists 4 to 10 users at $25 a month, 11 to 20 at $45 and 21 to 30 at $60. Dubsado pricing, checked on December 11, 2026.
- Both plans list "Form & email templates". Dubsado pricing, checked on December 11, 2026.

## What DoulaCloud does

The same list as on [the HoneyBook page](compare-honeybook.md), word for word, starting "$20 for each birth you take on."

## Where Dubsado is the better pick

Dubsado is open today and you can start with it now. DoulaCloud opens in January 2027.

Dubsado has a scheduler on Premier and form templates. DoulaCloud has a request link for your website. A client can't pick a time or fill in an intake form.

Dubsado has a mobile app. DoulaCloud has no app in an app store and runs in the browser.


A flat price can be cheaper than a price for each birth. Here is the arithmetic at $20 a Credit.

- Dubsado Starter is $335 a year. Up to 16 births a year cost less on DoulaCloud. From 17 births a year DoulaCloud costs the same or more. Dubsado pricing, checked on December 11, 2026.
- Dubsado Premier is $525 a year. Up to 26 births a year cost less on DoulaCloud. From 27 births a year DoulaCloud costs the same or more. Dubsado pricing, checked on December 11, 2026.

These are list prices before tax. Your first three births are free. You get them once. In your first year, add three births to each count above.

## Where DoulaCloud may fit

$20 for each birth you take on. If you don't take on anyone in a month, you won't be charged. [More on the price](/pay-per-birth).

Dubsado's pricing page says 3 additional users are free, then it is $25 a month for 4 to 10 users. In DoulaCloud, adding another doula to your practice doesn't change what you pay.

Here is more of what DoulaCloud does.

- **Birth plans.** You write the birth plan. Your client downloads it as a PDF.
- **Your client's side.** Your client signs in from a link in an email and sees the contract, birth plan, visits, messages and invoices.
- **On call.** For each birth, you see who's on call and which days nobody is. [How on-call works](/doula-on-call-schedule).
- **Working with other doulas.** You can ask another doula in your practice to take a client. That doula accepts or declines.
- **Contractors.** A contractor sees only the births you offered and that contractor accepted, plus the agreed fee. A contractor can't see the price on the client's contract or invoices. [More on working with contractor doulas](/contractor-doulas).
- **Paying a contractor.** You can record what you paid a contractor, by what method and on what day. DoulaCloud sends no money to a doula.

Put your name down and I'll write to you when DoulaCloud opens.
