# Postpartum care is sold with a birth, at one price, or by the hour

Status: accepted, 2026-12-23. Decided on [#3937](https://github.com/markgoho/doula-cloud/issues/3937). Rates and the Contract built on [#4282](https://github.com/markgoho/doula-cloud/issues/4282); the rest is [#4283](https://github.com/markgoho/doula-cloud/issues/4283), [#4284](https://github.com/markgoho/doula-cloud/issues/4284) and [#4285](https://github.com/markgoho/doula-cloud/issues/4285).

Until now a Practice had two rates, one for a birth and one for postpartum care, and a Contract had one price. A Practice that sells 40 hours at $45 an hour, or that includes 12 hours after a birth, had to keep the hours somewhere else.

**A Practice can include postpartum hours with a birth, sell postpartum care at one price, sell it by the hour, or do any mix of these. The Contract holds the hours and the rate that were agreed, and by the hour they make its price.**

## What the founder decided

On 2026-12-23, on #3937:

- All three ways, in any mix, with an optional higher rate for overnight.
- Hours times rate make the Contract's price. The Contract asks how the care is sold only where the Practice sells it both at one price and by the hour.
- Hours used come from the lengths of Visits, and Staff and the Client both see the hours left (#4283).
- Hours are added by Staff, and the Client signs for them in the portal before the price rises (#4284).
- Unused hours do nothing by themselves. Nothing refunds, expires or carries them over; the Practice and the Client settle it between them.
- Hours included with a birth have no rate, so none can be added to them.
- Hours are written the way people say them: "Daytime rate, per hour", "24 hours", never "day hours" or "night hours". A Practice with one hourly rate reads neither "daytime" nor "overnight".

Everything below is the build's position.

## What is stored

- **Hours are whole minutes, and money is whole cents.** Neither is ever a fraction. Hours are entered to the quarter of an hour.
- **On the rate card**, `practice_postpartum_hours` holds the included minutes, the hourly rate and the overnight hourly rate, each optional. An overnight rate needs an hourly one beside it. The one price stays where it was, in `practice_rates`.
- **On the Contract**, four columns hold the minutes, the overnight minutes, the hourly rate and the overnight rate. Minutes with no rate are hours included with a birth. No overnight rate means the Contract does not tell daytime from overnight.
- **What counts as overnight is not decided here.** It is #4283's, which has to sort a Visit's minutes. The Contract keeps the two amounts apart so that it can.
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
| Read a Contract's hours | Yes | Yes | Yes, on their own Engagements | Yes, once sent |
| Read a Contract's rate and price | Yes | Yes | No | Yes, once sent |

A contractor's row is [ADR-0008](0008-employment-type-gates-the-practice-attachment-gates-the-engagement.md)'s: the BFF leaves the rates and the price out of what it sends. ADR-0008 also lets everyone at a Practice read its rate card, and that is unchanged. So a contractor can read what the Practice charges for an hour in general, and is never told what one Client agreed to. Whether a contractor should read the rate card at all is a question about ADR-0008, not about hours.

**This narrows one line of ADR-0008**, which moved every write of money to the rate card. An employed Doula or a contractor who drafts a Contract sets its hours, and by the hour the hours move the price. They are saying how much care was agreed, which is the part of the Contract they already write; the rate stays the Practice's.

## When Rates change

- **A signed Contract never changes.** It holds its own hours and rates.
- **A Contract not yet signed follows the rate card**, as it already did for one price, unless someone set its rate or price by hand. A changed hourly rate changes the price of the Contracts sold by the hour. Changed included hours change on the Contracts for a birth.
- **It never changes what kind of agreement it is.** A new overnight rate does not split a Contract agreed at one rate, and a rate taken off the card stays on the Contracts that already hold it.
- **A Sent Contract takes a new version**, and a signature on the old one is refused ([#4240](https://github.com/markgoho/doula-cloud/issues/4240)). The hours and rates count toward the version, as the text and the price do.

## Two people on one Draft

A Draft carries a revision that changes with every write to it. A save that sets the hours or the way the care is sold names the revision it started from. If someone else has saved, or Rates have changed it, the save is refused, and the form shows the newer Draft with what the person had typed still in it.

## The record

- **The Signed PDF prints the hours and rates above the Contract's text**, because that text commonly ends by agreeing to "the terms described above". It prints the price with them where the text does not state it. The portal page shows the same lines in the same place before the Client signs. A Contract with no hours renders the same file as before, and one already signed is never rendered again.
- **Every change is in the Activity log**, with who made it and when: each part of the rate card under "Rate changed", and a Contract's hours under "Contract hours changed". A change that came from Rates is recorded as DoulaCloud's.
- **The Practice's export** holds the rate card's hours and the Contract's.

## Not built

- Changing the included hours on one Client's Contract. The hours come from Rates.
- Hours that expire, and refunds for hours not used.
