---
target_identity: "file:app/src/routes/practices/[practiceId]/engagements/[engagementId]/EngagementScreen.svelte"
target_path: app/src/routes/practices/[practiceId]/engagements/[engagementId]/EngagementScreen.svelte
timestamp: 2026-12-12T11-12-36Z
slug: ents-engagementid-engagementscreen-svelte-r1
---
Method: round 1 of the second climb, at `e0dd0be3`. Evidence pack gathered first on a fresh seed (`engagement-record-2-round-1/evidence/`), then three blind Opus walks (Priya 375×740 and Dee 1280×800 saving, Lena 375×740 saving nothing), then three blind Opus graders on a second fresh seed, the tree frozen from the first walk to the third report. Every grader in this climb is Opus 5.5; no Gemini grader ran.

## Usability 33/40 at the median (graders 33, 31, 33) · Craft 17/20 (16, 15, 18)

Medians: H1 4 (2, 4, 4), H2 4, H3 4, H4 1 (2, 1, 1), H5 3, H6 3 (4, 3, 2), H7 4, H8 4 (4, 3, 4), H9 3 (3, 3, 4), H10 3 (3, 2, 3). Craft: C1 4, C2 3 (2, 3, 4), C3 3, C4 3 (3, 1, 3), C5 4.

Baseline was 20/40 and 16/20.

Jobs: T1, T2, T3, T4, T5, T6 and T10 pass for all three. T9 passes for two (A: no measurement of focus under the docked reply row). T8 passes for one (A). T7 fails for all three.

## Failed checks, with how many graders failed each

- 5c, T7 (3): acts are drawn for Lena (Write notes and Change on Marisol's Visits, Record a time out of reach, Add Morgan's details, Start the Birth Plan, Message the Client) and neither the pack nor her walk reads the BFF's answer to any of them.
- 4a (3): at 1440×900 and 1280×800 the Invoices table is 704px against a `max-content` of 624–633px, and does not reach the pane's edge. A also read On call's h3s at 845px against a 650px measure.
- 10d (3): the walkers asked what "Care phase", "Mark care complete", "Not billed yet", "time out of reach" and "the gap", "Put on this work as the Doula", Void against Write off, and Refund against Reverse mean.
- 4f, T8 (2): a Visit's Change, Write notes and Reassign, a gap's Change and Clear, and Change days carry the bare verb as their accessible name, the row only in `aria-describedby`; Reese's Doula fees card has an unnamed `summary`.
- 4h (2): the Care Plan's pencil Buttons are 39×39 at 375 and 320.
- 4e (2 name the same missing convention): counts on the section lines.
- 9b (2): Offer this work refused with a 400 puts focus on the summary, and no field carries the message.
- 6c (2): Reese's Doula fees pane opens on "Nothing paid yet." above the card, and the unpaid card's strip has no day; Grace's Contract pane starts with the Fee, not the steps (1).
- 1a (1): with `#messages` open and its read held in a cold context, the landing moves the list 312px (`reads.md` §4; §14, the warm reading, shows 0).
- 1d (1): A found no drawn strings beside the BFF's JSON in `reads.md` §6; C read it live and it matched.
- 4g, T9 (1): no measurement of focus under the docked reply row; C measured it live and it passed.
- 6b (1): on the Erased Client, "Mark care complete" is in Details while the strip offers "Mark care as active".
- 8e, 10b (1): Grace's and Imogen's On call panes before their days are about seven lines and open on a Button; Imogen's says there is no due date and offers no "Give the due date".
- Craft C2 (2): Button, label and link styles differ between this record and the Invoices list (weight 400 against 500; body 17.9 against 17.773px).
- Craft C3 (3): link-styled Buttons draw `text-underline-offset: auto`; anchors draw 0.2em.
- Craft C4 (3, on different cells): the Birth Plan's facts strip starts 19px left of every other pane's first row; the Invoices table's right edge is past the measure; hairlines sit above three of Activity's four filter chips; at 375 the Care phase value sits 11px below its label and the header takes about 510 of 740px.

## Seen in the walks and not read by a check

- "Nobody on call tonight" is said for a gap from 5:17am to 10:00am.
- Add a Visit asks only a date and time; every Visit saves as "Prenatal" (#2992, #2420).
- A past Visit's act is "Change", an upcoming one's "Write notes", which opens the whole form on its heading.
- A Visit note or Message written with no signal is not kept (ADR-0059).
- Lena's fee payment and Offer are absent from Activity's "Contract and money".
- The Clients list reads "$750.00 paid" for a Client who has paid $1,500.00 on two Invoices.
- The pack's "Take off" Cancel reading is the script's fault: it pressed the dialog's other Cancel. Live, focus returns to "Take off".
- The seed has no Client with something left to bill, so no state proves the Create Invoice form.
