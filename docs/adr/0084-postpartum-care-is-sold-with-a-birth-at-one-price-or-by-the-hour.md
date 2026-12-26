# Postpartum care is sold with a birth, at one price, or by the hour

Status: accepted, 2026-12-23. Decided on [#3937](https://github.com/markgoho/doula-cloud/issues/3937). Rates and the Contract built on [#4282](https://github.com/markgoho/doula-cloud/issues/4282). Amended 2026-12-23: hours used and left built on [#4283](https://github.com/markgoho/doula-cloud/issues/4283), which settled what counts as overnight. Amended 2026-12-23: hours added to a signed Contract, and one Client's own included hours, built on [#4284](https://github.com/markgoho/doula-cloud/issues/4284). Amended 2026-12-23: an Invoice filled in from the hours worked, built on [#4285](https://github.com/markgoho/doula-cloud/issues/4285). Amended 2026-12-25: the Contract sections a Practice starts from, on [#4625](https://github.com/markgoho/doula-cloud/issues/4625). Amended 2026-12-25: care can be added to any signed Contract, included hours or not, by [ADR-0090](0090-one-birth-is-one-engagement-and-later-care-for-it-is-added-to-the-contract.md).

Until now a Practice had two rates, one for a birth and one for postpartum care, and a Contract had one price. A Practice that sells 40 hours at $45 an hour, or that includes 12 hours after a birth, had to keep the hours somewhere else.

**A Practice can include postpartum hours with a birth, sell postpartum care at one price, sell it by the hour, or do any mix of these. The Contract holds the hours and the rate that were agreed, and by the hour they make its price.**

## What the founder decided

On 2026-12-23, on #3937:

- All three ways, in any mix, with an optional higher rate for overnight.
- Hours times rate make the Contract's price. The Contract asks how the care is sold only where the Practice sells it both at one price and by the hour.
- Hours used come from the lengths of Visits, and Staff and the Client both see the hours left (#4283).
- Hours are added by Staff, and the Client signs for them in the portal before the price rises (#4284).
- Unused hours do nothing by themselves. Nothing refunds, expires or carries them over; the Practice and the Client settle it between them.
- Hours included with a birth have no rate, so none can be added to them. (Changed by [ADR-0090](0090-one-birth-is-one-engagement-and-later-care-for-it-is-added-to-the-contract.md): hours are added to them at a rate of their own.)
- Hours are written the way people say them: "Daytime rate, per hour", "24 hours", never "day hours" or "night hours". A Practice with one hourly rate reads neither "daytime" nor "overnight".

Everything below is the build's position.

## What is stored

- **Hours are whole minutes, and money is whole cents.** Neither is ever a fraction. Hours are entered to the quarter of an hour. A Visit's length is entered in hours and minutes, two boxes, wherever it is asked ([#4627](https://github.com/markgoho/doula-cloud/issues/4627)): a night is hours, and a short Visit on a Claim needs its minutes.
- **On the rate card**, `practice_postpartum_hours` holds the included minutes, the hourly rate and the overnight hourly rate, each optional. An overnight rate needs an hourly one beside it. The one price stays where it was, in `practice_rates`.
- **On the Contract**, four columns hold the minutes, the overnight minutes, the hourly rate and the overnight rate. Minutes with no rate are hours included with a birth. No overnight rate means the Contract does not tell daytime from overnight.
- **The Contract keeps daytime and overnight minutes apart**, so that the hours a Visit used can be taken from the right one. "What counts as overnight", below, says which that is.
- **A Credit is still one for each Engagement.** Hours never touch Credits.

## The price

- **One rounding rule, in one place**: `carehours.Price`. Minutes times the hourly rate, to the nearest cent, half a cent up, once for each rate over all the minutes at that rate. The price is the sum of the two. Hours added later are priced as the difference between two totals, so adding ten hours in two parts costs what adding them at once does.
- **The BFF works out the price.** No request states one for a Contract sold by the hour. The app shows a price while someone types, and the saved one is the BFF's.
- **The database refuses a Contract whose price is not its hours at its rates**, on every write, so no path can sign one. Its check leaves one cent for the rounding of two rates; the exact cent is the BFF's.

## Who reads and sets what

| | Owner, Admin | Employed Doula | Contractor | Client |
| --- | --- | --- | --- | --- |
| Set the rate card | Yes | No | No | No |
| Choose how a Draft is sold, and its hours | Yes | Yes | Yes, on their own Engagements | No |
| Change a Draft's rate or its one price | Yes | No | No | No |
| Change the hours included with one Client's birth | Yes | No | No | No |
| Add hours to a signed Contract, and withdraw them | Yes | No | No | No |
| Agree to added hours | No | No | No | Yes |
| Read a Contract's hours | Yes | Yes | Yes, on their own Engagements | Yes, once sent |
| Read a Contract's rate and price | Yes | Yes | No | Yes, once sent |

A contractor's row is [ADR-0008](0008-employment-type-gates-the-practice-attachment-gates-the-engagement.md)'s: the BFF leaves the rates and the price out of what it sends. Since [#4389](https://github.com/markgoho/doula-cloud/issues/4389) a contractor does not read the rate card either.

**This narrows one line of ADR-0008**, which moved every write of money to the rate card. An employed Doula or a contractor who drafts a Contract sets its hours, and by the hour the hours move the price. They are saying how much care was agreed, which is the part of the Contract they already write; the rate stays the Practice's.

## Hours used and left

**Hours used are counted from Visits, on every read, by one function.** `visithours.Read` answers what was bought, used, left and over, and the Visits behind it. The Engagement, the Client's portal and anything built later read it, so no two screens can differ. Nothing stores a count.

- **A Visit counts when it has a recorded length and is on that Engagement.** A planned end is a plan, and counts for nothing. A Visit before the signature counts too: the Contract says what the care is, not when it began.
- **On a birth, only postpartum Visits count.** The Visit's type decides, the recorded one or the derived one, so correcting a type or the day the pregnancy ended moves the count with it.
- **Two Doulas at one meeting are two Visits**, because a Visit holds one Doula. Each records a length, and both count: two people worked those hours.
- **A Visit that was given and has no length** is listed first on the Engagement, and its length is recorded there. That is the Visit's own length, the one the Visits section shows. A Visit with no date is not listed, because nothing says it was given.
- **More hours than were bought reads "2 hours over".** Daytime and overnight are kept apart, so hours left in one never hide hours over in the other. Nothing is billed for them.

### What counts as overnight

**A Visit is overnight when it is still going on at 3:00am by the Practice's clock.** The whole Visit is one kind, never split. `carehours.KindOf` is the only place that decides it.

| Visit | Kind |
| --- | --- |
| 10:00pm to 6:00am | Overnight |
| 11:00pm to 7:00am | Overnight |
| 1:00am to 7:00am | Overnight |
| 7:00pm to 12:15am | Daytime |
| 5:00am to 9:00am | Daytime |

The first idea was "runs past midnight". It gets two of these wrong: a Visit that starts at 1:00am never crosses midnight, and an evening that ends at 12:15am does. A rule from the start time and the length needs two numbers and still has an edge at each. 3:00am is one hour that a night's care covers and an evening's does not. It is also outside the hour that a clock change in the United States skips or repeats, so the answer is the same on those two nights.

- A Visit is measured from when it began, or from its scheduled time where nobody recorded that. One with no date is daytime.
- **Staff can count one Visit as the other kind.** It is kept on the Visit, wins over the rule, and is recorded in the Activity log with who did it, when, and what it was before. Whoever may record a Visit's length may do it.
- A Contract with one rate has no kinds. The rule is not asked, and no screen says "daytime" or "overnight".
- **It is not the on-call day.** On call runs from the Practice's changeover time ([#4294](https://github.com/markgoho/doula-cloud/issues/4294)), and says who answers a call. This says what a Visit is charged as, and a Practice that moves its changeover does not change what its Clients have used. Screens keep the words apart: "Overnight" for hours, "Tonight" for on call.

### When care ends

The Engagement shows the hours unused, what they are worth, what was paid and any Refund. Nothing happens by itself: a Refund stays the act it is on an Invoice. The worth is the price of everything bought less the price of what was used, each through `carehours.Price`, so it cannot differ from the Contract by a rounded cent. Hours over in one kind take nothing off it. Hours included with a birth have no rate, so no worth is shown for them.

### Who reads the hours

| | Owner, Admin, employed Doula | Contractor | Client | A person the Client shares care with |
| --- | --- | --- | --- | --- |
| Hours bought, used, left and over | Yes | Yes, on their own Engagements | Yes | Yes |
| The Visits that used them, with length and Doula | Yes | Yes | Yes | Yes |
| Visits with no length | Yes | Yes | No | No |
| What unused hours are worth, what was paid, Refunds | Yes | No | No | No |

- The BFF leaves the money out of a contractor's answer, as ADR-0008 has it.
- A person the Client shares care with ([ADR-0083](0083-a-client-gives-one-other-person-their-own-way-into-the-portal.md)) sees the Visits, so they see the hours. Neither portal reader is sent a worth.
- **The portal never says "postpartum".** The section is "Your hours". Under it are only the hours: each Visit is listed once, in the list of visits, and one that used hours says how many. A Visit's type is still Staff-only, and after a loss that word is the wrong one.

### What comes next reads the same place

- **Hours added to a signed Contract**, once the Client agrees, count in `engagement_hours_bought`, the one database function that says what was bought. Every reader follows.
- **An Invoice filled in from the hours worked** covers the same Visits, with the same minutes and kinds.

## Hours added after the signature

An Owner or an Admin adds hours to a signed Contract sold by the hour. The Client reads them in the portal and signs for them. Until then nothing changes.

- **They are priced at the Contract's own rates**, day and overnight, whatever the rate card says that day.
- **What the Client signs is stored when the hours are added**: the hours, the rates, their price, and the Contract's price before and after. Nothing works them out again. The database refuses a change to any of them.
- **One set waits at a time.** A second person who adds at the same moment is told that hours already wait. To change what was sent, withdraw it and add again.
- **The signature is the Contract's**: the same disclosure, typed name, consent, time and address, through the same code. It names the set that was on the screen. If that set was withdrawn or replaced, the signature is refused and the page shows what there is now.
- **They have their own signed PDF**, which Staff who read money and the Client can download. The Contract's Signed PDF, its text and its version stay as they were signed.
- **The price rises once, in the transaction that records the signature.** `contracts.amount_cents` is the price every reader uses, so it holds the new total, and `contracts.added_cents` holds how much of it was added. The hours in the Contract's own columns stay the ones that were signed with it.
- **A set that waits is withdrawn by whatever ends the agreement**: a void, the end of care, or an Erasure. Each is recorded.
- **The Client gets one email** that there is something to read and agree to. It says nothing of hours, money or care, and is not sent if nothing waits any more.
- A contractor reads the hours and not the money. A person the Client shares care with reads none of it, as with the Contract.
- Adding, withdrawing and agreeing are each in the Activity log, and every set is in the Practice's export.

## An Invoice filled in from the hours worked

On a signed Contract sold by the hour, whoever may raise an Invoice can fill it in from the hours worked: every hour no Invoice has billed, or those on the days they pick, both days included, on the Practice's clock. A Visit with no date is included only when no days are picked. A flat price and hours included with a birth have no hourly rate, so it is not offered there.

- **The rates are the signed Contract's.** The amount is the price of all the hours billed so far, less the price of those billed before, so Invoices raised in parts add up to the same cent as one Invoice.
- **The database holds which Visits, and how many minutes of each kind, an Invoice covers.** It refuses a Visit's minutes past the Visit's own length, across every Invoice that is not void. Two people who raise at once cannot both bill an hour: the second is told the hours changed, and is shown the new ones.
- **A Visit corrected after it was billed bills the difference.** Longer, and the rest is on the next Invoice filled in this way. Shorter, or changed from overnight to daytime, and the next one takes the hours back. If nothing more is billed, a Refund is the act it always was. A Visit whose length was removed keeps what was billed and is named as having no length.
- **A billed Visit that no longer counts at all is taken back whole**, and named on the next Invoice filled in this way like any other correction. This happens where its time is moved to a day still to come, where it is left with neither a day nor a length, and where the care is changed to a birth and the Visit is not postpartum. On postpartum care every Visit counts, whatever its type. If the Visit counts again later, it is billed again.
- **Voiding an Invoice makes its hours unbilled again.** A write-off, a payment and a Refund do not.
- **The amount never passes what is Left to bill.** Where an earlier Invoice was raised by hand on the same Contract, the amount is held to what is left, and the screen shows both what the hours come to and what is left.
- **Every Visit shown counts as billed, whatever the amount.** This is so where the amount was held, and where a person typed another one. The Invoice keeps what its hours came to beside its amount.
- **Hours over what the Contract holds are named and not billed**, the latest first. Once hours are added and agreed, they can be billed.
- **An Invoice raised without this marks no hours as billed.** Hours billed on a Contract since voided stay billed.
- **A Visit with no length is named before the Invoice is raised**, with the way to record it. It does not stop the Invoice.
- **The end of care, or a loss, changes nothing**: hours worked before it can still be billed.
- **Only Staff read the Visits and hours.** A contractor reads them with no money and types no amount. The Client's Invoice, its emails and Stripe carry none of it, as [the research on Invoice lines](../research/stripe-invoice-line-item-phi-risk.md) has it.
- The Activity entry for the Invoice names each Visit it covers, and the Practice's export has a file of them. An Erasure keeps them with the Invoice.

## When Rates change

- **A signed Contract never changes with Rates.** It holds its own hours and rates.
- **A Contract not yet signed follows the rate card**, as it already did for one price, unless someone set its rate or price by hand. A changed hourly rate changes the price of the Contracts sold by the hour. Changed included hours change on the Contracts for a birth, unless an Owner or an Admin set that Client's hours by hand. Setting them back to what Rates include makes the Contract follow Rates again.
- **It never changes what kind of agreement it is.** A new overnight rate does not split a Contract agreed at one rate (an Owner or an Admin can add one to a Draft), and a rate taken off the card stays on the Contracts that already hold it.
- **A Sent Contract takes a new version**, and a signature on the old one is refused ([#4240](https://github.com/markgoho/doula-cloud/issues/4240)). The hours and rates count toward the version, as the text and the price do.

## Two people on one Draft

A Draft carries a revision that changes with every write to it. A save that sets the hours or the way the care is sold names the revision it started from. If someone else has saved, or Rates have changed it, the save is refused, and the form shows the newer Draft with what the person had typed still in it.

## The record

- **The Signed PDF prints the hours and rates above the Contract's text**, because that text commonly ends by agreeing to "the terms described above". It prints the price with them where the text does not state it. The portal page shows the same lines in the same place before the Client signs. A Contract with no hours renders the same file as before, and one already signed is never rendered again.
- **Every change is in the Activity log**, with who made it and when: each part of the rate card under "Rate changed", and a Contract's hours under "Contract hours changed". A change that came from Rates is recorded as DoulaCloud's.
- **The Practice's export** holds the rate card's hours and the Contract's.

## The Contract's words

**Amended 2026-12-25 ([#4625](https://github.com/markgoho/doula-cloud/issues/4625)).** The sections a Practice's Contract Template starts from fit what the Practice sells.

- **The first question is what care the Practice offers**: Births, Postpartum care, or Both. Its Rates pick the answer where one is set, and the Practice can change it.
- **Postpartum care gets its own sections**: the shortest shift, notice to change one, hours not used, a baby who comes early or late, and sickness at home. A Practice that sells only postpartum care is offered none about prenatal visits, a birth or weeks pregnant.
- **A Practice that sells both still has one Contract Template.** Its sections cover both, and a rule that belongs to one kind says so in its words: "For a birth, the rest is due by 36 weeks". What is included is filled in on each Contract, so each Client reads their own. Two templates would ask the Practice to keep every shared section right twice, and to pick one on each Contract.
- **The section on hours not used says the two sides will agree**, and nothing more, because that is all the product does.

## Not built

- Hours that expire, and refunds for hours not used.
- A bill for hours over.
