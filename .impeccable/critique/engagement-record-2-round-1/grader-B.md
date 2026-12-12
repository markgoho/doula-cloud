# Grader B, Engagement record, second climb round 1

**Usability 31/40. Craft 15/20.**

Started 05:57 EST 2026-12-12 and finished 06:11. Live tab 735199102, signed in as Renata. It is now closed. Every width was read in a same-origin iframe, with `innerWidth × innerHeight` noted beside each reading. No tool failed in my session, so nothing below is marked "unverified".

Section 5 ("Expected and missing") was written first, before I read the surface brief. It is kept verbatim at the end. Its marks against the baseline were added afterwards.

## 1. Usability

| # | Score | Failed checks | Evidence for the passes |
|---|---|---|---|
| 1 Visibility | 4 | none | **1a:** reads §14, warm, from the Client record, at 1280×800 and 375×740. The h1 is drawn at 300ms. When the record read is held, the strip is pending, there are 11 placeholder lines and the pane draws bars. `movedByLanding` is 0/0/0 on all three holds. Marks go from 1 to 2 when the reads land and move nothing.<br>**1b:** reads §3. Phase, Pregnancy (37/36/28 weeks), Born for Imani, "No Doula yet" for Tamsin. Imogen shows "Due: No due date" with "Give the due date". At 375 there are no on-call words (reads §1, 375 strip). Lena on Morgan Grier gets no acts.<br>**1c:** "Nobody on call tonight: Priya Raman cannot be reached until …" is the first line at 1280×800, live (bottom 659).<br>**1c':** the amber mark is on the On call line, and the strip has no copy of it.<br>**1d:** reads §6. Morgan Calloway's next Visit, Dec 22 1:00pm, is `upcoming[0]`. Camille's Owed $750 matches.<br>**1e:** reads §7, errors [] on all 16 states. |
| 2 Match | 4 | none | **2a:** live scan of every pane's text, plus all aria-labels and the title, on Camille, Tamsin, Imani, Ingrid and Erased Client. "engagement" appears 0 times. The lowercase domain nouns found are only in seeded note text and emails (2d).<br>**2b:** reads §3.<br>**2c:** acts §9. Today / Monday / Nov 28, and every time is a `<time datetime>` (5/5).<br>**2e:** Grace and Tamsin show Draft, Sent and Signed with a day and who, and "Waiting for Tamsin". The lines are named "Contract, Draft, not sent" and "Contract, Void requested". |
| 3 Control | 4 | none | **3a:** acts §8. Clients list: k=3, 5 Backs, back to `?owes=true` with "Name: Boyd" kept. On call: 4 Backs. Contracts: 4 Backs.<br>**3b:** acts §1. Every form listed opens, and Cancel returns focus to its opener. The pack shows Take off returning focus to "Change the Doulas", but that is a script artifact: the dialog has two Cancels. Live at 1280×800, the confirm's Cancel returned focus to "Take off" with the dialog still open. Create Invoice and the billing question are not drawn on Camille or Imani because both are fully billed. `InvoiceSection.svelte:14-16` says so by design, so I did not count them.<br>**3c:** acts §8, the "Millie" link goes to `#birth-plan`, which opens.<br>**3e:** `aria-current=page` on Clients, On call and Contracts, and there is no back link above the name at 1280. |
| 4 Consistency | 1 | **4a** (width rule). **4f** (T8). **4h** (target size) | **4b:** split inline size 1359/1207 is two columns; 720/598/333/278 is the list alone. The only rules are `@container`, with no viewport `@media` (RecordDetail:783, :932; EngagementScreen:3352).<br>**4c:** `sectionList` prop, with no list grid in EngagementScreen's style.<br>**4d / 4d':** red only for overdue (Imani); "Owed" is a neutral Badge; Offers are status-headed cards.<br>**4e:** pass in my scoring. I do name one convention as missing (counts on the lines; see 5).<br>**4g:** T9 passes, 7 stops, read live. |
| 5 Error prevention | 3 | **5c** (T7) | **5a:** acts §1 summaries. Mark care complete and Take off are dialogs. Void, Withdraw, Clear, Void/Write off (Imani and Camille) all ask first in place. Remove payment is a dialog. Nothing is sent on the press. Birth outcome's "Remove this record" opens a ConfirmDialog (`BirthOutcomeSection.svelte:430-436`).<br>**5b:** Priya is shown Mark care complete and the due date's Change. `refuseFactWrite` grants both to an employee Doula (`api/internal/engagement/due_date.go:39-42,76`). The Doulas' Change is not drawn for her. |
| 6 Recognition | 3 | **6c** (first lines) | **6a:** reads §1, before saves. Marks are exactly as T2 lists for Camille, Imani, Tamsin, Odalys and Grace, and the facts are untruncated.<br>**6b:** two top-row moves; the strip's acts open dialogs; "Add a Visit" sits beside "Coming up".<br>**6d:** reads §2 order on 7 Clients. Tamsin's marked On call line is above every empty line, and her Contract is filled. On call is last but Activity after an outcome (Imani, Mira, Jamie). Details is last. |
| 7 Flexibility | 4 | none | T1–T5 pass (section 2).<br>**7f:** acts §1 summary. Every act is 2 presses. Record a time out of reach focuses its h3. Birth outcome focuses its first radio. Change the Draft Contract focuses its h3. Care Plan Add focuses the textarea. Offer this work and Mark fee paid focus their first field. The email link is 2. |
| 8 Aesthetic | 3 | **8e** (empty On call) | **8a:** live at 1280×800, picking each of Camille's 11 lines from the top. scrollY stays 0, h1 bottom 201, h2 top 351. State lines and first rows: On call 659; Birth Plan strip 513 and first part 799; Visits 458 and first entry 782; Messages 436 and first message 717; Care Plan 463 and first answer 656; Contract steps 566 to 718; Invoices figures 678 and first row 628; Offers 458; Birth outcome legend 436 and first answer 501; Activity filter 507, "Today" 584; Details email 522 and phone 576.<br>**8b:** reads §10a. Priya at 375×740: facts to 462, On call line 523, Birth Plan line 567.<br>**8c:** Care Plan page 1780px and Visits 1653px at 1440×900.<br>**8d:** the opened part runs 66 to 479 at 375×740, 413px.<br>**8f:** acts §3.<br>**8g:** 208px list, no repeats.<br>**8h:** 3 decisions: the top-row list, the strip group, the section list.<br>**8i:** Priya's list bottom 746 at 1280×800. |
| 9 Recovery | 3 | **9b** (refused saves) | **9a:** T10 passes.<br>**9c:** acts §7. Rows are kept (68, 48, 30) and an alert says so beside each button. |
| 10 Help | 2 | **10b** (empty On call). **10d** (terms asked) | **10a:** T6 passes.<br>**10c:** Imani's void warning says what voiding does before the confirm (acts §3 text). |

