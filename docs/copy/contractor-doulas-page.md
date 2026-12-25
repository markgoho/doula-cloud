# `/contractor-doulas`: an agency that works with contractor doulas

**Rewritten 2026-12-25 under [ADR-0088](../adr/0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md).** First written 2026-12-11 on [#3090](https://github.com/markgoho/doula-cloud/issues/3090). The founder has not read this version aloud yet.

**The reader:** the owner of an agency who offers births to contractor doulas, and may employ doulas too.

**Where the page starts:** feels the problem, on a night with two clients in labor. **Where it ends:** ready to try it, at the waitlist until DoulaCloud opens and at signup from then.

**How sure this is.** The solo doula's pages rest on problems many doulas describe. This one rests on fewer owners, so the first call with an agency owner is expected to change it.

The price is printed from `creditPrice` in `site/src/lib/legal.ts`, never typed. "$20" and "$100" below stand for it and five of it.

**The voice.** The founder's, in the first person. No pronoun stands for a doula or a Client, so the page says "the contractor". A contractor works with the agency and not for it, so the page says "the doulas you work with" and not "your doulas" of a contractor.

**Why this address.** An owner searches for "contractor doulas" or "1099 doulas", and "contractor" is the word on the app's own form. It sits beside `/tools/contractor-doula-pay`, the tool for the same reader.

## What the page may say, checked against trunk on 2026-12-11, and the last six rows on 2026-12-25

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
| The practice can let the family pick. A yes then means the doula is available, staff choose who the client sees, the client picks one, and an owner or admin books one, that doula or another | `GLOSSARY.md`, **Offer** (#4289); `OfferSection.svelte`; `api/internal/offer/decide.go` |
| An offer reaches the contractor by email | `GLOSSARY.md`, **Offer** (#2267) |
| Two doulas can be on one birth, each by an offer with its own fee. A yes marks every other open offer on that birth as superseded, so the second offer goes after the first yes. An owner or admin then sets each doula's days, or has them alternate nights or weeks | `api/internal/offer/decide.go`, `TransitionSupersede`; `api/internal/offer/create.go`, which refuses only a completed birth or a doula with an open offer; `engagements/[engagementId]/on-call-days/+page.svelte` |
| Postpartum care sold on its own is one Credit | `GLOSSARY.md`, **Credit** |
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
| One screen shows each birth with who is on call for it tonight, and says when nobody is | `app/src/routes/practices/[practiceId]/on-call/OnCallScreen.svelte`; `app/src/lib/onCallTimeline.ts`, `tonightOf` |
| "Add a Doula" says of each employee whether that doula is free or on how many other births those days. A contractor is listed as "Contractor" with no such fact, is asked by an Offer, and an employee is put on call at once | `app/src/lib/availableDoulas.ts`; `AvailableDoulaRows.svelte` |
| Nothing records who is at a birth now | `docs/journeys/practice-owner.md` |
| The client list's card names the doulas, what the client owes, and one thing that needs someone: "Nobody on call", "No Doula", "Contract unsigned" and others | `app/src/lib/clientCard.ts` |
| Clients can't be imported, and each birth started uses a Credit | `home-page.md`; [ADR-0042](../adr/0042-a-practice-pays-per-engagement-and-doula-cloud-is-paid-when-the-doula-is.md) |
| Three free Credits come at signup. More for each further doula are decided and not built, so the page does not mention them | [ADR-0067](../adr/0067-credits-arrive-with-each-doula-who-takes-an-engagement-and-beta-has-no-end-date.md) and its amendment of 2026-12-23 |

## Other strings

| Where | Words |
|---|---|
| `<title>` | Software for agencies with contractor doulas — DoulaCloud |
| Meta description | See who's on call tonight for every birth, offer a birth to a contractor with the fee in writing, and record what you paid. DoulaCloud is software for doula agencies and opens in January 2027. |

## On the day DoulaCloud opens

| Here | From that day |
|---|---|
| ", and it opens in January 2027" in the first screen | Cut. The button becomes **Take my first three births free**, to signup |
| The waitlist panel | Heading "Try it on your next three births". "You can set up your agency without a credit card. Add your next client and start there." The same button |
| "and opens in January 2027" in the meta description | Cut |

---

# See who's on call tonight for every birth your agency has

It's Saturday night, two clients are in labor, and you're reading back through a group text to see who said yes to what.

In DoulaCloud, one screen shows each birth and who's on call for it tonight. If a birth has nobody, it says so.

DoulaCloud is software for running a doula agency, and it opens in January 2027.

**[Join the waitlist]**, to the form at the foot of the page.

## When a birth has nobody on call

An owner or an admin presses Add a Doula. For each employee, you see whether that doula is free that day or on call for other births. Contractors are on the list too, but DoulaCloud doesn't know when a contractor is free, so ask.

An employee goes on call right away. A contractor gets an offer first, and can say no.

DoulaCloud shows who's on call. It can't tell you who's already at a birth, so you'd still call.

## Every client your agency has

The client list shows who each client's doula is, what the client owes, and what needs you first: nobody on call, no doula yet, or an unsigned contract.

## Put the fee in writing before the yes

Maybe you agreed on the fee in a text, and now it's three months later and you're scrolling for the number.

In DoulaCloud, you send an offer. The contractor sees the due date, the general area, the fee, and any terms you write, like how many prenatal visits you expect. It gives your client's first initial, and no name.

The contractor gets an email about it and has seven days to answer. After that the offer closes, and you can send another.

You can offer the same birth to more than one doula. Whoever says yes first takes it.

Or let your client pick. Each doula who says yes is available, but not booked. You choose which of them to show your client, and you book the one your client picks.

If you haven't settled on a fee, the [contractor doula pay calculator](/tools/contractor-doula-pay) shows what you'd pay and what your agency keeps.

## When two doulas share a birth

Two doulas can be on the same birth, each with a fee. Send one offer, wait for the yes, and then send the other. If you send both at once, the first yes closes the other one.

Then you set the days each doula is on call. One could have the days through March 10, and the other from March 11. Or the two doulas can take turns, every other night or every other week.

DoulaCloud charges you the same for that birth as for a birth with one doula.

## What a contractor can see

After saying yes, a contractor can open that one birth and work in it. Your other births stay closed.

A contractor sees the agreed fee, not what the client pays you. Invoices on that birth show the dates and whether they're paid, without amounts.

When you mark the care complete, the birth closes to the contractor. The fee, the terms and what you paid stay on the contractor's list of offers.

An employee doula can see every client your agency has. You choose employee or contractor when you invite each person, and you can change it later.

## Paying a contractor

DoulaCloud doesn't pay the doulas you work with. You pay them the way you do now, then mark the fee paid, with the day and how you paid.

The contractor sees that too, next to the fee. Until you record it, it says "Not recorded yet".

## What each doula has to do

Each doula opens an email and sets up a sign-in. DoulaCloud runs in the browser on a phone, so there's no app to install.

## What it costs

A Credit is $20, and one Credit covers one birth. Postpartum care you sell on its own is one Credit too. Your first three are free, births or postpartum, and after that five births is $100.

You buy Credits when you need them, and there's no monthly fee.   The price is the same with two doulas or fourteen. Sales tax is added where it applies.

I'll refund any Credit you've bought and haven't used, up to three years after the day you bought it.

If you leave, you can download everything and delete your agency from DoulaCloud yourself. 

## If you have births under way now

You can't import clients from a spreadsheet or another tool. The simplest start is to add each new birth and let the ones under way finish where they are.

Until they're all in, the On call screen shows only the births you've added. If you'd rather move everyone, you'd add each client yourself, and each birth uses a Credit.

## What it doesn't do

DoulaCloud doesn't prepare tax forms for contractors, and I can't tell you whether a doula is a contractor or an employee.

It doesn't send texts or sync with your calendar. On call is for births, so postpartum care doesn't show there.

## Who built DoulaCloud

I'm Mark. I built DoulaCloud in Rochester, New York. If you run an agency and something here doesn't fit how you work, email me at [hello@doula.cloud](mailto:hello@doula.cloud).

Put your name down and I'll write to you when it opens. Joining the waitlist doesn't sign your agency up for anything, and you can set up later without a credit card.

[The waitlist card, headed "Join the waitlist", as on `/pay-per-birth`.]

---

## Why each part is there

| Part | What it is doing |
|---|---|
| The headline and the Saturday night | The owner's worry is which doula is covering, tonight. The promise is what the On call screen shows, and no more |
| When a birth has nobody on call | What to press, and two limits said at once: a contractor's free days and who is already at a birth are not known |
| Put the fee in writing before the yes | A fee agreed in a text is the common way it goes missing |
| When two doulas share a birth | An owner who splits births looks for this first. The order to send the offers in is said, because sending both at once loses one |
| What a contractor can see | The owner's worry about the client's price and the rest of the agency's clients |
| Paying a contractor | The limit first, then the record |
| If you have births under way now | The largest cost and effort for an agency, said before signup and not found after |

**Not on the page, and why.**

- **No tax, legal or employment advice.** It names no tax form and no test.
- **No claim that DoulaCloud shows who is at a birth.** It does not.
- **No free Credits for further doulas** until they are built.
- **A contractor who is also an owner or admin sees the whole practice.** True and rare, so it is left to the app.
