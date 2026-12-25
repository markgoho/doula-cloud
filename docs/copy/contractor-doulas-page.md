# `/contractor-doulas`: working with contractor doulas

**Draft of 2026-12-11, written on [#3090](https://github.com/markgoho/doula-cloud/issues/3090).** A job page under [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md), written in our words until an interview supplies a doula's. The page is `site/src/routes/contractor-doulas/`. The founder's read-aloud is deferred to after deploy by his instruction of 2026-12-11 and is not done.

**Why this address.** `/contractor-doulas`. An agency owner who works with contracted doulas searches for "contractor doulas" or "1099 doulas", and "contractor" is the word the Employment type setting uses on its own form ("Contractor"). The address says the thing she is looking for and not the product's word, "Offer" or "Attachment", and it is a free top-level slug under the scheme in `site/src/lib/searchPage.ts` (it is not in `TAKEN_SLUGS`, and no route has it). It sits beside `/tools/contractor-doula-pay`, which is the tool for the same reader.

**Who it is for.** The owner or admin of an agency who works with contractor doulas.

**The voice.** The founder's, in the first person, as he writes email to a stranger: short sentences joined by "and", "but" or "so", a concrete example, a limit stated flatly. No sentence opens with a bare "It". No pronoun stands for a doula or a Client, so the page says "the contractor". "DoulaCloud opens in January 2027" is said once in the body.

## What the page may say, checked against trunk on 2026-12-11

| The fact | Where it was read |
|---|---|
| A Membership carries an Employment type, employee or contractor, chosen when an Owner or an Admin invites a person, and changeable by either (an Owner's only by an Owner) | `GLOSSARY.md`, **Employment type**; [ADR-0008](../adr/0008-employment-type-gates-the-practice-attachment-gates-the-engagement.md), "Current rule"; `app/src/lib/components/molecules/MembershipFields.svelte` |
| An employee doula sees every Client at the Practice. A contractor sees only the work offered and accepted, unless also an Owner or Admin | `app/src/lib/roles.ts`, `EMPLOYMENT_TYPE_DESCRIPTIONS`; ADR-0008, the read table |
| The Employment type setting controls what a person can see. It is not a statement of anyone's legal status | `GLOSSARY.md`, **Employment type**; ADR-0008 ("What `contractor` means in law ... stay with" the questions for Practices in Beta, [#243](https://github.com/markgoho/doula-cloud/issues/243)). The page gives no advice on it |
| An Owner or Admin makes an Offer to a doula already in the Practice, or to an email address. An Offer to an email address carries an invitation that joins the person as a contractor | `OfferSection.svelte` ("Offer this work", the Doula and Email address fields); `app/src/lib/offer.ts`, `NewOffer`; `GLOSSARY.md`, **Offer** |
| An Offer says the Client's first initial, the general area, the due date, the fee, and terms the Practice writes. It names no Client | `offer.ts` (header comment and `NewOffer`); `OfferInbox.svelte` ("no Client name, no Engagement to click through to, until she accepts") |
| An Offer is open for seven days | `api/internal/offer/offer.go`, `Lifetime = 7 * 24 * time.Hour` |
| The contractor accepts or declines. Accepting puts the contractor on the birth. A decline is final for that Offer and the Practice may ask again | `app/src/routes/practices/[practiceId]/offers/+page.svelte` (the intro line); `OfferInbox.svelte` (the decline dialog: "You can't undo this. ... can send you a new offer later.") |
| An Offer can go to several doulas at once, the first yes takes it, and the others show as "Taken by someone else" | `GLOSSARY.md`, **Offer** ("take the first yes; the rest are superseded"); `offer.ts`, `offerStateLabels` |
| Nothing is mailed when the contractor answers or an Offer lapses. The Practice reads the answer on the birth | `GLOSSARY.md`, **Offer** ("An answer or a lapse mails nobody") |
| A contractor reads and writes only the births accepted. Other births refuse the contractor | ADR-0008, "Current rule", "Reach" and the read table, "Engagements, Visits, Messages" |
| A contractor never reads the Credit balance | ADR-0008, the read table |
| A contractor reads only the agreed fee, never what the Practice charges the Client. On the birth, each Invoice shows its dates and status and no amount | ADR-0008, "Money" and the #2094 amendment; `GLOSSARY.md`, **Offer** ("She reads her own fee and never what the Practice charges the Client") |
| The contractor's fee and terms show on the birth as "Your fee" and "Your terms" | `app/src/lib/engagementDetail.ts`, `yourFeeRows` |
| When the work ends, the birth says "Your work has ended", and the fee, the terms and what was paid stay on your Offers page | `WorkEnded.svelte`; `OfferInbox.svelte` |
| DoulaCloud pays no doula. There is no payout, transfer or pay run to one | `GLOSSARY.md`, **Fee Payment** ("no money moves through the product ... DoulaCloud moves no money to a Doula"); `app/src/lib/doulaFee.ts` header ("A record only: nothing here moves money") |
| An Owner or Admin can record that the Practice paid the fee, with how (check, bank transfer, cash or another way), the day and a note. It is the whole fee. A mistake is undone by a removal that keeps a reason | `doulaFee.ts`, `PaymentMethod`, `recordDoulaFeePaid`, `removeDoulaFeePaid`; `DoulaFeeSection.svelte` ("Mark fee paid to ...", "Remove this fee payment"); `GLOSSARY.md`, **Fee Payment** |
| The contractor reads the recorded payment as "Paid" on the Offers page, and "Not recorded yet" until then | `OfferInbox.svelte`, `offerFacts` |
| DoulaCloud does not file or issue any tax form | A search of `app/`, `api/` and `GLOSSARY.md` for 1099 and W-9 finds none. The page says so as a limit, without naming a form it might later build |
| DoulaCloud opens in January 2027 | `CLAUDE.md`; the home page |

## Other strings

| Where | Words |
|---|---|
| `<title>` | Working with contractor doulas \| DoulaCloud |
| Meta description | How an agency offers births to contractor doulas in DoulaCloud, what a contractor can and can't see, and how you record paying one. DoulaCloud doesn't pay your doulas and opens in January 2027. |
| Last updated line | Printed by the frame from the page's date |

---

# Working with contractor doulas

If some of your doulas are contractors, DoulaCloud lets you keep each contractor to the births you offered. You offer a birth and the contractor says yes or no. DoulaCloud then records the fee you agreed.

DoulaCloud doesn't pay your doulas, so you pay them yourself.

DoulaCloud opens in January 2027, so you can't try this yet.

## Contractor or employee

You choose whether someone you invite is an employee or a contractor. You can change it later.

An employee doula can see every client in your practice. A contractor can see only the work you offered and the contractor accepted. A contractor who is also an owner or an admin can see the whole practice, because those roles do.

I can't tell you whether a doula is a contractor. DoulaCloud doesn't check.

## Offering a birth

You send an offer from the birth. Pick a doula who's already in your practice, or type an email address and DoulaCloud emails an invitation along with the offer. A doula who joins that way joins as a contractor.

An offer says the client's first initial, the general area, the due date, the fee, and any terms you write. An offer doesn't say the client's name, so a doula who says no never learns who the client was.

The contractor has seven days to accept or decline. Accepting puts that contractor on the birth. If the contractor declines, that offer is over, and you can send another one.

You can offer the same birth to more than one doula at once. Whoever says yes first takes it, and the other offers show as taken by someone else.

## What a contractor can see

Before saying yes, the contractor sees only the offer. After saying yes, the contractor can open that one birth and work in it.

A contractor can't open your other births or see the balance of credits you've bought. A contractor can't see the price on the client's contract either. The contractor sees the agreed fee. On that birth's invoices, the contractor sees the dates and the status (open, overdue, paid or void), but not the amounts.

When the work ends, the birth page says so. The fee, the terms and what you paid stay on the contractor's list of offers.

## The agreed fee

An offer to a contractor carries a fee, one dollar amount for the whole job. The contractor sees it on the offer, and again on the birth after accepting, with the terms you wrote.

DoulaCloud keeps the amount and doesn't work it out. If you're deciding what to offer, the [contractor doula pay calculator](/tools/contractor-doula-pay) shows what you'd pay and what your agency keeps.

## Paying a contractor

DoulaCloud sends no money to a doula. You pay each contractor the way you do now, by check, bank transfer, cash or something else.

Once you've paid, you can record it. On the birth, choose to mark the fee paid, then say how you paid and on what day. You can add a note. The contractor sees what was paid, how and when, next to the fee. Until you record it, the contractor sees "Not recorded yet".

If you record one by mistake, you remove it and give a reason. DoulaCloud keeps both.

DoulaCloud doesn't prepare tax forms for contractors.

## Get an email when DoulaCloud opens

Put your name down and I'll write when it's open.

[the home page's waitlist card, unchanged]

---

## Why each part is there

| Part | What it is doing | The record |
|---|---|---|
| The headline | The words an agency owner searches: "contractor doulas" | ADR-0069; R13 |
| The first paragraph | The three things DoulaCloud does for a contractor: show only the offered births, take a yes or no, write the fee down | The facts table; R7 |
| "DoulaCloud doesn't pay your doulas. You pay them yourself" | The limit, said flatly and early, so nobody reads on expecting a payout. It is said as a concrete fact and not as a slogan, with how a Practice pays today beside it, and it comes back under "Paying a contractor" with what DoulaCloud does record | `GLOSSARY.md`, **Fee Payment**; R7 |
| Contractor or employee | What the setting is and what it changes, with the exception for an Owner or Admin. The sentence on what the setting is not says that the page gives no advice on classification | ADR-0008; `roles.ts` |
| Offering a birth | The mechanism, in plain order. The other offers show as "Taken by someone else", the screen's own label | The facts table |
| What a contractor can see | The permission boundary, stated as what the contractor sees and does not see, including the price the contractor never reads | ADR-0008, the read table and the #2094 amendment |
| The agreed fee | One amount, where it appears, and a link to the free calculator for the same reader | `/tools/contractor-doula-pay` |
| Paying a contractor | What the record is and what it is not. The Fee Payment is a record of the Practice's own payment | `doulaFee.ts`; `GLOSSARY.md`, **Fee Payment** |
| Get an email when DoulaCloud opens | The home page's waitlist card, reused | `site/src/lib/components/WaitlistCard.svelte` |

**Not on the page, and why.**

- **No tax, legal or employment-classification advice.** The page says that DoulaCloud does not check whether a doula is a contractor, and sends no one to a rule. It names no tax form and no test.
- **No count of users, no competitor, no adjective about the product, and no claim about how agencies feel about contractors.** None is recorded (ADR-0047).
- **No "Attachment", "Engagement" or "Membership".** They are the model's words. The page says "birth", "the contractor is on the birth" and "your practice".
- **No claim about a contractor's phone number or a coworker's.** Doulas who share a birth do read each other's phone numbers (ADR-0008), and the page does not need the fact.
