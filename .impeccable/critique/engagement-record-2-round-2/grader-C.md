# Grader C, engagement record, second climb round 2

**Usability 35/40. Craft 18/20.**

Session notes: Claude in Chrome tab 735199125, signed in as Renata, no tool failures. Every sized reading was taken in a same-origin iframe; the frame's `innerWidth × innerHeight` is given beside each one. The tab was closed at the end. Forced colors and the second theme were judged from the tokens and the walk shots. Contrast was computed from `tokens.css` (oklch to sRGB).

## 1. Usability

| # | 0–4 | Failed checks | Evidence for passes |
| --- | --- | --- | --- |
| 1 Visibility | 4 | none | 1a: reads §14, all three holds at 1280×800 and 375×740. The h1 is present at 300ms. `movedByLanding` is 0/0/0. While the record's read is held, 11 placeholder lines show and no marks. With the pane reads held, 1 mark shows (On call only) and Messages draws none until its read lands. 1b: reads §3. Camille's strip is phase, Pregnancy and Doulas. Tamsin's is "No Doula yet". Imogen's is "Due No due date / Give the due date" with no Pregnancy cell. The 375 shots draw no on-call words. 1c/1c': the On call pane's first line reads "Nobody on call now: Priya Raman cannot be reached until 10:00am." with the amber mark (walk shot owner-full-record-list-light-1280). 1d: reads §6 lists each drawn figure beside its response (Imani $950.00, Morgan Calloway's next Visit Mon Dec 14). 1e: reads §7 shows `errors: []` on all 16 states at 1280 and 375. |
| 2 Real world | 4 | none | 2a: my find at 1280×800 on Camille, `innerText` and aria/title/alt, found no "Engagement". Lena: "'Engagement' never showed". 2b: 37 / 36 / 28 weeks, and none for Imani, Mira and Imogen (reads §3). 2c: Today / Monday / Nov 28 headings, and every `<time datetime>` carries the instant (acts §9: 5 with datetime, 0 without). 2e: the steps read "Draft, done Oct 8 by Renata Alvarez … Signed, done Oct 17 as Camille Boyd" (acts §3). The Draft line reads "Contract, Draft, not sent" and the request line "Contract, Void requested" (reads §1). |
| 3 Control | 4 | none | 3a: acts §8. The Clients run is k=3 with 5 Backs. It ends on `?owes=true` with "Name: Boyd" kept and focus on the row. The On call and Contracts runs take k+1. 3b: acts §1 and §1b. Every form drawn returns focus to its opener on Cancel, and `pageUnchangedAfterCancel` is true on each. Create Invoice and the billing question are not drawn on Camille or Imani because nothing is left to bill ("Not billed yet $0.00", checked live; the `isNothingLeftToBill` gate is in InvoiceSection.svelte:216), so there is nothing there to cancel. 3c: the "Millie" link opens `#birth-plan`. 3e: `aria-current=page` on the top bar. |
| 4 Consistency | 4 | none (4e is my vote only; see §5) | 4a: reads §8 at 1440×900. Table 650 against max-content 630 (≤ +32). State blocks are ≤ 650 (the measure). Visits and Care Plan are 900 (allowed). Nothing is wider than the 1108 pane. 4b: `.split` is 1359 and 1207 (two columns). It is 720, 598, 333 and 278 (list alone), all below 800 = 50rem. No `@media` in the route or RecordDetail apart from print. 4c: EngagementScreen's grids are only `.details-split` and `.portal`. 4f T8: the h1 is "Millie Boyd". The nav is named "Millie Boyd". There is one h2. Marked lines read e.g. "Invoices, $950.00 overdue since Nov 30" and "Contract, Draft, not sent". Unmarked lines are the name only. The call link reads "Call Millie Boyd, (585) 555-0142" twice. Changes are named ("Change the due date", "Change: Earlier births…", "Change the Visit on Sat Nov 28, 3:00pm"). 4g T9: see T9. 4h: reads §9. `scrollWidth` 365 ≤ 375 on every pane. Text overflow is visually-hidden spans only. Small items are 40px radios (≥ 24) and the hidden file input, whose label "Attach a file" is 44×44 and gets the ring through `:has(input:focus-visible)`. |
| 5 Error prevention | 4 | none | 5a: acts §1 Summaries. Mark care complete, Take off, Void this Contract (both), Withdraw, Remove payment, gap Clear, and Invoice Void and Write off each open a confirm in words with no request sent. The top row is "Message the Client" and the phone link only (reads §10e). 5b: Priya's strip acts are Mark care complete and the due date's Change. due_date.go:41 grants an employee Doula and refuses only a contractor. Priya's responses carry the Contract money the BFF serves her. 5c: T7 passes. |
| 6 Recognition | 3 | **6a**: Tamsin's On call line carries the amber mark, named "On call, no Doula on this work". Its pane's whole text is "On call starts Wed Dec 16, at 37 weeks." It says nothing of a missing Doula and draws no "Put a Doula on this birth" (live in a 1280×800 frame, and walk shot owner-no-doula-six-offers-long-note-on-call-light-1280). The fact the mark stands for is not the pane's first line. | 6a marks: reads §1. Exactly the T2 set on Camille, Imani, Tamsin, Odalys and Grace. 6b: header moves and strip acts (reads §10e). "Add a Visit" sits beside "Coming up". 6c: On call (Camille, Morgan Grier "Marisol Terrazas is on call tonight."), Birth outcome question, Contract steps, Visits Coming up, Care Plan "Only Staff see this; Millie never does. Last changed …", Birth Plan three facts, Invoices three figures, Offers "1 Offer open, sent Dec 12." beside "Offer this work", Doula fees "Not paid since Dec 12" card first, Messages "Unanswered since Sat Dec 12, 8:22am.", Activity filter then "Today", Details card. 6d: reads §2, plus my live read of Tamsin. Her marked On call line sits above every empty line (Contract, On call, Offers filled; then Messages, Visits, Invoices, Birth Plan, Care Plan empty). On call is second-to-last on Imani, Mira and Jamie. Details is last. |
| 7 Flexibility | 4 | none | T1–T5 pass (section 2). 7f: acts §1 at 1280. "Record a time out of reach" puts focus on its h3 in 2 presses. The Birth outcome radio takes 2. "Change the Draft Contract" focuses its h3 in 2. Care Plan "Add: Mood after the last birth" focuses the textarea in 2. "Offer this work" and "Mark fee paid" open dialogs focused on the first field in 2. The email link takes 2. 320 and 200%: no sideways scroll (reads §7, §9). |
| 8 Aesthetic | 2 | **8a**: picking Messages from the top of Camille's record scrolls the page to `scrollY` 312, and the h1's bottom is −111. The name and the whole strip leave the screen (1280×800 frame, sampled at 100ms to 2500ms; screenshot taken). **8c**: Camille's Care Plan page is 1803px at 1440×900 (my frame, and reads §8: 1803), over the 1800 cap. | 8a for the other ten lines: scrollY 0, h1 bottom 201, h2 top 351, and the first rows are on screen (my frame, 1280×800). 8b: reads §10a, Priya at 375×740. The strip ends at 462, On call at 523 and Birth Plan at 567. 8d: four closed folds, and the answer read in one fold (Priya G1). 8e: Tamsin's "No Visits yet. Add a Visit". 8f: acts §3. Camille's void is a link-style button last. Imani's destructive button is beside Decline first. 8g: no strip repeat, and the list is 208px. 8h: top row, strip and list = 3. 8i: Priya's list bottom is 746 ≤ 800. |
| 9 Recovery | 3 | **9b**: "Offer this work" (Tamsin) with a 400 on `staffId`. The ErrorSummary links `#offer-doula`, but "fields carrying a message none" (acts §6). The Doula field never says what to do. In OfferSection.svelte the error is keyed by `doulaFieldId`, which is a radio's id when radios are drawn (:156), not the `offer-doula` group the summary links. | 9a: T10 passes. 9b passes on the other eight forms: typed values kept, the summary focused, and the field carrying the message. 9c: acts §7. Visits keeps 68 rows, Messages 48 and Activity 30, each with an alert beside its button. |
| 10 Help | 3 | **10d**: walkers asked what words meant. Priya asked "Care phase", "Mark care complete" ("for me, or for Renata?"), "time out of reach" against "cannot be reached", and "Bethany covers until 10:00am" (a status or a button?). Dee asked "Void" against "Write off" and the "Both mean … owes nothing on it" line, and "Not paid since Dec 12". Lena asked "Care phase Active", "Portal invite: Accepted" and "Who is covering — Nobody yet". | 10a: T6 passes. 10b: empty panes on Tamsin and Ingrid (live and reads §10c). Grace "Invoices start once … signs the Contract.". Morgan Grier "The Care Plan is not started yet. Start the Care Plan". 10c: the void text says what voiding does before Confirm (acts §3, Imani). |

**Total: 35/40.**

## 2. Tasks

| Task | Result | Actions | Evidence |
| --- | --- | --- | --- |
| T1 | pass | 2 | walk-priya G1, acts 6–7: "Birth Plan", then "Comfort and pain relief". The answer reads "No epidural unless I ask twice. Nitrous if it is offered.". "Print or save as a PDF" and "Change the Birth Plan" sit under the plan (shot owner-full-record-birth-plan-dark-375). The line is on the first screen at 375×740 (bottom 567) and at 320×640 (bottom 612) (reads §10a). |
| T2 | pass | 0 | Marks are exact on all five Clients (reads §1). The strip's three facts are labeled at 1280×800. The facts the marks stand for are graded in 6a (Tamsin's fails there). |
| T3 | pass | 2 | acts §5. The Visits line, then the Nov 28 entry, which starts at 685 (one scroll). Its Change focuses the Notes textarea. Add a Visit focuses its h4 heading in 2. Priya's walk G3 and G4: the note was saved in place, and Thu Dec 17 appeared under Coming up with no reload. |
| T4 | pass | 1 | acts §5. "Message the Client" focuses the "Message Millie" textarea (684–728). The newest Message is at 527–670 in a 375×740 frame. The first line reads "Unanswered since Sat Dec 12, 8:22am.". Priya's walk G5: the reply landed at the bottom, focus stayed in the field and the line's mark cleared. |
| T5 | pass | 1 to Owed, 2 to "Record payment" | acts §5: Owed $750.00 Due Dec 26 after the Invoices line. walk-dee G2: the Details caret, then Record payment, a dialog. The save updated the row, Owed went to $0.00, and focus went to the status. Void this Contract asks first (Dee G4). |
| T6 | pass | ≤2 each | acts §9. "Contract sent, Renata Alvarez, Oct 10 10:30am" under Contract and money (2). "Doula added: Bethany Kroll, Renata Alvarez" under Doulas and on call (2). "Time out of reach recorded, Renata Alvarez" in All (1). Each filter is served by `activity?kind=` and older entries load in place. |
| T7 | pass | — | reads §10c and acts §12. Lena reads "Your fee $450.00 … Paid $450.00 on Dec 12, 2026, by check" and her terms. Camille's address gives "Page not found" and the record's read a 404. Invoices show no amounts. Doula fees and Offers answer 403. Every drawn act answers 400, and every act not drawn answers 403. |
| T8 | pass | — | see 4f |
| T9 | pass | 7 | reads §10b, Renata after the skip link: Message the Client, Call Millie Boyd, Mark care complete, Change the due date, Change the Doulas, On call line, Birth Plan line. Priya has 6. Every ring is 2px solid and visible. acts §13 lists nothing hidden under the docked reply row at 375 or 1280. |
| T10 | pass | — | reads §5, 1280 and 375. Each of the 11 pane reads says "We could not load the …" with "Try again" in place, and the line reads "{Section}, could not be read" with the red circle. On call keeps tonight's mark as allowed. With the record's own read refused, the page says "You cannot view this …" and links "Go to your Practice overview". |

