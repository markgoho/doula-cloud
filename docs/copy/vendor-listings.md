# Vendor listings: Capterra (and GetApp) and G2

**Draft of 2026-12-09, written on [#3084](https://github.com/markgoho/doula-cloud/issues/3084) from [`docs/marketing/message.md`](../marketing/message.md), [`home-page.md`](home-page.md) and [`pricing-page.md`](pricing-page.md). Rewritten on 2026-12-11 in the founder's voice, from the home page and pricing page as #3153 rewrote them, with the fields he had left open decided under his instruction of that day to use judgment and review after.** It has been through pass one. The founder's read-aloud ([`docs/agents/copy-review.md`](../agents/copy-review.md), pass two) comes before he pastes it. The founder creates each vendor account, because an account is made in his name. This file is the text he pastes in.

## Constraints the copy is written under

- **The product opens in January 2027, and no listing says it is open now.** The long description says so in its first paragraph: "DoulaCloud opens in January 2027 as a beta." Whether either site lists a product that is not yet live is not stated on a page either site publishes; see "What could not be confirmed". If a form refuses a product that is not live, the founder creates the account in January and this text is used then, with the opening-date sentence changed to the founder's own founding facts ([`message.md`](../marketing/message.md), "The guide, word for word").
- **The price is the published price.** $20 for a Credit, from `creditPrice` in `site/src/lib/legal.ts` and ADR-0042. The listing types it, because a listing is a form on someone else's site. A rise in the price must find these lines by hand, as `message.md` says of its own. `site/src/lib/creditPriceCopies.spec.ts` reads this file and fails when "A Credit is $20." or the starting-price row is not the newest Terms' price.
- **Fixed sentences are word for word or absent.** The ones used here: the category sentence, the Credit sentence, the missing-features sentence ([`message.md`](../marketing/message.md), "Fixed word for word"), and the home page's lines for what DoulaCloud does.
- **Claims are what trunk shows (R7).** Each feature below is checked against `GLOSSARY.md` and the routes under `app/src/routes/practices/[practiceId]/` and `app/src/routes/portal/` on 2026-12-09. The list is the home page's "What DoulaCloud does", which `message.md` checked on 2026-12-06.
- **No adjective about the product, no "the only", "the first", "unlike", "all in one" or "one place" (ADR-0047, ADR-0048).** No other product is named. No count of users, no testimonial, no award.
- **No HIPAA claim.** DoulaCloud signs no business associate agreement ([`terms-of-service-page.md`](terms-of-service-page.md), "HIPAA and insurance billing"). Every compliance and certification box stays unticked.
- **No paid placement, no bought or incentivized review** ([ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md): no bought links, no pool spent on this). Both sites sell upgrades; a free listing is the whole of this ticket.
- **Capterra bars a call to action and contact details in a description** (guidelines, below). So the long description has no "Start", no email address and no link. The email address is in the field that asks for contact.
- **G2 asks for a description that is not the website's stock text.** The wording below is shorter and plainer than the home page's, and the founder's read-aloud is where it is made his.

## The sites' fields, and where each came from

Read on 2026-12-09. Both sites change their forms, so the founder checks each limit in the form itself before pasting.

| Site | Page | What it gave |
|---|---|---|
| G2 | [Product Information](https://documentation.g2.com/docs/product-information) | Product name, logo, languages, hosted or on-premise, licensing, support and training, compliance and security certifications, seller information (domain, year founded, HQ, company size, seller description), integrations and open API, target buyers (company sizes, number of users, industries, countries; "All four fields are required"), main category, description, screenshots, videos, and UTM Medium, Source and Campaign. No character limit is listed for any field, and no tagline field is named |
| G2 | [Packages & Pricing](https://documentation.g2.com/docs/packages-pricing) | Pricing description, a footer, free options (Free Version, Free Trial or both), an optional pricing list as a PDF under 5 MB, and for each edition a name, a billing unit, a cadence, a price with "Starting at" shown before it, and features |
| G2 | [How to write a product description](https://learn.g2.com/how-to-write-a-product-description) | "There is no set word limit for a product description." Full sentences, not copied feature lists. One or two sentences is called too short |
| G2 | [Seller Pages](https://documentation.g2.com/docs/seller-pages) | The About block takes a header, a description, ownership, phone, HQ and an X handle. No limits listed |
| Capterra, GetApp | [Product Listing Guidelines](https://capterra.com/legal/listing-guidelines/) | Through a search summary, because the page refused an automated fetch (403). A description is unique, not copied from another site, and a true product overview. The regional versions of the page add no call to action and no personal contact details in a description. A profile has a vendor name and logo, product name, screenshots, a short description and reviews. Capterra's content team has the last word on what a profile says |
| Capterra, GetApp | [Definitions Glossary](https://capterra.com/legal/glossary/) | Through a search summary. A profile is a Basic (free) or a Sponsored (paid) one |

GetApp is fed from the Capterra listing. Nothing here is written for it separately.

## What could not be confirmed

- **Capterra's character limits** for the short and long description, and the form's exact field list, were not on a page either site lets an automated fetch read. The three Capterra pages refused (403). The drafts below are cut to fit a short field of about 100 characters and a long field of a few hundred words, and the founder checks the form.
- **A tagline field.** G2's documentation names none. The tagline below is for the field that holds one line wherever a form asks, and the one-line description is the longer of the two.
- **Whether either site lists a product that has not opened.** Neither site's public pages say.
- **Which category the product belongs in.** G2 files a product by its features, not by its buyer ([categorization methodology](https://research.g2.com/categorization-methodology)), and searches on 2026-12-09 found no category named for doulas on either site. The founder picks from the list the form shows.

## Product name

> DoulaCloud

One word, as the product's own site writes it (ADR-0050). No tagline, no "by", no trademark symbol in the name field: G2 asks that the name match the website and carry no marketing terms.

## Tagline, one line

> Software for running a doula practice

37 characters. It is the category sentence of `message.md`, without the name.

## One-line description

> Software for running a doula practice. DoulaCloud keeps each client's contract, birth plan, visits, messages and invoices.

122 characters. The second sentence is on the home page under the headline, and it answers "does it do birth plans" before a reader opens the profile (#868).

## Long description

For Capterra's description field and G2's product description. Plain text, no formatting, no link.

> DoulaCloud is software for running a doula practice. DoulaCloud opens in January 2027 as a beta.
>
> You write your contract once. Each client signs it online. You write the birth plan. Your client downloads it as a PDF. You schedule each visit and keep notes on it. For each birth, you see who's on call and which days nobody is. You and your client write to each other in one thread. Your client pays your invoice by card. The money goes to your Stripe account. Your client signs in from a link in an email and sees the contract, birth plan, visits, messages and invoices.
>
> You can ask another doula in your practice to take a client. That doula accepts or declines.
>
> A Credit is $20. One Credit covers your work with one client for one baby. You use a Credit when you start work with a client. If you don't take on anyone in a month, you won't be charged. Your first three clients are free. You can set up your practice without a credit card.
>
> In DoulaCloud, a client can't book a visit or fill in an intake form, and there's no app in an app store. DoulaCloud runs in the browser, on your phone or your computer.
>
> DoulaCloud is for practices in the United States. DoulaCloud doesn't sign a business associate agreement under HIPAA.

About 220 words. Each part has a source:

| Part | Source |
|---|---|
| The category sentence and the opening date | `message.md`, the one sentence; the product opens January 2027 as a beta (`home-page.md`, "Beta") |
| The list of acts | `home-page.md`, "What DoulaCloud does"; the Glossary entries **Visit**, **On-call window**, **Offer** |
| "that doula accepts or declines" | `home-page.md`; the Glossary entry **Offer** |
| The Credit sentences, the free Credits, no card | `message.md`, the agreement; `pricing-page.md`; ADR-0042 |
| What is missing | `home-page.md`, "What DoulaCloud doesn't have", word for word; the Terms |
| "for practices in the United States" | The Terms, "What DoulaCloud is"; `home-page.md` |

## Category

| Site | Ask for | Why |
|---|---|---|
| Capterra | The nearest of client management or practice management software, as the form's list names them, and a second category for scheduling or invoicing if the form allows two | The product keeps each client's contract, visits, messages and invoices. No category on either site was found for doulas |
| G2 | The same as the nearest the form offers for the main category, because G2 files by features and "must already be associated with your product" | G2's rule that the main category is set by its research team |

The founder chooses from the form's own list. Naming the category on this page by guessing the form's labels would claim something this file cannot see.

## Pricing

| Field | Entry |
|---|---|
| Pricing line | A Credit is $20. One Credit covers your work with one client for one baby. Your first three clients are free. |
| Model | Per client. One Credit starts work with one client for one baby |
| Starting price | $20, for one Credit. "Starting at" can stay off, because there is no higher tier: "There's one price and no plans" (`pricing-page.md`) |
| Billing cadence | None. Credits are bought one or more at a time, whenever the practice needs them. Leave the cadence empty |
| Free options | Free trial: yes. Free version: no. Three free Credits at signup, with no card and no end date, because a Credit doesn't expire. That's a trial counted in clients, not days. Decided on 2026-12-11: "free version" would say the product can be used for free with no limit, and it can't |
| Free-trial text | Your first three clients are free. You can set up your practice without a credit card. |
| Plans or editions | One edition, named "Credit". It holds every feature, because there are no plans |
| Sales tax | Sales tax is added where it applies. Add it to the pricing footer, because the Terms state it |
| Pricing list upload | None. The pricing page is the whole list |

## Deployment, devices and platform

| Field | Entry |
|---|---|
| Deployment | Cloud, hosted. No on-premise |
| Devices | Web browser. It installs to a phone's home screen from the browser and sends push notifications. Leave every native app box unticked, because there is no app in an app store |
| Languages | English |
| Licensing | Proprietary |
| Release | January 2027. The founder checks whether the form takes a future date |
| Support | Email. `hello@doula.cloud` reaches the founder. No phone line, no chat, no training. Tick nothing beyond email |
| Open API | No. None is published |
| Integrations | Stripe: the practice connects its own Stripe account, and card payments go to it |

## Target users

| Field | Entry |
|---|---|
| Who it is for | A solo doula, or a practice of several doulas with an office manager or an owner who does not work visits. Both run one client's care from intake to the end of care, which is the one thing `positioning.md` finds they share ([ADR-0066](../adr/0066-positioning-proceeds-before-the-calls-and-no-primary-buyer-is-named.md)). No primary buyer is named |
| Company size | Self-employed, 2 to 10, and 11 to 50. No larger size |
| Number of users | 1 to 50. Decided on 2026-12-11 to match the company sizes above. Nothing on trunk caps the number of Staff in a practice |
| Industry | Doula, birth and postpartum care |
| Country | United States |

Nothing says who the product suits less well, because no doula has been heard ([ADR-0045](../adr/0045-a-doula-is-heard-before-she-is-chosen.md)). The country is the one exclusion the Terms state.

## Seller information

| Field | Entry |
|---|---|
| Seller name | Elephantine LLC, the name the Terms print as the company that operates DoulaCloud |
| Seller domain | doula.cloud |
| HQ | Rochester, New York |
| Company size | 1 |
| Year founded | 2026, the year Elephantine LLC was filed with the New York Department of State |
| Seller description (G2's About block) | I'm Mark. I built DoulaCloud in Rochester, New York. DoulaCloud opens in January 2027. If you email hello@doula.cloud, you're emailing me. |

The seller description is the founding facts of `message.md`, with the third sentence changed from "It opened in January 2027" to what is true until then. That change is pass two's to make or refuse. The email address is allowed here, because the bar on contact details is on Capterra's product description.

## Key features

A feature list as the forms ask for it: a label and one line. Each line says what the product does and no line says how a doula feels. They come from `home-page.md`.

| Feature | Line |
|---|---|
| Contracts | You write your contract once. Each client signs it online. |
| Birth plans | You write the birth plan. Your client downloads it as a PDF. |
| Visits | You schedule each visit and keep notes on it. |
| On call | For each birth, you see who's on call and which days nobody is. |
| Messages | You and your client write to each other in one thread. |
| Invoices | Your client pays your invoice by card. The money goes to your Stripe account. |
| Client portal | Your client signs in from a link in an email and sees the contract, birth plan, visits, messages and invoices. |
| Working with other doulas | You can ask another doula in your practice to take a client. That doula accepts or declines. |
| Activity | DoulaCloud records who made each change to a client's records, and when. |
| Export and deletion | You can download everything and delete your practice yourself, without a call. |

Each feature was checked on 2026-12-09 against its route on trunk: `contracts`, `engagements/[engagementId]/birth-plan`, `schedule`, `on-call`, `offers`, `invoices`, `activity` and `settings` under `app/src/routes/practices/[practiceId]/`, and `app/src/routes/portal/`. "Activity" and "Export and deletion" are the two lines not on the home page: the first is the cross-cutting audit trail in `CLAUDE.md`, and the second is `message.md`'s agreement sentence word for word. The founder's read-aloud can drop either.

If a form offers a fixed list of features to tick and no free text, tick only a feature in the table above. Do not tick one the product does not have. These are not on trunk, so they stay unticked: online booking, an intake form a client fills in, a mobile app, offline use, insurance claim billing, reminders for an unpaid invoice ([ADR-0038](../adr/0038-overdue-is-derived-and-notifies-nobody.md)), a document library.

## What is missing, where a field asks

For a field that asks what the product does not do, or for the "cons" of a profile:

> In DoulaCloud, a client can't book a visit or fill in an intake form, and there's no app in an app store. DoulaCloud runs in the browser, on your phone or your computer.

And for a compliance field, a security field or a certification list: nothing is ticked. If a form needs words, it is one sentence: "DoulaCloud doesn't sign a business associate agreement under HIPAA."

Working with no signal is not on trunk, and so no field mentions it ([`message.md`](../marketing/message.md), "Working with no signal is not on trunk").

## Screenshots

None exists in the repository on 2026-12-09, and a screenshot is the product on trunk with made-up names (`home-page.md`, "Not on the page"). The founder takes these when the app is ready for the listing, on a desktop window and no wider than the form's limit. A real Practice's name or Client's name is never in a frame.

| # | Screen | Caption |
|---|---|---|
| 1 | A client's page, with its visits and notes | Each client's visits, and notes on each. |
| 2 | The Contracts screen, with a contract awaiting a signature | The contract you write once, and who has signed it. |
| 3 | The birth plan on a client's page | The birth plan for one client. |
| 4 | On call | Who's on call for each birth, and which days nobody is. |
| 5 | Messages on a client's page | One thread between you and your client. |
| 6 | Invoices | Invoices, and which are paid. |
| 7 | The client portal, "Your care" | What your client sees after signing in. |

Alt text, where a form asks, is the caption.

## Website URL, with UTM

| Site | URL |
|---|---|
| Capterra (and GetApp, which it feeds) | `https://doula.cloud/?utm_source=capterra&utm_medium=listing` |
| G2 | `https://doula.cloud/?utm_source=g2&utm_medium=listing` |

G2 has UTM fields: it asks for Source, Medium and Campaign, and fills in a Content value itself. Enter the Source and the Medium and leave the Campaign empty. Every link carries a UTM, with a medium that names the kind of place ("listing"), so a visit from a review site is not counted as search.

## Not in this listing

- **No review request.** No incentive, no bought review, no email to a user asking for one. There are no users to ask ([ADR-0044](../adr/0044-the-founder-goes-where-doulas-already-gather-and-the-site-is-arrived-at.md), [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md)).
- **No upgrade.** No Sponsored profile, no paid package on either site.
- **No comparison.** No other product is named, and no field is filled with a rival's category as a claim.
- **No stakes, no feeling.** No sentence says what a doula has lost or how the work feels ([ADR-0047](../adr/0047-a-doula-sees-what-moves-her-and-her-own-words-do-the-moving.md)).
- **No count, testimonial or award.**
- **No offline claim, and no claim about free Credits for each further doula.** Neither is built.

## When this file changes

When the price changes, the same commit that changes `creditPrice` changes the pricing lines above. When the product opens, the first sentence of the long description and the seller description change to the founding facts. When a doula's words replace a line, the line is replaced ([ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md)). When either site changes a limit, this file's "What could not be confirmed" is updated with what the form says.
