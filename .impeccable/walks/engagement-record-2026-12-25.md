# Engagement record walk, 2026-12-25 (#3100)

`bun run --cwd app walk:engagement http://localhost:5173 <dir>` against the seeded local stack, on this change over trunk `25266d3`. The shots stay out of the repo (566 PNGs).

Result: 2158 measured, 566 images, **0 overflowing** (every reader, state, pane, theme and width of 320, 375, 768 and 1280). 14 notes, all the same: the contractor does not see 14 of the 16 seeded Engagements, which is the rule.

The walk turned up four things, fixed here and shot again: the contractor's Invoices line named this year, a folded Care panel read "Visit Last Sat Dec 5", and a failed Payer, Superbills or Claims pane drew the service's own words with no "Try again". The walk's stand-in for a refused read also had the wrong shape, so it drew JSON; it now answers as the service does.

## Looked at, as contact sheets

| What | Shots |
| --- | --- |
| The list and every pane of a full record: Owner, employee Doula | Millie Boyd, light 375 and 1280 |
| Contractor: Contract ("Your fee"), Invoices as cards, list | Morgan Grier, light 375, Invoices also 1280 |
| Fee paid, Invoice void | Morgan Grier, light 375 |
| Loss; live birth | Mira Castellanos, Imani Brooks, dark 375 and 1280 |
| No Doula, six Offers, long note | Tamsin Reyes, dark 1280 |
| Empty record; voided Contract | Ingrid Larsen, Willa Sandoval, light 375 |
| Loading and refused, each pane | dark 375 |

## Measured (#3043)

How far the top of the list moves between the loading record and the loaded one, at 375 and 1280, on eight records: 0 to 4px. One is larger, 6px at 375: "Born Oct 16, 10 weeks postpartum" takes two lines there, and the loading record cannot know that. Before this change a Client with no phone number moved it 80px at 1280, and a birth or loss 17 to 21px.

At 375 by 740 the Birth Plan's line ends 487px down, on the first screen. Nothing scrolls sideways at 320 by 740, or at 640 by 400 (1280 at 200% zoom).

## Keyboard and the accessibility tree

- Birth outcome: "Correct what was recorded" moves focus into the form, Cancel returns it to that button, saving moves it to the statement.
- Header "Message" moves focus to the reply field. "Last Visit" lands on that Visit, with its note on the first screen at 375 by 740.
- "Send a reminder", at 375 and 320 with the service's answer stubbed: focus was lost to the page, and now lands on the status.
- The tree reads the Client's name, then the weeks and due date, then the links in order. The Activity log is a list with times; an overdue Invoice is an article named with its number and amount, and is not an alert.

## Not met

No screen reader program was run: the tree above is what one is given, not what it says.