## 3. Craft

Grid (pass/fail). The shots I opened: owner-full-record-list-light-1280, owner-postpartum-live-birth-invoices-dark-1280, owner-no-doula-six-offers-long-note-offers-dark-375 and -on-call-light-1280, owner-full-record-care-plan-light-375, owner-fee-unpaid-doula-fees-light-1280, owner-full-record-birth-plan-dark-375 and owner-full-record-activity-dark-1280, plus live frames. Contract, Visits, Messages, Birth outcome and Details were judged from live frames at 1280 and the DOM text, not from both themes' shots, because the time budget ran out.

| Row | C1 | C2 | C3 | C4 | C5 |
| --- | --- | --- | --- | --- | --- |
| Header and list | pass | fail: a link in a pane is 600 here, 400 on the Client record and 500 on the Invoices list (reads §12) | pass | fail: at 375 the header ends about 510px into the 740px screen on every pane (shots *-375) | pass |
| On call | pass | pass | pass | pass (the row acts sit far right of their rows, a nit) | pass |
| Birth outcome | pass | pass | pass | pass | pass |
| Contract | pass | pass | pass | pass | pass |
| Visits | pass | pass | pass | pass | pass |
| Care Plan | pass | pass | pass | fail: at 375 the first answer starts at about y 817, below 740 (owner-full-record-care-plan-light-375) | pass |
| Birth Plan | pass | pass | pass | pass | pass |
| Invoices | pass | pass (tabular-nums on every figure, live 1280×800) | pass | pass | pass |
| Offers | pass | pass | pass | pass | pass |
| Doula fees | pass | pass | pass | pass | pass |
| Messages | pass | pass | pass | pass | pass |
| Activity | pass | pass | pass | pass | pass (the ledger is DESIGN.md:171's named signature) |
| Details | pass | pass | pass | pass | pass |

| Dim | 0–4 | Failed checks | Evidence |
| --- | --- | --- | --- |
| C1 | 4 | none | A pregnancy bar with the 37-week tick. On call with cover buttons. Birth Plan folds by part. Status-headed Offer and fee cards (#3035, #3037). The domain words throughout. No gradient, glass, eyebrow or hero metric. |
| C2 | 3 | Same role, same style on every screen: a link in a pane is 600 / 400 / 500 across three screens (reads §12, light and dark) | Hanken Grotesk is self-hosted. Money figures are `tabular-nums` (live). Prose is at the 650px measure. No overflow at 320 (reads §9). |
| C3 | 4 | none | Contrast from tokens: warning 6.99:1 (dark) and 7.26:1 (light). Error 6.68 and 6.28, and 4.93 on container-high. Focus rings 9.07:1 and 9.13:1. Caret, selection, a thin themed scrollbar with `scrollbar-gutter: stable`, and a 3.58px underline offset in both themes (reads §13). |
| C4 | 3 | Density fits Operate at 375: the header takes about 69% of the first screen on every picked pane, and the Care Plan's first answer is off the first screen | At 1280 the rows are ruled. Pane heading and list top are both at 351. Label text is on one 286 edge (reads §8). |
| C5 | 4 | none | One signature, the activity ledger, named in DESIGN.md. No scattered motion was seen. Panes are quiet. |

**Total: 18/20.**

## 4. Findings (ranked)

1. **Tamsin's On call mark leads to a pane that never explains it (6a).** On call pane, Tamsin Reyes, every width. The amber line says "no Doula on this work", but the pane says only "On call starts Wed Dec 16, at 37 weeks.". Renata presses the warning and finds no reason and no act. Fix: when the Engagement has no Doula, make the pane's first line "No Doula on this work yet." with the amber mark, and put "Put a Doula on this birth" under it (the same act as the strip's "Put a Doula on").
2. **Picking Messages scrolls the name and the strip off the screen (8a).** Messages pane, Camille, 1280×800 (scrollY 312, h1 bottom −111, from the first pick after load). Fix: on the pick, focus the h2 with `preventScroll` and scroll the page no further than the pane heading's top. Bring the newest Message and the reply into view without moving the document past the header, or dock the reply row without scrolling the page.
3. **Offer this work's Doula field never shows its error (9b).** Offers dialog, Tamsin, 1280. The summary links `#offer-doula` but no field carries the message. Fix: key the error and the summary link to the same id. Draw the error on the radio group's fieldset (`offer-doula`) whether a select or radios are drawn.
4. **Words walkers had to ask about (10d).** The header strip and the On call, Invoices and Doula fees panes; Camille, Imani and Reese at all widths:
   - "Mark care complete": add "when your work with Millie is over" as its hint on the strip.
   - Pick one of "time out of reach" and "cannot be reached" everywhere. Use one of "Nobody on call now", "today" and "tonight" in the line, the pane and the On call list.
   - Make "Bethany covers until 10:00am" read as an act: "Ask Bethany to cover until 10:00am", or a question with the button under it.
   - Move "Both mean … owes nothing on it" under the Void and Write off buttons, and name each: "Void: sent by mistake. Write off: you will not collect it."
   - "Not paid since Dec 12" should read "Owed to Lena since Dec 12".
   - Put a hint under "Care phase".
   - "Portal invite" should read "Invited to see the care online" or similar.
5. **Care Plan page is 1803px at 1440×900 (8c).** Care Plan, Camille. Fix: tighten the vertical gap between a question and its answer, or the gap between parts, by 4px or more. 3px over is spacing, not content.
6. Craft C2: one role, three weights. Fix: set the in-pane link role to one weight in DESIGN.md's type table and apply it to the Engagement record, the Client record and the Invoices list.
7. Craft C4: at 375 the header (two stacked buttons, three ruled rows and the bar) is about 510px on every picked pane. Fix: put "Message the Client" and the phone link on one row below 34rem, and drop the "← Millie Boyd" back row's top margin. Alternatively, compact the strip to the phase and weeks once a pane is picked.

## 5. Expected and missing (written first, before reading the surface brief)

Written after reading only the grader brief, the two rubrics' jobs, and looking at Camille (Millie Boyd)'s record live at 1920 wide (tab 735199125, On call pane open).

| # | Expected and could not do / did not see | Taught by |
| --- | --- | --- |
| E1 | A link from the name to the person's own record (the Client record) in the header | Stripe Dashboard (payment -> customer link), HubSpot deal -> contact association card, Linear issue -> project |
| E2 | A record-level overflow ("...") menu holding the rare acts (copy link, print, archive) | Linear issue header, Stripe customer page "Actions" |
| E3 | Counts on the section lines (Visits 5, Messages 10, Invoices 2) | Stripe customer page section headers with counts, Linear sub-issue count, Gmail label counts |
| E4 | Previous / next record without going back to the list (J/K) | Linear, Gmail, Front |
| E5 | An internal note or comment on the timeline, separate from Messages to the Client | HubSpot "Notes", Stripe customer "Notes", Linear comments, Jane App chart notes |
| E6 | Files and attachments on the record (scans, hospital forms) | HubSpot attachments, Jane App client files, Dubsado/HoneyBook documents |
| E7 | The Client's email in the header beside the phone | Stripe customer header (email under the name), HubSpot contact header |
| E8 | Tasks / reminders / follow-ups on the record | HubSpot tasks, HoneyBook to-dos |
| E9 | A breadcrumb or back link to the list above the name | GOV.UK "Back" link, Stripe breadcrumb, Linear breadcrumb |
| E10 | Keyboard shortcuts / command palette to jump to a section | Linear (Cmd-K), GitHub |
| E11 | Search or filter within Activity by text | Stripe events log filter, GitHub audit log search |
| E12 | Copy the record's link / share | Linear "Copy link", Stripe "Copy ID" |

### Against the brief's Category baseline

| # | Status | Reason, and whether it holds |
| --- | --- | --- |
| E1 Link from the name to the Client record | Not in the baseline; partly built | "View Client" sits in the Details pane only, the last line and one press plus a scroll away. Stripe readers expect the person's name in the header to link. A link on the h1 would cost no decision on a phone. I'd file it. |
| E2 Overflow menu | Declined (row 28): "a menu puts each act behind a disclosure, two actions where there is one" | Holds. Every act sits beside its fact, and Linear and Stripe readers find them there. |
| E3 Counts on lines | Declined (row 32): "'Messages 10' reads as ten waiting when none are" | Holds. Gmail- and Linear-trained readers read a count as a queue, and the marks carry the real queue. |
| E4 Previous / next record | Declined (row 17): "no job on record" | Holds for now. Linear and Gmail readers will miss it, but nothing on record asks for it. |
| E5 Internal note | Built (row 29), as the Care Plan, Staff-only | Holds. It is a briefing, not a timeline comment, which fits the domain. |
| E6 Files | Declined (row 30): "no persona names a file a Staff member uploads" | Holds. Message attachments and the Contract and Birth Plan PDFs cover the record. |
| E7 Email in the header | Not in the baseline as a header item (row 27 builds the phone in the header and the email in Details) | Holds weakly. A doula in a corridor calls rather than emails. Not worth a decision slot on a phone. |
| E8 Tasks | Declined (row 31): "the list's marks and the Overview already do the job" | Holds. HubSpot readers get the marks instead. |
| E9 Breadcrumb | Declined (row 21b): "the decline holds only if 3a passes" | 3a passes (acts §8), so it holds. |
| E10 Keyboard shortcuts | Declined (row 16, #2956): "no keyboard shortcuts in v1" | Holds. WCAG 2.1.4 is a real cost. |
| E11 Text search in Activity | Not in the baseline (9b builds the kind filter only) | The kind filter answers T6 in 2. Text search can wait. |
| E12 Copy link | Declined (rows 14–15): "the address bar holds it" | Holds. Each section is an address. |

4e vote: no decline I find unsound. I name E1 as missing and not in the baseline.

