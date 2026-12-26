# `/` — the home page, and the site's pages

**Draft of 2026-12-06, written on [#868](https://github.com/markgoho/doula-cloud/issues/868) from [`docs/marketing/message.md`](../marketing/message.md).** **Rewritten 2026-12-25 under [ADR-0088](../adr/0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md): the headline, the scene under it, the links that sort readers, and the feature list.** The reader is a solo birth doula; the page starts at the problem, says the promise, and sends each reader to the page that fits. It is not final until the founder has read it aloud ([`docs/agents/copy-review.md`](../agents/copy-review.md), pass two). [#284](https://github.com/markgoho/doula-cloud/issues/284) builds from it and writes no sentence of its own.

The pricing page is [`pricing-page.md`](pricing-page.md).

## Before DoulaCloud opens

This document is the copy for the day DoulaCloud opens. Until then the live pages print it with the lines below changed, so nothing on the site says DoulaCloud has opened and no button leads to signup, which is behind an allowlist. Every replacement is a sentence already live on the site, or a button's own words from the waitlist form. Each is put back on opening day on the draft pull request [#3140](https://github.com/markgoho/doula-cloud/pull/3140).

| Here | Before DoulaCloud opens |
|---|---|
| Header: Pricing · Ask · Sign in · Start | The mark and the name, then Pricing, the site's sections and Ask. No Sign in, no Start |
| Footer | Adds the site's sections and keeps Pricing · Ask a question · Help · Support · Terms of Service · Privacy Policy · hello@doula.cloud |
| The first screen | Adds "Coming January 2027" above the headline, as the waitlist page has it |
| **Take my first three births free** on `/`, and **Start** on `/pricing` | **Join the waitlist**, going to the one waitlist form on `/` (the form's own heading) |
| Beta: "DoulaCloud is in Beta. I'm still changing it, so if something breaks, email me." | "DoulaCloud opens in January 2027 as a beta. Things will change as I hear from doulas, so if something doesn't work the way you'd expect, email me." (the support page's sentence) |
| Who built DoulaCloud: "DoulaCloud opened in January 2027." | Cut. The first screen and Beta say when it opens |
| What DoulaCloud doesn't have: "I'm turning Medicaid billing on for one practice at a time." | "After DoulaCloud opens, I'll turn it on for one practice at a time." |
| Set up your practice, on `/`: the heading | No heading. The paragraph and the button stay |
| Set up your practice, on `/pricing`: the heading | Join the waitlist |
| `/support`: "DoulaCloud opened in January 2027." | "DoulaCloud opens in January 2027 as a beta." |

## The site's pages

| Page | What it is for | Indexed | Linked from |
|---|---|---|---|
| `/` | Says what DoulaCloud is, what it does, what it costs and who built it, and asks for one thing: start | Yes ([ADR-0044](../adr/0044-the-founder-goes-where-doulas-already-gather-and-the-site-is-arrived-at.md)) | The name in the header, on every page |
| `/pricing` | The price and everything that goes with it | Yes (ADR-0044) | The header and the footer, and the home page's price section |
| `/support` | The page Stripe reviews ([`support-page.md`](support-page.md)). One sentence changes when this site opens, below | As it is today | The footer, and the pricing page's refund section |
| `/terms`, `/privacy` | Unchanged | As they are today | The footer |
| `/p/<slug>/` | Unchanged. A Practice's own page | As it is today | Nothing on the site |
| `/pilot-terms` | Removed on 2026-12-10 (#3136), because it described a pilot that did not run ([ADR-0067](../adr/0067-credits-arrive-with-each-doula-who-takes-an-engagement-and-beta-has-no-end-date.md)). The address redirects to `/support` | No | Nothing |
| `/check-your-inbox`, `/on-the-list` | They stay while Buttondown still redirects to them, and nothing links to them. The waitlist form is gone from `/` | No | Nothing |

There is no about page, no features page, no page of questions, and no blog. The founder is on the home page. [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md), superseding part of ADR-0044, lets search pages start before launch, a page for each job, honest comparison pages, free calculators and counts from public registers, each indexed; each is its own page with its own copy document and review, and none changes this table.

**Where "Start" goes:** the app's `/signup`. The app's public address is `doula-cloud-app.web.app` today (`docs/environment.md`, `APP_BASE_URL`). Whether the app gets an address under `doula.cloud` before January is #284's to raise. **"Sign in"** goes to the app's sign-in page.

**The waitlist form comes down** with the teaser (ADR-0044). The site asks for no email address anywhere.

**One sentence on `/support` changes in the same deploy.** Until then it reads "DoulaCloud opens in January 2027 as a beta" and a line asking for email (it said "in a private pilot with a small number of practices" until #3136), which the home page's "DoulaCloud opened in January 2027" would contradict. It was there to tell Stripe's reviewer why a product nobody could use yet needed live payments, and from January that question is not asked. It becomes:

> DoulaCloud opened in January 2027.

Nothing else on `/support` changes here, and its refund section is not this document's to touch.

## How the price is written

The copy below says "$20". The page never types it: it prints the price of the version of the Terms in force, from `site/src/lib/legal.ts` ([#1841](https://github.com/markgoho/doula-cloud/issues/1841)). `creditPrice` returns "$20.00", so #284 adds a way to print a whole-dollar price with no cents, and uses it on these two pages. `site/src/lib/creditPriceCopies.spec.ts` holds this document to the price of the newest version.

## On every page

**Header.** The mark and the name, which link to `/`. Then four links:

> Pricing · Ask · Sign in · Start

"Start" is the design system's primary button. It is no brighter and no larger than the system makes it (ADR-0047).

**Footer.**

> Pricing · Ask a question · Help · Support · Terms of Service · Privacy Policy · hello@doula.cloud

No pop-up, no bar that follows the reader down the page, and no chat window (ADR-0047).

## The page's other strings

| Where | Words |
|---|---|
| `<title>` | Software for running a doula practice — DoulaCloud |
| Meta description | DoulaCloud is software for running a doula practice. $20 for each birth you take on. If you don't take on anyone in a month, you won't be charged. |
| `og:title` | One place for every birth you take on |
| `og:description` | The contract, the birth plan, your visit notes, the messages and the invoices. $20 for each birth you take on. Your first three are free. |
| The social card, and its alt text | The mark and the name, and under them the headline, word for word: One place for every birth you take on |

The teaser's card ("Doula. Scheduler. Bookkeeper. Contract writer.") comes down with the teaser. #284 draws the new one in the brand sheet's tokens.

---

# One place for every birth you take on

The contract, the birth plan, your visit notes, the messages and the invoices. $20 for each birth you take on. Your first three are free.

DoulaCloud is software for running a birth or postpartum doula practice, on your phone or your computer.

**[Take my first three births free]**

Or [ask a question](/ask), or write to me at hello@doula.cloud.

Beside it, the bill:

| What you pay | |
| --- | --- |
| Your first three births | $0 |
| Each birth after that | $20 |
| A month when you don't take on anyone | $0 |
| Every feature | Included |

Sales tax is added where it applies.

## It's 3 a.m. and your client is in labor

The birth plan is a PDF somewhere in your email. The contract is in another app. Your notes from the last visit are in a notebook in the car.

You could find all of it if you had ten minutes. If your backup is the one going, your backup doesn't know where to look.

In DoulaCloud, you open the birth on your phone and it's all there. Put your backup on the birth ahead of time and your backup can open it too, even if your backup runs a separate business.

## What do you want to fix first?

- [I hate asking clients for money](doula-payment-schedule.md)
- [I need to know who covers me](doula-on-call-schedule.md)
- [I sell postpartum care by the hour](postpartum-doula-hours.md)
- [I'm tired of monthly fees](pay-per-birth-page.md)
- [I bill Medicaid](doula-medicaid-billing.md)
- [I send births to contractors](contractor-doulas-page.md)
- [I run everything on a spreadsheet](compare-spreadsheets.md)

## What DoulaCloud does

**A link for your website.** A family looking for a doula uses it to write to you.

**Contracts.** You write your contract once, and each client signs it online.

**Getting paid.** You set every payment at once, such as a retainer now and the rest by 36 weeks. Your client pays by card or from a bank account, and the money goes to your Stripe account. DoulaCloud can email your client a reminder before a payment is due, and again if it's late.

**Birth plans.** You write the birth plan, and your client downloads it as a PDF.

**Visits.** You schedule each visit and keep notes on it.

**On call.** For each birth, you see who's on call and which days nobody is.

**Messages.** You and your client write to each other in one thread.

**Handing over a birth.** Another doula in your practice reads who's on call, new messages, the last visit and the birth plan on one screen.

**Postpartum care by the hour.** You and your client both see how many hours are left.

**Your client's side.** Your client signs in from a link in an email and sees the contract, birth plan, visits, messages and invoices.

**Working with other doulas.** You ask another doula in your practice to take a client, and that doula accepts or declines.

## What DoulaCloud costs

A Credit is $20. One Credit covers one birth, with the visits before and after it.

If you only do the postpartum care, that's one Credit too, however many weeks or hours it runs. Your three free Credits work for that as well.

You use a Credit the day you add a birth for a client who's hired you, even if the birth is months away. If you don't take on anyone in a month, you won't be charged. Adding another doula to your practice doesn't change what you pay.

Sales tax is added where it applies.

[Pricing](pricing-page.md)

## Refunds

I'll refund any Credit you've bought and haven't used, up to three years after the day you bought it. Just email me, you don't need a reason.

Credits don't expire.

## What DoulaCloud doesn't have

DoulaCloud doesn't send texts or sync with your calendar. A client can't book a visit or fill in an intake form, and you can't import clients from another tool. There's no app in an app store.

Medicaid billing is for New York first, and it isn't on yet. After DoulaCloud opens, I'll turn it on for one practice at a time. [How to bill New York Medicaid from DoulaCloud](doula-medicaid-billing.md)

## Beta

DoulaCloud is a beta. Things will change as I hear from doulas, so if something doesn't work the way you'd expect, email me.

## Who built DoulaCloud

I'm Mark. I built DoulaCloud in Rochester, New York. DoulaCloud opened in January 2027. If you email hello@doula.cloud, you're emailing me.

I built this because I want you to be able to focus more on caring for your clients, and spend less time keeping records, chasing down invoices, and doing clerical work.

## If you leave

You can download everything and delete your practice yourself, without a call. If you want a refund, ask before you delete.

## How you start

1. Set up your practice. You can do it without a credit card.
2. Add a client.
3. Add that client's birth. Your first three births are free.

**[Take my first three births free]**

## Questions about DoulaCloud

Three questions to press and a link to ask another. The words are in [`ask-page.md`](ask-page.md), under "Questions to press" (#4586).

## Set up your practice

Your first three births are free. DoulaCloud is for practices in the United States.

**[Take my first three births free]**

Or write to me at hello@doula.cloud.

---

## Why each part is there

| Part | What it is doing | The record |
|---|---|---|
| The headline and the line under it | The promise, then what is in the one place, then the price in the first screen, said per birth (#4022) | `message.md`; ADR-0088; [ADR-0042](../adr/0042-a-practice-pays-per-engagement-and-doula-cloud-is-paid-when-the-doula-is.md) |
| It's 3 a.m. and your client is in labor | The problem, as a scene: everything about a birth is somewhere, and not where it is needed. Nobody is quoted | ADR-0088 |
| What do you want to fix first? | Sorts readers to the page that starts with what each came to fix. A new page is added when it is live | ADR-0088 |
| "A link for your website" | The request link. It is no intake form and books no time, so the line under "What DoulaCloud doesn't have" stays true. | [ADR-0070](../adr/0070-a-practices-request-link-is-built-as-an-exception-to-the-feature-rule.md) |
| "Getting paid" | A first payment and the rest, or equal payments, each with its own due day; reminders by email where a person set them | `app/src/lib/invoicePlan.svelte.ts`; `api/internal/invoicereminder/` |
| "Handing over a birth" | The handoff page | `app/src/routes/practices/[practiceId]/engagements/[engagementId]/handoff/` |
| "Postpartum care by the hour" | Hours bought, used and left, on both sides | [ADR-0084](../adr/0084-postpartum-care-is-sold-with-a-birth-at-one-price-or-by-the-hour.md) |
| "A month when you don't take on anyone" | "No new birth" would be untrue of a month that starts postpartum care on its own, which is another Credit. "Anyone" covers both | [#4022](https://github.com/markgoho/doula-cloud/issues/4022) |
| "DoulaCloud is software for running a birth or postpartum doula practice, on your phone or your computer." | Says plainly what this is, now that the headline doesn't, and tells a postpartum doula the page is for postpartum care too | `copy-review.md`, R13 |
| The button, and "Or write to me" | The one ask, and the smaller step | ADR-0044 |
| What DoulaCloud does | The work that comes with each family, as what the product does on trunk. Each line is a label and one sentence. No line says how the work feels | `message.md`, the script, part 2, and the check against trunk; Voice rule 5 |
| "the money goes to your Stripe account" | Every card payment is charged on the Practice's own Stripe account, and DoulaCloud takes no part of it | The Terms, "Your practice is the merchant"; [ADR-0007](../adr/0007-connect-account-state-is-two-capabilities-and-a-requirements-list.md) |
| "Working with other doulas" | An Offer, in plain words. It is written for a Practice with more than one doula | `GLOSSARY.md`, **Offer**; [ADR-0066](../adr/0066-positioning-proceeds-before-the-calls-and-no-primary-buyer-is-named.md) |
| What DoulaCloud costs | The agreement's first sentence, word for word, which also puts plain words beside "Credit" the first time the page uses it. Then when a Credit is used, and the sales tax the Terms state | `message.md`; `copy-review.md`, R14; the Terms |
| Refunds | The agreement's refund sentence, word for word. It is the only guarantee | `message.md`; ADR-0042 |
| How you start | The plan, word for word | `message.md` |
| What DoulaCloud doesn't have | The sentence that says what is missing, once on the site | `message.md`; `brand.md`, "Say what is not ready" |
| "DoulaCloud is for practices in the United States." (in the last section) | A fact from the Terms that a doula outside the country would otherwise find out after she signed up. This is the whole of the "who this is not for" sentence #868 left open: no sentence says which doula the product does not suit, because no doula has been heard | The Terms, "What DoulaCloud is"; [ADR-0045](../adr/0045-a-doula-is-heard-before-she-is-chosen.md) |
| Beta | The Beta sentence, once on the site | `message.md`; [ADR-0067](../adr/0067-credits-arrive-with-each-doula-who-takes-an-engagement-and-beta-has-no-end-date.md) |
| Who built DoulaCloud | The founding facts and the founder's reason, word for word. They are the only proof on the page | `message.md`; ADR-0044 |
| If you leave | Leaving is said before a doula signs up | `positioning.md`, decision 3 |

**Not on the page, and why.**

- **No quotation and no count of doulas who feel this way.** The scene is ours ([ADR-0047](../adr/0047-a-doula-sees-what-moves-her-and-her-own-words-do-the-moving.md)).
- **No testimonial, no count, no logos** (ADR-0044).
- **No HIPAA claim.** The home page says nothing about HIPAA. From the Terms of 2026-12-26 DoulaCloud signs a business associate agreement with a practice covered by HIPAA, and the Terms are where the site says so.
- **Nothing about working with no signal,** which is built only in part, and nothing about free Credits for each further doula, which isn't built (`message.md`).
- **The picture of a client's record** sits under the receipt: the product on trunk with made-up names, one doula's Practice, retaken in the chosen look (#3515). Its one line of copy is the alt text: "A client's record in DoulaCloud: Millie Boyd, 37 weeks, due Jan 4, with the phone number, next visit, invoice, contract and birth plan together." It carries no caption.
- **The Practice Page** (`/p/<slug>/`) and the Care Plan are built and are left off. The list is the work every Practice does with every Client.
