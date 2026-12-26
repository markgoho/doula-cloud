# Vendor listings: G2, Capterra, GetApp and Software Advice

**The tagline, the one-line and long descriptions, and three features were rewritten on 2026-12-25 under [ADR-0088](../adr/0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md), to lead with paying by the birth. The founder has not read those aloud.**

**Draft of 2026-12-09, written on [#3084](https://github.com/markgoho/doula-cloud/issues/3084) from [`docs/marketing/message.md`](../marketing/message.md), [`home-page.md`](home-page.md) and [`pricing-page.md`](pricing-page.md). Rewritten on 2026-12-11 in the founder's voice, from the home page and pricing page as #3153 rewrote them, with the fields he had left open decided under his instruction of that day to use judgment and review after. Corrected on 2026-12-11 after the founder walked the real form.** It has been through pass one. The founder's read-aloud ([`docs/agents/copy-review.md`](../agents/copy-review.md), pass two) came before the form was filled, and the form was filled on 2026-12-11. The founder creates the vendor account, because an account is made in his name. This file is the text he pastes in.

**G2 approved the listing on 2026-12-11, and the founder is its admin.** The profile is public. On 2026-12-26 no sign was found that Capterra, GetApp or Software Advice had listed it.

It is one signup, not two. Capterra's "Get Your Product Listed" button now goes to G2's form at <https://www.g2.com/add_product_requests/new>, and that one submission offers four free listings: G2, Capterra, GetApp and Software Advice. The seller account needs a business email or LinkedIn.

## Constraints the copy is written under

- **The product opens in January 2027, and no listing says it is open now.** The long description says so in its first paragraph: "DoulaCloud opens in January 2027 as a beta." Whether either site lists a product that is not yet live is not stated on a page either site publishes; see "What could not be confirmed". If a form refuses a product that is not live, the founder creates the account in January and this text is used then, with the opening-date sentence changed to the founder's own founding facts ([`message.md`](../marketing/message.md), "The guide, word for word").
- **The price is the published price.** $20 for a Credit, from `creditPrice` in `site/src/lib/legal.ts` and ADR-0042. The listing types it, because a listing is a form on someone else's site. A rise in the price must find these lines by hand, as `message.md` says of its own. `site/src/lib/creditPriceCopies.spec.ts` reads this file and fails when "A Credit is $20." or the starting-price row is not the newest Terms' price.
- **Fixed sentences are word for word or absent.** The ones used here: the category sentence, the Credit sentence, the missing-features sentence ([`message.md`](../marketing/message.md), "Fixed word for word"), and the home page's lines for what DoulaCloud does.
- **Claims are what trunk shows (R7).** Each feature below is checked against `GLOSSARY.md` and the routes under `app/src/routes/practices/[practiceId]/` and `app/src/routes/portal/` on 2026-12-09. The list is the home page's "What DoulaCloud does", which `message.md` checked on 2026-12-06.
- **No adjective about the product, no "the first", "unlike" or "all in one" (ADR-0047, ADR-0048), and "one place" or "the only" only as [ADR-0088](../adr/0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md) allows.** No other product is named. No count of users, no testimonial, no award.
- **No HIPAA claim beyond the agreement.** Since the Terms of 2026-12-26 DoulaCloud signs a business associate agreement with a practice covered by HIPAA, and a listing says no more than that ([`terms-of-service-page.md`](terms-of-service-page.md), "HIPAA and insurance billing"). Every compliance and certification box stays unticked.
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

GetApp and Software Advice are not written for separately. They are two of the four listings the one G2 form offers, so Capterra, GetApp and Software Advice take the same text as G2.

## The form as walked, 2026-12-11

The founder walked the real form at <https://www.g2.com/add_product_requests/new> on 2026-12-11. These are its fields, on the first submission, in order:

| Field | What the form asks | What was entered |
|---|---|---|
| Software or service | Which of the two | Not recorded |
| Listings | Which of the four: G2, Capterra, GetApp, Software Advice | Not recorded |
| Product or pricing page URL | G2 verifies it. The hint asks for a product-specific URL, not a homepage | The homepage, which was accepted |
| Product name | The product's name | DoulaCloud |
| Vendor domain | The vendor's domain | Not recorded |
| Vendor name | The vendor's name | DoulaCloud, see "Seller information" |
| LinkedIn company page URL | Optional | Left empty |
| Description of product | No character limit is set on the field | Not recorded |
| Logo | A file or a web address | `https://doula.cloud/logo.png` |
| Screenshots | Optional | None |
| Whether you work at the company | Yes or no | Not recorded |
| Whether you want to be the profile's admin | Yes or no | Not recorded |
| Business phone number | G2 asks for it to grant admin access | Given. The number is not printed in this file |
| Customer emails for review requests | Up to three | Left empty, per "Not in this listing" |
| Consent | G2's Privacy Policy and Terms of Use | Not recorded |

The other fields this file lists (pricing, deployment, target users, features) were not on this form. They are in the seller portal, at [Product Information](https://my.g2.com/~/product_information), which opens only to the founder's G2 login.

## What could not be confirmed

- **Where the other fields are asked.** Pricing, deployment, target users, features, category and the tagline were not on the first form. They are in the seller portal, and the founder checks each limit there.
- **Capterra's character limits** for the short and long description. The three Capterra pages refused an automated fetch (403), and the one form walked on 2026-12-11 set no limit on the description. The drafts below are cut to fit a short field of about 100 characters and a long field of a few hundred words, and the founder checks them in the seller portal.
- **A tagline field.** G2's documentation names none. The tagline below is for the field that holds one line wherever a form asks, and the one-line description is the longer of the two.
- **Whether Capterra, GetApp and Software Advice list a product that has not opened.** G2 does.
- **Which category the product belongs in.** G2 files a product by its features, not by its buyer ([categorization methodology](https://research.g2.com/categorization-methodology)), and searches on 2026-12-09 found no category named for doulas on either site. The founder picks from the list the form shows.

## Product name

> DoulaCloud

One word, as the product's own site writes it (ADR-0050). No tagline, no "by", no trademark symbol in the name field: G2 asks that the name match the website and carry no marketing terms.

## Tagline, one line

> Doula software you pay for by the birth

39 characters. It is `/pay-per-birth`'s title. A reader on a review site is comparing prices by the month, so the difference comes first (ADR-0088).

## One-line description

> Software for running a doula practice, at $20 a birth and no monthly fee. The contract, the birth plan, visits, messages and invoices for each birth are on one record.

About 165 characters. It answers "does it do birth plans" before a reader opens the profile (#868). If a field is shorter, the first sentence stands alone.

## Long description

For Capterra's description field and G2's product description. Plain text, no formatting, no link.

> DoulaCloud is software for running a doula practice. DoulaCloud opens in January 2027 as a beta.
>
> You pay for each birth you take on, not each month. A Credit is $20. One Credit covers one birth, with the visits before and after it. If you don't take on anyone in a month, you won't be charged. Your first three births are free, and you can set up your practice without a credit card.
>
> The contract, the birth plan, your visit notes, the messages and the invoices for a birth are on one record. If a backup in your practice takes over, your backup reads what matters on one screen. For each birth, you see who's on call and which days nobody is.
>
> You set every payment when the contract is signed, such as a retainer now and the rest at 36 weeks. Your client pays by card or from a bank account, and the money goes to your Stripe account. If you sell postpartum care by the hour, you and your client both see how many hours are left.
>
> DoulaCloud doesn't send texts or sync with your calendar. A client can't book a visit or fill in an intake form, and there's no app in an app store. DoulaCloud runs in the browser, on your phone or your computer.
>
> DoulaCloud is for practices in the United States. If HIPAA covers your practice, the Terms of Service include a business associate agreement.

About 230 words. **From January 1, once signup is open,** the first paragraph is:

> DoulaCloud is software for running a doula practice. DoulaCloud opened in January 2027 as a beta.

Each part has a source:

| Part | Source |
|---|---|
| The category sentence and the opening date | `message.md`, the one sentence; the product opens January 2027 as a beta (`home-page.md`, "Beta") |
| What it does | `home-page.md`, "What DoulaCloud does"; [`doula-payment-schedule.md`](doula-payment-schedule.md); [`doula-on-call-schedule.md`](doula-on-call-schedule.md); [`postpartum-doula-hours.md`](postpartum-doula-hours.md) |
| The Credit sentences, the free Credits, no card | `message.md`, the agreement; `pricing-page.md`; ADR-0042 |
| What is missing | `home-page.md`, "What DoulaCloud doesn't have", word for word; the Terms |
| "for practices in the United States" | The Terms, "What DoulaCloud is"; `home-page.md` |

## Category

| Site | Ask for | Why |
|---|---|---|
| Capterra | The nearest of client management or practice management software, as the form's list names them, and a second category for scheduling or invoicing if the form allows two | The product keeps each client's contract, visits, messages and invoices. No category on either site was found for doulas |
| G2 | The same as the nearest the form offers for the main category, because G2 files by features and "must already be associated with your product" | G2's rule that the main category is set by its research team |

G2 filed DoulaCloud under Online Appointment Scheduling. A client can't book a visit in DoulaCloud, so that category promises something it doesn't do. The founder asks G2 to move it to the nearest category for client management.

The founder chooses from the form's own list. Naming the category on this page by guessing the form's labels would claim something this file cannot see.

## Pricing

| Field | Entry |
|---|---|
| Pricing line | A Credit is $20. One Credit covers one birth, with the visits before and after it. Your first three births are free. |
| Model | Per birth. One Credit covers one birth, or postpartum care sold on its own |
| Starting price | $20, for one Credit. "Starting at" can stay off, because there is no higher tier: "There's one price and no plans" (`pricing-page.md`) |
| Billing cadence | None. Credits are bought one or more at a time, whenever the practice needs them. Leave the cadence empty |
| Free options | Free trial: yes. Free version: no. Three free Credits at signup, with no card and no end date, because a Credit doesn't expire. That's a trial counted in births, not days. Decided on 2026-12-11: "free version" would say the product can be used for free with no limit, and it can't |
| Free-trial text | Your first three births are free. You can set up your practice without a credit card. |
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
| Support | Email. `hello@doula.cloud` reaches the founder. No phone line for customer support, no chat, no training. Tick nothing beyond email. A business phone was given to G2 on 2026-12-11 for admin verification only |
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
| Seller name | DoulaCloud, the founder's correction on 2026-12-11. It is the name buyers see. Elephantine LLC, the name the Terms print as the company that operates DoulaCloud, goes only where a form asks for the legal entity |
| Seller domain | doula.cloud |
| HQ | Rochester, New York |
| Company size | 1 |
| Year founded | 2026, the year Elephantine LLC was filed with the New York Department of State |
| Seller description (G2's About block) | I'm Mark. I built DoulaCloud in Rochester, New York. DoulaCloud opens in January 2027. If you email hello@doula.cloud, you're emailing me. |

**From January 1, once signup is open,** the third sentence is "DoulaCloud opened in January 2027."

The seller description is the founding facts of `message.md`, with the third sentence changed from "It opened in January 2027" to what is true until then. That change is pass two's to make or refuse. The email address is allowed here, because the bar on contact details is on Capterra's product description.

## Key features

A feature list as the forms ask for it: a label and one line. Each line says what the product does and no line says how a doula feels. They come from `home-page.md`.

| Feature | Line |
|---|---|
| Contracts | You write your contract once. Each client signs it online. |
| Payment schedules | You set every payment for a birth at once. Each is due on a date or in a week of pregnancy. |
| Payment reminders | DoulaCloud can email your client 3 days before a payment is due, and 3 days after if it isn't paid. |
| Birth plans | You write the birth plan. Your client downloads it as a PDF. |
| Visits | You schedule each visit and keep notes on it. |
| On call | For each birth, you see who's on call and which days nobody is. |
| Handing over a birth | Another doula in your practice reads who's on call, new messages, the last visit and the birth plan on one screen. |
| Postpartum hours | You and your client both see how many hours are left. |
| Messages | You and your client write to each other in one thread. |
| Invoices | Your client pays your invoice by card or from a bank account. The money goes to your Stripe account. |
| Client portal | Your client signs in from a link in an email and sees the contract, birth plan, visits, messages and invoices. |
| Working with other doulas | You can ask another doula in your practice to take a client. That doula accepts or declines. |
| Request link | You get a link to put on your website. A family uses it to send you a name and an email address, and can add a phone number and a message. |
| Activity | DoulaCloud records who made each change to a client's records, and when. |
| Export and deletion | You can download everything and delete your practice yourself, without a call. |

Each feature was checked on 2026-12-09, and the three new ones on 2026-12-25 (the request link on 2026-12-11, against `site/src/routes/p/[slug]/request` and `app/src/routes/practices/[practiceId]/engagement-requests`) against its route on trunk: `contracts`, `engagements/[engagementId]/birth-plan`, `schedule`, `on-call`, `offers`, `invoices`, `activity` and `settings` under `app/src/routes/practices/[practiceId]/`, and `app/src/routes/portal/`. "Activity" and "Export and deletion" are the two lines not on the home page: the first is the cross-cutting audit trail in `CLAUDE.md`, and the second is `message.md`'s agreement sentence word for word. The founder's read-aloud can drop either.

If a form offers a fixed list of features to tick and no free text, tick only a feature in the table above. Do not tick one the product does not have. A box for a contact form or a lead form may be ticked, because the request link is a form on a Practice's website that sends the Practice a name, an email address and, if the person adds them, a phone number and a message. A box for an intake form or online booking stays unticked: the request link creates no Client, asks nothing the Practice chose, and books no time ([ADR-0070](../adr/0070-a-practices-request-link-is-built-as-an-exception-to-the-feature-rule.md)). Offline use stays unticked too, because only part of the app works with no signal. These are not on trunk either, so they stay unticked: a mobile app, insurance claim billing, a document library.

## What is missing, where a field asks

For a field that asks what the product does not do, or for the "cons" of a profile:

> In DoulaCloud, a client can't book a visit or fill in an intake form, and there's no app in an app store. DoulaCloud runs in the browser, on your phone or your computer.

And for a compliance field, a security field or a certification list: nothing is ticked. If a form needs words, it is one sentence: "If HIPAA covers your practice, the Terms of Service include a business associate agreement."

Working with no signal is on trunk only in part, and no field mentions it ([`message.md`](../marketing/message.md), "Working with no signal is on trunk in part").

## Screenshots

A screenshot is the product on trunk with made-up names (`home-page.md`, "Not on the page"). Help's pictures are that, and the daily Help run keeps them true, so 1, 2, 4 and 6 come from `site/src/lib/help/content/pictures/` (`a-clients-care`, `contracts`, `on-call` and `invoices`, each `screen-work-alone.webp`), saved as PNG. On call goes first. A real Practice's name or Client's name is never in a frame.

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
| The one form, for all four listings | `https://doula.cloud/?utm_source=g2&utm_medium=listing` |

One URL was entered on 2026-12-11. The form did not ask for a separate Capterra URL, so no `utm_source=capterra` URL was entered.

G2 has UTM fields: it asks for Source, Medium and Campaign, and fills in a Content value itself. Enter the Source and the Medium and leave the Campaign empty. Every link carries a UTM, with a medium that names the kind of place ("listing"), so a visit from a review site is not counted as search.

## Not in this listing

- **No review request.** No incentive, no bought review, no email to a user asking for one. There are no users to ask ([ADR-0044](../adr/0044-the-founder-goes-where-doulas-already-gather-and-the-site-is-arrived-at.md), [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md)).
- **No upgrade.** No Sponsored profile, no paid package on either site.
- **No comparison.** No other product is named, and no field is filled with a rival's category as a claim.
- **No stakes, no feeling.** No sentence says what a doula has lost or how the work feels ([ADR-0047](../adr/0047-a-doula-sees-what-moves-her-and-her-own-words-do-the-moving.md)).
- **No count, testimonial or award.**
- **No offline claim, and no claim about free Credits for each further doula.** The first is built only in part, and the second isn't built.

## When this file changes

When the price changes, the same commit that changes `creditPrice` changes the pricing lines above. When the product opens, the first sentence of the long description and the seller description change to the founding facts. When a doula's words replace a line, the line is replaced ([ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md)). When either site changes a limit, this file's "What could not be confirmed" is updated with what the form says.
