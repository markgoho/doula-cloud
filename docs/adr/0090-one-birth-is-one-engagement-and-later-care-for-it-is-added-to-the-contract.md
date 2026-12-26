# One birth is one Engagement, and later care for it is added to the Contract

Status: accepted, 2026-12-25. Decided by the founder. It changes the line in [ADR-0084](0084-postpartum-care-is-sold-with-a-birth-at-one-price-or-by-the-hour.md) that no hours can be added to hours included with a birth, the "warns, never refuses" of [ADR-0017](0017-twelve-columns-a-practice-defined-layer-and-an-engagement-that-is-asked-for.md) for care of the same birth, and what [ADR-0015](0015-three-facts-on-an-engagement-the-person-lives-in-the-login.md) says a reopening is for.

A family signs for birth care with two postpartum visits in it. The birth goes well, those visits are done, and then the family buys the Practice's postpartum package too. Until now that package was a second Engagement, so it used a second Credit. It is the same person, the same birth and one stretch of care.

**One person and one birth are one Engagement and one Credit, from the day care is added until a year after the birth. Care bought later for that birth is added to the Contract that is there, and the Client signs for it.**

## What the founder decided

> our philosophy ought to be 1 engagement is one person, one birth, one discrete care period starting either from N number of weeks before giving birth or sometime after birth and lasting for up to N number of weeks after giving birth, set by each practice

- A postpartum package bought soon after the birth care ends "shouldn't be an additional credit".
- Limits on the period may be needed, "but maybe not as strict as we'd imagine": 35 weeks or more before a birth, and at least 6 months after it. For all of that time a Practice has the whole product: Messages, Invoices, and the rest.

Everything below is the build's position.

## What is one birth

| | Credits |
| --- | --- |
| Birth care, with or without postpartum visits in it | One |
| Postpartum care alone, for a birth the Practice had no care for | One |
| Birth care, and postpartum care bought for that birth, before it or up to a year after | One |
| The Client's next baby | One more |

- **Care can start as early as the Practice likes.** Nothing measures the time before a birth.
- **Care can be added until 365 days after the pregnancy ended.** Six months was the least the founder asked for. A year is a round number past every postpartum package we know of, and short of most next births.
- **Nothing locks when the year is over.** Messages, Visits and Invoices stay open on an Engagement of any age. Only adding to the Contract stops.
- **One Credit still cannot cover two births.** The database refuses a due date moved more than 8 weeks from the first one, unless an Owner or an Admin says it was typed wrong ([#4318](https://github.com/markgoho/doula-cloud/issues/4318)), and the birth freezes the record (ADR-0015).

## Asking for care for a birth that has it

Adding care for a Client, and approving a Request to, is refused where the Client has an Engagement for the same birth. The refusal names that Engagement and leads to it, and no Credit is spent.

- **With a due date, two births are one where they are within 180 days of each other.** No two pregnancies end that close. A birth is dated by the day the pregnancy ended, or by its due date before that.
- **With no due date**, which only postpartum care may leave out, it is the birth still to come, or the last one if it was within the year.
- **An Engagement marked as one that should never have existed is not counted.**
- **The person asking can say it is a different birth.** Then it is its own Engagement and its own Credit. The two dates can be wrong, or missing, and only a person knows. The answer is stored on the Request.

ADR-0017 warned and never refused, because a second live Engagement is sometimes right. It still is: one press goes on. What changed is which of the two is easy, because the wrong one costs the Practice money.

## Adding care to a signed Contract

An Owner or an Admin adds it, on any signed Contract. It is the act ADR-0084 built for hours, and keeps its rules: one addition waits at a time, the Client signs for it in the portal, it has its own signed PDF, and the price rises when it is signed.

- **At one price**, with a line that says what it is: "5 more visits". The price starts at the Practice's postpartum rate, and can be changed for this Client.
- **By the hour**, at rates that start at the Practice's own. On a Contract sold by the hour, the rates are still that Contract's.
- **Hours added to hours included with the birth are one count.** Where the two do not both tell overnight from daytime, neither does the count.
- **Hours added to a Contract that held none are used only by Visits from the day they were added.** The earlier ones came with the Contract's price.
- **An Invoice is filled in from hours worked only on a Contract sold by the hour**, as before. Any other addition raises what is left to bill, and is billed by its amount.
- **The Contract stays the one that was signed.** Its text, its Signed PDF and its version do not change.

## Care that had ended

Reopening is how a Practice goes on with care that ended before the family bought more. ADR-0015 called it undo and not resumption, so that no second baby is served on a spent Credit. That reason stands and is still held by the freeze on the birth. More care for the *same* birth was never the abuse. It stays an act of an Owner or an Admin, it has no time limit, and it uses no Credit.

## How long care runs, set by each Practice

A Practice says how many weeks after a birth its care usually runs: 6 for birth care and 12 for postpartum care until it says otherwise, and any number from 1 to 52.

- **It shows when care is expected to end.** The Client's record says "Care until", with the day once the birth has happened.
- **An Owner or an Admin can change it for one Client**, because packages differ.
- **Postpartum care added to birth care brings the longer of the two lengths**, once the Client has signed for it.
- **Nothing ends or locks when that day passes.** A person ends care. A date that closed Messages would cut off a family over a setting.
- **Weeks, and not days or visits.** A Contract already holds how many visits or hours were sold. Weeks are how a birth is counted on every other screen.

## What the Terms say

The Terms say the same from 2026-12-26: care added for the same Client and the same birth, up to one year after it, is the same engagement and uses no other Credit.

## Rejected

- **A second Engagement that costs nothing.** The Practice would have two records, two Contracts and two Message threads for one family, and the Credit rule would need an exception that someone could use for another baby.
- **Two Contracts on one Engagement.** Every reader of the price, the Invoice cap and the Signed PDF expects one that is in force.
- **Void the Contract and sign a new one.** It was the only way before, and it takes back an agreement both sides had kept.
