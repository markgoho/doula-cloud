# Engagement record, second climb: design call after the baseline (r5)

Read against: the rubric (`.impeccable/rubrics/engagement-record.md`, as amended 2026-12-12), `craft.md`, the round in `critique/engagement-record-2-baseline/` (graders A, B, C; walks of Priya, Dee, Lena; the evidence pack), the source at the walked SHA `364f012b`, and the records named under each item. Every decision says what is built, where, which checks it makes pass and how they are graded, and what must hold still. "Verify at build" marks a cause read from source that a builder confirms with the named check before changing code.

Copy in this document follows the Voice section of `docs/design/brief.md`: "you" for the reader, no third-person pronoun for anyone, a line a person would say aloud. Words in quotes are exact.

---

## 1. 1a: the list moves 50px and 52px; the name is missing while the record loads

**Cause, read from source. Two causes, two fixes.**

- **Pane reads held (445 → 395, the header 50px taller while they load).** The header strip (`RecordFacts`, `molecules/RecordFacts.svelte`) is a `flex-wrap` row from a 34rem container: a cell that does not fit goes to a second row, and one cell row is `2 × --space-3` padding plus label and value, about 50px. The Doulas cell's acts depend on the roster read (`loadVisitAssigneesOrNone`, `EngagementScreen.svelte:2562`), which the evidence's hold pattern (`/engagements/<id>/…`) also held. While the roster is unread, `doulas` is undefined, so `attachOptions` is `[]` (`:1233`), `isAttachQuestion` is false (`:1241`) and `isPutOnByPress = canAttachSelf && !isAttachQuestion` (`:1375`) is true for a reader the record lets attach herself: the cell draws "Put me on this work" beside "Change". That widens the Doulas cell past the row and it wraps onto a second strip row; when the roster lands, the link goes and the row comes back. `scrollbar-gutter: stable` (`styles/base.css:166`) rules out a scrollbar change as the trigger. Verify at build: hold only the `visit-assignees` read in a 1280×800 frame as Renata on Camille (Millie Boyd); the list's top must read 445 held and 395 landed. If it does not, the trigger is another act in the strip, and the fix below still holds, because it removes every read-dependent act from the strip.
- **The record's own read held (343 → 395, 52px; no name).** `+page.svelte:59-70` draws `RecordDetail` with `title=""` (so a bar, not the name) and three `pendingFacts` whose words are shorter than the landed cells and carry no acts, and passes no `pendingFactLines`. The landed strip at 1280 is taller: the Pregnancy cell's words wrap ("Due Jan 1, 2027 Change" drops under "37 weeks / On call since Dec 11"; shot `owner-full-record-on-call-light-1280.png`) and the Doulas cell wraps "Bethany / Kroll" with "Change" on a third line (20m). The placeholder is one line per cell; the landed strip is three.

**Decision.**

