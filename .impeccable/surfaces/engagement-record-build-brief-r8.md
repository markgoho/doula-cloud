# Round 4 build brief: the Engagement record's second climb (#2755)

Round 3 scored 35/40 and 19/20 at `a20defbf`; the target is 38 and 18. Every item is a failed check in `.impeccable/critique/engagement-record-2-round-3/grader-*.md`. Read `engagement-record-build-brief-r5.md` for the rules. Hold everything round 3 passed.

## Invoices (`organisms/InvoiceSection.svelte`)

1. **3b, 4f, 4g: the billing question.** "due Jan 11, 2027 · Change" opens its fields with no Cancel and focus stays on the opener. Make it behave as every other in-place form on the record does: the opener is named for what it changes (`ariaLabel` "Change when this Invoice is due and how much it bills" or the shorter true form of that), opening moves focus to the form's first field (or its heading, whichever the record's focus rule in the rubric's 7f/T3 says for a form with a field), **Cancel** closes it, discards what was typed and returns focus to the opener, Escape does the same.
2. **C4: opening it must not reflow the three figures.** Owed / Billed / the third figure stay one strip; the form opens below the strip at the pane's measure. "Create Invoice" never wraps inside its cell at 1280 or 375.
3. **10d: the third figure's label is "Left to bill"** (Dee's words), not "Not billed yet"; its line reads "$350.00 of the $950.00 fee" (no "left to bill" said twice). The Void hint follows: "…and the amount goes back to Left to bill." Update the rubric's 6c table, DESIGN.md and specs that quote the old label.
4. **C5: one primary in the pane.** When an Invoice is owed or overdue, "Record payment" on that Invoice is the primary and "Create Invoice" is secondary; when nothing is owed and money is left to bill, "Create Invoice" is the primary.

## Strip and dialog (`EngagementScreen.svelte`, `RecordFacts`, `RecordDetail`)

5. **1a: at 375×740 the section list moves 52px when the record's own read lands** (reads §14 `movedByLanding`; limit 4px; it was 0 in round 2). Round 3 put "Message the Client" and the phone link on one row; the loading placeholder still reserves the old height. Make the placeholder reserve exactly what the loaded header takes at 320, 375, 768 and 1280, and prove it with reads §14 (0–4px at every width it measures).
6. **5a: End care's confirm.** The dialog's confirm Button reads **"End care"** and is the destructive variant, with Cancel beside it (as "Take off" is); the heading asks "End care for {name}?" if it does not already. Keep the reverse act on a completed record as "Reopen (correction)" (ADR-0015): fix the rubric's 5a wording to name it, not the screen.
7. **2a: "portal invite" is still said three times** in `EngagementScreen.svelte` (Messages pane and Contract block: "accepted the portal invite"; a Button "Send portal invite"). Say "Client sign-in" in the same family as Details: e.g. "{name} has not set up Client sign-in yet.", Button "Invite {name} to sign in". Grep the whole Staff app for visible "portal invite" and fix each in the same words; e2e selectors too.
8. **10d: "Care" three ways.** The Details pane has a toggle or heading that says "Care" (find it; Lena and a grader name it). Rename that one to what it holds (e.g. "This birth's care" → use the plain noun for its content, such as "Dates of care"), leaving the strip's "Care" and "Care Plan".

## Contract, Details

9. **C4: Contract has two right edges** (step rules end at about 761px, Buttons run to 869px at 1280). One measure for the pane: rules and the Button row end on the same edge.
10. **C3: the Details email link's underline thickness** is `auto` where every other link is the token; use the token.

## Evidence (`app/scripts/climb-evidence/`)

11. **T4.** In `acts.ts`, add a section that, as Priya at 375×740 on Camille, reads the Messages line's accessible name and mark, sends a reply for real to the BFF (this one act saves; say so in the section's header and run it LAST so no other reading sees its effect), then reads the line's name and mark again without a reload, and the pane's first line ("You answered …"). Record both readings.
12. Update §1's billing-question rows for the new Cancel and focus, and any selector the label changes break. `reads.ts` §14 unchanged unless it needs more widths for item 5.

## Not built this round

- "Send a reminder" on an overdue Invoice and the Invoice PDF (4e, one grader; Dee reached for it): a BFF feature. A ticket is filed at the climb's close and the surface brief's baseline gains a row for it marked "not built, ticketed".
- Picking Messages at 1280 leaving the newest Message under the docked row (one grader): it conflicts with 8a until the thread scrolls in its own box; ticketed.
