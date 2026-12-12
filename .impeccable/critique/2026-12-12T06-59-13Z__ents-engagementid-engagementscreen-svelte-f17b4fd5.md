---
target_identity: "file:app/src/routes/practices/[practiceId]/engagements/[engagementId]/EngagementScreen.svelte"
target_fingerprint: "sha256:b294272cb1e5295068291fa04effc3bdd0570c55ab6d1602fac74ded6b75cf5a"
target_path: app/src/routes/practices/[practiceId]/engagements/[engagementId]/EngagementScreen.svelte
timestamp: 2026-12-12T06-59-13Z
slug: ents-engagementid-engagementscreen-svelte-f17b4fd5
---
Method: the baseline of the second climb, at `364f012b` (trunk with #3232). The record was rebuilt after the first climb closed (a section list beside one open pane, #3022, then each pane, #3026), so no earlier score carries. The rubric was amended first from two Opus readings (`engagement-record-2-baseline/rubric-reading-1.md`, `-2.md`, `rubric-amendment-notes.md`): every pane is read by a check, and a check with no evidence fails. The evidence pack (`engagement-record-2-baseline/evidence/`) was gathered before any walker, by two scripted passes that save nothing (`app/scripts/climb-evidence/reads.ts`, `acts.ts`), the scripted walk's 3,160 shots, and the loading state measured in a warm tab. Then Priya (375×740 frame), Dee (1280×800 frame) and Lena (375×740 frame) walked, Priya and Dee saving (`walk-*.md`), the stack was started again, and three blind Opus graders scored (`grader-A.md`, `-B.md`, `-C.md`); median per item.

## Usability 20/40 at the median (graders 18, 20, 19) · Craft 16/20 (16, 16, 16)

Medians: H1 2, H2 3, H3 2, H4 1, H5 2, H6 2, H7 2, H8 2, H9 1, H10 3. Craft: C1 4, C2 3, C3 3, C4 2, C5 4.

Jobs: T1, T2, T5 and T6 pass for all three. T4 passes for two (A: the docked reply row covers the newest Message's last 43px). T9 passes for one (B); A and C fail it on forms that do not take focus. T3, T7, T8 and T10 fail for all three.

## Failed checks, with how many graders failed each

- 1a (3): the list and the pane heading move 50px when the pane reads land, 52px when the record's read lands; the name is not drawn while the record's read is held.
- 1d (2; A had no evidence): Morgan Calloway's Visits pane says "No Visit scheduled." while the BFF's `next` is Dec 22.
- 1b (1): at 375 the strip draws no "on call since"; Jamie Bishop's strip has no Doula cell.
- 2e (3): the Contract's Draft step has no day and no who.
- 3a (3): Back from a record opened off the Clients list returns to the list with its search empty.
- 3b (3): "Change days" has no Cancel; "Record a time out of reach" and Record payment's "Continue" leave focus on `body` (1).
- 4a (3): On call's rows run to 958–1108px against a 650px measure; the Invoices table is 1108px against a 681px `max-content` with no `grows` column (1).
- 4e (3): the breadcrumb's decline rests on 3a, which fails.
- 4f, T8 (3): the strip's two Buttons are both named "Change".
- 4g, T9 (2): opened forms do not take focus.
- 4d (1): an expired Offer's strip is red.
- 5a (3): Withdraw, a gap's Clear, an Invoice's Void and Write off, and Void this Contract where a request is open send on one press.
- 5c, T7 (3): Morgan Grier's record never tells Lena whether her fee is paid.
- 5b (1): no evidence that the BFF lets Priya use the strip's acts drawn for her.
- 6d (3): Tamsin's marked On call line sorts below five empty lines.
- 6c (2, on different items): Reese's unpaid fee card has no day; Grace's Draft step has no day or who.
- T3 (3): Add a Visit puts focus on its heading. 7f (3): four more forms focus a heading or `body`.
- 8c (3): the Care Plan is 2097px and Visits 1866px at 1440×900, against 1800.
- 8i (3): Priya's 10 lines end at 854px at 1280×800.
- 8e (1): Ingrid's empty Messages and Contract panes are 3 and 4 line boxes.
- T10, 9a (3): a refused Doula fees read shows "No Doula on this work has an agreed fee." with no mark; a refused Client read leaves Details with no failure words and no "Try again".
- 9b (3): a refused save loses the typed date, leaves focus on the submit Button and names no field.
- 9c (3): no evidence for "Show earlier Messages" or Activity's "Load more" refused (a gap in the pack).
- 10d (3): the walkers asked what "Care phase", "Mark care complete", "Gap in on-call cover", Void against Write off, Refund against Reverse, an Offer's "Terms" and "INV-0036" mean.
- Craft C2 (3): the header wraps "Bethany / Kroll" (2); the same role's style was not measured on three screens (2).
- Craft C3 (3): Activity's current filter is drawn like the other three (2); an expired Offer's red strip (1); the page's own surfaces were not checked (1).
- Craft C4 (3): two right edges on On call, Visits and Invoices; "Change days" about 560px from its row; a Doula's list past 800px; Activity's filter wrapping at 375 (1).

## Expected and missing

- A breadcrumb or a way up to the Client record above the name (3 of 3): declined in the baseline (row 21b); all three found the decline unsound while 3a fails. "View Client" is in Details.
- Search within the record's Activity (3 of 3, as E11, E9 and "Activity text search"): not in the baseline.
- Counts on the section lines (1), a full-instant tooltip on a time (1), a last-updated stamp (1), email in the header (1), follow or subscribe (1): not in the baseline.
- Previous and next record, an overflow menu, copy link, shortcuts, files, tasks, print: declined, and each grader who met one found the decline sound.

## From the walks, beyond the failed checks

Priya: the Visit-saved Notice names her, not the Client; the Care Plan's save shows nothing; one reply turns the thread to "Answered."; the On call pane tells her she herself cannot be reached and offers her "Bethany covers tonight"; every goal on a phone starts with "← Millie Boyd"; Add a Visit asks only a date and time. Dee: the balance is not in the header; no "send a reminder" on an overdue Invoice; no decline reason on an Offer; no fee field in "Offer this work", whose Send and Cancel are cut off; the void confirm's Buttons land at 819 of 800. Lena: the paid fact is on `/offers` (7 actions), not on Morgan's record; "On call from 37 weeks." beside her terms' 38; "Write notes" on Marisol's Visit lets her move it; nothing she pressed was refused.