1. **No read-dependent act changes the strip's box.** The Doulas cell's acts keep their present rules (#3128's `soleTakeOff` "Take off", #1598's one press "Put me on this work"), but for an Owner or Admin none of them is drawn until the roster read has settled (`rosterState.hasSettled`), and the cell's acts always sit on the cell's second line, under the names (`dd.with-acts` as a column in the Doulas cell), so an act that lands fills a line the two-line hold (decision 2) has already reserved and never widens the cell. Every other act in the strip (the due date, the care phase) reads the Engagement read alone already.

**The cause is not yet confirmed, and the build starts by confirming it.** `reads.md` §4's held-alone runs put the list at 445 with Invoices or Birth Plan held alone and at 395 with On call or Visits held alone, which the roster alone does not predict (the hold pattern may have caught the roster with those two; the cold context also makes its 300ms readings invalid). The first build step is the held-alone check in a warm 1280×800 frame for `visit-assignees`, the Invoices read and the Birth Plan read, each alone, recording the strip's height and which acts each cell draws. If the cause is an act in the strip, decisions 1 and 2 remove it. If it is not an act, the builder brings the measured cause back to this call before building a fix for it.
2. **The strip's cells hold two lines at the desk, so a landed value never grows the strip.** Pass `minLines={2}` to the landed `RecordFacts` and `pendingFactLines={2}` to the loading frame (`RecordFacts` already takes `minLines`, `:52`, and the Client record holds its strip at two lines, DESIGN.md:323). With 20m (below) the Doulas cell's names and its act fit two lines at 1280 and 1440.
3. **The placeholder's words are the landed words' length, acts included.** In `+page.svelte`: Care phase "Active  Mark care complete"; Pregnancy "37 weeks  On call since Dec 11  Due Jan 1, 2027  Change" (with the track); Doulas "Given Family, Given Family  Change". The bars wrap where the words would.
4. **The name is drawn while the record loads, wherever the screen before it drew the name.** A new module `app/src/lib/recordNames.svelte.ts` keeps a map of Engagement id to the Client's name as listed (`clientDisplayName`), written by every screen that draws a link to an Engagement beside the name: the Client record's Care cards, the Clients list, the Contracts list, the On call list, the Schedule and the Invoices list (six consumers; ADR-0058's shared module bar, the same shape as `listOrigin.svelte.ts`). `+page.svelte` passes `title={knownName(engagementId) ?? ''}` while loading. On a cold load (an address typed or a reload) nothing has drawn the name, and the existing `title-placeholder` bar (`RecordDetail.svelte:386`, the h1's own font metrics) holds its line.

5. **At 375 the header's second move is reserved.** The call link is drawn only once the Client read lands (`EngagementScreen.svelte:2611`), and below about 26rem it takes a row of its own (shot `owner-loading-invoices-dark-375.png`). The loading frame's `moves` (`+page.svelte:46-50`) holds a second, unseen outline-link box the width of "(585) 555-0142" beside "Message the Client", and the landed header holds the same box (unseen, not focusable, `aria-hidden`) until the Client read settles. A Client with no number on file loses that row when the read lands; 1a is measured on Camille, who has one.

**Checks it passes.** 1a: measured as the pack measures it (`loading-1a.md`), with every pane read held and then the record's own read held, in a 1280×800 frame and a 375×740 frame, from a client-side navigation off Millie Boyd's Client record: the `h1` reads "Millie Boyd" at 300ms; the list's top, the pane heading's top and the last line's bottom move ≤ 4px as each read lands. 20m (craft C4).

**Hold still.** 1b (the strip's cells and words), T9 (the stop count stays 7 for Renata: "Message the Client", the call link, "Mark care complete", the due date's Change, the Doulas' Change, the On call line, the Birth Plan line; "Put me on this work" must not appear as a strip stop for Renata), 8a (h2 bottom ≤ 800 with a two-line strip: today the strip is three lines tall, so two lines raise every pane heading), 8b at 375 (below 34rem each fact is a ruled row; `minLines` applies only from 34rem, `RecordFacts.svelte:153`), the Client record (its strip already passes `minLines`).

**Contradiction.** Rubric 1a says the name shows within 300ms with no condition. On a cold load no screen has drawn it, and inventing it is not possible. Proposed rubric wording: "the name (on a client-side navigation from a screen that drew it; on a cold load, a bar of the name's height)". The build does not wait on the wording.

---

## 2. 1d: Morgan Calloway's Visits pane says "No Visit scheduled." while the read serves `next` Dec 22

**Cause.** The Engagement's Visits read pages by when a Visit was created, `ORDER BY v.created_at DESC` (`api/internal/visit/list.go:147`, `:150`), 30 to a page. The pane's "Coming up" run is `comingVisits`, a filter of the loaded rows (`EngagementScreen.svelte:860`), and draws "No Visit scheduled." when the filter is empty (`:3523`). Morgan Calloway has 36 Visits; the one scheduled for Dec 22 was created early, so it is not in the newest 30 created. The read's own `next` (`list.go:171`, `ORDER BY v.scheduled_at … LIMIT 1`) is right and the Visits line uses it (`:2142`); the pane does not.

**Decision (BFF shape, not a render patch).** The Visits read becomes the log the pane draws:

- `GET …/engagements/{id}/visits` returns `upcoming`: every Visit scheduled at or after now and every unscheduled one, soonest first, unscheduled last, not paged (an Engagement's coming Visits are few; one Practice's busiest Engagement in the demo holds four).
- `items` becomes the Earlier run only: Visits scheduled before now, paged by `(scheduled_at DESC, id DESC)` with the cursor on that pair, the same order the Practice Schedule pages by (`practice_list.go:453`).
- `next` and `last` stay. `docs/api-design.md`'s cursor envelope is kept.

In the app, `comingVisits` reads `upcoming`; `earlierVisits` reads `items`; "Show earlier Visits" pages `items`. A save or Add a Visit re-reads the first page, so "Coming up" shows the new Visit without a reload (T3).

**Files.** `api/internal/visit/list.go` and its tests; the app's Visits loader and type (`loadVisitsPage`); the Visits pane (cluster C2).

**Checks.** 1d: the pack reads Morgan Calloway's Visits response beside the pane's text and the Visits line's name; "Coming up" names Tue Dec 22, 1:00pm and the line agrees. T3's "Coming up shows the new next Visit" (Priya's walk). 9c: "Show earlier Visits" refused keeps the rows (unchanged code path).

**Hold still.** T3's "most recent past Visit's note on screen or one scroll away": the first Earlier entry is now the most recent past Visit by its day, which is what T3 reads (today it is the most recent by creation). The Schedule screen's read is a different endpoint and does not change.

---

## 3. 1b: "On call since" not drawn at 375; no Doula cell on a completed record

**"On call since" at 375: not a defect.** #3040 (the founder's choice of 2026-12-08): "Below a 34rem strip each fact is a ruled row, label beside value, and the middle 'On call' words are not drawn." `PregnancyLine.svelte:123-130` does exactly that. The On call pane says the days. Nothing is built. Proposed rubric 1b wording: "the Pregnancy cell (weeks, on call from or since from a 34rem strip, due)".

**No Doula cell on Jamie Bishop's completed record: a defect.** #3040's cells are "Care phase; Pregnancy …; Doula or Doulas", with no exemption for completed work. `doulaSummaryItem` (`app/src/lib/engagementDetail.ts:214`) draws nothing when no Attachment is open, and completion ends the Attachments.

Verify at build that Jamie's Attachments ended with completion (and that Jamie's seed puts a Doula on at all); if the seed has none, the seed is the defect and the decision below still holds for completed work that had one.

**Decision.** The Engagement read serves `pastDoulas` (names of the Doulas whose Attachments ended with the work, newest first) on a completed Engagement (`api/internal/engagement/detail.go`). `doulaSummaryItem` takes them for a completed Engagement: label "Doula" or "Doulas", value the names. No act is drawn on it (`canTakeOff` is false once completed, `:1283`). On a loss or an erased Client the same rule applies: the names are the record of who did the work (CLAUDE.md, Audit trail).

**Checks.** 1b on Jamie Bishop at 1280 and 375 (`reads.md` §3's strip text). **Hold still:** 8g (no fact repeated: the Doulas are not drawn in any line), T9 (no new stop on a completed record).

---

## 4. 2e/6c: the Contract's Draft step has no day and no who

**What the BFF serves.** The Contract read (`api/internal/contracts/contract.go:77-78`) serves `sent` and `signed` stamps and no Draft stamp. The column exists: migration `00180_contracts_created_by.sql` added `contracts.created_by` (nullable, backfilled from the `contract_created` Activity), and the Contracts list already reads it (`api/internal/contracts/list.go`). The Client read serves `draftedAt` (`client/detail_standing.go:26`) with no who.

**Decision.** `ContractResponse` gains `Drafted *activitypage.Stamp json:"drafted,omitempty"`, filled by `writeContract` for a Staff reader alone (as `sent` and `signed` are), from `contracts.created_at` and `created_by`'s name; where `created_by` is null the stamp carries the day and no name. `ContractStatus.svelte` takes a `drafted?: Stamp` prop and draws the Draft step's line as the other two are drawn: "Oct 9 by Renata Alvarez" (`stampThisYear`, `:157`), or "Oct 9" alone with no name. A Contract redrafted after a void is a new Contract row and carries its own stamp.

**Checks.** 2e and 6c on Grace (Draft, Sent "Waiting for Grace Whitfield") and Camille (all three with a day and who), read in the pack's pane text. **Hold still:** the Contract line's names ("Contract, Draft, not sent", `sectionLines.ts:167`), 8f.

---

## 5. 3a/4e: Back from a record loses the Clients list's search

**Finding: a defect of the evidence, not of the record, and not of the Clients list.**

- The Clients list keeps every filter in the address except the name: a typed name is in no URL (#1829) and rides in the history entry's state (`clients/+page.svelte:183-193`, `goto(url, { state: { clientsName } })`, `:495`, `:613`), and the name field waits for Apply (`:522`). Back restores the state, and the field is drawn from `appliedName` (`:382`). The graders' fix ("keep the search in the URL") contradicts #1829; #1829 wins (a Client's name never goes in an address).
- The evidence script typed "Boyd" and never pressed Apply (`app/scripts/climb-evidence/acts.ts:862-864`: `fill('Boyd')`, a 1.2s wait, no submit), so nothing was applied. `listUrl` has no filter and `searchValueAtEnd: ""` is the unapplied field coming back empty, which is correct.
- The script then opened the **Client record** (`/clients/<id>`, picking `#details`, `#practice-questions`, `#notes`), not the Engagement record. 3a on this record was never gathered from the Clients list.

**How the next pack gathers 3a.** As Renata at 1280×800:

1. On the Clients list, type "Boyd" in the name field and press **Apply**; record the applied tag "Name: Boyd" and the list's rows. Also check "Mine" or a Doula filter that lives in the address, and record the URL.
2. Open "Millie Boyd" (the Client record), then press the Care card's link to her birth care (the Engagement record). Record both URLs.
3. Pick k = 3 sections on the Engagement record.
4. Press Back k + 2 times (k sections, the Engagement record, the Client record). Record each URL, and at the end the applied tag, the name field's value, the URL's filter, and which row has focus.

Proposed rubric 3a wording: "from the Clients list with a filter applied (Apply pressed), open Camille (Millie Boyd)'s Client record, then her care, then k sections: k + 2 Backs return to the list with its filter kept." The On call and Contracts runs open the Engagement record directly and stay at k + 1.

**4e (breadcrumb decline).** The decline holds "only if 3a passes" (brief baseline 21b); it is graded again on the new evidence. Nothing is built.

---

## 6. 3b: "Change days" has no Cancel; "Record a time out of reach" and Record payment's "Continue" drop focus to `body`

**Decision.**

- **"Change days"** (On call, a Doula's row): the in-place form gains "Cancel", a secondary small Button after "Save on-call days", that closes the form and returns focus to that row's "Change days" through `Button`'s `focusOnAppearing` (#2103's mechanism). Escape in the form does the same. The form's heading, "Change {Doula's name}'s on-call days" (an `h3`, `tabindex="-1"`), takes focus when it opens (rule in item 7).
- **"Record a time out of reach"**: on open, focus goes to the form's heading "Record a time out of reach" (`h3`, `tabindex="-1"`), not to `body`. The cause is the opener unmounting as the form replaces it, with nothing told to take focus. A gap's "Change" does the same: heading "Change this time out of reach" takes focus; Escape closes it as Cancel does.
- **Record payment's "Continue"** (`InvoiceSection.svelte`, the review step): the review step's heading ("Check the payment") takes focus when the step replaces the form; "Back" from it returns focus to the first field of the form.

**Files.** The On call pane (cluster C1, after extraction); `InvoiceSection.svelte` (cluster B2).

**Checks.** 3b and T9 ("a form, opened, takes focus and its Cancel returns it"), read as `acts.md` §1 reads them: opener, focus in, Cancel, Escape, focus back. 7f for "Record a time out of reach" (item 7's wording). **Hold still:** 1c and 1c' (the On call pane's first line and its mark), 8h (a row's small Button is the row's one action).

---

*Words in items 6, 9, 16 and 18 that name a heading, a Button or a field key: where the form already has one, the existing words stay; the words given here are for where it has none. Verify `Button`'s accessible-name prop (`ariaLabel` or equivalent) and the BFF's `details` keys for a Visit before building.*

## 7. T3, T9, 7f: forms put focus on their heading, not the first field

**What the records say.** For an in-place form, a disclosure and a dialog's form, the records say **the heading takes focus**:

- `docs/design/govuk-alignment.md` row 131 (#3033): "focus moves to the revealed heading and Cancel hands it back to the link, as #2103 does for every opener"; the Take off row: "focus moves to the heading".
- The walked rows of 2026-10-26 in the same file: "focus on the form's heading when it opens and on the `Notice` after each save" (twice, the Staff Engagement page among them).
- ADR-0021 adopts GOV.UK's decisions on focus; GOV.UK has no rule for an in-place form and avoids modals for forms.
- Two recorded exceptions put focus in a field: a form that is one answer, where the press is the start of writing: the Visit's note (#3030, `SwapEntry`; T3 passes on it today) and the reply (#3031, T4). DESIGN.md:354 puts focus "on the question" for the Birth outcome correction, which is a radio group's legend, the question's own heading.

No record sets a dialog's first focus. A native `<dialog>` opened with `showModal()` focuses its first focusable element unless something has `autofocus`; `Dialog.svelte` adds nothing, and the record's dialogs focus their heading through `Heading`'s `focusOnAppearing` (the Doulas dialog, `EngagementScreen.svelte:3068`).

**The rule, one for every form on the record.**

- A form that asks one thing that is typed, opened by pressing to write it (a Visit's notes, the reply, one Care Plan answer), puts focus in that field.
- Every other form, in place or in a dialog, puts focus on its heading (`tabindex="-1"`, through `focusOnAppearing`), and its first field is the next Tab stop. That covers Add a Visit, the gap form, Change days, Change the Draft Contract, Offer this work, Mark fee paid, the due date, Mark care complete, the Doulas dialog, Record, Refund and Reverse payment, and each in-place confirm (item 10).
- A refused save moves focus to the `ErrorSummary` (item 18); a save moves it to the status `Notice` (#2103).

The records win; nothing is rebuilt to put focus in a first field.

**Proposed rubric wording.**

- T3: "'Add a Visit' is beside 'Coming up', and its form's heading takes focus in ≤ 2, the first field the next Tab stop."
- 7f: "… ≤ 2 actions from arriving at 1280×800 (the line, then the act), stopped at the opened form with focus on its heading (a one-answer form: in its field), nothing saved."
- T9: unchanged ("a form, opened, takes focus").

**What is built.** Only the forms that today drop focus to `body` or leave it on the opener: item 6's three, plus a check that Offer this work and Mark fee paid focus their heading in the dialog, not the dialog's first focusable control (`OfferSection.svelte`, `DoulaFeeSection.svelte`).

---

## 8. 4a and craft C4: one right edge per pane

**Cause.** `RecordDetail.svelte:829` caps every direct child of a pane's section at `--measure` (65ch, about 650px at 1280) **except** `.frame`, `.column` and `.cards`. On call's Doula and gap rows are a `SummaryList` drawn as a column, so they run to the pane's edge (958px at 1280, 1108px at 1440) while the state block stops at 650; the Visits log is `.column` and spans the pane while its heading row stops at the measure; the Invoices table is a `.frame` at the pane's width (1108px) against its 681px `max-content`, with no `grows` column. The Care Plan's rows are capped at the measure, so their container never reaches the 44rem from which `SwapEntry` puts the question beside the answer (DESIGN.md:321): every question sits over its answer (shot `owner-full-record-care-plan-light-1280.png`).

**Decision: two pane widths, chosen by what the pane holds, one right edge in each.**

- **`--measure` (65ch) panes**, where every block is prose, a ruled block, a summary row or a form: On call, Birth outcome, Contract, Messages, Birth Plan, Offers, Doula fees, Details. Every block, summary rows and their Buttons included, is at most `--measure`. On call's rows (Doula, days, "Change days"; a gap's "Change" and "Clear") end at the measure, so each Button sits at the end of its own row, about 650px from the pane's left, not 1108. The Offers' and Doula fees' `StatusCard`s take `--measure` too (they are the pane's only blocks; today they are `.cards`).
- **Entry panes, `--entry-measure`** (a new token, `calc(13rem + var(--space-8) + var(--measure))`: the ruled entry's left column, its gap, and the note at the reading measure): Visits, Care Plan, Activity. Every block in these panes is at most `--entry-measure`: the heading row ("Coming up", "Add a Visit", "Last Visit"), the state line, every entry, "Show earlier Visits", the Activity kind filter and its day headings. At 1280 that is about 208 + 48 + 650 ≈ 906px, inside the 957px pane, so a Visit's note keeps today's width (about 650px, shot `owner-full-record-visits-light-1280.png`) and gains no lines. The token is always more than 44rem (13rem + 2rem + 65ch), so `SwapEntry` puts the Care Plan's question beside its answer wherever the pane is that wide.
- **Invoices**: the pane's right edge is its table's. The figures strip and the table sit in one `.frame` that is `inline-size: max-content; max-inline-size: 100%`; the figures strip spans the frame (its cells `isGrowing`), so its right edge is the table's 681px `max-content`. Below the table's width the table gives way to cards (unchanged, 4h).

**At each width.** At 1440 and 1280 the pane is wider than either measure, so each pane's blocks end at one edge (650px or about 44rem from the pane's left), with the pane's remaining width empty to its right. Below a 50rem split container the list is the page and the pane takes the full column; both measures are wider than the column at 768, 375 and 320, so every block spans the column and the two-column entries stack (their container is under 44rem).

**Files.** `RecordDetail.svelte` (the selector at `:829` becomes the two classes: a pane is `data-width="measure"` by default, `data-width="entries"` for Visits, Care Plan and Activity, passed on the `Section`; `.frame` keeps its `max-content`); `tokens.css` (`--entry-measure`); the On call, Visits, Care Plan and Activity panes drop `.column`; `InvoiceSection.svelte` (the frame). `--entry-measure` has two consumers from the start: this record's entry panes and the Client record's Notes and Activity panes (`clients/[clientId]/`).

**Checks.** 4a at 1440×900 per pane (`reads.md` §8's block widths): every block ≤ its pane's measure; the Invoices table ≤ `max-content` + 32px, with the figures at the same edge. Craft C4 alignment on every pane at 1280 and 1440. 8c (item 14). **Hold still:** 4h at 375 and 320 (no block wider than the column; `max-inline-size` only), the Client record's panes (same template: its Care cards are `StatusCard`s at the measure; its Notes take the entry measure), 8a (heading, state line and first row still on the first screen).

**Contradiction recorded.** The rubric's 2026-11-15 round-2 change let key/value rows span the main column because capping them left "a 300–400px empty band between the content and the facts column" (the founder's "not making efficient use of the horizontal space"). That was the facts-column layout. Since #3022 the list sits beside the pane and there is no facts column to leave a band against; rubric 4a as amended 2026-12-12 says "every other block … is at most `--measure`". The later record wins; no founder decision is needed. The empty width now sits at the pane's right, past the content, where the eye does not have to cross it.

---

## 9. T8: the strip's two Buttons are both named "Change"

**Decision.** The visible word stays "Change". Each Button carries `describedBy` pointing at its cell's label, as On call's Buttons already do, and an accessible name that names its fact: "Change the due date" and "Change the Doulas". `factAct` (`EngagementScreen.svelte:2964`) takes an `ariaLabel` argument; `Button` already accepts one. The care phase's "Mark care complete" names itself. "Give the due date" names itself.

**Checks.** T8 from the accessibility snapshot at 1280 and 375: "Change the due date", "Change the Doulas". T9's stop list reads the same names. **Hold still:** the stop count (7), the label in the visible strip.

---

## 10. 5a: acts that are not undone go on one press

**Pattern.** Each asks first **in place**, the pattern "Void this Contract" already has (#3033): the press swaps the control for a short block that says what the act does, the destructive Button that names the act, and "Cancel"; focus goes to the block's heading; Cancel returns focus to the opener; nothing is sent until the destructive Button. In place, not a dialog: DESIGN.md:354 keeps a one-line confirm of one act out of a dialog ("A one-line confirm of one act (Void, Write off) is not a form and keeps the in-place button"), and a dialog is for a short form of a few answers.

**A new shared molecule, `molecules/InPlaceConfirm.svelte`** (ADR-0018's bar: five consumers today, two of them already hand-rolled copies). Props: `heading`, `consequence` (one or two sentences), `confirmLabel`, `onConfirm`, `onCancel`, an optional `reason` field (for a Doula's ask to void), `error`. It focuses its heading on appearing and draws the destructive Button and "Cancel" in one `cluster-l`. Consumers: `ContractStatus.svelte` (Void this Contract, Ask to void, and the open-request Void), `InvoiceSection.svelte` (Void, Write off), `OfferSection.svelte` (Withdraw), the On call pane (a gap's Clear), `EngagementScreen.svelte` (Take off in the Doulas dialog, `:3078-3091`).

**Each act, its words.** `{Client}` is the Client's name as listed; `{amount}` the Invoice's amount.

| Act | Where | Heading | What it does (consequence) | Destructive Button |
| --- | --- | --- | --- | --- |
| Withdraw an Offer | the Offer card's ruled footer | "Withdraw this Offer?" | "{Doula} can no longer accept this work. You can offer it again." | "Withdraw the Offer" |
| Clear a time out of reach | the gap's row | "Clear this time out of reach?" | "{Doula} is counted as reachable again for these hours. Any cover named for these hours comes off." | "Clear it" |
| Void an Invoice | the Invoice's opened row | "Void {INV number}?" | "{Client} no longer owes this. The {amount} goes back to Not billed yet, so you can bill it again. Use this for a bill sent by mistake or for the wrong amount." | "Void this Invoice" |
| Write off an Invoice | the Invoice's opened row | "Write off {INV number}?" | "{Client} no longer owes this, and you stop asking for it. The {amount} stays billed: use this when you will not collect it." | "Write off {amount}" |
| Void this Contract, request open (Imani) | first on the Contract pane, beside "Decline" | "Void this Contract for good?" | the existing warning (`ContractStatus.svelte:12`), already drawn above both Buttons | "Void this Contract" |

Under the Invoice's Void and Write off pair, before either is pressed, one muted line answers the walkers' question (10d): **"Both mean {Client} owes nothing on it. Void if it was a mistake; write off if you will not collect it."** In the Refund and Reverse dialogs, the line under each heading: Refund, **"The money goes back to {Client}. The Invoice stays paid."**; Reverse, **"Use this when the money never arrived, like a check that bounced. {Client} owes this Invoice again."** (GLOSSARY.md's Invoice, Refund and reversal entries.) The row's Buttons keep their words, "Refund payment" and "Reverse payment".

**Checks.** 5a, read as `acts.md` §2 reads it: each press sends nothing, the block shows the words, Cancel sends nothing and returns focus; on Tamsin (Withdraw), Camille (Clear), Imani and Camille (Void, Write off), Imani (Void this Contract). 10c and 10d (Void vs Write off, Refund vs Reverse). 3b (each confirm's Cancel). **Hold still:** 8f (no red fill on the Contract pane until a person asks to go ahead; with Imani's request open the red Button beside "Decline" is already there and stays), T5 (Dee's reach to Record payment is unchanged), 4h (the confirm blocks wrap at 320).

**Contradiction.** Rubric 3b says "'Void' and 'Write off' are one press with no form (`InvoiceSection.svelte:676-678`, #271)", while 5a (amended by the orchestrator on 2026-12-12) says they ask first, and DESIGN.md:354's sentence (written under #3034, not reread for this call) reads both ways. #271's acceptance criteria name no confirm step and record no decision either way (rubric 5a). 5a is the later record and nothing recorded stands against it; it wins. Proposed rubric 3b wording: "'Void' and 'Write off' ask first in place (5a), with Cancel." DESIGN.md:354's sentence is rewritten (item 22).

---

## 11. T7/5c: Lena cannot read on Morgan Grier's record whether her fee is paid

**Where the BFF already serves it.** The contractor's own Offers inbox (`GET /offers`, `api/internal/offer/list.go:45-68`) carries `feePaid {amountCents, method, paidOn}` on an accepted Offer, read off the Fee Payment that stands against the fee on her Attachment (`:255`). The Engagement read serves `yourFee {amountCents, terms, acceptedOn}` (`api/internal/engagement/detail.go:124-133`, `readOwnFee` `:267`) with no payment. ADR-0008's money row gives a contractor "her own agreed fee only, on her Engagements" (`docs/adr/0008…:207`), and a Fee Payment is the record of paying that fee (GLOSSARY.md, Fee Payment), so it is hers to read.

**Decision.** `AgreedFee` gains `paid *FeePaid` (the same three fields as the Offers inbox, read with the same join on her open, granted Attachment; omitted until one is recorded; a reversed Fee Payment does not count). Under "Your fee" in the Contract pane (`yourFeeRows`, `app/src/lib/engagementDetail.ts`), the fee row reads:

- Value: "$450.00"; under it, "You accepted the Offer on Dec 12, 2026."
- A second row, "Paid": "$450.00 on Dec 12, 2026, by check" or "Not paid yet".

Her fee rows stand apart from the Client's Contract: they sit under a plain heading, "Your fee", with one muted line, **"What this Practice pays you for this birth. The Client's Contract is below."**, and the Contract's steps follow under "The Client's Contract". This answers "the fee you accepted on Dec 12" beside "Signed Oct 27": two agreements, two days.

**Lena's other questions.**

- **"On call from 37 weeks." beside her terms' "on call from 38 weeks":** the line is the Practice's on-call rule for this Engagement (`detail.onCallWindow`), and her own days are drawn on her row ("On call Wed Dec 23 to Wed Jan 13, 2027"). Her terms are free text written into the Offer (ADR-0008:206). The contradiction is in the demo seed: Morgan Grier's Offer terms say 38 weeks against a 37-week window. Fix the seed (`app/scripts/demo-practice.ts`), so the terms agree with the window; nothing on the record changes. A Practice can still write terms that disagree with its window; the rows show the days.
- **The Invoices pane shows a contractor days and status:** by design. ADR-0008's amendment on #2094: "the confined contractor reads … on her Engagements, each Invoice's dates and status with no money". The words change so the pane says whose bills they are: **"These are the Client's bills from this Practice. You see when each is due and where it stands, not amounts."** in place of "You see days and status, not amounts."
- **Another Doula's reason on a gap ("Her daughter's recital in Buffalo")**: by design as the form itself states it ("Owners, Admins and the Doulas on this birth can read it; the Client never does."). Not changed.

**Checks.** T7 and 5c on Morgan Grier at 375×740 as Lena: "Paid $450.00 on Dec 12, 2026, by check" on her record, from the Engagement read in her own responses (`reads.md` §10c), no money she may not read in any response. **Hold still:** T7's "no money the BFF refuses her" (`paid` is her own fee), Renata's Doula fees pane (`feepayment` unchanged), the Offers inbox.

---

## 12. 6d: Tamsin's marked On call line sinks below empty lines

**Cause.** `sectionOrder.ts:118-121`: On call is empty whenever the phase is not `on-call`, and `carePhaseOf` (`:64`) never returns `on-call` without a Doula, so the line carrying the #3106 mark ("no Doula on this work") sorts with the empty ones.

**Decision.** `SectionOrderInput` gains `isDoulaWanted` (intake or active work, no Doula on it, `canAddDoulas`: the same inputs `onCallLine` reads at `EngagementScreen.svelte:2129-2130`). When true, On call is not empty, so it keeps its place in the phase's table among the filled lines, above every empty one. It is not moved to first: that would change the pane Tamsin's record opens on, which no check asks for. The order still reads the Engagement read alone, so it is settled on first paint.

Scope: only marks the Engagement read knows. A mark from a pane read (a failed read, an unanswered thread, an overdue Invoice) does not reorder the list when it lands: reordering would move lines and fail 1a. Every phase table already puts Messages and Invoices above the sections that are empty, and a section with a mark there is filled by the Engagement read's own `has…` flags.

Proposed rubric 6d wording: "A line the Engagement read marks (the #3106 mark) is never sorted as empty; a mark that lands with a pane read does not move its line (1a)."

**Checks.** 6d on Tamsin at 1280 (`reads.md` §2): On call above every empty line. Unit tests in `sectionOrder.spec.ts`. **Hold still:** T2 and 6a (the marks), Camille, Grace, Imani, Mira and Jamie's orders (unchanged: each has a Doula or is ended).

---

## 13. T4: the docked reply row covers the newest Message's last 43px at 375×740

**Decision.** `MessageThread.svelte`: the thread's end reserves the docked row's height (`padding-block-end` equal to the reply row's block size, read from one custom property the row sets, `--reply-row-block-size`), and the newest Message carries `scroll-margin-block-end` of the same value. "Message the Client" scrolls the newest Message into view with `block: 'end'` before it focuses the field with `preventScroll`. Both the newest Message and the field are then wholly on screen.

**Checks.** T4 at 375×740 as Priya: the newest Message's bottom ≤ the reply row's top. T9: a focused control in the thread is never under the docked row (WCAG 2.2 Focus Not Obscured, the cross-cutting check). **Hold still:** the Thread Convention (DESIGN.md:213: no inner scroll region), T4's one action.

---

## 14. 8c: Care Plan 2097px, Visits 1866px at 1440×900

**What makes each tall.**

- Care Plan: every question sits over its answer because the rows are capped at the measure (item 8); each row also carries a 44px pencil Button; every unanswered question holds an "Add" Button on a line of its own.
- Visits: each entry puts "Change" and "Reassign" (44px Buttons) on a line under its note; with six entries that is six button rows.

**Decision. Nothing is hidden.**

- Care Plan: the entry measure (item 8) puts each question beside its answer from 44rem, a line saved per answered question. The pencil Button sits at the end of the answer's first line, at the Desk Density Rule's row target (`--row-target-min`, DESIGN.md:270) with a fine pointer and 44px when any input can tap. An unanswered question's "Add" sits in the answer column on the question's own line.
- Visits: an entry's acts move into its left column under the day, type and Doula, which has room (shot `owner-full-record-visits-light-1280.png`): "Change" (or "Write notes") and "Reassign" as link-variant Buttons, each with `describedBy` naming the Visit's day. The note column holds only the note.
- Neither pane gains a disclosure. The Earlier run is unchanged ("Show earlier Visits" pages the read, item 2).

**Checks.** 8c on Camille at 1440×900 (`reads.md` §8): each section's page ≤ 1800px. Verify at build against that budget; if Care Plan still exceeds it, the measured overrun is brought to this call, not hidden. **Hold still:** 8d (every Care Plan question on the page; "Add" or the pencil 2 actions from the pane), T3 (the note's Change or Write notes still puts focus in the note's field), 4h (below 44rem the entry stacks, Buttons at 44px), T9 (the acts stay in drawn order).

---

## 15. 8i and craft C4: a Doula's 10 lines end at 854px at 1280×800

**Measured from source.** A line is `min-block-size: var(--hit-target-min)` (44px) with `padding-block: var(--space-2)` and a 1px rule (`RecordDetail.svelte:755-766`). At 1280, `--space-2` is about 10.2px (`clamp(0.5rem, 0.45rem + 0.25cqi, 0.75rem)`), and the body size about 17.8px at a 1.55 leading, so a line is 27.6 + 20.4 + 1 ≈ 49px. The 50rem container block (`:842-871`) never sets `--row-height`, though its comment and DESIGN.md:316 say lines are the row height beside the pane. Priya's list top is about 854 − 490 = 364px.

**Decision.** In the 50rem block, beside the pane, a line is exactly the row height: `block-size: var(--row-height)` with `padding-block: 0` and the name on one line (it already fits 13rem). `--row-height` is 2.5rem (40px) with a fine pointer and 45px when any input can tap (`tokens.css:242`, `:420-424`). Ten lines: 364 + 400 = 764px ≤ 800. Where the list is the page, lines stay at 44px plus the rule.

After item 1, the strip is two lines tall instead of three at 1280, which lowers the list's top by about 27px: 764 − 27 ≈ 737px. With a coarse pointer (a touchscreen laptop), 364 + 450 = 814px; that is accepted where any input can tap, because 44px is the floor (DESIGN.md:270); 8i is read with a fine pointer.

DESIGN.md:316 says the row height is "(2rem)"; the token is 2.5rem. DESIGN.md is corrected (item 22).

**Checks.** 8i in Priya's session at 1280×800 (`reads.md` §10a): the list's bottom ≤ 800. Craft C4 (the list's rhythm). **Hold still:** 4h (44px lines at 375 and 320, where the list is the page), 8b (the On call and Birth Plan lines on Priya's 375 screen), 1a (the loading frame's lines take the same height, `pendingLines` × row height), the Client record's list (same template; its 5 or 6 lines get shorter, nothing else).

---

## 16. 8e (one grader): Ingrid's empty Messages and Contract panes are 3 and 4 line boxes

**Decision.** An empty pane is the heading, one sentence and its start control:

- Messages, none: **"No Messages yet."** then the reply row (the start control for Messages, #3031). The thread's day separator and any spacer before an empty thread are not drawn.
- Contract, none: **"No Contract yet."** with "Start the Contract" on the same line for a reader who may (`EmptyState`'s `action`, as Visits does). Any second sentence goes.

Verify at build which line boxes are extra (read Ingrid's two panes in `reads.md` §8 or the shots `owner-empty-record-*`); the rule is heading plus 2.

**Checks.** 8e and 10b on Ingrid at 1280. **Hold still:** T4 (the reply row on a thread with Messages), 10b's "says what it waits for".

---

## 17. T10: a refused Doula fees read and a refused Client read

**Decision.** Both panes take the record's one failed-read state, `loadFailure` (`EngagementScreen.svelte:3226`): "We could not load {what}." and "Try again".

- **Doula fees refused** (`DoulaFeeSection.svelte` and the route's `doulaFeesState`): **"We could not load the Doula fees."** with "Try again", in place of "No Doula on this work has an agreed fee."; `doulaFeesLine` already returns the failed state from `readOf(doulaFeesState.error, …)` (`:2177`), so the line's red mark ("Doula fees, could not be read") follows once the pane stops treating an error as an empty list. The section stands while `detail.hasDoulaFees` says a fee exists (#2492), so the line does not vanish on a refusal.
- **The Client's read refused** (`loadClientRecord`, `:2614`, swallows the error): Details draws **"We could not load the Client's details."** with "Try again" (which calls `loadClientRecord` again) in place of a card with the email and phone missing. The Details line already turns red (`:2186`). The header's call link stays off (no number to call).

**Checks.** T10 for each of the twelve reads, from the walk's refused shots and live at 1280: the pane's words, "Try again", the line's red mark; every other pane stands. **Hold still:** T8 (the line's accessible name "Doula fees, could not be read"), 8g.

---

## 18. 9b: a refused save loses what was typed and names no field

**How the record handles it already, where it does.** The due date, Mark care complete, the Doulas and the gap form use `FormSubmission` with an `ErrorSummary` and each field's `errorFor(id)`, mapping the BFF's `details` keys to field ids (`gapFieldIds`, `:2214-2221`; `docs/api-design.md`'s error structure: `code`, `message`, `details` keyed by field). The Client record (#2754, govuk-alignment row 138, amended 2026-12-11): "a refused save stays on the question with the `ErrorSummary` focused and the typed value kept."

**Decision.** Add a Visit, a Visit's notes, and a Care Plan answer take the same shape:

- Each form's state is kept on a refusal (no reset before the response; the date, time and notes stay as typed).
- A 400 with `details`: `ErrorSummary` (focused on appearing) lists each field the BFF named, in the form's field order, each linking to its field; the field shows its message under its label. Field ids for Add a Visit: `scheduledAt` → the date field, `staffId` → the Doula question, `notes` → Notes. A 400 with no `details` puts the BFF's own `message` in the summary, linked to the first field.
- A 403: a `Notice` (error) with the BFF's message, focused, above the Buttons; the form stays open with what was typed.
- "Check what you entered." is never the whole message: the summary's heading is "There is a problem" (GOV.UK's Error summary, `ErrorSummary`'s default) and its lines are the BFF's words.

Record payment, the due date dialog, the gap form, Offer this work and Mark fee paid already use `FormSubmission`; the pack did not reach their BFF refusal (its values tripped the browser's checks, `evidence-pack.md`). The next pack sends values that pass the page's own checks and are refused by the BFF (item 21's pack list).

**Files.** The Visits pane and the Care Plan pane (cluster C2).

**Checks.** 9b, read as `acts.md` §6 reads it: after a 400 and a 403 on each form, `typedStillThere` holds the typed values, the summary or Notice has focus, and the named field carries its message. **Hold still:** 3b (Cancel still returns focus to the opener), T3 (a save still updates in place).

---

## 19. 10d: the words walkers asked about

| Term | GLOSSARY term? | Decision | Words |
| --- | --- | --- | --- |
| "Care phase" (strip label) | No; the founder chose it (#3040, "Cells: Care phase"); the Client record's strip says "Care" (DESIGN.md:323) | **Founder decision needed**: rename to "Care", matching the Client record (recommended), or keep | Build that does not wait: the label stays "Care phase". |
| "Mark care complete" | No; rubric T9, 3b and 5a name it | **Founder decision needed** for the label (recommended: "End care"); a hint is built now | Build that does not wait: the label stays. The dialog's first line, before its question: **"Do this when your work with {Client} is over, after the last postpartum Visit."** The Button carries the same sentence as its `describedBy`, so a screen reader hears it before pressing. |
| "Gap in on-call cover" (Activity) | No; the On call pane says "a time out of reach" | Use the pane's words | **"Time out of reach recorded: {Doula}, {day, from} to {until}"**; changed: **"Time out of reach changed"**; cleared: **"Time out of reach cleared"**. Verify at build whether the words live in `api/internal/engagement/activity.go` or `activityLedger.ts`, and change them there. |
| "Void" vs "Write off" | Yes (Invoice entry) | A hint line (item 10) | "Both mean {Client} owes nothing on it. Void if it was a mistake; write off if you will not collect it." |
| "Refund payment" vs "Reverse payment" | Yes (Refund entry) | A line in each dialog (item 10) | as item 10 |
| "Terms" on an Offer | ADR-0008 uses the word; Dee asked | The disclosure reads as a thing to press | Summary words **"Read the terms"**; opened, the terms text as now. |
| "INV-0036" | By design | No change | The Invoice's number is on the bill the Client holds and on a check's memo line; the column is headed "Invoice". Not a hint. |
| "The Practice never learned what happened" (outcome unknown) | No | Plainer, inventing no fact (the string is in `app/src/lib/engagementDetail.ts`) | **"Not known how the pregnancy ended."** |
| "Ask to void this Contract" (Priya, Lena) | By design that a Doula may ask (ADR-0008 write table; rubric T7) | Name who decides | Link **"Ask an Owner or Admin to void this Contract"**; the disclosure keeps the warning that says what voiding does. |
| "Engagement" on the Contracts list | GLOSSARY's internal term; 2a forbids it in copy | Replace | Contracts list intro: **"Each Contract you can open, and where it stands. A row opens the care it belongs to."** (`practices/[practiceId]/contracts/+page.svelte`) |
| "Care Plan" beside "Birth Plan" (Lena) | Both are GLOSSARY terms | By design; the Care Plan's first line already says "Only Staff see this; {first name} never does." | none |
| "Owed" to a contractor (Lena) | — | item 11's Invoices line says whose bills they are | as item 11 |

**Checks.** 10d on the next walks (no walker asks the meaning of these words), 2a (a case-insensitive find for "Engagement" on the record and, for the Contracts list, its own rubric), the copy spec gates (`copy.pronoun.usage.spec.ts` and friends). **Hold still:** T9's stop names (unchanged until the founder decides the two labels), T8, 5a ("Mark care complete" is not undone, so no line says it can be).

---

## 20. Walk findings

**(a) "The Visit for Priya Raman is saved." on Millie's record.** A defect: the message names the Visit's Doula where the reader expects the Visit. Words: **"Visit saved: {day, time}."** (or **"Visit saved. Not yet scheduled."**). Visits pane, cluster C2.

**(b) The Care Plan answer's save has no visible confirmation.** A defect: "Saved: …" is in a visually hidden region. The saved row shows a status `Notice` under it, **"Saved."**, focused (#2103: a save's Notice keeps focus), until another row is opened. Care Plan pane, cluster C2.

**(c) One reply turns the thread's first line to "Answered." and clears the mark.** Clearing the mark is right: a Staff reply answers the thread (GLOSSARY.md, Message, "unanswered"; T4 asks for it). The word is too short to read alone. First line after a reply: **"You answered {day, time}."** for the reader's own reply, **"{Staff name} answered {day, time}."** otherwise. `MessageThread.svelte` (cluster B3) with the first line's words from the route.

**(d) Priya is told "Nobody on call tonight: Priya Raman cannot be reached…" about herself and offered "Bethany covers tonight".** The first is copy: where the Doula out of reach is the reader, **"Nobody on call tonight: you cannot be reached until {day, time}."** The cover Button stays where the BFF lets a Doula on the birth name cover (verify at build from the gap handler's rule in `api/internal/oncall/gap_handlers.go`; if it refuses Priya, the Button is not drawn for her, 5b); its words stay. On call pane, cluster C1.

**(e) "Signed Oct 17 by Camille Boyd" while every other place says Millie.** Not a name error: the signed stamp carries the full legal name typed to sign (`contract.go:70-72`, #2104), which is evidence. The words say it is the signature: **"Signed Oct 17 as Camille Boyd"**. `ContractStatus.svelte` (`stampThisYear` for the signed step only).

**(f) The void confirm's Buttons land at y=819 of 800 at 1280×800, and the page scrolls the name away.** On reveal, `InPlaceConfirm` focuses its heading with `preventScroll` and then scrolls its own block with `scrollIntoView({ block: 'nearest' })`, which moves the page only as far as the Buttons need (about 40px here), so the name at the top (h1 top 159) stays on screen. Checked by 8f and 8a's "never scrolls the name off".

**(g) "Offer this work" has no fee field; its Send and Cancel are cut off and scroll inside the dialog.** The fee is asked once a contractor is chosen, because an employee is never offered a fee (the Offer's CHECK; `OfferSection.svelte:157-160`): not a defect. The question's hint says so: **"Choosing a contractor asks for the fee."** The cut-off Buttons are a defect: `Dialog.svelte` keeps its action row (the form's last `cluster-l` of Buttons) visible at the dialog's bottom (`position: sticky; inset-block-end: 0` on a surface-colored row with a hairline above) while the body scrolls. Consumers: every form dialog (Offer this work, Record, Refund, Reverse, Mark fee paid, the due date, End care, the Doulas). Cluster B2.

**(h) Reese Bishop's Doula fees lists only Lena though Joss is on the work.** A Doula fee is the fee a contractor accepted on an Offer (GLOSSARY.md, Fee Payment; ADR-0008); a Doula with no Offer fee has no card. Verify at build that Joss's Attachment carries no fee (Joss's employment type is not visible in `demo-practice.ts`'s roster lines). If so, not a defect, and one muted line under the cards says why: **"Only a fee agreed on an Offer is listed here. {Names} have no agreed fee on this work."** (the Doulas on the work who hold no fee). If Joss does hold a fee, it is a defect of the fees read and comes back to this call. `DoulaFeeSection.svelte`.

**(i) Add a Visit asks only a date and time, with no type and no Doula.**
- The Doula question: #3128 (closed) decided Add a Visit draws "Who is this Visit for?" only when it has an answer besides the reader's own. Lena and Priya each have one answer, so no question: that stands.
- #2420 (open): whether the question opens on the Engagement's own Doula for an Admin who is not a Doula. Not this call's; the form follows ADR-0055 (nothing chosen) until it is decided.
- The type and a note at add: #2992 (open) put it to the founder: "These are what a Visit is for a Doula at a birth, which is the founder's call." **Founder decision needed.** Recommendation: Add a Visit asks the type as a required radio question with nothing chosen ("Prenatal", "Birth", "Postpartum"; ADR-0055) and offers Notes, optional, so a Doula at a birth can add tonight's Visit and write on it in one form. Build that does not wait: the form is unchanged except item 18's refusal handling and item 7's heading focus.

**(j) "Write notes" on another Doula's Visit lets Lena move that Visit.** ADR-0008's write table gives a Doula Visit writes on every Engagement she is attached to (`docs/adr/0008…:235`), and holds back only naming someone else (`:13`). Verify at build that the Visit update handler (`api/internal/visit/`) accepts Lena's change of the date on Marisol's Visit; T7 reads the BFF, so the pack records that response. If it accepts, not a defect and nothing changes. If it refuses, the form drawn for her holds only what the BFF accepts (Notes), and the opener keeps "Write notes".

**(k) At 375, picking a section scrolls the header half off (scrollY 338) though #3232 was to stop that.** #3232 fixed the desk path; the narrow path still runs `.split-back.scrollIntoView({ block: 'start' })` (`RecordDetail.svelte:284-285`). When the list is the page and a line is picked, the page scrolls so the record's header top is at the viewport's top (the `h1`'s top, less the top bar), not the pane's Back link; with the list replaced by the pane directly under the header, the Back link and the pane heading follow the header. If the page is already at that position or above, nothing scrolls. Checked by the founder's rule in 8a, read at 375×740 too: after picking each line from a list scrolled to its end, the `h1` is on screen. **Hold still:** T1 (the Birth Plan's part still opens with its answer on screen; the part's own open is what scrolls), the Client record (same template; same behavior).

**(l) Activity's current kind filter looks like the other three links, and the links wrap raggedly at 375.** The current filter takes `aria-current="true"` and the list's current style (DESIGN.md:316's current line: `--color-surface-container` fill, primary ink, no underline), and the four links are one `cluster-l` with `--space-2` gaps that wrap whole links. `ActivityLog.svelte` (cluster B3). Craft C3 and C4.

**(m) The strip wraps "Bethany / Kroll" with Change on a third line while the Pregnancy cell has room.** `RecordFacts`' Pregnancy cell is `flex: 3 1 28rem` and the Doulas cell `flex: 1 1 16ch` (`RecordFacts.svelte:157-163`). The Doulas cell's basis becomes its content's (`flex: 1 1 auto`) with the names unbroken per name (`white-space: nowrap` on each name, the list comma-joined), and the Pregnancy cell's basis drops to `22rem`; the act stays after the names on the same line when it fits. Cluster B1 (the molecule) with item 1's two-line hold. Craft C2/C4.

**(n) An expired Offer's strip is red (one grader, 4d).** One Meaning Per Hue: red is late or failed (DESIGN.md:215). An Offer that expired unanswered is neither; it is over with no act needed: the neutral hue, like Withdrawn and Declined. `OfferSection.svelte`'s state-to-tone map (or `StatusCard`'s, wherever "expired" is mapped). Checked by 4d.

**(o) Priya with no signal reads the Invoices figures with nothing saying money needs a connection.** ADR-0059 (`:55`, `:84`): "Payments and invoices refuse with no signal, with position 5's words", and "No 'You are offline' banner". So: the Invoices read is never kept on the device; an Invoices read made with no signal draws the pane's failed state in position 5's words, **"We could not reach the service. Check your connection and try again."**, with "Try again", and the line's red mark; a money act pressed with no signal refuses in the same words. Verify at build from `reads.md` §11 where the figures Priya read came from: if from device storage, that is the defect (remove Invoices from what is kept); if from a read made before the signal dropped, they stand, and only the acts refuse. `InvoiceSection.svelte` (cluster B2).

---

## 21. Craft C2 and C3: what is true today, and what the next pack measures

**C3, the surfaces the page did not draw: built, unmeasured.** `app/src/lib/styles/base.css:150-176` sets the selection (a primary tint under the page's text), the caret (`--color-on-surface`), thin scrollbars from the palette, a stable gutter, and the link underline at `0.2em` offset and 1px; the focus ring is `--focus-ring-width` 2px with `--focus-ring-offset` (`tokens.css:282-283`), drawn by each control. Both themes follow from the palette. Nothing is built.

**C2, the same role styled the same way on 3 Staff screens: likely one divergence.** `RecordDetail.svelte:733-738` sets `--text-body-sm-size`, `--text-label-size` and `--text-meta-size` to the body size inside the split grid, so a pane's meta text (a Visit's day line, an Activity time) is drawn at the body size while a list's meta is 16px (DESIGN.md:240). Verify in the pack; if it differs, the decision is: the override stays for the section list's lines only (which must match the pane's body text) and is taken off the pane, so meta is meta on every screen.

**The next pack measures, in a 1280×800 frame, light and dark:**

- C2: `getComputedStyle` font-family, size, weight, line-height and letter-spacing for the page title (`h1`), the section or pane heading (`h2`), a subheading (`h3`), body text, a label (`dt`), meta (a date in a ledger), a Button's text and a link, on **the Engagement record** (Camille), **the Client record** (Millie Boyd), and **the Invoices list** (a climbed list with a `DataTable`). A table: role × screen, with any cell that differs named.
- C3: on the Engagement record in both themes, `caretColor` and `scrollbarColor` on `:root`; a screenshot of a selected sentence in a pane; a link's `textUnderlineOffset` and `textDecorationThickness`; a focused Button's and a focused line's outline color, width and offset; and the focus ring's contrast against its surface.
- Also gathered for this round's gaps: 1a at 375×740 and each read held alone in a warm tab, with `visit-assignees` held alone (item 1's check); 9b on every form with values the page accepts and the BFF refuses (item 18); 9c by refusing the real next page of Messages and Activity (scroll or press past the held rows so a request is sent); 3a by item 5's route; 5b, Priya's strip acts (the due date's Change, End care) read against the BFF's own refusals or grants for her; Lena's 3b "Request void" on an Engagement where she holds a signed Contract; the portal check for what a Client never sees.

---

## 22. Stale documents: replacement text

**`DESIGN.md:171`, the signature paragraph** (craft C5 reads it). Replace its second sentence on:

> The Staff app's signature component is the activity ledger (PRODUCT.md, Positioning item 4): who did what and when. On a record (the Engagement record and the Client record) it is a log by day: a day heading in the Practice's zone (Today, Yesterday, the weekday, "Nov 19", the year once it is not this year), then each entry's sentence, who did it and the clock time, every time a `<time datetime>` carrying the instant (#3038), narrowed by kind as the BFF serves it. The Practice overview and the Activity screen still draw the earlier shared columns (`activityLedger.ts`) until #3058 settles whether they follow the log by day or say why they are tables. A list is not a record, so the Clients list carries none by design. [the due strip sentences stay as written]

**`DESIGN.md:316`** ("Lines are `--row-height` (2rem)"): replace "(2rem)" with "(40px with a fine pointer, 45px when any input can tap)".

**`DESIGN.md:354`**, the sentence on Void and Write off: replace with "Voiding or writing off an Invoice is one act with no fields, so it is not a dialog: it asks first in place, saying what it does, with the destructive Button and Cancel (`InPlaceConfirm`, the same as voiding a Contract)."

**ADR-0022, the relative-time paragraph** (`docs/adr/0022…:38`). Add an amendment under the 2026-10-24 one, leaving the original text as recorded:

> **Amended, 2026-12-09 ([#3038](https://github.com/markgoho/doula-cloud/issues/3038), the founder's decision A1):** on a record's Activity, which is a log by day, the day is said once, in its heading (Today, Yesterday, the weekday under seven days, "Nov 19" beyond, with the year once it is not this year), and each entry carries its clock time alone ("4:40pm"). No entry there reads "12 minutes ago" or "2 hours ago": the heading already says the day, and a relative time beside it would say it twice. Every time is still a `<time datetime>` carrying the exact instant, which this ADR never gives up. The relative times above stand on any ledger that is not grouped by day.

**The surface brief** (`.impeccable/surfaces/practices-practiceid-engagements-engagementid-page-svelte.md`).

THESIS:

> The category standard for a record page, executed at the craft level of Linear, Stripe Dashboard and GOV.UK services (ADR-0063): a header that says who and where the care stands, the record's sections as a named list, one line each with its icon and a mark only where someone must act or something is late (#3042), and the picked section open in a pane beside it, with nothing out of place. It reads as the climbed lists' product: same top bar, title, `SummaryList`, `DataTable`, `StatusCard` and Badge hues. (Arrangement B, the founder's choice of 2026-12-07, #3022; it replaced the facts column and "Jump to".)

STORY:

> Priya, in a corridor, opens Camille's record on her phone and reaches the Birth Plan's answers before the nurse finishes the question (`journeys/employed-doula.md:12`). Renata opens the same record at her desk and, without scrolling, reads where the care stands: the care phase, how far along and when the baby is due, who is on it, and a mark on each line where someone must act (nobody on call tonight, a Message waiting, a Draft not sent, a bill overdue); tonight's answer, the next Visit, the Contract's state and what is owed are each one press away, the first line of their pane. Dee reads the money and records what came in. Lena reads her own fee, its terms and whether it has been paid. Anyone asked "how did this come to be?" answers from the Activity, the record's signature (ADR-0063:28).

FIRST VIEWPORT:

> The Client's name with the header's two moves beside it, "Message the Client" with its `chat-circle` icon and, with a number on file, the number to call (#3040); under them the ruled strip: Care phase; Pregnancy (weeks, on call from or since from a 34rem strip, due, over the 42-week line) or Born with how long postpartum; the Doula(s); each with the act that changes it beside it (Mark care complete, the due date's Change, the Doulas' Change, #3039). Under the header, from a 50rem container, the section list on the left, 13rem wide, each line a Phosphor `light` icon and the section's name at the row height, a 20px mark at its end only where someone must act (the amber `warning`) or something is late or could not be read (the red `warning-circle`), and the phase's first section open in the pane beside it, with its heading, first line and first row in view at 1280×800. A Doula's 10 lines are all on the 1280×800 first screen; an Owner's 11 or 12 may run past it. Details (the Client's contact card, Birth | Postpartum, the note when work started) is the last section. Below the container the list is the page at 44px lines, and a line opens its section alone with a Back link named for the Client. At 375×740 the header and the list's first lines, On call and Birth Plan, are on the first screen (PR-G10, `journeys/employed-doula.md:169`).

---

## Build clusters

Files do not overlap between clusters that run at the same time. `EngagementScreen.svelte` is 4,700 lines and items 2, 6, 7, 14, 18 and 20a–d each touch its On call, Visits and Care Plan panes. **Decided now, not later:** before the route's builds, its On call pane and its Visits and Care Plan panes move into route-local components, so three builders can work at once and each pane is a file a reviewer can read. Route-local (`engagements/[engagementId]/`), not `lib/components/`: each has one consumer (ADR-0018's bar for a shared component is not met).

**Order.** A, B1 and B2 and B3 and E can start at once. C0 starts at once and must land before C1, C2 and C3. C2 needs A's Visits read shape (item 2) to land first, or builds against the new type in the same PR as A's Visits change. C3 needs B2's `InPlaceConfirm` (Take off) and A's Drafted, paid and pastDoulas fields. D's pack runs after every cluster has landed.

| Cluster | Files | Decisions |
| --- | --- | --- |
| **A. BFF (Go) and the app's API clients** | `api/internal/visit/list.go` (+ tests); `api/internal/contracts/contract.go` (`writeContract`, `ContractResponse.Drafted`) (+ tests); `api/internal/engagement/detail.go` (`AgreedFee.Paid`, `pastDoulas`) (+ tests); the app's API client modules and types for the Visits page, the Contract and the Engagement detail in `app/src/lib/` (not `engagementDetail.ts`, which is C3's) | 2 (read shape), 3 (pastDoulas), 4, 11 (paid) |
| **B1. Record template, strip and entry** | `app/src/lib/components/templates/RecordDetail.svelte`; `molecules/RecordFacts.svelte`; `molecules/SwapEntry.svelte` (item 14's acts in the left column, shared with the Client record's Notes); `app/src/lib/styles/tokens.css` (`--entry-measure`); new `app/src/lib/recordNames.svelte.ts` and its writers in the Clients list, Client record, Contracts list (with item 19's intro line), On call list, Schedule and Invoices list | 1 (template side: title while loading, `pendingFactLines`, the reserved call-link box), 8 (pane widths), 14 (entry acts), 15 (row height), 19 (Contracts list line), 20k, 20m; 21's C2 meta override if the pack confirms it |
| **B2. Money, offers, confirms, dialog** | new `molecules/InPlaceConfirm.svelte`; `molecules/ContractStatus.svelte`; `organisms/InvoiceSection.svelte`; `organisms/OfferSection.svelte`; `organisms/DoulaFeeSection.svelte`; `molecules/StatusCard.svelte` (if the expired hue lives there); `Dialog.svelte` | 4 (Draft step), 6 (Record payment's Continue), 7 (Offer and fee dialogs' heading focus), 8 (Invoices frame), 10, 17 (Doula fees failure), 19 (Terms, Ask to void, void and refund words), 20e, 20f, 20g, 20h, 20n, 20o |
| **B3. Thread and Activity** | `MessageThread.svelte`; `ActivityLog.svelte` | 13, 20c (thread side), 20l |
| **C0. Extraction (no behavior change)** | `EngagementScreen.svelte` → new `engagements/[engagementId]/OnCallPane.svelte`, `VisitsPane.svelte`, `CarePlanPane.svelte` | none; the existing specs pass unchanged. State and loaders stay in `EngagementScreen.svelte` (the header's acts call `loadVisits` and `loadOnCall`, `:1335`, and `lineStates` reads their state, `:2112`); each pane takes its state as props and its acts as callbacks, and owns only its forms' local state |
| **C1. On call pane** | `OnCallPane.svelte` | 6 (Change days Cancel, gap form focus), 8 (measure), 10 (Clear, via `InPlaceConfirm`), 20d |
| **C2. Visits and Care Plan panes** | `VisitsPane.svelte`, `CarePlanPane.svelte` | 2 (render from `upcoming`/`items`), 7 (Add a Visit heading), 14, 18, 20a, 20b |
| **C3. The route's header, Details, wiring and order** | `EngagementScreen.svelte` (what remains), `+page.svelte`, `sectionOrder.ts` (+ spec), `sectionLines.ts`, `PregnancyLine.svelte`, `engagementDetail.ts` (`doulaSummaryItem`, `yourFeeRows`) | 1 (strip acts from the read alone, `minLines`, placeholder words, `knownName`), 3, 9, 11 (Your fee rows and words), 12, 16, 17 (Details failure), 19 (Care, End care, outcome-unknown words), the Activity entry words if they are app-side |
| **D. Seed and evidence** | `app/scripts/demo-practice.ts` (Morgan Grier's terms); `app/scripts/climb-evidence/acts.ts`, `reads.ts`; `app/scripts/walk-engagement-record.ts` if a state needs it | 5 (the 3a route), 11 (seed), 21 (the pack list) |
| **E. Documents** | `DESIGN.md`; `docs/adr/0022…`; the surface brief; `docs/design/govuk-alignment.md` (the focus rule and `InPlaceConfirm` rows); the Activity words if they live in `api/internal/engagement/activity.go` (then this cluster owns that file; A does not touch it) | 7 (record the rule), 10 (DESIGN.md:354), 15 (DESIGN.md:316), 19 (Gap words), 22 |

Rubric wording the orchestrator decides (proposed, not built): 1a (cold load), 1b (on-call words from 34rem), 3a (k + 2 Backs from the Clients list, Apply pressed), 3b (Void and Write off ask first), 6d (marks the Engagement read knows), T3 and 7f (heading focus), T9 ("End care").

## Founder decisions needed

1. **The strip's "Care phase" label and the "Mark care complete" act (#3040 chose them; walkers asked both).** Recommendation: "Care", matching the Client record's strip, and "End care". Build that does not wait: both labels stay; the dialog's first line and the Button's description say what it means (item 19).
2. **What Add a Visit asks (#2992, open; #2420, open).** Recommendation: ask the type as a required radio question with nothing chosen, and offer an optional Notes field, so a Doula at a birth adds tonight's Visit and writes on it in one form; leave #2420's default to its own ticket. Build that does not wait: the form keeps its one date field, with item 7's heading focus and item 18's refusal handling.

## Judged not a defect, with the record

- "On call since" hidden at 375: #3040.
- Back losing the Clients search: the evidence never pressed Apply and opened the Client record (`acts.ts:862-875`); the name rides in history state by #1829.
- Lena's Invoices pane showing days and status: ADR-0008, #2094 amendment (words changed only).
- "Write notes" letting Lena move a colleague's Visit: ADR-0008's write table (`:235`).
- Reese Bishop's Doula fees listing only Lena: a Doula fee is a contractor's (GLOSSARY.md, Fee Payment); one line added.
- "Offer this work" with no fee field before a contractor is chosen: the Offer's employment-type rule (`OfferSection.svelte:157-160`); a hint added.
- "Signed … by Camille Boyd": the typed legal signature (#2104); "by" becomes "as".
- One reply clearing the Messages mark: T4 and GLOSSARY's unanswered rule; the words change.
- Focus on the heading of a form: govuk-alignment rows 131 and 138 (#2103, #3033); the rubric's wording changes, not the build.
- "INV-0036": the bill's own number.
