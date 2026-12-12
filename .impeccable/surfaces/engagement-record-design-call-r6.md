# Engagement record, second climb: design call after round 1 (r6)

Read against: the rubric (`.impeccable/rubrics/engagement-record.md`, as amended 2026-12-12), `craft.md`, round 1's report (`critique/2026-12-12T11-12-36Z__…-r1.md`), graders A, B and C, the walks of Priya, Dee and Lena (`critique/engagement-record-2-round-1/`), the evidence pack there, and the source at `ffa7b6e8`. Round 1 scored 33/40 and 17/20; the target is 38 and 18, so every failed check below is closed by a build, by evidence the next pack gathers, or by a decline written where the rubric tells graders to look (the surface brief's Category baseline).

Copy follows the Voice section of `docs/design/brief.md`: "you" for the reader, no third-person pronoun, American English, a line a doula would say aloud. Words in quotes are exact. "Verify at build" marks a cause read from source that the builder confirms with the named check before changing code. Add a Visit's fields are not decided here (#2992, #2420).

---

## 1. T7 / 5c: what the BFF grants Lena on Morgan Grier, act by act

**Rule.** ADR-0008's write table (`docs/adr/0008-…md:233-235`): a contractor writes "Engagements, Visits, Messages, Plan Instances, Contract actions" on the Engagements she is attached to; the Visit rows (`:258-262`): a contractor sets or clears any Visit's date and writes its notes on her attached Engagements, names only herself on a Visit, never a colleague. Reach is `staffauth.AttachingWrite` on each write route (a contractor not attached gets the read gate's 404); who-for is each handler's own rule.

| Act drawn for Lena | Handler and rule | Answer | Decision |
| --- | --- | --- | --- |
| "Write notes" / "Change" on Marisol's Visits (date and notes) | `visit/schedule.go:50` `ScheduleHandler`, `visit/notes.go:42` `NotesHandler`, mounted attaching (`visit/mount.go:74`, `:77`); no role check beyond reach, by design (`schedule.go:46-49`) | granted | **Keep.** ADR-0008:262. |
| "Reassign" on Marisol's Visit | `visit/roles.go` `resolveAssignee`: a Doula may name only herself | not drawn for Lena today (walk A15) | Keep not drawn. Probe the refusal (below). |
| "Add a Visit" | `visit/create.go`, attaching (`mount.go:68`); self-assign | granted | **Keep.** Rubric T7 names it hers. |
| "Record a time out of reach" (for herself) | `oncall/gap.go:157` `mayWriteFor`: Owner/Admin any Doula, a Doula only herself; the form fixes the Doula to the reader for a non-Owner (`OnCallPane.svelte:402`) | granted | **Keep.** |
| A gap's "Change"/"Clear" on Marisol's gap | `oncall/gap_handlers.go:150` `lockGapFor` refuses 403 `MsgOnlyYourOwnGap` | refused | Already not drawn: `OnCallPane.svelte:333-335` `canWriteGap` mirrors it. Probe the refusal. |
| "Change days" | `oncall/mount.go:28-30`, `staffauth.OwnerAndAdmin` | refused | Already not drawn (`OnCallPane.svelte:322`). Probe the refusal. |
| "Add Morgan's details" (Client record edit) | `client/edit.go:94` `EditHandler`: no role or attachment check; RLS `clients_update` (`00171_client_standing.sql:102-111`) checks Practice and standing only | granted | **Keep drawn** (the screen follows the BFF). ADR-0008 names no Client-record write for a contractor: filed as a question (founder decision 3), not built. |
| "Start the Birth Plan" / "Start the Care Plan" | `plans/mount.go:33` `PostInstanceHandler`, attaching | granted | **Keep.** ADR-0008:205, :235. |
| "Message the Client" / the reply | `message/mount.go:32` `CreateHandler`, attaching | granted | **Keep.** ADR-0008:235. |
| "Ask an Owner or Admin to void this Contract" | `contracts/mount.go:96-98` `PostVoidRequestHandler`, `AnyStaff`, attaching | granted | **Keep.** Rubric T7 names Request void as hers. Words: item 2. |
| Birth outcome, due date, care phase, Doulas | `engagement/transition.go:79-88` `refuseFactWrite` | refused | Already not drawn (`canWriteFact`, `EngagementScreen.svelte:389-391`; Lena's strip has no acts, reads §3). |

**Nothing is built for T7.** The fail was missing evidence. The pack gathers it (cluster D, `acts.ts`, a new section "T7, Lena's acts"):

- Signed in as Lena, at 375×740 on Morgan Grier: for each pane, list every Button and link drawn in it by accessible name.
- For each act drawn, send one **harmless probe**: a request that passes the gate and fails the handler's own validation, so a 400 with a field `details` proves the grant and nothing is written. Record method, path, status, `message` and `details`. Probes (send an `Idempotency-Key` on the replayable routes):
  - Visit date: `PATCH …/visits/{marisol's visit}/schedule` with `scheduledAt: "not-a-date"`.
  - Visit notes: `PATCH …/visits/{id}/notes` with `notes` a number (a decode refusal, 400).
  - Add a Visit: `POST …/engagements/{id}/visits` with `scheduledAt: "not-a-date"`.
  - Record a time out of reach: `POST …/engagements/{id}/coverage-gaps` with `staffId` Lena, `endsAt` before `startsAt` (400 on `endsAt`).
  - Client details: `PATCH …/clients/{morgan}` with an empty given name (400 from `normalizeAndValidate`).
  - Plans: `POST …/engagements/{id}/plans` with an unknown `planType` (400). Verify at build the handler checks the type before writing; if not, use a body that fails decoding.
  - Message: `POST …/engagements/{id}/messages` with an empty body (400).
  - Ask to void: `POST …/contract/void-request` with a reason over the length limit (400).
- For each act **not** drawn, one refusal probe that writes nothing: `POST …/coverage-gaps` with `staffId` Marisol (403, "You can record a time out of reach only for yourself…"), `PUT …/coverage-gaps/{marisol's gap}` (403), `PUT …/attachments/{lena}/on-call` (403), `PATCH …/visits/{id}/reassign` naming Marisol (403), `POST …/contract/void` (403), `PATCH …/status` (403).
- Write the table: act, drawn (yes/no), probe, status, words. Pass reads: every drawn act answers 400 (granted), every refused act answers 403/404 and is not drawn.

**Checks.** T7 and 5c read from that table. **Hold still:** Lena's reads (§10c), the 404 on Camille's address.

---

## 2. 10d: the words walkers asked about

| Term (who asked) | Decision | Exact words, where |
| --- | --- | --- |
| "Care phase", "Active" (Priya, Lena) | Not renamed: #3040 chose the label (the founder). **Founder decision 1** (carried from r5): rename to "Care". Leave until then: the value words are the care phase's own names, and the strip has no room for a hint line at 375. | none |
| "Mark care complete" (Priya) | Not renamed (#3040; rubric T9, 5a name it). **Founder decision 1**: "End care". The dialog's first line and the Button's description already say what it does (`END_CARE_HINT_ID`, built in r5). | none |
| "the gap", "Record the gap", "Clear the gap", "time out of reach" (Priya, Dee, Lena) | **One term: "time out of reach"** (the pane's own act, heading and Activity words; "cannot be reached" stays in sentences, as in the heading "When a Doula cannot be reached"). Every visible "gap" goes. | list below |
| "Not billed yet" (Priya, Dee) | Not renamed: #3034 (founder decision I8) names the three figures. The figure's note says what it is. | In `InvoiceSection.svelte`'s `figures`, the third cell's note: **"left to bill on the {fee} fee"** (e.g. "$0.00" with "left to bill on the $1,500.00 fee"), matching Billed's "of the $1,500.00 fee". |
| "Put on this work as the Doula" (Dee) | Plainer Activity sentence. | `api/internal/engagement/activity.go:284`: **"Doula added: {name}"**. Verify at build the sibling for taking off (same file) and make it **"Doula taken off: {name}"**. |
| "Void" vs "Write off" (Dee: "explains them, but I'd still check") | The hint exists but sits under the Buttons. Move it above them so it is read before the act. | `InvoiceSection.svelte`: "Both mean {Client} owes nothing on it. Void if it was a mistake; write off if you will not collect it." placed above the "Record payment / Void / Write off" row. |
| "Refund payment" vs "Reverse payment" (Dee) | The row offers both with nothing said until a dialog opens. One muted line above the pair in the opened row. | **"Refund if you are giving the money back. Reverse if it never arrived, like a check that bounced."** |
| "Written off" (Lena, in the void warning) | A contractor never writes off; the sentence says who does. | `ContractStatus.svelte:12` warning, second sentence becomes: **"Nothing more can be invoiced under it. An Invoice already sent stays owed until it is paid, or until an Owner or Admin writes it off."** |
| "Ask an Owner or Admin to void this Contract": why is it mine (Lena) | By design (ADR-0008:235; rubric T7). The opened form's first line says why it is hers. | Above Reason: **"Tell an Owner or Admin why this Contract should end. Only they can void it."** |
| "Practice questions" (Lena, Client record), "Withdrawn" Offer with no client (Lena, Offers page) | Off this record. | Ticket each (orchestrator). |

**"time out of reach": every string to change.**

- `OnCallPane.svelte:189` "Enter when the gap starts" → **"Enter the From day and time"**; `:190` "Enter when the gap ends" → **"Enter the Until day and time"**; `:192` "The gap must end after it starts" → **"The Until time must be after the From time"**; `:268` "The gap for {name} is cleared." → **"{name}'s time out of reach is cleared."**; `:270` "We could not clear the coverage gap." → **"We could not clear this time out of reach."**; `:417` description "the gap for {name}" → **"{name}'s time out of reach"**; `:725` "Save the gap" / "Record the gap" → **"Save this time"** / **"Record this time"**.
- BFF, `api/internal/oncall/` (`gap.go`, `gap_handlers.go`, `gap_bulk.go`, and the file that declares the `Msg…` constants; grep `gap` in quoted strings): "The coverage gap could not be saved." → **"This time out of reach could not be saved."**; `MsgStartsAtRequired`, `MsgEndsAtRequired`, `MsgEndsBeforeStarts` → the three app words above; `MsgOutsideWindow` → **"The time out of reach must fall inside this birth's on-call days."**; `MsgOnlyYourOwnGap` → **"You can record a time out of reach only for yourself. An Owner or Admin can record one for a colleague."**; `MsgGapNotFound` → **"This time out of reach was not found. It may already have been cleared."**; the five `MsgNoWindow…` replace "a gap" with **"a time out of reach"**; `MsgStaffIDNeeded` keeps its words. Capitals on Owner, Admin and Doula in each (domain-noun rule).
- `app/src/lib/coverageGap.ts`, `app/src/lib/onCall.ts`: any visible string with "gap" (verify at build with `grep -n "gap" `; identifiers stay). The `/on-call/cannot-be-reached/` route is off this record but shares the BFF messages: its specs are in the hold-still list.

**Checks.** 10d on the next walks; `copy.*.usage.spec.ts`; e2e selectors grepped for each changed string. **Hold still:** T9's stop names, the founder's labels.

---

## 3. 4a and C4: the Invoices table's width; On call's h3 at 845px

**Invoices. Cause.** `InvoiceSection.svelte:872-882` draws `DataTable` with `isFilling` (`DataTable.svelte:267-273`: the table takes the frame's whole width), and the pane's cap (`RecordDetail.svelte:907-909`) does not reach a `.frame`. Measured 704px against a 633px `max-content` at 1440 (reads §8). Where the 704 comes from is unconfirmed (measure the frame's own width and its parent at build).

**Decision.** The figures strip and the table sit in one wrapper whose width is the larger of the measure and the table's own columns, never wider than the pane: `inline-size: max-content; min-inline-size: min(100%, var(--measure)); max-inline-size: 100%`. The table keeps `isFilling`, so it fills that wrapper; the figures strip spans it. At 1440 and 1280 that is 650px: the table is 650 against its 633 `max-content` (≤ +32, 4a), and its right edge is the same as every other pane's measure edge (C4). Below its floor the table gives way to cards, unchanged.

**On call h3. Cause, confirmed in the pack.** `RecordDetail.svelte:907-913` caps each pane block at `var(--measure)`, which is `65ch` (`tokens.css:303`). `ch` resolves in each element's own font, so the 22.2px `h3` gets 845px while its 17.9px rows get 650px (reads §8, On call at 1440: `h3.variant-card` 845, `dl` 650).

**Decision.** The measure is resolved once per pane, at the pane's body size: register `@property --pane-measure { syntax: '<length>'; inherits: true; initial-value: 0px; }` (in `app/src/lib/styles/base.css`), set `--pane-measure: var(--measure)` (or `var(--entry-measure)` on an entries pane) on `.pane section > stack-l`, and cap the direct children with `max-inline-size: var(--pane-measure)`. A registered length computes where it is set and inherits as pixels, so a heading, a row and a paragraph in one pane share one right edge.

**Checks.** 4a at 1440×900 on Camille: every block ≤ 650 in a measure pane (h3s included), the Invoices table ≤ `max-content` + 32 and its figures at the same right edge. C4 alignment at 1280 and 1440. **Hold still:** 4h at 375 and 320 (`min(100%, …)`), the Client record's panes (same template).

---

## 4. 4f / T8: each row act names its row

**Rubric T8:** "each Change names its row". **Cause:** `Button` gets the bare verb as its name and the row only in `describedBy` (`OnCallPane.svelte:481-489`, `:574-591`; the Visits pane's entry acts). Graders read the accessible name, not the description.

**Decision.** Each keeps its visible word and takes an `ariaLabel` that starts with that word (WCAG 2.5.3, label in name):

- Visit: **"Change the Visit on {Sat Nov 28, 3:00pm}"**, **"Write notes on the Visit on {Tue Dec 15, 11:00am}"**, **"Reassign the Visit on {Sat Nov 28, 3:00pm}"**; an unscheduled one: "…the Visit not yet scheduled".
- Gap: **"Change {Priya Raman}'s time out of reach from {Sat Dec 12, 5:17am}"**, **"Clear {Priya Raman}'s time out of reach from {Sat Dec 12, 5:17am}"**.
- Days: **"Change days for {Priya Raman}"**.
- `describedBy` stays.

**The unnamed `summary` (reads §9, Reese at 375 and 320, "summary \"\" 299x25"): cause unconfirmed.** Neither `DoulaFeeSection.svelte` nor `StatusCard.svelte` draws a `summary`; the drawn summaries on the record are `OfferSection.svelte:382` ("Read the terms"), `PlanInstanceView.svelte:143` (a part's name) and the `Details` atom (`atoms/Details.svelte:66`). Measure in the pack: `reads.ts` §9's `small` list records, for every element, its `outerHTML` (first 200 characters), its nearest `section[id]`, and `checkVisibility()`; at build, on Reese, run the same over `summary` elements with empty text. The builder who finds it names it from its own text (a `Details` with an empty `summary` prop is a caller's bug: give it its words).

**Checks.** T8 from the accessibility snapshot at 1280 and 375. **Hold still:** visible words, T3 (focus into Notes), T9.

---

## 5. 4h: Care Plan Buttons at 39px

**Cause.** `CarePlanBriefing.svelte:227-237` sets the pencil and "Add" Buttons' floor to `--row-target-min` (39px with a fine pointer), the table-row exception (DESIGN.md:270, `Button.svelte:408-441`). The Care Plan is not a table; DESIGN.md's floor is "44px minimum in both directions at every width".

**Decision.** Replace `--row-target-min` with `--hit-target-min` on all four lines (`:227` the first-line inset, `:232`, `:236`). **Check:** 4h at 375, 320 and 1280: 44×44. **Hold still:** 8c (the Care Plan page ≤ 1800 at 1440; it grows by at most 5px a row: verify).

---

## 6. 4e: counts on the section lines (B, C)

**Decline.** The section list is the founder's #3042 choice: a line is its name, with a mark only where someone must act or something is late (rubric T2, 6a). Written into the Category baseline as row 32 (cluster D), in words for a Linear- or Stripe-trained reader:

> | 32. Counts on section lines (Messages 10, Visits 5) | Declined | #3042 (the founder): a line is its name and a mark where someone must act. In Linear, GitHub and Gmail a number beside a nav item is a queue to work down (unread, open, assigned); on this record each section is one Client's care, tens of rows at most, and its size is never the question a reader brings. A number on every line would sit beside the amber and red marks and be read as one: "Messages 10" reads as ten waiting when none are. Where the size is the fact, the pane's first line says it ("3 of 15 answered", "Owed $750.00", "Coming up Tue Dec 15"), one press away. |

Founder decision 2 offers the alternative (preference).

---

## 7. 9b: Offer this work's refusal names its field

**Cause.** `OfferSection.svelte:173` maps only the BFF's `email` key to a field (`refusalFieldIds`); the 400 on `staffId` (`api/internal/offer/`, `details: {"staffId": MsgTargetIsSender}`) reaches the summary and no field.

**Decision.** `refusalFieldIds` maps every key the create handler can name: `staffId` → `doulaFieldId ?? targetFieldId`; `email` → as now; `amountCents` → `feeFieldId`; `clientFirstInitial` → `initialFieldId`; `clientArea` → `areaFieldId`; `dueDate` → `dueDateFieldId`; `terms` → the terms field's id. The field then carries the BFF's message and `invalid`. **Check:** 9b in the pack (`acts.md` §6): fields carrying a message = the one named. **Hold still:** focus in the first field on open (build brief correction 1).

---

## 8. 6c: Doula fees and the Contract

**Doula fees (Reese). Cause.** `DoulaFeeSection.svelte:83-89`, `:106` draws "Nothing paid yet." above the cards; the unpaid card passes no `day` (`:133`).

**Decision.** Drop the state line (`feeStateLine` and its `Text`). Each card's strip gives the answer and its day: unpaid **"Not paid since Dec 12"** (`status="Not paid"`, `day="since {acceptedOn}"`), paid **"Paid Dec 12"** (as now). The "Only a fee agreed on an Offer…" line stays under the cards.

**Contract (Grace). Cause.** `ContractStatus.svelte` puts the fee at the right of the step block's first row (DESIGN.md:268, "the fee at the right of its first row"), so the pane's first line reads "Fee $1,500.00".

**Decision.** The step block opens on "Draft" with its day and who; the fee is a ruled row after "Signed" ("Fee" / "$1,500.00"). DESIGN.md:268 is rewritten (cluster D): "…one ruled block no wider than 30rem: the three steps stacked on a rail, a filled check on each one reached, then the fee in its own row."

**Checks.** 6c on Reese and Grace at 1280. **Hold still:** 2e (each step's day and who), Lena's "Your fee" block above the Client's Contract (r5 item 11).

---

## 9. 6b: the Erased Client's "Mark care complete" in Details

**Cause, and why it stays.** `EngagementScreen.svelte:2266-2273` draws one act on the strip in Intake ("Mark care as active"), and ending work that never became active is in Details: #3103, the founder's ruling ("Care phase in Intake holds one act, not two … ending work that never became active is reached another way"), tested at `engagement-detail.svelte.spec.ts:665-673`.

**Decision.** Not built. Recorded as Category baseline row 33 (cluster D): "In Intake the strip holds one act, 'Mark care as active'; ending care that never began is in Details (#3103, the founder: a simple change gets one named button)." Proposed rubric 6b wording: "…the strip's acts sit beside the fact each changes (in Intake one act, 'Mark care as active'; ending care from Intake is in Details, #3103)." 5a is unchanged: the act still asks first in a dialog.

---

## 10. 8e / 10b: On call before its days (Grace, Imogen)

**Cause.** `OnCallPane.svelte:732-811`: before the days there is no tonight answer (`tonightLine` is undefined when `onCall.tonight` is absent, `:438`), so the pane opens on "Record a time out of reach" (`:773-780`), then "Doulas on this birth" with each Doula's days, the rule line and "When a Doula cannot be reached" with "No times recorded yet." (about seven line boxes). With no due date (Imogen) it draws `describeNoWindow`'s sentence (`:795`) and no act.

**Decision.** On call before its days is an empty section (rubric 6d), so it is the heading, one line and its act:

- **Grace (a window, today before it):** the first line, ruled like tonight's answer and with no mark: **"On call starts {Wed Feb 10, 2027}, at {37} weeks."** (from `onCall.window.start` and `rule.startWeek`; under the grant-day rule: "On call starts {day}."). On the next line, one `cluster-l` of secondary Buttons: "Record a time out of reach" (for a reader who may), and for an Owner or Admin "Change days", which opens the existing "Doulas on this birth" rows in place under it (focus on that heading; Cancel/Escape back to the opener). The rows, the rule line and the gaps heading are not drawn until opened or until a time out of reach is recorded (then the gap rows show, because the section is no longer empty).
- **Imogen (no due date):** **"No due date yet, so there are no on-call days."** and, for a reader who may change the due date (`canWriteFact`), a secondary Button **"Give the due date"** that opens the same dialog the strip's act opens (a callback from `EngagementScreen.svelte`). A reader who may not reads the line alone.

**Checks.** 8e at 1280 on Grace and Imogen: at most heading plus 2 line boxes; 10b: the line says what it waits for, with its act. **Hold still:** Camille's On call (in its days, unchanged), 7f's "Record a time out of reach" in ≤ 2 on Camille, T9.

---

## 11. 1a: the cold `#messages` reading (§4, 312px)

**Is §4 valid?** Yes. 1a reads "with each read held … nothing moves more than 4px as each read lands"; it exempts no pane and no scroll. §14's warm reading is 0px only because the thread was already read when the pane opened.

**Cause, confirmed.** `MessageThread.svelte:183-188`: the `$effect` lands on the newest Message the first time `messages.length` turns non-zero while `landsOnNewest` is true, so a thread read that lands after the pane opened scrolls the page (`landOnNewest`, `:162-165`).

**Decision.** A read that lands never scrolls the page. Landing on the newest Message (#3031, M5) happens when the pane opens with its thread already read: the effect checks `messages.length` at the moment `landsOnNewest` turns true and, if it is 0, marks the landing done without scrolling. "Message the Client" (`composeRequest`, `:190-198`) is the reader's own press and still scrolls and focuses the field. On a cold arrival at `#messages`, the pane opens at its heading and the newest Message is a scroll away.

**Checks.** 1a §4 (cold, `#messages`, the thread read held): list top, pane heading top and last line bottom move ≤ 4px. T4 at 375×740 (warm press): unchanged.

---

## 12. 1d and 4g: what the scripts add

- **1d (`reads.ts` §6).** For each number a line names or a pane's first line states, write a pair: the drawn string (from the DOM) and the response field it comes from, each response saved whole to its own JSON file in the pack (no truncation in `reads.md`). Pairs: Morgan Calloway, the Visits pane's "Coming up" first entry and the Visits line's name against `visits.upcoming[0].scheduledAt`; Camille, Owed, Billed and Not billed yet against the Invoices read's fields; the weeks against `detail.dueDate` and the Practice's today; Imani, the overdue line's name against the read.
- **4g / T9 (`acts.ts`, new section).** At 375×740 and 1280×800 as Renata on Camille, `#messages` open, the reply row docked: Tab from the first control in the thread to Send, recording each focused element's rect and the reply row's top; pass where every focused bottom ≤ the row's top. Also Shift+Tab back.
- **Take off Cancel (`acts.ts` §1).** Press the confirm's own Cancel (inside the in-place confirm), not the dialog's; record focus (live it is "Take off").

---

## 13. Craft C2, C3, C4

**C2: role styles across screens. Cause: mostly the pack's pairing, one real drift.**

- The pack compared different components under one role (reads §12): the strip label "Care phase" (`RecordFacts` `dt`, muted, normal weight by DESIGN.md:307) against "Clients owe" (a `SummaryList` key, medium weight, the GOV.UK key); "Mark care complete" (a `link` Button, normal weight, `Button.svelte:376-385`) against "Download CSV" (a `secondary` Button, medium); a body link against "Skip to results" (the skip link). Those are different roles by DESIGN.md, not one role styled two ways.
- The real drift: body text is 17.9px on the record and 17.773px on the Invoices list's result line. `--text-body-size` is `clamp(1rem, 0.96rem + 0.2cqi, 1.2rem)` (`tokens.css:153`), and `cqi` resolves against each element's nearest container: the record pins it once at the split (`RecordDetail.svelte:806-816`), the list does not, so its result line resolves against its own narrower container.
- **Decision.** Pin the body ramp once per screen at the page frame: the `--outer-text-size` pin moves from `.split` to the Template's page frame in `RecordDetail.svelte`, and the list Template the Invoices list draws through takes the same pin (verify at build which Template: `grep -l "container-l" app/src/lib/components/templates/`). The pack pairs like with like (cluster D, `reads.ts` §12): `RecordFacts` label on the record, the Client record and the record's Invoices figures; `SummaryList` key on the record's Details card and the Invoices list's totals; a `secondary` Button on each screen ("Record a time out of reach", "Start new work", "Download CSV"); a `link` Button on the record and the Client record; a body `a` in a pane on each; a `p` in a pane or result line; `time` in an `ActivityLog` entry on both records and in a `DataTable` cell on the list. Each role reads the same size at 1280×800 on all three.

**C3: link-styled Buttons draw `text-underline-offset: auto`. Cause:** `base.css:173-176` styles `a` only; `button.link` (`Button.svelte:376-385`) sets `text-decoration: underline` with no offset or thickness.
**Decision.** Two tokens in `tokens.css`, `--link-underline-offset: 0.2em` and `--link-underline-thickness: var(--border-thin)`; `base.css`'s `a` rule and `Button.svelte`'s `button.link` both use them. **Check:** computed `textUnderlineOffset` equal on "Mark care complete", a Visit's "Change" and the Details email link, both themes.

**C4.**

- **Birth Plan strip "19px left" (A).** Not a drawn offset: `RecordFacts.svelte:151-156` pulls the `dl` left by `--space-4` plus a hairline under a clipping strip (`.strip { overflow: clip }`, `:94`) so each cell's own inset and divider line the text up; the visible strip and its first label start at the pane's edge. The pack measured the `dl`. **Evidence change:** `reads.ts` §8 measures `.strip`'s left and the first `dt`'s text (a `Range` over its text node), never the `dl`. If the text's left differs from other panes' first-row left by more than 1px, that is the defect and comes back.
- **Activity's hairlines over three chips (B, C). Cause:** `molecules/ActivityLog.svelte:135-142` styles every `li` with a top rule, the filter's `li`s included (`:68`). **Decision:** scope it to `section li`. Check: no rule above any chip, light and dark.
- **Care phase value 11px below its label at 375 (B). Cause:** below 34rem the strip's row is a subgrid of `dt` and `dd` (`RecordFacts.svelte:106-111`); the `dd` is a baseline flex row holding a 44px link Button, so its text sits about 10px down while the `dt` sits at the row's top. The negative margin that absorbs this is only inside the 34rem query (`:173-174`). **Decision:** below 34rem, `dl > div { align-items: baseline; }`, so the label's baseline is the value's. Check: at 375 and 320 each row's label and value baselines differ by ≤ 1px; the act keeps 44px.
- **The 375 header at about 510 of 740.** The rubric permits it: 8b passes (Priya's On call line at 523, Birth Plan at 567) and 8h counts three decisions. Nothing is cut from the header. The density failure B named is the pane landing below the header on a fresh pick (next item).
- **A fresh pick at 375 leaves the Birth Plan's parts below the fold (B, T1 caveat). Cause:** `RecordDetail.svelte:305-308`: where the list is the page, a pick scrolls only if the header is already above the viewport; from scrollY 0 nothing scrolls, so the h2 sits at 571 and the first part at 810. #3232 is the desk rule ("Below the side-by-side width nothing changes"), and below 50rem the pane's Back link names the Client. **Decision:** below the split, a pick scrolls the pane's Back link (`.split-back`) to the top of the screen under the top bar on every pick, from any position (`scroll-margin-block-start: calc(var(--top-bar-height) + var(--space-4))`, `scrollIntoView({ block: 'start' })`). Check: at 375×740 from scrollY 0, after "Birth Plan" the first part's row is on screen; the Back link with the Client's name is on screen after every pick.
- **On call's "Change days" at the row's far end (B, Grace).** Not a defect: #3028 (the founder) places upkeep acts "at the end of their row"; with item 3 the row ends at the measure.

---

## 14. Walk items

- **"Nobody on call tonight" for a 5:17am–10:00am gap (Priya).** The BFF's "tonight" is the rest of the Practice's today (`oncall/roster_build.go:237-280`: any uncovered gap in force before midnight), which is right as an alarm and wrong as words. **Decision (app words only):** `OnCallPane.svelte:437-451`: a gap in force now: **"Nobody on call now: {who} cannot be reached until {10:00am}."**; a gap starting later today: **"Nobody on call from {7:00pm}: {who} cannot be reached until {Sun 9:00am}."** (time alone when the day is today, day and time otherwise); with no gap behind it: **"Nobody on call today."** The cover Button: **"{Bethany} covers until {10:00am}"** (`:753`); the count line (`:364-366`): "On call for no other birth today" / "On call for {n} other births today". The line's name (`sectionLines.ts:74`): **"Nobody on call today"** (it reads only the Engagement read's `tonight`). "{names} is on call tonight" (holders, `:458`) stays. Check: 1c on Camille names the reach, T8 reads "On call, Nobody on call today".
- **Past Visit "Change", upcoming "Write notes", and focus (Priya, B).** Both open the same form. The words stay as rubric T3 names them ("Change" where a note exists, "Write notes" where none). Both put focus in the Notes field (the one-typed-answer rule, build brief correction 1); the date is the previous Tab stop. Check: T3 and 3b readings for both openers.
- **Lena's fee payment and Offer absent from "Contract and money".** Not a defect. ADR-0008:345 gives a contractor no money entries in Activity, and her fee and its payment are on her Contract pane (T7). The Offer entries are filed under "Doulas and on call" (her walk found "Offer accepted" under All).
- **Lena's terms "on call from 37 weeks" against her days from Dec 23.** Her days are narrowed after Marisol's (the seed's Narrowing). Seed fix (`demo-practice.ts`, Morgan Grier's Offer terms): **"Backup for the birth, on call after Marisol's days, one prenatal Visit."**
- **"Add Morgan's details" has Back and no Cancel; Back drops the section (Lena).** The details journey is its own route: ticket.
- **Clients list "$750.00 paid" for $1,500.00 paid on two Invoices.** Off this screen: ticket.
- **A Visit note or Message written with no signal is not kept (ADR-0059).** No rubric check reads it here: ticket (search the tracker first; ADR-0059's own tickets may hold it).
- **No Client with something left to bill.** No new seed Client. Morgan Grier has a voided Invoice, and voiding returns its amount to Not billed yet (GLOSSARY, Invoice), so Create Invoice and the billing question are drawn there. Verify in the pack (reads §6 pair: Morgan Grier's not-billed figure > 0). Proposed rubric 3b and 6c wording: "Create Invoice … (Morgan Grier, Dee)". If the figure is 0, the seed voids nothing it should not, and the builder brings the number back.
- **The pack's "Take off" Cancel.** Script fault (item 12).

---

## Build clusters

Up to three Sonnet builders at once on disjoint files, then the fourth.

| Cluster | Files | Decisions |
| --- | --- | --- |
| **A. Template, strip, tokens, On call** | `templates/RecordDetail.svelte`; `molecules/RecordFacts.svelte`; `atoms/Button.svelte`; `styles/tokens.css`; `styles/base.css`; the Invoices list's Template (verify which); `OnCallPane.svelte`; `sectionLines.ts` (+ spec); `app/src/lib/coverageGap.ts`, `onCall.ts`; `api/internal/oncall/*.go` messages (+ tests) | 2 (time out of reach strings), 3 (`--pane-measure`), 4 (On call names), 10 (adds `onGiveDueDate`/`canGiveDueDate` props), 13 (C2 pin, C3 tokens, C4 baseline, narrow pick scroll), 14 (tonight words) |
| **B. Money and offers** | `organisms/InvoiceSection.svelte`; `molecules/ContractStatus.svelte`; `organisms/OfferSection.svelte`; `organisms/DoulaFeeSection.svelte` | 2 (left to bill note, Void/Write off order, Refund/Reverse line, written off, ask-to-void line), 3 (Invoices wrapper), 7, 8 |
| **C. Route panes and thread** | `VisitsPane.svelte`; `CarePlanBriefing.svelte`; `organisms/MessageThread.svelte`; `molecules/ActivityLog.svelte`; `EngagementScreen.svelte` (wiring Imogen's "Give the due date" to A's props); `api/internal/engagement/activity.go` (+ tests) | 2 (Doula added/taken off), 4 (Visit names), 5, 10 (wiring), 11, 13 (Activity chips), 14 (focus to Notes) |
| **D. Evidence, seed, documents** (after A–C land) | `app/scripts/climb-evidence/acts.ts`, `reads.ts`; `app/scripts/demo-practice.ts` (Lena's terms); `DESIGN.md:268`; the surface brief's Category baseline (rows 32, 33) | 1 (T7 probes), 4 (summary measure), 12, 13 (C2 pairing, strip measure), 14 |

Order: A, B and C start at once. C's "Give the due date" wiring needs A's props: C builds against the prop names given here (`onGiveDueDate: () => void`, `canGiveDueDate: boolean`) and rebases on A. Each builder greps `app/e2e` for changed copy and names.

Rubric wording for the orchestrator (proposed, not built): 6b (#3103 Intake), 3b and 6c (Create Invoice on Morgan Grier), 6c Doula fees ("Not paid since {day}"), T8 example ("On call, Nobody on call today").

## Judged not a defect, with the record

- Lena's acts on Morgan Grier: each granted by its handler (item 1); the fail was evidence.
- "Mark care complete" in the Erased Client's Details: #3103 (item 9).
- Counts on section lines: #3042, declined in the baseline (item 6).
- C2's label, button and link pairs: different components by DESIGN.md:307 and `Button.svelte` variants; the pack re-pairs (item 13).
- The Birth Plan strip's 19px: the `dl`'s clipped pull, not the drawn edge (item 13).
- The 375 header height: 8b and 8h pass (item 13).
- "Change days" at its row's end: #3028.
- Lena's fee payment not in her Activity: ADR-0008:345.
- Another Doula's reason on a gap: the form's own words (r5).

## Founder decisions

1. **"Care phase" and "Mark care complete" (#3040), carried from r5.** Walkers asked both again; 10d cannot pass while they stay. Recommendation: "Care" (the Client record's strip word) and "End care".
2. **Counts on the section lines (graders B and C, preference).** Recommendation: decline, as row 32 says; a count beside the marks reads as a queue.
3. **May a contractor change a Client's record? (a business fact ADR-0008 does not settle.)** `client/edit.go` lets her today. Recommendation: yes for the details she collects at a Visit (name, phone, address), since she may be the only one with the Client; if no, the BFF refuses and the link goes in the same change.