**Total 31/40.**

### Failed checks, in the rubric's words

- **4a, "the Invoices table … is at most its own `max-content` plus 32px, or reaches the pane's right edge through a `grows` column":**
  - At 1440×900, reads §8 shows the table at 704px against a max-content of 633 (≤ 665 needed). The pane is 1108px, so the table does not reach the pane's right edge.
  - Live at 1280×800: table 704 against my clone's max-content of 624, table right edge 985 against a pane right edge of 1239.
- **4f / T8, "each Change names its row":**
  - The Visits' Change, Write notes and Reassign, and the gap's Change and Clear, all have the bare word as their accessible name. The row is only in `aria-describedby`. Live: `Change | DESC: Sat Nov 28, 3:00pm` and `Change | DESC: the gap for Priya Raman`.
  - Care Plan's "Change: Earlier births …" and "Change the due date" do put the row in the name.
- **4h, "every Button … at least 44px in both directions where DESIGN.md says so":**
  - The Care Plan's pencil Buttons measure 39×39 and its "Add" Buttons 56×39 at 375×740 and at 320×640 (reads §9, Camille).
  - DESIGN.md's Buttons section says "44px minimum in both directions at every width", and its Small line says the Button "keeps … the 44px target".
  - `CarePlanBriefing.svelte:232,236` uses `--row-target-min`, which is 39px with a fine pointer.
