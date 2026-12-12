---
target_identity: "file:app/src/routes/practices/[practiceId]/engagements/[engagementId]/EngagementScreen.svelte"
target_path: app/src/routes/practices/[practiceId]/engagements/[engagementId]/EngagementScreen.svelte
timestamp: 2026-12-12T19-25-00Z
slug: ents-engagementid-engagementscreen-svelte-r4
---
Method: round 4 of the second climb. Pack, three blind Opus walks and three blind Opus graders all at `fa9bb36e` (walks and graders each on a fresh seed). Two walk goals were added so that T4's save clause and 3b's billing question have a walker's evidence: Priya reads the Messages line before and after her reply; Dee opens the billing question's Change and backs out.

## Usability 39/40 at the median (graders 37, 38, 37) · Craft 20/20 (20, 20, 18)

Medians: H1 4, H2 4 (4, 3, 4), H3 4 (3, 4, 4), H4 4 (4, 4, 2), H5 4, H6 4, H7 4, H8 4 (3, 4, 4), H9 4, H10 3. Craft: C1 4, C2 4 (4, 4, 3), C3 4 (4, 4, 3), C4 4, C5 4.

Rounds: baseline 20 and 16; round 1 33 and 17; round 2 34 and 18; round 3 35 and 19; round 4 39 and 20. The target (38 and 18) is met.

Jobs: T1 to T10 pass for all three graders.

## Failed checks, with how many graders failed each

- 10d (3): walkers still asked about words. Priya: "Care" and "End care", "Left to bill", "Not yet scheduled". Dee: Void against Write off, Refund against Reverse, "General area", when to press Start care and End care. Lena: Care Plan beside Birth Plan, "Void", "written off", "Owner or Admin", "Last Visit" under "Coming up".
- 2a (1, B): "Left to bill" is not a GLOSSARY.md term.
- 3b (1, A): "Create Invoice" sends on one press with no form and no Cancel.
- 4a (1, C): the Invoices `stack-l.frame` block is 704px at 1440×900 against a 650 measure.
- 4h (1, C): icon-Button labels clip at 375 and 320 (Care Plan pencils, Invoices "Details", Messages) without the `.visually-hidden` class.
- 8e (1, A): Ingrid's empty Contract pane at 375×740 is a heading, a two-line sentence and two stacked Buttons.
- Craft (C only): C2, the time and date cell is 17.9px on the record and 17.773px on the Invoices list; C3, contrast not evidenced in the time the grader had (A computed it: 8.99 / 7.27 light, 9.40 / 6.95 dark).

## Noted by graders, outside the score

- Writing a Visit note or a Message with no signal fails (acts §11); ADR-0059 commits to it by launch.
- Lena reads another Doula's reason for a time she cannot be reached; Priya sees money and other Clients' activity on Overview (ADR-0008 questions).
- At 375 the h1 scrolls away after a pick; the back link carries the name.
- "On call, Nobody tonight" has a capital mid-name; the Messages line's name says "since today" with no time; Doula fees' "Paid" icon reads like a checkbox.

## Closed since round 3

3b's billing question (Cancel, focus, name), 4f, 4g, T4's evidence, 1a (0px at four widths), 2a's "portal invite", 5a's End care confirm, the Contract's two edges, the Invoices reflow and its two primaries.
