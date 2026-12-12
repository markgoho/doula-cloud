# Engagement record rubric, reading 1 (before the rebuilt page's first round)

Read 2026-12-12 against the worktree's source at `b1c012ca`, `app/scripts/demo-practice.ts`, `app/scripts/walk-engagement-record.ts`, DESIGN.md, the surface brief, the cited records and #3031. I read it, nothing was run. Paths are from the worktree root. `ES` = `app/src/routes/practices/[practiceId]/engagements/[engagementId]/EngagementScreen.svelte`, `RD` = `app/src/lib/components/templates/RecordDetail.svelte`, `SL` = `sectionLines.ts`, `SO` = `sectionOrder.ts` (same folder as ES), `DP` = `app/scripts/demo-practice.ts`, `WK` = `app/scripts/walk-engagement-record.ts`.

Kinds: **S** stale or contradicted, **A** agreement (two honest graders would differ), **C** cited record line, **P** pane coverage.

## Facts about the source that the findings use

- A line draws an icon, the section's name, and a mark (a 20px `warning` or `warning-circle` icon) **only when toned**. A toned line's accessible name is "{Section}, {label or words}". An **untoned line's words are drawn nowhere and are in no accessible name** (RD:506-516; `aria-label` is set only with a flag). So "Signed Nov 1", "Next Thu", "$750.00 owed" and "Answered" never reach a reader from the list.
- Toned states (SL): On call `Nobody tonight` (amber) and `No Doula yet` with intake or active work (amber, #3106); Messages `Since …` (amber); Contract `Draft, not sent` and `Void requested` (amber) only; Invoices overdue (red); any read that failed (red, "could not be read"). A Sent Contract carries **no** mark (SL:172-174).
- Below a 50rem container the list is the page and the pane is hidden until a line is picked (RD:744-747, 842-852). At 375, 320 and 768 (the walk's 768 container is under 800px), arriving shows the list and no pane. At 1280 and 1440 the phase's first section is open on arrival (`first: sectionIds[0]`, ES:4445).
- Lines per reader: 10 sections always, plus Offers for an Owner or Admin (ES:1209), plus Doula fees only when a fee exists (ES:1085). So a Doula has 10, an Owner or Admin 11 or 12. No reader can have 13.
- The header strip carries acts beside its facts, each opening a dialog (#3039, D5): the phase moves (`Mark care complete`, `Reopen (correction)`, `Mark care as active`, ES:627-630, 2968-2972), the due date's `Change` / `Give the due date` (ES:2974-2976), and the Doulas' `Change` / `Take off` / `Put a Doula on` / `Put me on this work` (ES:1377-1380, 2978-2985). Priya passes `canWriteFact` (ES:408-410), so she sees the due date's `Change` and the Doulas' act.
- The header's moves are two: `Message the Client` and, with a number on file, the number as an outline link named "Call {name}, {number}" (ES:3175-3182).
- The walk shoots at 320, 375, 768 and 1280, **all 800px tall** (WK:21-23), and shoots a refused and a loading state for each of the 12 panes and the record, at 375 dark as the Owner on Camille, or on Morgan Grier for Doula fees (WK:225-252).

---

## 1. Stale or contradicted (S)

**1. Definitions, line 9.** The **header** is defined as what sits "above 'Jump to'", and **at a glance** as "T2's eight facts". There is no Jump to. T2 now holds three header facts plus marks (#3042).
Proposed: "In this rubric the **header** is the name, the ruled facts strip (`RecordFacts`) with the acts beside its facts, and the header's moves, everything above the section list. **At a glance** is what a reader gets with no action: the header's facts and the section list's marks. A **line** is one entry in the section list. A **pane** is the open section. A **screen** is the viewport's height at the stated size."

**2. Seed sentence, line 11: Camille's history.** "three past Visits with notes" is wrong. Camille has four past Visits with notes: the first, the second, the third, and Bethany's covered Visit 21 days ago (DP:440-461, 916-919; `camilleHistory.visits` has four, DP:1183-1188). "eight Messages" is also wrong: the seed posts ten (DP:466-480, four from Priya, five from Camille and one from Renata), and `camilleHistory.messages` backdates eight of them. Her pain-relief answer was saved a second time and now reads "No epidural unless I ask twice. Nitrous if it is offered." (DP:404). Activity is "33" here and "34 Activity entries" in `docs/testing/walk-a-screen-locally.md` step 6.
Proposed: "… four past Visits with notes (one Bethany's), one scheduled in 3 days, ten Messages over three weeks ending in two of hers unanswered, about 34 Activity entries (more than one page of 30). Her pain-relief answer reads 'No epidural unless I ask twice. Nitrous if it is offered.'" T1 should quote the same words, or say "begins 'No epidural unless I ask twice.'"

**3. Seed sentence: the Clients the walk uses.** The seed sentence names "Reese Grier" as completed. Tail Clients take their names from `app/e2e/simulation/world.ts:238-239`, so I could not confirm whether Reese Grier exists or is completed. The walk names Jamie Bishop for "completed". Check, too, whether the Jamie whose void request is open (DP:1063-1065, `tail[3]`) is Jamie Bishop: if so, Jamie is not a clean completed record. The walk's STATES (WK:35-52) use Clients the rubric never names: Avery Grier (outcome unknown), Erased Client, Reese Bishop (fee unpaid), Morgan Calloway (36 Visits, more than one page), Morgan Bishop (Invoice written off) and Ingrid Larsen ("empty"). It also leaves out that Imani's Contract has an open void request from Priya (DP:1056-1060), which gives Imani's Contract line an amber mark.
Proposed: replace the Clients clause with the walk's table, one state per Client, quoted from WK STATES, and add: "Imani Brooks: postpartum, Invoice overdue, and a void request open on her signed Contract (Contract line amber, Invoices line red)."

**4. Seed sentence: the widths.** The sizes listed are 1440×900, 1280×800, 375×740 and 320×640. The walk shoots every width at 800 tall (WK:23), so a grader working from the walk's shots measures a different first screen than T1, 8b and 8h assume.
Proposed: add "First-screen checks (T1, 8a, 8b, 8h, 8i) are measured in a live browser at the stated height. A walk shot (800 tall) is evidence for them only when what is measured ends above the stated height."

**5. T1, "with Print and the PDF on the same pane".** The pane holds one outline link, "Print or save as a PDF", which opens the Birth Plan's page. Print and "Download Birth Plan (PDF)" are on that page (ES:3608-3610; `birth-plan/+page.svelte:75-81`; DESIGN.md:320).
Proposed: "… with 'Print or save as a PDF' (to the plan's page, where Print and the PDF are) and 'Change the Birth Plan' under the plan."

**6. T2, the body.** "the Contract needs someone to act, and that money is overdue" are listed as things read on Camille's record, but Camille has neither mark: her Contract is signed with no request, and her Invoice is not overdue. "On Imani's: the overdue amount" and "On Grace's: 'Sent', and nothing owed" ask for words a line no longer draws (see the facts above). Grace's Contract is visible only because Contract is the first pane open at 1280, and "nothing owed" is nowhere at a glance. The #3106 mark (no Doula on this work) is missing.
Proposed: "On arriving at 1280×800, with no action and no scroll: the header's care phase, the Pregnancy cell (weeks, on call from, due) and the Doula(s), and **exactly** these marks. Camille: On call amber and Messages amber, and no other. Imani: Contract amber (void requested) and Invoices red, the amount being the Invoices pane's first figure, one action away. Tamsin: On call amber ('no Doula on this work'). Odalys: Contract amber (Draft, not sent). Grace: no mark, and with the Contract pane open on arrival its first line says Sent with its day. A mark present where its state is false, or absent where it is true, fails."

**7. T3, the body versus the 2026-12-08 (#3030) amendment in the change log.** The body still says "start writing on it in ≤ 3" and "the next-Visit fact at a glance follows it". The amendment says the note is on screen on opening the pane, or after one scroll, and writing is one press. There is no next-Visit fact at a glance any more: the Visits line's words are not drawn (facts above).
Proposed: "T3 Priya (375×740), the Visit: from arriving, the Visits line (1), then the last logged Visit's note is on screen or one scroll away; its 'Change' or 'Write notes' (2) puts focus in the note's field. 'Add a Visit' is beside 'Coming up' and its first field takes focus in ≤ 2. Saving changes the entry in place, and the Visits pane's 'Coming up' shows the new next Visit without a reload."

**8. T4, the body versus its own bold amendment.** The body says "≤ 2 actions from arriving" and "that the thread is unanswered, and since when, is read before the thread is opened". The amendment says one action. At 375 arriving shows the list, so the Messages line then the field is 2, while the header's "Message the Client" opens the pane and focuses the field in 1 (ES:3177; #3031 build item 5). "Since when" is in the Messages line's accessible name only. Sighted readers get it from the pane's "Unanswered since …" line (#3031 item 6).
Proposed: "T4 Priya (375×740): from arriving, one press, the header's 'Message the Client', shows Camille's newest Message and puts focus in the reply field, both on screen. Without it, the Messages line then the field is 2. Before the thread is opened the Messages line carries the amber mark, its accessible name 'Messages, Unanswered since {day}'. The pane's first line says 'Unanswered since {day, time}.' Sending adds the reply at the bottom in place, keeps focus in the field, and the line's mark clears without a reload."

**9. T5, "read what is owed and when it is due in 0 actions (T2)".** This contradicts #3042 (what is owed is one action away, the Invoices pane's first figure) and T2 itself.
Proposed: "… read what is owed and when it is due in ≤ 1 action (the Invoices line; the pane's Owed figure) …" and "the Invoices line's mark or name follows the save" in place of "the owed fact at a glance".

**10. T8, the `tel:` clause.** It reads only the Details link. #3040 added the header's call link, named "Call Camille Boyd, (585) 555-0142" (ES:3179).
Proposed: "… the header's call link and the Details card's `tel:` link each name the number and that it calls the Client ('Call {name}, {number}') …". Also add "an unflagged line's accessible name is the section's name and nothing else", which RD:510 makes true and #3042 chose.

**11. T9, "the header's moves, 1".** The change log (2026-12-08, #3040) says 2, and the strip's acts are tab stops too. For Priya on Camille the due date's Change is certain (`canChangeDue`, ES:1372). The Doulas' act depends on `detail.canAddDoulas` and the roster (ES:1233-1241), which I did not trace. The count cannot be done as worded.
Proposed: "on Camille's, as Priya at 1280, the stops from 'Skip to main content' to the 'Birth Plan' line are the top bar's, the header's two moves, the strip's acts as drawn for her, then the lines down to Birth Plan (2: On call, Birth Plan), and nothing else. A grader lists every stop by its accessible name."

**12. T10, "its at-a-glance fact says it could not be read".** There is no at-a-glance fact. The line carries the red mark, named "{Section}, could not be read" (SL:37). See also finding 37: T10 covers two panes of twelve.
Proposed wording is in finding 37.

**13. 1a.** "the header, facts and section bars as skeletons" describes the facts column. Today the strip's placeholder is shaped like the strip (RD:396-404), the list draws placeholder lines (RD:492-499), and the pane draws bars (RD:526). #3042 also says a line still being read draws nothing, so a mark that lands moves nothing.
Proposed: "Under Slow 4G the name, the strip's shape, the list's placeholder lines and the pane's bars show within 300ms. Nothing moves more than 4px as each read lands, measured as the list's top, the pane heading's top and the last line's bottom, before and after; a mark appears with no shift of its line's name."

**14. 1b, "no due line (Imogen)".** For any reader who may change the due date (Owner, Admin, employee Doula: ES:408-410, 1372-1374), Imogen's strip draws "Due: No due date" with "Give the due date" (ES:3203).
Proposed: "… Imogen: no Pregnancy cell; 'Due: No due date' with 'Give the due date' for a reader who may change it, and no Due cell for one who may not (Lena)." Also replace "Under the name, before the section list" with "in the strip under the name: Care phase, the Pregnancy cell (weeks, on call from, due) or Born with how long postpartum, and Doula(s)".

**15. 1c, "stated at a glance … in words".** This contradicts 6a and 1c', where the line is a mark with no words. The words exist only in the On call pane's first line (ES:4272-4276), which is open on arrival at 1280 for Camille (On call is first in the on-call order, SO:72) and one action away at 375.
Proposed: "1c. Who is on call tonight is the On call pane's first line in words, a name or 'Nobody' (Camille). At 1280 on Camille's record it is on screen on arrival, because On call is the phase's first section. At 375 it is one action away (the On call line)."

**16. 1c', "the header's status line".** The status line is now the strip (#3040). "In the list directly under the header" is true only below 50rem. At 1280 the list is beside the pane.
Proposed: "… the strip carries no copy of it …; at 1280 the list is beside the pane, and below 50rem it is directly under the header."

**17. 1d, "Each at-a-glance number".** No number is at a glance except weeks. The numbers are in the lines' accessible names and the panes' first lines.
Proposed: "Each number a line's accessible name or a pane's first line states (next Visit, Owed, Billed, Not billed yet, weeks) is the BFF's, verified against the network response: the next Visit from the Visits read, not the first 30 rows; Owed from the Invoices read."

**18. 1e, "(today a `TypeError` from `listOrigin.svelte.ts:77`)".** This is a November measurement. Drop the parenthesis. "Today" clauses mislead graders on a page that has been rebuilt.

**19. 2e, "the section's line says 'Draft, not sent yet', 'Sent, waiting for the Client to sign', 'Signed' or 'Voided, no longer active'".** The source's words are "Draft, not sent", "Sent {day}, not signed", "Signed {day}", "Voided" and "Void requested" (SL:166-183). Only the two amber ones ever reach a reader, as accessible names. The others are drawn nowhere (facts above).
Proposed: "e. The Contract pane says its state in its own words, as three steps (Draft, Sent, Signed), each with its day and who in text and 'Waiting for' the Client on the step not reached. A Draft line is named 'Contract, Draft, not sent' and an open request 'Contract, Void requested'."

**20. 3a, Back.** Each section is a hash, and "Back returns to the section before" (DESIGN.md:319; ES:1150). After opening three sections, one Back does not return to the list. The check is unworded for that case.
Proposed: "a. From the record as arrived (no section picked since), Back returns to the list the reader came from with its filter kept (the Clients list, On call, Contracts). After opening sections, each Back walks one section back, and the last returns to that list."

**21. 3b, "Every in-place form has a Cancel".** This contradicts two founder decisions. The Birth outcome question has no opener and no Cancel (#3036, in the change log). The Messages reply row lost its Cancel with "Write a message" (#3031, build item 5). Dialogs (Record payment, Offer this work, Mark fee paid, the header's three) close by Cancel or Escape.
Proposed: see finding 38, which rewrites 3b with the form inventory and these two exemptions.

**22. 4a, entire.** It is written for a main column beside a facts column ("the main column's rows and tables share one right edge") and lists "Today: Visits 1265, Invoices 1215, Notice 1359, Messages 1359". Visits is now a log (#3030), Offers and Doula fees are cards (#3035, #3037), Messages is a thread capped at 34rem (#3031), and Activity is a log (#3038). Every pane child except `.frame`, `.column` and `.cards` is capped at `--measure` (RD:829-831). The only `DataTable` left is Invoices.
Proposed: "a. At 1440×900 on Camille's record, in each pane: the Invoices table (the one `DataTable`, in `stack-l.frame`, ES:3878) is at most its own `max-content` plus 32px, or reaches the pane's right edge through a `grows` column with a `track` (#2991). Blocks RD:829 exempts from the cap (`.frame`, `.column`, `.cards`) take their own widths: a Visits entry about 42rem when it holds both columns (DESIGN.md:327 gives 13rem + 28rem), and Care Plan rows from a 44rem container (DESIGN.md:321). Every other block is at most `--measure`, and nothing is wider than the pane or crosses its right edge. Measured with `getBoundingClientRect` in the page (graders use no DevTools; see finding 51)." I did not trace which blocks carry `.column` or `.cards`; the orchestrator lists them before the round.

**23. 4d, `DESIGN.md:213`.** Line 213 is now the Thread Convention. The One Meaning Per Hue Rule is DESIGN.md:215. (Also counted under C.)

**24. 4e, the Category baseline it reads.** The brief's rows 1, 2, 23 and 28 still describe the old page: "Today care phase is the summary's third row, under a 10-chip 'Jump to'", "The header holds one move", "Today's widths: … Visits table 1265". Row 27 says "calling is 2 actions", while #3040 made it 0. The brief also contradicts itself: 50rem at line 27 and 60rem at line 31, and the header's two moves at line 34 against one move at line 36. Graders will name "missing conventions" from these lines that the page already declined or built.
Proposed: before the round, the orchestrator brings the brief's rows 1, 2, 23, 27 and 28 and its lines 31 and 36 into line with the source. 4e adds: "A row a grader finds stale against the page is reported, not scored."

**25. 5a, "No act that is not undone (void, end care, take a Doula off) is in the header".** This contradicts #3039 (D5) and DESIGN.md:322. "Mark care complete" and "Take off" now sit on the header strip, each opening a dialog that asks first (ES:2968-2985, 3019-3063, 3065-3104).
Proposed: "a. An act that is not undone (void, end care, take a Doula off) is never one of the header's moves. Where it sits on the strip beside its fact (#3039), pressing it opens a dialog that says what it does in words, with the destructive Button and Cancel, and nothing changes until the confirm."

**26. 6a.** It lists four marks and leaves out the #3106 one, "no Doula on this work", which the change log of 2026-12-10 added. It does not say which Contract states count as "a Contract to act on": Draft, not sent, and Void requested (SL:167, 176). Sent does not count.
Proposed: add "; no Doula on intake or active work is the On call line's amber mark (Tamsin); a Contract to act on is a Draft not sent or an open void request, never a Sent one; a read that failed is that line's red mark", and check it on Camille, Imani, Tamsin and Odalys as in finding 6.

**27. 6b, "The header holds 'Message the Client'".** The change log says two moves (#3040), and the strip holds acts (#3039).
Proposed: "b. The header's moves are 'Message the Client' (1 action from arriving, opening the Messages pane with focus in the reply field) and, with a number on file and the Client not erased, the number as an outline link; the strip's acts sit beside the fact each changes and open a dialog; 'Add a Visit' is beside the Visits pane's 'Coming up', for a reader the BFF lets add one."

**28. 6d, the phases it checks.** The order has six tables (SO:69-76), and the loss table differs most: Messages first, Birth Plan last, On call pushed after the rest (SO:75, 140). The check names four Clients and leaves out Mira.
Proposed: add "Mira (loss)" to its list, and "After an outcome or completion, On call is one line just before Activity (SO:79-81)."

**29. 8a, "Today: measured at the baseline (at 1440×900, On call starts at 1100px)".** Stale. Delete it.

**30. 8b, "Today it holds the name, one link, ten chips and one summary label".** Stale. Delete it. Also say what "the header's facts" are below 34rem: ruled rows with the label beside the value (DESIGN.md:306), and the "On call" words are not drawn there (DESIGN.md:307).

**31. 8e, "An empty section is its heading and one line … at most heading plus 2 line boxes".** This contradicts three decisions. The Birth outcome with nothing recorded is the question itself (#3036). The Contract with no Contract and no portal access is "No Contract yet.", a Notice, and "Send portal invite" beside "Create a Draft Contract" (ES:3802-3827, #2146). On call before its days is a sentence and "Put a Doula on" (ES:4329-4336).
Proposed: "e. An empty section is its heading, one line saying what it waits for, and its start control on that line or the next (at most heading plus 2 line boxes). Exempt: the Birth outcome question (#3036), and a Contract that waits on a portal invite (#2146), which may add one Notice."

**32. 8i, "for a Doula's 10 and an Owner's 11; an Owner's worst case of 12 or 13".** 13 is impossible (12 headings, SO:9-21). DESIGN.md:318 says "an Owner's 11 to 12 lines may run past a 1280 by 800 first screen, and that is accepted; a Doula's 10 fit", so it accepts 11 where the rubric requires 11 to fit. Two recorded decisions disagree (see finding 49).
Proposed, provisionally: "i. … the whole list is on the 1280×800 first screen (the list's bottom ≤ 800px) for a Doula's 10 lines; an Owner's 11 or 12 may run past it (DESIGN.md:318)."

**33. Change log, the On call entry.** It says "Record a time a Doula cannot be reached". The Button reads "Record a time out of reach" (ES:4309). The surface brief's line 80 says the same as the log. Nothing scores on the change log, but a grader cross-checking the On call pane will flag it. Bring both to the source's words, or the source to theirs.

**34. ADR-0022 versus 2c.** 2c (#3038, the founder's A1) says no relative times. ADR-0022:36-38 still says "a relative time under seven days", with no amendment naming #3038. The cross-cutting line cites ADR-0022 for `<time>`. A grader reading the ADR will fail 2c's log for showing no "2 hours ago". The rubric is right and the ADR is behind. The cross-cutting line should say "ADR-0022 dates in a `<time>` (its relative-time paragraph is replaced by #3038 for this record)" until the ADR is amended.

## 2. Agreement (A)

**35. 8h, "≤ 3 decisions … as PR-G10 counts them".** PR-G10 (journeys/employed-doula.md:169) counted the old page's three: Message the Client, Jump to and the summary card. Today Priya's first screen at 375 holds the two header moves (the change log, line 122, already counts both), the strip's acts (at least the due date's Change; see finding 11), and the list. The count is 3, 4 or more depending on whether the strip with its acts is one group, like "a group of summary rows is one". The #3039 entry says "no check changes its number", which suggests the strip's acts were meant to sit inside the strip's group. If so, the count is moves 2 + strip 1 + list 1 = 4, over the budget.
Proposed: "h. At 375×740, as Priya on Camille, the first screen holds ≤ 3 decisions: the header's moves count one each; the strip with its acts is one (a group of summary rows); the section list is one. A grader lists each, with what was counted as one group." If that lands at 4, the orchestrator first reads #3026, #3039 and #3040 (not read here) for a recorded count. Only if they are silent is the budget the founder's question.

**36. 8c, "none is behind a disclosure its job opens every time".** T1 opens a Birth Plan part every time. Under 8c's wording, the fold the founder chose (#3029, B2) fails 8c.
Proposed: add "(the Birth Plan's parts, #3029, and the Offers' Terms, #3035, are exempt: their jobs open one part, not all)".

**37. T10, which panes and which width.** It names two refused reads (Invoices, Visits) and no width, Client or reader. The walk already shoots every pane refused at 375 dark as the Owner (WK:225-252).
Proposed: "T10 (the BFF refusing), checked on the walk's refused shots and live at 1280: with each pane's read refused in turn (On call, Visits, Messages, Contract, Invoices, Offers, Doula fees, Birth Plan, Care Plan, Activity, Details; on Camille as Renata, on Morgan Grier for Doula fees), that pane says in place, in Voice-rule words, that it could not be read, with 'Try again'; its line carries the red mark named '{Section}, could not be read'; every other line and pane stands, and no pane shows 'Nothing owed', 'None yet' or a zero for what it could not read. With the Engagement's own read refused, the page says what happened and offers the way back." Note: Details today draws its card with the contact missing and no words or Try again on a refused Client read (ES:2614-2620, 2852-2885), so this check would fail on Details. That is intended: it is the pane's refused state.

**38. 3b plus T9, "a section's form, opened, takes focus and its Cancel returns it".** Neither names the forms, so each grader tries different ones. The form inventory from the source:
- Header dialogs: due date (ES:2988), Mark care complete (ES:3019), Doulas and Take off (ES:3065).
- On call: record or change a gap (ES:4153-4263), Change days (ES:4030-4060), the cover Buttons (one press, no form).
- Birth outcome: the question (exempt from Cancel, #3036), and a correction (it swaps in place, focused).
- Contract: Change the Draft Contract (ES:3665-3680), Void this Contract (disclose, confirm, Cancel; 8f).
- Visits: Add a Visit (ES:3232-3300), Change the Visit (ES:3356-3395), Reassign (ES:3314-3345).
- Care Plan: one answer's pencil or Add (DESIGN.md:321). Birth Plan: Change the Birth Plan (ES:3565-3578).
- Invoices: Create Invoice, Record payment, Refund, Reverse, Void, Write off (dialogs, `InvoiceSection`).
- Offers: Offer this work (dialog), Withdraw. Doula fees: Mark fee paid, Remove payment (dialogs).
- Messages: the reply row (no Cancel, #3031). Details: Send portal invite (one press).

Proposed 3b: "b. Each form in the inventory above, opened on its seeded Client, takes focus on its heading or first field, and its Cancel (or Escape in a dialog) changes nothing and returns focus to the control that opened it. Exempt from Cancel: the Birth outcome question (#3036) and the Messages reply row (#3031). Focus is read from the accessibility snapshot's focused node." T9's last clause then reads "as 3b."

**39. 9b, "A refused save in a section keeps what was typed and says on its field what to do".** There is no form, no Client and no way to make the BFF refuse.
Proposed: "b. With the save's request refused (a 400 with a field error, or a 403, routed as the walk refuses reads), on Add a Visit (Camille), Record payment (Camille, Renata), Offer this work (Tamsin, Renata), Mark fee paid (Reese Bishop, Renata), the gap form (Camille, Renata) and the reply row (Camille, Priya): what was typed is kept, the ErrorSummary (or the Notice for a 403) takes focus and names the field, and the field carries the message."

**40. 6c, "Each section that is not empty says its state in its first line".** It lists three panes. Graders will pick different first lines for the other nine.
Proposed: see finding 44, which makes 6c a per-pane table.

**41. 8g, "No fact is repeated between the header and the section lines".** On Tamsin the strip says "Doula: No Doula yet" (`doulaSummaryItem`, `lib/engagementDetail.ts:218-220`) and the On call line carries the amber mark named "no Doula on this work" (SL:66-68), which the founder chose (#3106). One grader will count that as a repeat and another will not.
Proposed: add "(the #3106 mark on Tamsin's On call line is the act's place, not a repeat of the strip's 'No Doula yet')."

**42. 4b, "only where the container is narrower than 50rem".** It does not say which listed widths are two-column. At 768 the record container is under 800px, so it is the list alone; at 200% zoom at 1280 it is too.
Proposed: add "Two columns at 1440 and 1280; the list alone at 768, 375, 320 and 200% zoom at 1280, measured by the container (DevTools: the `.split` box's inline size against 50rem)."

**43. Cross-cutting, "Every state renders whole".** "Whole" has no test. It names Talia and the completed Engagement, but not the walk's states (Avery, Erased Client, Morgan Calloway, Morgan Bishop, Reese Bishop).
Proposed: "Every one of the walk's 16 states (WK:35-52) renders at 1280×800 and 375×740 with no horizontal overflow (the walk's `overflow.json`), no console error, and each pane's first line present (6c)."

## 3. Cited record lines (C)

| Job | Cited line | Says what the job claims? |
|---|---|---|
| T1 | journeys/employed-doula.md:12 | Yes: Stage 6, the Birth Plan on a phone in a corridor, in seconds. |
| T1 | journeys/employed-doula.md:94 | Yes for the Thinking quote. Its pain points (no deep link, no collapse) describe the old page. |
| T1, 8h | journeys/employed-doula.md:169 | It is PR-G10, closed 2026-11-01, measured on the old page ("Message the Client, Jump to, the summary card"). It is the source of the budget of 3, not a count of today's page (finding 35). |
| T1 | personas/employed-doula.md:13, :35 | Yes: a phone in a corridor; reads plans more than she writes them. |
| T2 | personas/practice-owner.md:15 | Yes for on call: coverage, "within a minute". |
| T2 | personas/practice-owner.md:19 | Partly. It is "see the whole Practice at once", about the Practice and not one record. It supports the Contract and Invoice states only by extension. |
| T2 | personas/employed-doula.md:17 | Yes: "where she has to be, what this Client wants, and what she was told last time". |
| T2 | journeys/solo-birth-doula.md:121 | Partly. "Prenatals at 32 and 36 weeks" shows Maya counts in weeks. The rest of the line is a pain point about Visits that cannot be walked. |
| T3 | journeys/employed-doula.md:111 | Yes for the Thinking. The pain point ("cannot record when it was … or what was said") is long fixed. |
| T3 | personas/employed-doula.md:21 | Yes ("log Visits"). |
| T4 | journeys/employed-doula.md:126 | Yes for "Confirm Thursday". The pain point describes "Write a message" and its Cancel, which #3031 removed. Do not cite it for the form. |
| T4 | GLOSSARY.md:75 | Yes: Unanswered, and "since the first of the Client's Messages after the last Staff one". |
| T5 | personas/non-doula-admin.md:21 | Yes: send the Contract, raise the Invoice, record the Payment. |
| T5 | personas/practice-owner.md:11 | Weak. It is Renata's background ("on money"), not Dee's job. Drop it, or cite it for Renata's reading of money. |
| T6 | GLOSSARY.md:81 | Yes: Activity answers "how did this thing come to be?". ADR-0022 supports the one log. |
| T7 | personas/contractor-doula.md:22, :26, :30 | Yes: confirm the terms and fee, never see a Client not hers, "Lena is refused the Practice". |
| T7 | ADR-0008 write table (`docs/adr/0008-…md:231-236`) | Yes: a contractor writes Visits, Plan Instances and Contract actions on Engagements she is attached to, which covers Add a Visit, Start the Care Plan and Request void. |
| 2a | journeys/solo-birth-doula.md:20 | Yes: "The word Engagement is invisible in her workflow". |
| 4b | ADR-0018:293 | Yes: the 2026-11-07 amendment, every Staff page starts at the gutter. |
| 4d | DESIGN.md:213 | **No.** Line 213 is the Thread Convention. The hue rule is DESIGN.md:215. |
| 2c, cross-cutting | ADR-0022 | It says relative times under seven days (:36-38), which #3038 replaced for this record (finding 34). |

**44. C-summary.** Fix 4d's cite (215). Drop practice-owner.md:11 from T5, or say it is Renata's. Note that :94, :111, :126 and :169 are cited for their Thinking or budget, not their pain points.

## 4. Pane coverage (P)

**45. Which checks read each pane today.** A grader is forced to open a pane only where a check names it.

| Pane | Checks that read it | Job | Empty | Refused read | Forms | 375 layout |
|---|---|---|---|---|---|---|
| Header | 1b, 1c', 5a, 6a, 6b, 8b, 8g, 8h, T8, T9 | yes | n/a | Engagement read (T10 last clause) | none named (strip dialogs) | 8b only |
| On call | 1c, 1c', 6d, T6 (gap), T2 mark | yes | 6d only (order) | no | no (gap, Change days) | no |
| Birth outcome | 6d (order only) | **no** | no | n/a (Engagement read) | no (#3036 question) | no |
| Contract | 2e, 5a, 8f, 10c, T5 (void), T6 | yes | 10b (Invoices only) | no | 8f (void) | no |
| Visits | T3, T10, 6b, 8c, 9c | yes | no | T10 | T3 (Add) | T3 |
| Care Plan | 8d (second sentence), T7 (start) | partly | no | no | no | no |
| Birth Plan | T1, 3c, 6c, 8d, 10b | yes | 10b | no | no (Change the Birth Plan) | T1 |
| Invoices | T5, T10, 4a, 4d, 6c, 10b | yes | 10b | T10 | T5 (Record payment) | no |
| Offers | 4d' (form of cards) | **no** | no | no | no | no |
| Doula fees | T7 (Lena's fee, maybe) | **no** | no | no | no | no |
| Messages | T4, T2 mark | yes | no | no | T4 (reply) | T4 |
| Activity | T6, 2c, 8c, 9c | yes | no | no | n/a | no |
| Details | T8 (`tel:`) | **no** | no | no | no | no |

**A grader could score 40 without opening Birth outcome, Offers, Doula fees or Details.** Care Plan is read only through 8d's sentence about adding a line. No check reads any pane's 375 layout except Birth Plan, Visits and Messages, or any refused read except Invoices and Visits.

**46. Proposed added and rewritten checks.** There are 2 new letters and 4 rewrites, all under existing heuristics, so the maximum stays 40. Every one can be checked from the walk's shots, a measured value or the accessibility tree.

- **6c (rewrite): each pane's first line says its state in words**, checked at 1280 as Renata on the Client named:

| Pane | First line | Client |
|---|---|---|
| On call | tonight's answer, the amber mark when nobody is on call | Camille; Morgan Grier (covered) |
| Birth outcome | the question with nothing recorded; recorded, what happened, the day, "Recorded {day} by {name}" | Camille; Jamie Bishop; Mira; Avery Grier |
| Contract | the three steps with days and who | Grace (Sent); Camille (Signed); Willa (Voided) |
| Visits | "Coming up" with the next Visit's day, or "No Visits yet." | Camille; Morgan Calloway |
| Care Plan | "Only Staff see this; {first name} never does." and its last change | Camille |
| Birth Plan | three ruled facts: answered, last changed by whom, read | Camille |
| Invoices | Owed, Billed, Not billed yet | Camille; Imani; Morgan Bishop (written off) |
| Offers | the state line beside "Offer this work" | Tamsin |
| Doula fees | an unpaid card first, its strip giving the answer and day | Reese Bishop; Morgan Grier |
| Messages | "Unanswered since {day, time}." when true, then the thread | Camille |
| Activity | the kind filter, then today's day heading | Camille |
| Details | the contact card's name, email, phone and portal-invite line | Camille; Erased Client |

- **10b (rewrite): each pane's empty state says what it waits for and where to start**, with its start control for a reader who may:

| Pane | Client |
|---|---|
| On call before its days | Grace ("Starts {day}"); Imogen (no due date) |
| Birth outcome, nothing recorded | Camille |
| Contract, none | Ingrid, with the portal-invite block |
| Visits | Ingrid ("No Visits yet." and "Add a Visit") |
| Care Plan, not started | Grace ("Start the Care Plan") |
| Birth Plan | Grace ("Start the Birth Plan"); Imani (why not, postpartum); Mira (why not, after a loss) |
| Invoices before a signed Contract | Grace ("Invoices start once Grace signs the Contract.") |
| Offers, none | Camille |
| Messages, none | Ingrid ("No Messages yet." and the reply row) |
| Activity, a kind with no entries | Ingrid, "Contract and money" ("Nothing of this kind yet.") |
| Details, erased | Erased Client |

Doula fees has no empty state, because the pane is absent without a fee (ES:1085). Say so in the check, so its absence is not scored.
- **T10 (rewrite), under 9a:** each of the eleven pane reads refused, and the record's own read, as in finding 37.
- **3b (rewrite) and 9b (rewrite):** the form inventory, Cancel and focus, and a refused save, as in findings 38 and 39.
- **4h (new), Consistency: each pane at 375 wide.** In the walk's `*-375` shots (light and dark) of each of the 16 states, as the Owner, Priya and Lena:
  - no shot is overflowing in `overflow.json`;
  - each pane shows the Back link named for the Client above its heading;
  - no text is clipped or overlapped;
  - every control is at least 24px (WCAG 2.5.8) in the accessibility snapshot's bounds;
  - the Invoices table either fits or scrolls inside its own frame, never the page.

  Checked live at 375×740 on the pane's busiest Client: Visits on Morgan Calloway, Offers on Tamsin, Activity, Messages and Invoices on Camille.
- **7f (new), Flexibility: the acts no T-job walks are each ≤ 2 actions from arriving at 1280.**

| Act | Reader and Client |
|---|---|
| Offer this work (Offers line, then the Button) | Renata, Tamsin |
| Mark fee paid | Dee, Reese Bishop |
| Record what happened (the Birth outcome line, then the first answer) | Priya, Camille |
| Add on an unanswered Care Plan question | Priya, Camille |
| The email link (Details line, then the link) | Renata, Camille |
| Record a time out of reach | Renata, Camille |
| Change the Draft Contract | Renata, Odalys |

Heuristic 7's "one lettered check each, a–e" becomes "a–e for T1–T5, f for the pane acts".

**47. Which heuristic each addition lands under.**

| Check | Heuristic | What it adds |
|---|---|---|
| 4h | Consistency | Turns the cross-cutting 320/zoom line into a per-pane 375 check; the cross-cutting line stays for 320 and zoom. |
| 7f | Flexibility | One new letter. |
| 6c, 10b | Recognition, Help | Same letters, widened to every pane. |
| T10 | 9a | Same job, all panes. |
| 3b, 9b | User control, Error recovery | Same letters, with a named inventory. |

No heuristic gains more than one letter.

**48. Seed gaps for the coverage above.** Every Client named in findings 46 and 47 is in DP or WK STATES. Not verified in this reading, so they need confirming on the seeded stack before the round: that Ingrid has no Visits or Messages, that Grace's Care Plan and Birth Plan are not started, and that Camille holds no Offer. All three are made by `addClient` or `addPriyaClient` with no such step in DP. Offers' Withdraw needs an open Offer, and Tamsin holds one (DP:1246). The refused-save cases need the grader to route the write request to a refusal; the walk script refuses GETs only (WK:231), so 9b is a live check, not a shot.

## 5. Against the procedure (`grading-round.md`)

**49. (Agreement) The procedure's job numbers belong to another rubric.** grading-round.md step 1 sends walkers "375px for T4, keyboard only for T7, accessibility snapshot only for T6, the BFF refusing for T8". In this rubric, keyboard is T9, the snapshot is T8, refusing is T10, and T6 and T7 are Renata's Activity and Lena. A walker briefed from the procedure walks the wrong profile.
Proposed: the walk briefs take the profile from this rubric's job lines. This rubric's top paragraph adds "Profiles: T1, T3, T4, T7 at 375×740; T2, T5, T6 at 1280×800; T8 snapshot only; T9 keyboard only; T10 the BFF refusing."

**50. (Agreement) Shared state.** All graders read one seeded stack. T4 (send), T5 (Record payment), T3 (save) and 7f change Camille. A grader after the walks then sees Messages answered and the amber mark gone, which fails T2's "exactly these marks".
Proposed: T2 and 6a are read in the evidence pack before any write walk. 7f stops at the focused first field, with nothing saved.

**51. (Stale against the procedure) "DevTools".** 1a ("Under DevTools' 'Slow 4G'") and 4a ("measured in DevTools") ask for a tool the procedure forbids. Step 3 allows Claude in Chrome only, never the chrome-devtools server, and nobody resizes the window; a narrow width is read in a same-origin iframe. Neither check can be done as worded. 4b's container width and the first-screen checks are also measured in an iframe, not a window.
Proposed: 1a "with the reads slowed as `grader-brief.md` says (a delayed fetch in the frame's own window)"; 4a and 4b "measured with `getBoundingClientRect` in the frame". The rubric's widths are the iframe's size. I did not read `grader-brief.md`, and its throttling method should be named here.

The 6a cross-reference "(`grading-round.md`, Contracts' void requests)" resolves: grading-round.md:45 holds it.

The contradiction between 8i and DESIGN.md:318 is in finding 32. The orchestrator settles it by which decision is later (the rubric line from #3022, DESIGN.md:318 from #3042). If neither is clearly later, it goes to the founder.

## Notes on this reading

- Issue numbers other than #3031 are taken from the rubric's change log, DESIGN.md and source comments, not from the issues themselves. Only #3031 was opened.
- Findings 37, 38, 39 and 46 bundle many panes under one letter, so one failing pane costs the same as eleven. Graders should report one row per pane, so the orchestrator can see which panes failed.
- Finding 4h's "no text is clipped or overlapped" should be measured, not judged: for each text node, `scrollWidth ≤ clientWidth`. Its 24px target check is the bounds from `getBoundingClientRect`.
- T10's rewrite covers eleven pane reads and the record's read. Birth outcome has no read of its own; it comes from the Engagement read.
