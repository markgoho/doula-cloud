# Rubric amendment notes: the Engagement record, before the second climb's baseline

2026-12-12. Edited: `.impeccable/rubrics/engagement-record.md` (whole rubric above the change log, plus one dated block at its foot; every earlier dated line kept as it was) and the surface brief's differs list and Category baseline table. Read against the worktree at `b1c012ca`. Nothing was run but reads, `grep` and `gh`. `ES` = `EngagementScreen.svelte`, `SL` = `sectionLines.ts`, `SO` = `sectionOrder.ts`, `RD` = `RecordDetail.svelte`, `DP` = `demo-practice.ts`, `WK` = `walk-engagement-record.ts`.

## (a) Findings applied

Reading 1: 1, 2, 3, 4 (with the iframe decision), 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20 (as decision 11), 21, 22, 23, 25, 26, 27, 28, 29, 30, 31 (the Birth outcome exemption only), 34, 35 (counted as decision 5), 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 49, 50, 51; 24 applied to the brief (rows refreshed), not to 4e.

Reading 2: A1, A2, A3, A4, A5 (as decision 3), A6 (as decision 11), A7, A8 (as decision 5), A9, A10 (as decision 4), A11, A12, A13, A14 (as decision 12), A15 (Morgan Grier and Camille's address), A16, A17, A18, A19 (every read refused, with no exemption for On call, see (c) 14; not the red-mark half, see (c) 1), A20, A21, A23, A24, A26; B1 and B2 (the "Craft on this screen" section); C1 (product claims marked unread); C2 (rows 1, 2, 8, 9, 10, 11, 16, 19, 21b, 23, 27, 28, and the differs list's duplicate 60rem bullet, the Care Plan "capped view" sentence, the `:3714` cite and the one-move bullet); C3 (rows 7, 21b, 28); D (merged into (d) below).

Decision 9 checked before applying: Tamsin has no Doula, so `carePhaseOf` never returns `on-call` for her (SO:64); On call is empty whenever the phase is not `on-call` (SO:118-121); empty lines are sorted after every filled one (SO:137-139). Her marked On call line sinks. 6d now fails that.

Decision 16, row 16: `gh` reports #2956 CLOSED with reason COMPLETED, not "not planned"; the decision in its one comment is the founder's "no keyboard shortcuts in v1", quoted in the row as "Declined (#2956)". Row 7: a reason is on record (#3031's M5 and build item 9, `govuk-alignment.md:199`), so it is not open.

## (b) Findings rejected

- R1-24, the 4e clause "a row a grader finds stale is reported, not scored": it eases a check rather than correcting it. The stale rows were refreshed instead.
- R1-11's "the top bar's" stops in T9's count: T9 counts from the skip link (decision 5).
- R1-35 and R2-A8, "the header's moves count one each": decision 5 counts the top row as one list.
- R2-A6's "or by the top bar's current item in 1" and its open N: decision 11 fixes k+1 Backs.
- R2-A10's wording ("a form that stands open … keeps nothing half-sent"): decision 4 names the two exemptions instead.
- R1-46's 4h "every control at least 24px": decision 8 holds 44px where DESIGN.md says so (`DESIGN.md:291`, `:301`, `:303`, `:316`), 24px elsewhere. Its "each pane shows the Back link" clause is left to 4b and `DESIGN.md:316`.
- R1-46's 7f rows for Activity: T6 already reaches the kinds.
- R2-C4 and R2-C5's proposed "Declined" verdicts: decision 16 leaves both rows "PENDING: three personas asked".
- R1-3's "Reese Grier" in the seed: the source does not name her; the walk names Jamie Bishop for completed. Dropped from the seed sentence.
- R1-4's "measured in a live browser at the stated height": replaced by decision 7 (a same-origin iframe of the size); its walk-shot clause kept.

## (c) Open items for the orchestrator