- **5c / T7, "no control is drawn whose act the BFF refuses her, each act's refusal read from the BFF with its status and words":**
  - On Morgan Grier, Lena is shown "Start the Birth Plan", "Start the Care Plan", "Add Morgan's details" (a 6-step flow), "Record a time out of reach", "Write notes" on Marisol's Visits, and "Ask an Owner or Admin to void".
  - The pack probes only doula-fees, offers and invoices (reads §10c), and Lena's walk did not capture HTTP.
  - By source, Visit notes are granted (`visit/notes.go:30-40`), and so is Request void. "Add Morgan's details" and "Start the Birth Plan" have no BFF answer anywhere in the pack. No evidence means no pass.
  - Her own fee, the 404 on Camille's address and the money responses do pass.
- **6c, first lines:**
  - **Contract (Grace):** the first line is "Fee $1,500.00", not the three steps. The steps follow it (live Grace text; Tamsin's shot shows the same layout).
  - **Doula fees (Reese):** the unpaid card's strip says "Not paid yet" with no day (`owner-fee-unpaid-doula-fees-dark-375.png`). The day is only in the body, "on this work since Dec 12".
- **8e, "An empty section is its heading and one line, its add control on that line or the next":**
  - Grace's On call before its days (`owner-intake-contract-sent-on-call-light-1280.png`) is: a "Record a time out of reach" Button, a "Doulas on this birth" heading, Priya's days with "Change days", "On call from 37 weeks.", a "When a Doula cannot be reached" heading, and "No times recorded yet." That is about 7 line boxes.
  - Imogen's pane is the same, with the Button above its one explanatory line.
- **9b, "the field says what to do":**
  - Offer this work (Tamsin) refused with a 400 on `staffId`: the summary names it, but "fields carrying a message none" (acts §6). The Doula picker says nothing. The other eight forms pass.
- **10b, "says what it waits for and where to start it, with its start control":**
  - Imogen's On call says "No due date yet, so there are no on-call days." but offers no start. "Give the due date" is only on the header strip.
  - Grace's On call has no line saying on call has not started. It opens on the "Record a time out of reach" Button.
- **10d, "any term on the page a walker asks the meaning of":**
  - Priya asked about "Care phase … Mark care complete", "Not billed yet", "Record a time out of reach" and "Clear the gap".
  - Dee asked about "Not billed yet", "Time out of reach", "Put on this work as the Doula", "Void" against "Write off", and "Reverse payment" against "Refund payment".
  - Lena asked about "Record the gap", "Care phase" and "Active".

## 2. Tasks

| Task | Result | Actions | Evidence |
|---|---|---|---|
| T1 | pass | 2 | Priya's walk acts 6 and 7: Birth Plan, then Comfort and pain relief, and the answer reads out.<br>Live at 375×740: after the second press the answer sits at 370 to 420. Print and Change sit under the plan. The Birth Plan line's bottom is 567 at 375×740 and 612 at 320×640.<br>Caveat: on a fresh load, picking "Birth Plan" scrolls only to y=16. The h2 is at 571 and the part's row at 810 to 890, below the 740 fold, so one scroll comes before the second press. Picked after scrolling to the list, as reads §15 did, the part is on screen. |
| T2 | pass (graded under 6a) | 0 | reads §1: exact marks on all five Clients; facts at 1280×800. |
| T3 | pass | 2 | acts §5: Visits line, then the most recent past entry at 685 with its Change at 760 to 804, one scroll away. Change puts focus in the textarea "Notes".<br>"Add a Visit" focuses its h4.<br>Saves: Priya acts 14 and 19. The note was changed in place, and the new Dec 17 Visit appeared under "Coming up" without a reload. |
| T4 | pass | 1 | acts §5: "Message the Client" puts focus in "Message Millie" (684 to 728). The newest message is at 527 to 670, and the first line reads "Unanswered since Sat Dec 12, 5:17am."<br>Priya act 23: the reply was added at the bottom, focus stayed in the field, and the mark cleared. |
| T5 | pass | Owed 1, Record payment 2 | acts §5 and Dee's walk A4 to A9: the dialog closed, the row read Paid / Dec 12 / Check, and Owed went to $0.00 in place. Void asks first (Dee A11). |
| T6 | pass | 2, 2, 1 | acts §9:<br>• Contract sent: Renata, Oct 10, 10:30am, through Contract and money.<br>• Bethany put on: Renata, 5:17am, through Doulas and on call.<br>• Gap: "Time out of reach recorded", Renata, 5:17am, at the top of All.<br>The BFF serves `?kind=`, and Load more adds rows in place. |
| T7 | **fail** | – | See 5c. |
| T8 | **fail** | – | Only the "names its row" clause fails (4f). Everything else passes: h1 "Millie Boyd", nav named "Millie Boyd", one h2, marked lines such as "Messages, Unanswered since today", and both tel links "Call Millie Boyd, (585) 555-0142". |
| T9 | pass | 7 stops | Live at 1280×800 after following Skip (focus moved to `main#main`): Message the Client; Call Millie Boyd, (585) 555-0142; Mark care complete; Change the due date; Change the Doulas; On call, Nobody tonight; Birth Plan.<br>Priya has 6 (reads §10). The focus ring contrast is 9.07 light and 9.13 dark (reads §13). The reply row has `scroll-margin-block-end`. |
| T10 | pass | – | reads §5: each of the 11 pane reads is refused alone at 1280×800 and at 375×740. Each says "We could not load …" with "Try again", and its line is marked "{Section}, could not be read" (On call keeps "Nobody tonight").<br>When the record read itself is refused (403), the page says "You cannot view this … Go to your Practice overview". |

## 3. Craft

Readings were taken on the 6c Clients at 1280 and 375, in dark and light, from the walk shots and live.

| Pane | C1 | C2 | C3 | C4 | C5 |
|---|---|---|---|---|---|
| Header and list | P | **F** reads §12: button text is 400 weight, 24.165px leading on the record against 500, 27.745px on the Invoices list; label and link 400 against 500 | **F** link-variant Buttons ("Mark care complete", the strip's "Change") have `text-underline-offset: auto`; an `<a>` gets 3.58px (0.2em) | **F** the Care phase row at 375×740 has its label top at 272 and value top at 283, while the other rows align to 0px. The header takes about 510 of 740px | P |
| On call | P | P | P | **F** Grace (`owner-intake-contract-sent-on-call-light-1280.png`): opens on a lone Button, and "Change days" floats at the far edge away from its row | P |
| Birth outcome | P | P | P | P | P |
| Contract | P | P | **F** "Void this Contract" is the same link-variant Button (acts §3, button in primary ink) | P | P |
| Visits | P | P | **F** Write notes, Change and Reassign have offset `auto` (live) | P | P |
| Care Plan | P | P | P | P | P |
| Birth Plan | P | P | P | **F** at 375×740 on a fresh pick, the parts start at 810px, below the fold (density) | P |
| Invoices | P | P (tabular-nums in td and dd) | P | P | P |
| Offers | P | P | P | P | P |
| Doula fees | P | P | P | P | P |
| Messages | P | P | P | P | P |
| Activity | P | P | P | **F** stray hairlines over each filter chip, in `owner-empty-activity-dark-1280.png` and `owner-full-record-activity-light-375.png` | P |
| Details | P | P | P | P | P |

| Dimension | Score | Failed checks | Evidence |
|---|---|---|---|
| C1 | 4 | – | The domain-specific elements are the 42-week Pregnancy line, the status-headed Offer and fee cards, and the On call "Bethany covers tonight". There is no Refuse-list scaffold. |
| C2 | 3 | Same role, same style across Staff screens | reads §12: button text, label (dt) and link differ between the record and the Invoices list.<br>Passes: Hanken Grotesk is self-hosted; tabular figures are on; prose is capped at 65ch. |
| C3 | 3 | Link underline offset on the surfaces the page did not draw | Link-variant Buttons use `auto`, against DESIGN.md's 0.2em, which the `<a>` links do use.<br>Passes: caret, selection and scrollbar are tinted (reads §13); the focus ring is 9.07 and 9.13. Text contrast from tokens.css: warning 7.27 light and 6.95 dark, error 6.29 and 6.66, secondary 8.99 and 9.4, the outline control edge 4.35 and 4.6. |
| C4 | 1 | Alignment (Care phase baseline 11px); density (375: header plus Birth Plan parts below the fold); grouping (Activity's stray hairlines, Grace's On call) | Measurements as in the grid. |
| C5 | 4 | – | DESIGN.md names the activity ledger as the signature. There is one motion moment, the plan's part scroll, which is reduced under the media query. Nothing else is ornament. |

**Total 15/20.**

## 4. Findings, ranked by harm to a person's job

1. **T7: Lena is offered acts with no recorded BFF answer.** Morgan Grier, 375 and 1280.
   - "Add Morgan's details" opens a 6-step flow, and "Start the Birth Plan" is also drawn.
   - Fix: probe each act drawn for a contractor in the evidence script. Hide any act the BFF refuses, using the grant the record read already carries.
2. **10d: words three walkers asked about.** Every Client, every width.
   - "Care phase / Mark care complete", "Not billed yet", "Record a time out of reach / Clear the gap", "Put on this work as the Doula", "Void / Write off", "Reverse / Refund".
   - Fix: put a one-line hint under each label in the doula's own words, for example "Not billed yet: what the Contract still has to invoice". Rename the gap acts to say "out of reach" throughout.
3. **9b: the Offer this work dialog does not mark its field when refused.** Tamsin, 1280.
   - Fix: map the `staffId` field error to the Doula picker's fieldset error message.
4. **10b and 8e: the On call pane before its days has no state line.** Grace and Imogen, 1280 and 375.
   - Fix: make the first line "On call opens Feb 9, 2027 (37 weeks)." For Imogen, use "No due date yet. Give the due date to set on-call days." with the act, and fold the rest under it.
5. **4f / T8: the Visits' and gap's Change, Write notes, Reassign and Clear carry their row only as a description.** Camille, all widths.
   - Fix: put the row into the accessible name, as the Care Plan does: "Change the Visit on Sat Nov 28".
6. **4h: the Care Plan's pencil and Add Buttons are 39px high with a fine pointer.** Camille, 375 and 320.
   - Fix: use `--hit-target-min` for `size="sm"` outside tables, or amend DESIGN.md to allow row-height Buttons in a briefing.
7. **6c: the Contract's first line is the Fee, and the Doula fees strip lacks its day.** Grace, Reese, 1280.
   - Fix: move Fee under the steps. Write the fee strip as "Not paid yet, since Dec 12".
8. **4a: the Invoices table is 704px against its 633px max-content.** Camille, 1440.
   - Fix: shrink the table to its columns plus at most 32px, or give the Details column `grows` with a track to the pane's edge.
9. **T1 caveat: on a fresh load at 375, picking "Birth Plan" leaves the parts below the fold.** Camille, 375.
   - The scroll lands at 16 and the h2 at 571, so a scroll comes before the second press. Picked from a scrolled list, it lands correctly (scrollY 428).
   - Fix: scroll the pane's heading to the top on every pick, including the first from scroll 0.
10. **Not scored: the Invoices pane was stale for Priya after Dee paid.** Camille, 375.
    - Priya's walk act 35 still showed $750 owed after Dee's 5:44 payment.
    - Fix: refetch a pane's read when it is picked again after more than N seconds, or on focus.
11. **Not scored: the focus rule.** Camille, all widths.
    - An upcoming Visit's "Write notes" puts focus on the h4 "Change the Visit" heading, not the notes field (acts §1). The past Visit's "Change" does go to the field.
    - Fix: focus the notes field when the form opens from "Write notes".
12. **Not scored: offline writes and "tonight".** Camille, 375.
    - With no signal, a Visit note's error is linked to the "Scheduled date and time" field (acts §11), and nothing is queued (ADR-0059).
    - "Nobody on call tonight" is said for a 5:17am to 10:00am gap (Priya's walk).
    - Fix: give connection errors a Notice, not a field error. Word the gap as "now" when it is under way.
13. **Craft C4 and C3, alignment, stray rules and underline offset.**
    - The Care phase row's value sits 11px below its label at 375; fix by aligning the act's padding to the row baseline.
    - Activity's filter chips have stray hairlines over them; fix by removing the `li` top border inside the filter.
    - Link-variant Buttons have `text-underline-offset: auto`; fix by setting 0.2em on the Button's link variant.
14. **Craft C2: button and label weights differ between the record (400) and the Invoices list (500).**
    - Fix: one token per role.

## 5. Expected and missing

This list was written after reading the grader brief and the rubric, and looking at Camille (Millie Boyd)'s record at full width with the On call pane open. It was written before reading the surface brief. Each item is something I expected on a record page of this kind and did not find. The verdict on each was added after reading the brief's Category baseline.

1. **Counts on the section list** (Messages 10, Visits 5, Invoices 2).
   - Source: Stripe Dashboard customer tabs, GitHub's tab counts, HubSpot record sidebar association counts.
   - **Not in the baseline.** I name it as missing for 4e. Lines carry marks only (#3042). A count is not a state that someone must act on, so it would not break the founder's marks-only rule.
2. **A way back to the Client record above the name** (breadcrumb, "Millie Boyd / Birth").
   - Source: Stripe Dashboard breadcrumbs (Customers > customer > payment), the GOV.UK "Back" link pattern, Linear's breadcrumb (Team > Issue).
   - **Declined (row 21b):** "the top bar marks the list the reader came from … the decline holds only if 3a passes." 3a passes, so it holds.
   - It is weaker for Priya, whose path was Clients list > Client record > the record (her walk: "I wanted to land on her birth, not a Client page").
3. **A record overflow menu** ("More", "...") holding copy link, print and similar.
   - Source: Linear's issue "..." menu, Stripe's "Actions" menu on a customer.
   - **Declined (row 28):** "a menu puts each act behind a disclosure, two actions where there is one." This holds for readers trained on those products.
4. **Copy link to this record or section.**
   - Source: Linear (Cmd-Shift-C / copy issue link), Stripe (copy ID).
   - **Declined (rows 14, 15):** "no job on record; the address bar holds it." This holds.
5. **The Client's email in the header beside the phone.**
   - Source: HubSpot contact header (email, call, log), Stripe customer header (email under the name).
   - **Partly built (row 27):** the phone is in the header and the email is in Details, which is 2 actions away (7f). The email in the header is not in the baseline. It holds, since messaging happens in the thread.
6. **Keyboard shortcuts to move between sections or records** (j/k, g+key).
   - Source: Linear, Gmail.
   - **Declined (row 16, #2956):** "no keyboard shortcuts in v1 … WCAG 2.1.4." This holds.
7. **Previous / next record navigation** from inside the record.
   - Source: Linear (k/j in an issue view), Gmail (newer/older).
   - **Declined (row 17):** "no job on record." This holds for now. Dee, working down overdue Invoices, is the reader most likely to miss it.
8. **An internal note or comment field on the record's timeline,** beside the audit log.
   - Source: Stripe customer "Notes", Linear comments interleaved with history, HubSpot "Create note".
   - **Built (row 29)** as the Care Plan and Visit notes.
9. **Attachments / files on the record.**
   - Source: HubSpot attachments card, Linear attachments.
   - **Declined (row 30):** "no persona names a file a Staff member uploads to the record." This holds.
10. **The next Visit at a glance in the header** (next activity date).
    - Source: HubSpot "Next activity date" in the record's key info.
    - **Declined in effect (row 4, #3042):** "the next Visit … one action away." This holds; T3 and the Visits' "Coming up" do the job.
11. **Subscribe / follow the record for notifications.**
    - Source: Linear subscribe, GitHub watch.
    - **Not in the baseline.** No persona asks for it, so I do not count it.
12. **"Created" / "last updated" metadata in the header.**
    - Source: Stripe customer "Created", Linear issue created/updated.
    - **Not in the baseline.** Activity and Details' "Started Oct 3" cover it, so I do not count it.
