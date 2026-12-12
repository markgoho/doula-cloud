# Rubric reading 2: the Engagement record, before the second climb's baseline

Read 2026-12-12 against the worktree at `climb/2755-engagement-record-second-climb` (b1c012ca). Read only: the rubric, `craft.md`, `grading-round.md`, `grader-brief.md`, the surface brief, `EngagementScreen.svelte`, `sectionOrder.ts`, `sectionLines.ts`, `RecordDetail.svelte`, `demo-practice.ts`, `scripts/walk-engagement-record.ts`, the personas, and #3006, #3026, #3100, #3106 and #2956. No page was opened. Line numbers are `EngagementScreen.svelte` unless another file is named. "R" means the rubric (`.impeccable/rubrics/engagement-record.md`), and "SB" means the surface brief.

**Every claim below about another product is unread.** The baseline's source (`category-baseline.md`, "scratchpad") is nowhere under `.impeccable/` (`find .impeccable -name 'category-baseline*'` returns nothing). So every row of the baseline that quotes Stripe, Dubsado, HubSpot, Salesforce, Jane, MOJ or GOV.UK now rests on a quotation nobody can open. `grading-round.md:9` says "No 'Declined' may rest on an unread claim."

---

## A. Checks that can pass while the job does not work

**A1. The seed calls her "Camille", and the app lists her as "Millie Boyd"** (`engagement-record-2-baseline/ids.md`: "Camille Boyd lists as 'Millie Boyd'"). The affected checks are T1–T6 ("Camille's record"), T8 ("the `<h1>` is the Client's name"), the header's call link name (`:3179`, "Call {clientDisplayName}"), and the reply field "Message Camille" in SB:35. A walker told to find Camille on the Clients list either fails T1 at act 0 or is helped past that act by the orchestrator, which hides the cost.
*Wording:* add to R:11: "Camille Boyd is listed and titled by her preferred name, **Millie Boyd**. A walk's goal names Millie, and T8's `<h1>` reads 'Millie Boyd'." Then state, once, which name every accessible name uses.

**A2. T2 and 6a can be graded on Camille, where two of the four marks cannot appear.** Camille's Contract is signed (`contractLine` draws a mark only for a Draft or a void request, `sectionLines.ts:167,176`). Her Invoice is open and not overdue (`invoicesLine:214` is red only when overdue). So "a Contract to act on, the Contract line's mark" and "overdue, the Invoices line's red mark" pass on Camille by their absence. Nobody sees whether the marks would show when they should.
*Wording:* "6a is read on four records, each with its expected marks: Camille (On call amber, Messages amber, no other mark), Talia Brandt (Contract amber, 'Draft, not sent'), Imani Brooks (Contract amber, 'Void requested', from the seeded open request at `demo-practice.ts:1057`, and Invoices red), and Tamsin Reyes (On call amber, 'no Doula on this work', #3106). A line that carries a mark it should not, or lacks one it should, fails."