1. **Decision 10 is not applied: it contradicts the founder's recorded choice.** #3042's body, rewritten for the founder's F4 ("No longer held (2026-12-08): the founder chose F4, a mark alone. The body is rewritten for it and is what to build from."), reads: "the amber `warning` triangle where someone must act, the red `warning-circle` where something is late or a read failed". `DESIGN.md:316` says "a late line or a read that failed carries the `warning-circle` in `--color-error`", and the One Meaning Per Hue Rule (`DESIGN.md:215`) says "red means one thing, late or failed". A check that the two be told apart by shape or a drawn word fails a decided design. Today they are the same mark (`RD` `lineMark`; `SL:37`, `SL:214`). If the founder reopens it, the line to add under 1 is: "f. An overdue Invoices line and a line whose read failed are told apart by a sighted reader, by shape or a drawn word, not only by the accessible name (Imani's Invoices line against Camille's with the Invoices read refused)."
2. **8i against `DESIGN.md:318`** (R1-32): the rubric holds an Owner's 11 lines to the 1280×800 first screen; DESIGN.md says "an Owner's 11 to 12 lines may run past … and that is accepted". The rubric's "12 or 13" is also impossible: twelve headings (SO:9-21), Offers only for an Owner or Admin, Doula fees only with a fee. Left as written.
3. **8e's other exemptions** (R1-31): a Contract waiting on a portal invite (#2146, ES:3802-3827 per reading 1) and On call before its days drawing a sentence and "Put a Doula on". #2146 not read; left as written.
4. **8a's scope** (R2-A22): every pane at 1280×800, or the arriving pane only. Not in the decisions; left as written.
5. **Seed facts to confirm on the reseeded stack before the round:** Odalys's lines other than Contract (her due date and so her On call mark are not traced; T2 says only "no Messages or Invoices mark"); that no tail Client seeds Messages on Imani, Tamsin, Odalys or Grace (only Camille and Tessa have Messages in DP:464-493); whether `tail[3]`, whose Contract carries an open void request (DP:1063-1066), is Jamie Bishop (names are shuffled, `e2e/simulation/world.ts:238-239`); whether Lena is on Reese Bishop's (R2-A15); whether Morgan Grier's Contract is signed (Lena's "Request void" in 3b).
6. **T7 is expected to fail (decision 12), for context only:** `api/internal/feepayment/mount.go:15` serves the Doula fees read to Owner and Admin only; its comment (`:8-11`) says "the contractor reads her own on Your offers instead". Whether the Engagement read carries her paid state was not traced.
14. **T10 on On call with tonight still known.** `sectionLines.ts:73` draws the red mark for a refused On call read only when the Engagement read has no word on tonight; otherwise the line keeps tonight's answer. T10 asks for the red mark on every refused read (decision 8), so it fails here. Decide whether a line that still states tonight from the Engagement read should be exempt; I did not write the exemption.
15. **Invoice "Void" and "Write off" are one press with no confirm** (`InvoiceSection.svelte:676-678`: "#271 carries no AC for one"). Neither is undone. No check reads them (5a is the header, 8f and 10c the Contract). Not in either reading; not added.
7. **Brief text outside the two parts I may edit is stale:** STORY (`:16`, the next Visit, Contract state and owed read without scrolling, against #3042); FIRST VIEWPORT (`:18`, "the header's one move" and Details holding the due date, phase and Doula acts, against #3039 and #3040); THESIS ("its state in a few words"); the table preamble ("Still owed before the baseline round: the two readings"); the On call paragraph (`:80`, "Record a time a Doula cannot be reached", ES:4309 draws "Record a time out of reach"; R1-33, and the rubric's 2026-12-08 change-log line says the same and stays as written).
8. **ADR-0022** still says relative times under seven days (R1-34); #3038 replaced that for this record. The rubric now says so; the ADR wants an amendment.
9. **Craft C5** (R2-B4): `DESIGN.md:171` names the signature as `activityLedger.ts`'s shared columns; on this record Activity is a log by day (#3038). `craft.md` not edited; the filled brief should say how C5 reads it.
10. **The filled brief's `<siblings>`** for C2 and C4 (R2-B5): the Client record, Contracts and Invoices lists, with shots.
11. **Category baseline rows missing** (R2-C6): a link to the Client record (#2754) and the Client's other Engagements; search within the record (`hidden="until-found"`, RD); a contractor's fee paid (T7, #3006).
12. **`grading-round.md`'s walk profiles** use another rubric's job numbers (R1-49). The rubric now names its own profiles; the procedure file was not edited.
13. **Walk brief question for 10d** (R2-A25): every walk brief should end "Which words on this page would you not say, or did you have to guess?"; 10d's wording unchanged.

## (d) Evidence-pack checklist

Gather on Camille (Millie Boyd) unless another record is named, each in the named person's own session and origin (`ids.md`), each width in a same-origin iframe of that size with `innerWidth × innerHeight` written beside it. Tick, or name the gap. The pack is read before any walk saves; the walks save afterwards on a stack reseeded after them.

**Before any save**
- [ ] 6a, T2: the list at 1280×800 on Camille, Imani, Tamsin, Odalys and Grace, every line's accessible name and mark.
- [ ] 6d: the list's order on Camille, Grace, Imani, Mira, Jamie Bishop, Tamsin and Ingrid, against `sectionOrder.ts`'s table.
- [ ] 1b, 2b: the strip on Camille, Tamsin, Grace, Imani, Mira and Imogen (as Renata and as Lena on Morgan Grier).

**Held and timed (1a)**
- [ ] Each of the twelve PANE_READS held 2s alone at 1280×800 and 375×740: strip shape, list placeholders and pane bars within 300ms; the list's top, the pane heading's top and the last line's bottom before and after; no mark drawn while pending.

**Numbers (1d)**
- [ ] The network responses for Camille's record, visits, contract/invoices and messages, beside the next Visit, the Owed figure and "Unanswered since" the page draws.
- [ ] Morgan Calloway: the next Visit from the read that serves it, not the first 30 rows.

**Refused reads (T10, 9a)**
- [ ] Each of the twelve PANE_READS refused alone on Camille (Doula fees on Morgan Grier) at 1280×800 and 375×740: the pane's words and "Try again", the other panes standing, the line's mark and accessible name.
- [ ] The On call read refused while the record read states tonight: what the line and the pane say.
- [ ] The record's own read refused: what the page says and the way back.

**Saves, in the walk logs (T3, T4, T5) and the pack (9b, 9c, 3b, 5a, 8f, 7f)**
- [ ] T3: Priya writes notes on the third prenatal Visit, and adds a Visit; the entry changes in place, focus returns, "Coming up" follows.
- [ ] T4: Priya replies; the reply joins the thread, focus stays in the field, the Messages mark and "Unanswered since" clear without a reload.
- [ ] T5: Dee records a payment on the open Invoice; the dialog closes, the row, the three figures and the Invoices line update in place.
- [ ] 9b: each save in 9b's list refused (400 with a field error, then 403): typed text kept, ErrorSummary or Notice focused, the field's message.
- [ ] 9c: "Show earlier Visits" (Morgan Calloway), "Show earlier Messages" (Camille) and Activity's "Load more" (Camille) refused: rows kept, words beside the button.
- [ ] 3b: every form in 3b's list opened and cancelled on its Client: focus in, nothing changed, focus back to the opener; Escape on each dialog.
- [ ] 5a: "Mark care complete" and "Take off" pressed: the dialog's words, the destructive Button and Cancel, nothing changed before the confirm.
- [ ] 8f: "Void this Contract" pressed, then Cancel (focus back to the link); Imani's open request first on the pane beside "Decline".
- [ ] 7f: each act in 7f's table reached from arrival at 1280×800, the count of actions, stopped at the focused first field.
- [ ] 8d: a Care Plan answer added in 2 actions from the pane, and its Activity entry naming the question.

**Other roles, each in their own session**
- [ ] Priya at 375×740 and 320×640: the first screen (8b), the decisions counted as 8h counts them, the T1 walk, the T9 stop list, and no money in the page or the responses (5b).
- [ ] Lena on Morgan Grier's: her fee, terms and whether it is paid, and from which response; each act's refusal read from the BFF with its status and words (T7).
- [ ] Lena on Camille's address: the page and every response body (T7).
- [ ] Dee on Camille: the strip's acts and "Add a Visit" as drawn for her (6b), and the T5 walk.
- [ ] Renata on Camille at 1280×800: the T9 stop list by accessible name (expected 7).

**No signal (cross-cutting Performance, ADR-0059)**
- [ ] Priya with no signal: opens Camille's record, reads the Birth Plan and a Visit, writes a Visit and a Message; the Invoices pane says money needs a connection.

**Widths, themes and panes (4a, 4b, 4h, 8a, 8c, Craft, cross-cutting)**
- [ ] Every pane in (e) at 1280×800 and 375×740, dark and light, and at 320×640 light; the header and list on Camille, Tamsin, Imani and Odalys as Renata, Priya and Lena.
- [ ] 4a: each pane's block widths at 1440×900 on Camille; the Invoices table's `max-content` against its width.
- [ ] 4b: the `.split` box's inline size against 50rem at 1440, 1280, 768, 375, 320 and 200% zoom at 1280.
- [ ] 4h: per pane at 375×740 and 320×640: overflow, each text box's `scrollWidth ≤ clientWidth`, every target's box.
- [ ] 8a: the open pane's heading, first line and first row bottoms at 1280×800.
- [ ] 8c: each pane's height at 1440×900 on Camille.
- [ ] Cross-cutting: the sixteen STATES at 1280×800 and 375×740, `overflow.json`, console errors, each pane's first line.
- [ ] The walk's run with Camille included, all three readers plus Dee, and the loading and refused passes, with `git rev-parse HEAD` beside it.

**History (3a)**
- [ ] From the Clients list with a filter on: open Camille, then k sections (k = 3), then Back k+1 times; the filter kept. The same from On call and Contracts.

**Carried readings**
- [ ] Each reading carried from an earlier round, with `git diff <SHA> HEAD -- <files>` empty beside it. The 2026-11-16 round's carry none.

## (e) Per-pane table

| Pane | Named Client | States to open | Checks that read it |
| --- | --- | --- | --- |
| Header and list | Camille (Millie Boyd) | Camille, Imani, Tamsin, Odalys, Grace, Imogen, Mira, Erased Client; as Renata, Priya, Dee, Lena | 1a, 1b, 1c', 5a, 6a, 6b, 6d, 8b, 8g, 8h, 8i, T2, T8, T9, Craft |
| On call | Camille | Camille (nobody tonight), Morgan Grier (covered), Grace and Imogen (before its days), Tamsin (no Doula) | 1c, 1c', 3b, 4h, 6c, 7f, 10b, T6, T10, Craft |
| Birth outcome | Camille (nothing recorded), Jamie Bishop (recorded) | Camille, Jamie Bishop, Mira (loss), Avery Grier (unknown); as Lena | 3b, 4h, 6c, 7f, 8e, 10b, Craft |
| Contract | Grace | Grace (sent), Camille (signed), Odalys (Draft after a void), Willa (voided), Imani (void request), Ingrid (none) | 2e, 3b, 4h, 6c, 7f, 8f, 10b, 10c, T5, T6, T10, Craft |
| Visits | Camille | Camille, Morgan Calloway (paged), Ingrid (none) | 1d, 3b, 4a, 4h, 6c, 8c, 9b, 9c, 10b, T3, T10, Craft |
| Care Plan | Camille | Camille, Grace (not started) | 3b, 4a, 4h, 6c, 7f, 8d, 9b, 10b, T7, T10, Craft |
| Birth Plan | Camille | Camille (fifteen questions), Grace (not started), Imani (postpartum), Mira (loss); and the `birth-plan/` page | 3b, 3c, 4h, 6c, 8c, 8d, 10b, T1, T10, Craft |
| Invoices | Imani | Imani (overdue row open), Camille (open), Tessa (paid), Morgan Grier (void), Morgan Bishop (written off), Grace (before a signed Contract); as Dee, Priya, Lena | 1d, 3b, 4a, 4d, 4h, 6c, 9b, 10b, T5, T10, Craft |
| Offers | Tamsin | Tamsin (six), Grace (none) | 3b, 4d', 4h, 6c, 7f, 8c, 9b, 10b, T10, Craft |
| Doula fees | Reese Bishop | Reese Bishop (unpaid), Morgan Grier (paid); as Renata and Lena | 3b, 4h, 6c, 7f, 9b, T7, T10, Craft |
| Messages | Camille | Camille (unanswered), Ingrid (none) | 3b, 4h, 6c, 9b, 9c, 10b, T4, T10, cross-cutting focus not obscured, Craft |
| Activity | Camille | Camille (more than one page, kinds), Ingrid (a kind with none) | 2c, 4h, 6c, 8c, 9c, 10b, T6, T10, Craft |
| Details | Camille | Camille (phone, address), Erased Client, Imogen (short note), Tamsin (long note) | 4h, 6c, 7f, 10b, T8, T10, Craft |