**A3. Since #3042, T2's record-specific clauses, T4 and T5 contradict 6a.** 6a says "A line's state is not drawn in words." `RecordDetail.svelte:510–516` draws an unflagged line as its name alone. A flagged line is its name plus a mark, and its words exist only in the `aria-label`. That breaks four clauses:
- T2: "On Imani's: the overdue amount. On Grace's: 'Sent', and nothing owed." None of these is drawn. The overdue amount is only in the accessible name "Invoices, $X overdue since …".
- T4: "that the thread is unanswered, **and since when**, is read before the thread is opened". A sighted reader sees an amber triangle. "Since when" exists only for a screen reader, or inside the pane.
- T5: "read what is owed and when it is due in 0 actions (T2)". Owed is one action away (T2's own amendment), and an Invoice owed but not overdue carries no mark (`sectionLines.ts:216–220`).
- T3: "the next-Visit fact at a glance follows it". No next-Visit fact is at a glance any more.

A grader can pass each of these on the accessible name, or fail it on the screenshot. Either way the score measures the grader, not the page.
*Wording:* T2: "On Imani's: the Invoices line's red mark, with its accessible name 'Invoices, $X overdue since D', and one action to the amount. On Grace's: no Contract or Invoices mark, and the Contract pane's first line 'Sent, waiting for …'." T4: "the Messages line's amber mark is seen before the thread is opened, and the pane's first line reads 'Unanswered since …' above the thread." T5: "read what is owed and when it is due in 1 action (the Invoices line, then the Owed figure)." T3: "the Visits pane's 'Coming up' run follows it."

**A4. 2e quotes words for "the section's line" that are drawn nowhere and are not what the code produces.** 2e says "Draft, not sent yet", "Sent, waiting for the Client to sign", "Signed", "Voided, no longer active". The line draws no words (A3). The only words it carries are in `contractLine`, and they differ: "Draft, not sent", "Sent {day}, not signed", "Signed {day}", "Voided" (`sectionLines.ts:169–179`). A grader comparing strings fails it, and a grader reading "the line" as the pane passes it.
*Wording:* "The Contract pane's first line says the state in the Contracts list's words: … (list them as the Contracts list draws them). The Contract line's accessible name carries words only when it is flagged."

**A5. 5a and 6b say the header holds no act that is not undone. The header strip holds openers for exactly those acts.** Since #3039 (D5), the strip draws "Take off" when one Doula is on (`:1378`, `:2980`, `canTakeOff`, `:1283`). It also draws the phase acts, including the one that completes care (`:2970`; `headerStatusMoves`, `:292`, filters out "completed" only in intake). On Camille, who is active, the act that ends care is in the header. The R changelog (line 132) moved these acts to the header without amending 5a or 6b. One grader will fail 5a on "Take off" in the header. Another will pass it because "the act is in the dialog."
*Wording (5a):* "No destructive Button is in the header. The header strip's openers for ending care and taking a Doula off are link-styled, open a dialog that says in words what the act does, and the destructive Button is in the dialog alone, with Cancel. 'Take off' pressed on the strip does nothing until the dialog's confirm." Then fix 6b to say "two moves and the strip's fact acts; no destructive Button."

**A6. 3a passes on arrival and fails after use.** Every section opens through `goto('#id')` (`:1151–1153`), which pushes a history entry (Baseline row 6: "Back walks the sections a reader opened"). After a reader opens Visits, Messages and Invoices, browser Back takes four presses to reach the Clients list. 3a ("Back returns to the list the reader came from, with its filter kept") is met only by a grader who presses Back without opening anything. Baseline row 21b declines breadcrumbs because "the browser's Back already return[s] to the list as it was left", which is the same unmeasured claim.
*Wording:* "3a is read after opening three sections: from the Clients list (a filter on), open Camille, then Visits, Messages and Invoices; the reader reaches the filtered list in ≤ N Back presses, or by the top bar's current item in 1 with the filter kept." Choose N before the round. If N = 1, row 21b's decline does not hold.

**A7. T9's stop count is stale, and it leaves out the strip's acts.** T9 says "at most the header's moves, 1". The R changelog (line 122) says 2, Message and the call link. The strip adds link Buttons for the phase acts, "Change" (due) and "Change" or "Take off" (Doulas) (`:2964–2985`) for Owners and Admins. A Doula gets them too: `canWriteFact` (`:408`) is true for a Doula, so Priya gets the due "Change". Those stops come between the skip link and the nav.
*Wording:* "On Camille, as Renata: the stops from 'Skip to main content' to the 'Birth Plan' line are the header's two moves, plus the strip's fact acts drawn for that reader (counted and listed), plus the Birth Plan line's position. As Priya, the same, counted in her walk." Also state the cap as a number.

**A8. 8h (≤ 3 decisions on the phone's first screen) does not count the strip's acts.** The R changelog counts "Message the Client" and the call link as 2 and the list as 1, which makes 3. The strip's "Change" and phase acts are decisions on the same first screen at 375×740, for Priya as well (`:408`). Either they count, and 8h fails before anyone looks, or the rubric must say why they don't.
*Wording:* "Counted as PR-G10 counts: the header's moves (each one), the strip's fact acts (a row of acts on one fact is one decision), and the list (one)." Then read the count from Priya's own session, not Renata's.

**A9. Tamsin's "no Doula" mark sinks to the bottom of the list.** `sectionOrder.ts:118–121` treats On call as empty whenever the phase is not `on-call`. That covers every intake or before-on-call Engagement, which is every Engagement with no Doula (`carePhaseOf`, `:64`). So the On call line that carries #3106's amber mark is sorted below every filled line. For an Owner, that is line 10 or 11 of up to 13, and 8i accepts the 12–13 case running past 800px. 6d is satisfied ("On call before its on-call days" is empty by definition) while the one line that needs action is the lowest on the page.
*Wording (6d):* "A line that carries a mark is never sorted as empty: it stands in the phase's order among the filled lines. Checked on Tamsin Reyes: the On call line, with its amber mark, is on the 1280×800 first screen."

**A10. 3b requires "every in-place form has a Cancel". Two decided panes have none.** Birth outcome with nothing recorded is "the question itself, with no opener and no Cancel" (R changelog line 130, #3036). The Messages reply row is docked, with "Write a message" and its Cancel removed (SB:35, #3031). A strict grader fails 3b on decided design.
*Wording:* "Every form opened from a control has a Cancel that changes nothing. A form that stands open by design (Birth outcome's question, the docked reply) changes nothing until Save or Send, and leaving it keeps nothing half-sent."

**A11. 8c says no section is "behind a disclosure its job opens every time". 8d and T1 put the pain-relief answer behind one.** T1's second act opens the "Comfort and pain relief" fold, every time. As worded, 8c fails the decided Birth Plan.
*Wording:* "… none is behind a disclosure its job opens every time, except the Birth Plan's parts (8d, T1)."

**A12. T1, T3 and T4 are graded at 375 from Renata's session, so a Priya-only state can't be seen.** R:15 says Priya is walked as herself. But T1's "the 'Birth Plan' line is on the first screen" depends on her line count (10, no Offers or Doula fees) and her strip acts (A7, A8). Renata's 11–13 lines and extra acts change both.
*Wording:* "T1's first-screen clause, 8b and 8h are read from Priya's own session at 375×740 and 320×640, never from Renata's."

**A13. T3: "read the last logged Visit's notes in ≤ 2 actions" depends on an unnamed Visit and an uncounted scroll.** Camille has a Visit Bethany logged 21 days ago with a long note (`demo-practice.ts:916–919`), and three past Visits with notes (R:11). "Last logged" can mean the latest one held, or the latest whose notes were written. The 2026-12-08 amendment allows "after one scroll", but T3's budget doesn't say whether a scroll is an action.
*Wording:* "the most recent past Visit (by its day) on Camille's record, named in the walk's goal by its day; a scroll is not an action, at most one scroll, and the note's first line is on screen after it at 375×740."

**A14. T7 cites `contractor-doula.md:26` ("she can point to what she agreed and what she was paid") but checks only fee and terms.** #3006's Lena box (open) says the contractor's view cannot tell whether her fee is paid. T7 passes while the cited job ("what she was paid") fails.
*Wording:* "… she reads her own fee, its terms and whether it is paid (Morgan Grier's: paid Dec 10 by check), or the baseline records why a contractor is not told." Until #3006 settles it, this is a founder decision, not a grader's.

**A15. T7 names a record only by its history.** "The Engagement she took by Offer" is Morgan Grier, and Lena is also on Reese Bishop's (#3100 inventory). R:11 says "Morgan Grier: Lena by Narrowing", but the seed makes Lena take it by Offer *and then* narrows it (`demo-practice.ts:897–900`). Two graders can grade different records.
*Wording:* "On Morgan Grier's (by Offer, fee paid) and on Reese Bishop's (fee unpaid); and one Engagement she holds no attachment on, by its address (Camille's), returns the not-found page with nothing of the Client in the page or the responses."

**A16. Saves nobody may press: T3, T4, T5, 9b and the 8f confirm are graded on an empty pack.** The grader brief says "Never create, send, save or delete." `grading-round.md:36` makes a check with no evidence "unverified, not counted". So T3's "Saving updates … in place", T4's "Sending … clears without a reload", T5's "Saving closes the dialog and updates the Invoice's row, the figures and the owed fact" and 9b pass by default, and the heuristic scores 4 on the rest. This is the largest loophole in the rubric.
*Wording (add to R:5):* "A check that rests on an act the graders may not make (a save, a send, a payment, a refused read, no signal, another role's session) and has no evidence in the evidence pack **fails**; 'unverified' is kept for a tool that failed in the grader's own session." This is the Client record's rule, which `grading-round.md:36` already allows a rubric to adopt. Put it in the filled brief's `<no-evidence-rule>`.

**A17. Every width the rubric names except the narrow ones is unreachable in the graders' browser.** 4a and 8c are at 1440×900, and 4b, 6a, 8a, 8i and T2 are at 1280×800. The grader brief (`grader-brief.md:20`) forbids resizing: "Full-width walks happen in your tab; write its innerWidth." #3100 says the Claude in Chrome window "does not resize below 1920px". So 1280 and 1440 checks are graded at whatever the founder's window is. 8a's "bottom ≤ 800px" against a 1080px-tall window passes what fails at 800.
*Wording (brief, not rubric):* "1280×800 and 1440×900 are read in a same-origin iframe of exactly that size, like the narrow widths. Write `contentWindow.innerWidth × innerHeight` beside every reading. A reading taken in the full tab does not count for a check that names a size."

**A18. 1a (Slow 4G) and 1d (verified against the network response) need tools the graders don't have.** The brief's ToolSearch line loads no `read_network_requests`, and Claude in Chrome sets no throttle. Both pass as "unverified".
*Wording:* "1a and 1d rest on the evidence pack (D1, D2)." The rule in A16 then makes a missing reading a fail.

**A19. T10 names two panes out of twelve reads.** `walk-engagement-record.ts:55–68` lists twelve reads: the record, on-call, visits, messages, contract, invoices, offers, doula-fees, birth_plan, care_plan, activity, and the client (Details). T10 asks for Invoices and Visits only. A refused Messages, Contract or On call read is never seen. On call is the one most likely to be wrong: `onCallLine` falls back to `detail.tonight` (`:2113`) and is "failed" only when that is also absent.
**A red mark means two different things.** Overdue and "could not be read" draw the same red `warning-circle` (`RecordDetail.svelte:478`, `sectionLines.ts:37,214`). A sighted reader can't tell "money is late" from "we could not read the money" without opening the pane. 6a and T10 both pass as worded.
*Wording:* "T10, with each of the twelve reads refused alone on Camille: …". Then add to 6a or 8g: "A failed read's mark is told from an overdue mark by shape or word, not by its accessible name alone", or record the decision that one mark for both is intended.

**A20. 9b and 9c name no form and no list.** The forms on this record are: Add a Visit, a Visit's notes or Change, Reassign, the reply, a Care Plan answer, Record a payment, Refund, Reverse, Create Invoice, Offer this work, Mark fee paid, the gap form, Change days, the cover Buttons, Birth outcome, and the strip's three dialogs. The lists are "Show earlier Visits" (`:3540`), "Show earlier Messages" (`:3993`) and Activity's "Load more" (`:4411`). A grader who checks one form passes 9b for all of them.
*Wording:* "9b on at least: a Visit's notes, the reply, a Care Plan answer, Record a payment, and the due date dialog, each refused in the pack (D4). 9c on all three: Show earlier Visits (Morgan Calloway, 31 Visits), Show earlier Messages (Camille), and Activity's Load more (Camille, 33 entries)."

**A21. 8f's "with a request open" names no record.** The seed has open void requests on Imani, on `tail[3]` ("Jamie changed from birth to postpartum-only care", `demo-practice.ts:1063–1066`), and on `tail[18]`. If `tail[3]` is Jamie Bishop, the completed record 6d reads also carries an open request (unverified).
*Wording:* "With a request open (Imani Brooks): …"

**A22. 8a reads the default pane only.** "The open section's heading, its state line and its first row … on the first screen" is met on Camille's first section, On call, and never on the other eleven (see B1).
*Wording:* "8a on every pane of Camille's record at 1280×800, each opened from the list: heading, first line (6c) and first row, bottom ≤ 800px."

**A23. Stale "Today:" figures invite a grader to grade the old page.** 1e ("today a TypeError …"), 4a ("Visits 1265 …"), 8a ("On call starts at 1100px") and 8b ("ten chips") all describe pages that no longer exist. Visits is now a log, not a `DataTable`, and the Offers and Doula fees are cards (R:128–133), so 4a's only `DataTable` left on the record is Invoices (and the contractor's table).
*Wording:* delete each "Today:" clause, or replace it with the baseline's reading once taken. 4a: "the Invoices table (Camille and Imani) is at most its `max-content` + 32px, or reaches the shared right edge through a `grows` column".

**A24. 6c names first lines for four of the twelve panes.** It names the Birth Plan, Contract and Invoices, and the On call line via 1c'. Visits, Messages, Care Plan, Offers, Doula fees, Birth outcome, Activity and Details have none, yet 6a sends a reader to "its fact … in its section's first line (6c)".
*Wording:* list all twelve. For example: Visits, "Coming up" with the next Visit's day, or "Nothing coming up"; Messages, "Unanswered since …" or "Answered"; Care Plan, "Only Staff see this; {Client} never does." and its last change; Offers, its state line beside "Offer this work"; Doula fees, the first card's strip; Birth outcome, the question or the statement; Activity, the kind filter, then today's heading; Details, the contact card.

**A25. 10d depends on whether a walker was asked about terms.** If no walk brief asks "which words did you not understand", 10d passes on silence.
*Wording:* "Every walk brief ends with: 'Which words on this page would you not say, or did you have to guess?'. 10d fails on any term two walkers name."

**A26. "Every state renders whole" (cross-cutting) names records but not panes.** A grader opens Talia at 1280 and 375, sees the list, and passes. See B1.

---

## B. What a grader can skip and still score 4

**B1. Seven panes can go unopened by every usability check.** The jobs touch Birth Plan (T1), Visits (T3), Messages (T4), Invoices (T5), Activity (T6), Contract (T5, 8f) and On call (1c'). Care Plan is touched only by 8d's "adding a line is 2 actions", which can't be pressed (A16). Offers, Doula fees, Birth outcome and Details are touched only by T8's `tel:` link and by A24's missing first lines. Craft (C1–C5) names no pane at all. C4's "the screen's job fills the first screen at 1280px and at 375px" is met by the default pane. A grader can score 18/20 craft having seen only On call.
*What the brief and pack must require (craft.md unchanged):*
- **Craft is read on every pane and on the header.** The filled brief says: "A craft dimension's checks are read on each of the twelve panes and the header, at 1280×800 and 375×740, light and dark. **A check that fails on any pane fails for the dimension**, and the pane is named in the failed-check column. A pane with no reading in your notes or the pack is a check with no evidence (A16's rule)."
- **Scoring when panes differ.** Agree with the proposal, with one addition: report per pane as well. Each grader returns a 12×5 grid (pane × C1–C5) of pass or fail, plus the dimension score that follows from "any pane fails, the check fails." Without the grid, two graders who failed C4 on different panes look as if they agree, and a fix can't be targeted.
- **The pane–record–role–width matrix the pack must hold** (shots at 1280×800 and 375×740, light and dark, plus 320×640 light, read as stand-ins):

| Pane | Record | Role | Why |
| --- | --- | --- | --- |
| Header + list | Camille, Tamsin, Imani, Talia | Owner; Priya; Lena (Morgan Grier) | marks, strip acts by role |
| On call | Camille (nobody tonight), Morgan Grier (covered gap) | Owner, Priya | cover Buttons, gap rows |
| Birth outcome | Camille (not due), Mira (loss), Jamie Bishop (recorded), Avery Grier (unknown) | Owner, Lena | question vs statement |
| Contract | Camille (signed), Grace (sent), Talia (Draft), Imani (void request), Odalys (voided + Draft), Willa (voided) | Owner, Lena | steps, void link, request |
| Visits | Camille, Morgan Calloway (31, paged) | Owner, Priya | log, Show earlier |
| Care Plan | Camille (filled), Grace (not started) | Owner, Priya | briefing, pencils |
| Birth Plan pane, and the `birth-plan/` page | Camille (15 questions, a part open), Ingrid (postpartum), Mira (loss) | Priya | folds, Print/PDF |
| Invoices | Camille (open), Imani (overdue row open), Tessa (paid), Morgan Grier (void), Morgan Bishop (written off), Grace (before Contract) | Dee (Admin), Priya (no money), Lena | figures, table, cards below floor |
| Offers | Tamsin (six: declined, lapsed, taken back, open), Camille (none) | Owner | status-headed cards |
| Doula fees | Morgan Grier (paid), Reese Bishop (unpaid) | Owner; Lena (her own) | cards, footer Button |
| Messages | Camille (unanswered, 8 Messages), an empty thread | Owner, Priya | bubbles, docked reply |
| Activity | Camille (33, kinds), Morgan Grier | Owner | log by day, kinds, Load more |
| Details | Camille (phone, address), Erased Client, Imogen (start note), Tamsin (long note) | Owner, Priya | contact card, quote |

**B2. Dark theme is "judged from source" (`grader-brief.md:20`), so C3's "in both themes" and "contrast passes in both themes" become a token read.** The app has a forced theme (`tokens.css:433–437`, `:root[data-theme='dark']`), and the #3100 script shoots both themes through `colorScheme` (`walk-engagement-record.ts:216`). So dark is gatherable, not only inferable.
*Require:* the pack carries dark and light shots of every row in B1's matrix, and the brief says "C3's both-theme checks are judged on the pack's dark shots and the tokens, never on tokens alone."

**B3. The pack the orchestrator already holds is incomplete.** `engagement-record-2-baseline/walk-shots/` (945 files, listed 2026-12-12 during this reading) holds the **Owner only, 11 of the script's 16 states**. There is no `full-record` (Camille), `contract-draft`, `contract-voided`, `invoice-written-off` or `empty` state. There is no `doula` or `contractor` reader. There are no loading or refused shots (`walk-engagement-record.ts:226–246`), and `busy-visits` is partial (53 files). The script itself has no 1440 width, no 640 or 200%-zoom stand-in, no 740 or 640 heights (it uses `HEIGHT = 800` at every width, `:23`), no Admin-only reader (Dee) and no `birth-plan/` page. A grader handed this pack judges craft on Camille's panes, the record every job uses, from nothing.
*Require:* rerun with Camille included, all three readers plus Dee, and the refused and loading pass. Add 375×740 and 320×640 heights for the first-screen checks. Write the run's `git rev-parse HEAD` beside it, per `grading-round.md:27`.

**B4. C5's signature claim reads DESIGN.md, not the page.** DESIGN.md:171 says the signature is "the shared columns in `activityLedger.ts`". Since #3038 (A1), Activity on this record is a log by day with a clock time per line, not columns (R:134). #3006's C5 box is still open. A grader can pass C5 because "DESIGN.md names one" while the named thing isn't drawn here.
*Require (brief):* "C5: the signature DESIGN.md names is drawn on this record as DESIGN.md describes it, checked on Camille's Activity pane; a mismatch fails the first check."

**B5. C2 says "measured on 3 screens" and C4 says "the same relationships hold on every Staff screen", but name no sibling screens.** *Require:* the brief's `<siblings>` names the Client record, Contracts and Invoices lists, with the shots in the pack.

---

## C. The Category baseline table (SB:40–76)

**C1. Every product quotation is unread** (see the header note). Under `grading-round.md:9`, rows 6, 7, 15, 17, 18, 21b, 22 and 28 each need a reason that stands without a product claim: a recorded decision by its number, no job on record, or the control that does the job. Most already have one (rows 6, 7, 21b and 28 cite ADRs or `govuk-alignment.md`). The Build rows' product citations (rows 1, 2, 3, 4, 9b and 27) are harmless as motivation, but should be marked "unread".

**C2. Stale rows:**

| Row | Stale because | Proposed |
| --- | --- | --- |
| 1 | "Today care phase is the summary's third row, under a 10-chip 'Jump to'" | "Have it: `RecordFacts` strip (#3026 D)" |
| 2 | "The header holds one move …" | Have it: two moves (Message, call), plus the strip's fact acts (#3039 D5). Say which strip acts are destructive and how they ask (A5) |
| 9 | "the ledger's When, What, Who (`activityLedger.ts:296`)" | Activity is a log by day (#3038, A1). Re-cite |
| 10 | "Load more" on Visits and Messages | "Show earlier Visits", "Show earlier Messages", Activity's "Load more" |
| 11 | "each summary row's Change (`govuk-alignment.md:135`)" | Strip acts open dialogs (D5); Care Plan pencils; a Visit's Change swaps in place |
| 16 | "Later (#2956)" | **#2956 is closed: "no keyboard shortcuts in v1" (founder, 2026-11-15).** Its last comment asks each brief to say "Declined (#2956)" |
| 19 | `EngagementScreen.svelte:925` | That line is Visit paging now; re-cite |
| 21b | "the rubric's 3e, 8i" | 8i is now "every line a section"; cite 3e only. The reason fails A6 until 3a is measured after use |
| 23 | "Today's widths: … Visits table 1265 …" | Visits is no table; re-measure Invoices only |
| 27 | Says both "calling is 0 actions" (#3040) and "the Details line says the phone as its state … calling is 2 actions … open question F1" | Keep #3040; delete the arrangement-B sentence (lines draw no state, #3042) |
| 28 | "The header holds one move" | As row 2 |
| 8 | `EngagementScreen.svelte:817` | That line is Visit draft state now; re-cite `unansweredSince` (`:2115`) |

**Differs list (SB:24–38), stale:** it has two "Two widths" bullets, one at a 50rem container (`:27`) and one at 60rem (`:31`). The code is 50rem (`RecordDetail.svelte:842`). `:31` also says "The list holds the facts … each as a line's state", which #3042 overturned. `:32` says the per-phase order is "until the design call writes the order"; the order is written in `sectionOrder.ts:69–76`, and the bullet should cite it (#3106 asks where it was decided). It also cites `:3714`, which is Contract Draft code now. `:28` ends "The Care Plan may go behind its own page or a capped view", which contradicts `:29`. `:36`, "The header's one move", contradicts `:34`. `:16` STORY has Renata read "the next Visit, the Contract's state and what is owed" without scrolling, which contradicts #3042. FIRST VIEWPORT (`:18`) lists Details as holding "the acts that change the due date, care phase and Doulas", which moved to the strip (#3039).

**C3. Declines a trained reader may not accept.** All product behavior here is unread, so these are judgments for the readings to test:
- **Row 7, sticky.** Declined, yet the Messages reply row is "docked at the bottom of the screen while the thread is in view" (SB:35). That is a sticky element, so either the decline names it as the one exception, with the focus-not-obscured check (WCAG 2.4.11) read on it, or it is inconsistent.
- **Row 21b, breadcrumbs or back link,** at wide widths. Its reason rests on Back returning to the list, which A6 shows is false after sections are opened. A GOV.UK case-working reader (unread) expects a back link. Either measure 3a after use and keep the decline if it passes, or build a back link named for the list.
- **Row 28, overflow menu.** Sound as reasoned (an act beside its fact). But a Stripe or Linear reader (unread) looks for end, archive and delete in one place. Under D5, end care and "Take off" sit in the strip, and void sits at the end of Contract. The decline should say where each such act is, so a grader can check that each one is findable.
- **Row 17, next or previous record.** "No job on record" holds. Renata works the On call list's rows (practice-owner.md:15), but nothing records her stepping record to record.

**C4. Files on the record (#3006).** What the records say:
- `personas/solo-birth-doula.md:11`: "She lost an intake form last spring and has not trusted the folders since." This is about intake answers kept in the app, which the Request and the start note do. It is not a file list.
- `journeys/first-time-client.md:127`: "Send a message at 11pm from her phone, optionally with a photo (`POST .../messages`, `multipart/form-data`)." Files reach the record as Message attachments. The docked reply carries a paperclip (`MessageThread.svelte`).
- `personas/non-doula-admin.md:17`: "the paperwork end of an Engagement", which `journeys/first-time-client.md:21` maps to the Contract ("the paperwork").
- The record's own documents are the signed Contract PDF and the Birth Plan's PDF (`:3609`).

No persona record names a file a Staff member uploads to the record. **Proposed: Declined, no job on record.** Files arrive in Messages, and the record's documents (the signed Contract PDF, the Birth Plan PDF) sit in their own panes. A grader expects a Files tab only from products the personas don't name. Per #3006 ("three personas are asked where the records are silent"), the orchestrator asks three, for example Renata, Dee and Priya: "where would you look for a photo or a scan a Client sent?" If two answer "in one list on the record", it becomes Build, listing the thread's attachments in Messages, not a thirteenth pane.

**C5. Tasks or reminders on the record (#3006).** What the records say:
- `personas/practice-owner.md:11`: "a book of live Clients large enough that she can no longer hold it in her head". `:19`: "which Contracts are unsigned, which Invoices are unpaid".
- `personas/non-doula-admin.md:11`: "chase Invoices, and keep the calendar honest".
- `personas/loss-client.md:25`: "nothing in the app — no prompt, no reminder, no notification … addresses her as though the pregnancy is ongoing". `:32`: "Every automated prompt is a hazard".

What Renata and Dee name to keep track of is derived state: unsigned, unpaid, nobody on call. The section list's marks (#3042, #3106) and the Contracts, Invoices and On call lists already answer that. No record names a free-form task. **Proposed: Declined, no job on record; what needs doing is derived from the record's state and drawn as the line marks; a free-form reminder is an automated prompt `loss-client.md:32` holds as a hazard.** The orchestrator asks three personas (Renata, Dee, Maya): "when you leave a Client's record knowing something must happen next week, where do you write it?" If two name something a mark can't carry, the verdict becomes a founder question. That question would be a business fact only the user knows: whether a Practice-wide follow-up list belongs in v1.

**C6. Missing from the table** (not judged; each needs a verdict before graders name it):
- A link to the Client record (#2754) and the Client's other Engagements. `:1359` builds a `/clients/` address; say where it is drawn.
- Search within the record. Browser find works through `hidden="until-found"` (`RecordDetail.svelte:533`, `beforematch` opens the pane), which is a good answer and should be written down.
- A contractor's fee paid or unpaid, which is #3006's Lena box (A14).

---

## D. Evidence to gather before any grader (a tickable checklist)

Gather on Camille unless another record is named. Read each in the named person's own session and origin (`ids.md`). Tick, or name the gap. Each item is keyed to the check it serves.

**D1. Loading and timing**
- [ ] Slow-network load of Camille at 1280×800 and 375×740: skeleton strip, list placeholder and pane bars within 300ms, and the list's top and pane heading's top before and after each read lands (1a).
- [ ] Each of the twelve reads held 2s alone: the line draws no mark while pending, and nothing moves on landing (1a).

**D2. Numbers against the BFF** (1d)
- [ ] The network responses for Camille's engagement, visits, contract/invoices and messages, beside the next Visit, Owed figure and unanswered-since the page draws.
- [ ] Morgan Calloway (31 Visits): the next Visit comes from the read that serves it, not from the first 30 rows.

**D3. Each read refused alone, on Camille, at 1280 and 375** (T10, A19)
- [ ] For each of the twelve (`walk-engagement-record.ts:55–68`): the pane's words and "Try again", the other panes standing, and the line's mark plus accessible name ("…, could not be read"). Never "Nothing owed", "None yet" or a zero.
- [ ] The record's own read refused: what the page says, and the way back (T10).
- [ ] The On call read refused while `detail.tonight` is present: what the line says (A19).

**D4. Saves the graders may not press** (on a record no job grades, or before a reseed, per `grading-round.md:17`)
- [ ] Priya writes notes on a past Visit, and Adds a Visit: the entry updates in place, focus returns, the Visits pane's first line follows (T3).
- [ ] Priya replies: the reply joins the thread, the Messages mark and "Unanswered since" clear without a reload (T4).
- [ ] Dee records a payment on the open Invoice: the dialog closes, and the row, the three figures and the Invoices line's mark update in place (T5).
- [ ] Each refused save from A20's list keeps the typed text and says on its field what to do (9b).
- [ ] Refused "Show earlier Visits" (Morgan Calloway), "Show earlier Messages" and Activity "Load more" keep the rows shown and say so beside the button (9c).
- [ ] The Void link pressed, then Cancel: focus returns to the link (8f). Imani's open request: Void beside Decline first in the pane (8f).
- [ ] A Care Plan answer added in 2 actions (8d), and its Activity row names the question (SB:29).
- [ ] The strip's end-care and "Take off" openers: the dialog says what the act does, and Cancel changes nothing (5a, A5).

**D5. No signal** (ADR-0059)
- [ ] With the frame's own `TypeError` (`grading-round.md:33`): Priya opens Camille's record, reads the Birth Plan and a Visit, writes a Visit and a Message offline; the Invoices pane says money needs a connection (cross-cutting Performance; 9b).

**D6. Other roles, each in their own session**
- [ ] Priya at 375×740 and 320×640: first screen (8b, 8h counted with strip acts, A8), the T1 walk, the T9 stop count (A7), and no money in the page or the responses: invoices read status and body, the Invoices pane's count line, no "Nothing owed" (5b).
- [ ] Lena on Morgan Grier's and Reese Bishop's: her fee, terms and paid state (A14); no control the BFF refuses. Each act's endpoint is read from the BFF with status and words, not inferred from the missing control (T7, `grading-round.md:23`).
- [ ] Lena on Camille's address: the page shown and every response body (T7).
- [ ] Dee (Admin, not Doula) on Camille: the strip acts drawn and Visits' Add a Visit as the roster allows (6b), and the T5 walk.
- [ ] The portal: what the Client sees of the Care Plan (never) and of the Contract and Messages (row 29, SB:29).

**D7. Widths and themes** (A17, B1, B2)
- [ ] B1's matrix at 1280×800 and 375×740, light and dark; 320×640 and 640 (as 200% zoom) light; 1440×900 for 4a and 8c. Every shot named with reader, record, pane, theme and `innerWidth × innerHeight`.
- [ ] Each pane's height at 1440×900 on Camille (8c, all twelve, not only Visits and Activity).
- [ ] Each pane's heading, first line and first row bottom at 1280×800 (8a, A22).
- [ ] Horizontal overflow per shot (cross-cutting 320px), from the script's `overflow.json`.

**D8. Marks and order** (6a, 6d, A2, A9)
- [ ] The list on Camille, Talia, Imani, Tamsin, Grace, Mira, Jamie Bishop and Ingrid, with each line's accessible name and the order, against `sectionOrder.ts`'s table.

**D9. History** (3a, A6)
- [ ] From the Clients list with a filter on: open Camille, then three sections, then press Back until the list. Count the presses, and say whether the filter is kept. The same from On call and Contracts.

**D10. Carried readings**
- [ ] Each reading carried from an earlier round, with `git diff <SHA> HEAD -- <files>` empty beside it (`grading-round.md:27`). The 2026-11-16 round's readings carry none: every pane has been rebuilt since.
