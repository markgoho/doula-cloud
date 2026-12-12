# Grader B, round 4, Engagement record

**Usability 38/40. Craft 20/20.**

Sources: the rubric, craft.md and craft-floor.md, grader-brief-B.md, evidence-pack.md, reads.md, acts.md, walk-priya.md, walk-dee.md and walk-lena.md, sampled walk shots, and live readings in my own tab (735199293, now closed). The live readings were taken in a same-origin iframe on Camille, Grace, Ingrid, Imani, Mira, Imogen and Erased Client. Frame sizes are written beside each reading. Forced colors and the other theme were judged from tokens.css (`light-dark()` pairs) and the dark and light walk shots. I never landed on /login. No tool failed, so nothing is marked "unverified".

## 5. Expected and missing (written first, before the surface brief; marks added after)

I wrote this list having read only grader-brief-B.md and the rubric's jobs, and having looked at Camille (Millie Boyd)'s record at full width.

| # | Expected, could not do | Taught by | Mark after reading the Category baseline |
| --- | --- | --- | --- |
| 1 | Previous / next record without going back to the list | Linear J/K, Gmail older/newer, HubSpot record pager | **Declined** (row 17: "no job on record; Back returns to the list"). Holds: 3a passes, so Back returns to the filtered list in k+2 presses (acts §8). |
| 2 | Breadcrumb ("Clients >") above the name | Stripe Dashboard customer page, GOV.UK back link | **Declined** (row 21b). Holds, because 3a and 3e pass (aria-current "Clients=page"). |
| 3 | Command palette / keyboard shortcuts | Linear Cmd+K, Stripe "/" | **Declined** (row 16, #2956: "no keyboard shortcuts in v1 … WCAG 2.1.4"). Holds: the WCAG 2.1.4 reason is sound. |
| 4 | Overflow "More" menu | Stripe "...", Linear "..." | **Declined** (row 28). Holds: every act sits beside the fact it changes. |
| 5 | Copy a link to this record or section | Linear "Copy link", Stripe "Copy ID" | **Declined** (row 15). Holds: each section is a hash in the address bar. |
| 6 | Follow / subscribe to changes | Linear subscribe, HubSpot follow | **Not in the baseline.** I name it, weakly; the Overview may cover it. |
| 7 | Tasks / reminders on the record | HubSpot tasks, Salesforce activities | **Declined** (row 31). Holds: the marks carry derived state, and no walker reached for a to-do list. |
| 8 | Files / attachments | HubSpot, Jane App chart files | **Declined** (row 30). Holds: files arrive as Message attachments. |
| 9 | Pinned internal note | Stripe customer Notes, HubSpot pinned note | **Built** as the Care Plan, staff-only (row 29). |
| 10 | Email the Client from the record | HubSpot Email, Salesforce Send email | **Built** in Details (the email link, 7f). The header carries only the phone (row 27). |
| 11 | Print / export the whole record | Jane App chart print | **Declined** (row 18). Holds: the Birth Plan prints. |
| 12 | Status pill beside the title | Linear status, HubSpot deal stage | **Built** as the RecordFacts strip's Care cell (row 1). |
| 13 | Search within the record (Activity, Messages) | Gmail thread search, HubSpot activity search | **Not in the baseline.** Partly covered by Activity's kind filter (9b). |

I name two items as missing from the baseline: 6 and 13, both weak. I found no decline unsound. On my own reading 4e passes; whether it fails depends on the other two graders.

## 1. Usability

| # | Score | Failed checks | Evidence for passes |
| --- | --- | --- | --- |
| 1 Visibility | 4 | none | **1a:** reads §14, warm navigation, at 1280×800, 768, 375×740 and 320×640. The h1 is drawn at 300ms. With pane reads held, the pane bars and the strip show. With the record read held, the strip is pending and there are 11 placeholder lines. `movedByLanding` is 0/0/0 in every hold. The marks go from 1 to 2 as the reads land and nothing moves. **1b:** reads §3 (Camille, Tamsin "No Doula yet", Imogen "Due No due date Give the due date", Imani Born with "3 weeks postpartum"). At 375 the on-call words are not drawn (reads §10). **1c, 1c':** live 1280×800: On call is the first pane on arrival and its first line is "Nobody on call from 6:00pm: Priya Raman cannot be reached…". The amber mark is on the line only. **1d:** reads §6, drawn strings beside the response values (Imani $600.00 / owedCents 60000; Morgan Calloway's next Visit from the Visits read). **1e:** reads §7, `errors: []` on all 64 readings. |
| 2 Real world | 3 | **2a:** "every label is a GLOSSARY.md term or its Client says word". "Left to bill" (the Invoices pane's third figure) appears nowhere in GLOSSARY.md (grep), and Priya asked its meaning (walk-priya "Words I'd have to ask about"). | 2a's find for "Engagement": none in visible text or aria-label/title on Camille, Imani, Tamsin and Grace (live 1280×800). **2b:** 37, 36 and 28 weeks; nothing on Imani, Mira or Imogen (reads §3). **2c:** acts §9 shows the day headings "Today", "Monday" and "Nov 28", and 5/5 `<time datetime>` values carrying -05:00. **2d:** no violation seen. **2e:** acts §3 shows "Draft, done Oct 8 by Renata Alvarez / Sent … / Signed … as Camille Boyd". The line names are "Contract, Draft, not sent" and "Contract, Void requested" (reads §1). |
| 3 Control | 4 | none | **3a:** acts §8. Clients list with "Boyd" applied and ?owes=true, then the record, then 3 sections; 5 Backs return to the list with the filter and the typed name kept. From On call and from Contracts it takes k+1 Backs. **3b:** acts §1 and §1b: every listed form has Cancel or Escape, `pageUnchangedAfterCancel: true`, and focus returns to the opener. The exemptions are the Birth outcome question and the reply row. The billing question's Change is not drawn on Camille because nothing is left to bill ($0.00). "Create Invoice" is a one-press act, not a form. **3c:** the Birth Plan page's "Millie" link lands on #birth-plan with the section open. **3e:** aria-current "Clients=page" / "On call=page" / "Contracts=page", and no back link above the name. |
| 4 Consistency | 4 | none | **4a:** reads §8 at 1440×900. The Invoices table is 650px against a max-content of 630. Blocks are at most 650 (the measure), and none crosses the 1108px pane. **4b:** `.split` is 1359 and 1207px (≥800, two columns) and 720, 598 (640, standing in for 200% zoom), 333 and 278px (a single column). The list's top equals the heading's top at 351. There are no viewport `@media` width queries in the route, RecordDetail, InvoiceSection or MessageThread (grep). **4c:** EngagementScreen's grids are pane internals only, and `sectionList` is a prop. **4d:** the Owed Badge is neutral, Paid green, Overdue red (shots). **4d':** the Offers are cards (shot). **4e:** see §5. **4f (T8)** passes. **4g (T9)** passes. **4h:** live 375×740, all ten of Camille's panes: scrollWidth 365, and no visible control under 44px except a 1×1 hidden file input. overflow.json shows 0 overflowing. Tamsin's "Read the terms" summary is 25px tall, which clears the 24px floor for a target DESIGN.md does not name. |
| 5 Error prevention | 4 | none | **5a:** acts §1 Summaries. End care, Take off, Void this Contract (both), Withdraw, gap Clear, Invoice Void and Write off (Imani and Camille) and Remove payment each ask first in words, and no request is sent on the press. The top row holds "Message the Client" and the phone link only (reads §10e). **5b:** Priya is drawn End care and the due date's Change. The BFF refuses only contractors (`refuseFactWrite`, kind.go:182). She is served money in responses (reads §10d), so showing it refuses nothing. **5c (T7)** passes. |
| 6 Recognition | 4 | none | **6a:** reads §1 at 1280×800, exact marks: Camille On call and Messages; Imani Contract "Void requested" and Invoices red; Tamsin On call "no Doula on this work"; Odalys Contract "Draft, not sent"; Grace none. **6b:** two top-row moves; the strip's acts beside their facts; "Add a Visit" beside "Coming up". **6c:** every row of the table is met in reads §5, acts §9 and live 1280×800 (for example Reese "Owed to Lena Vasquez since Dec 12", Imani's Owed, Billed and Left to bill with Create Invoice in the third). **6d:** reads §2 orders on all six Clients: Tamsin's marked On call sits second, On call is the line before Activity after an outcome, and Details is last. |
| 7 Efficiency | 4 | none | T1–T5 pass (§2). **7f:** acts §1 shows every act at 2 presses, with focus per the focus rule: the gap form, the Change Draft Contract heading, the Care Plan Add textarea, the outcome radio, the Offer dialog's first field, Mark fee paid's date and the email link. |
| 8 Aesthetic | 4 | none | **8a:** live 1280×800, each of Camille's lines picked in turn. scrollY stays 0, the h1 at 159, h2 351–388, and each first row ends ≤800: On call 725, the Birth Plan strip 513, Visits 782, Messages 436 then the thread at 456, Invoices figures 684, Birth outcome 828 with its first answer above 800, Details 836 with the card's name line above 800. **8b:** reads §10 shows the Birth Plan line bottom at 515 (375×740) and 586 (320×640). **8c:** Care Plan at 1708 is the tallest at 1440×900. **8d:** live 375×740, the pain-relief fold is 413px and only one part is open. **8e:** live 1280×800, Ingrid and Grace empties are the heading plus 2 line boxes. **8f:** acts §3. **8g:** pass. **8h:** 3 decisions: the top-row moves (one list), the strip's rows with End care and Change (one group), and the section list (one). **8i:** Priya's list bottom is 746. |
| 9 Recovery | 4 | none | **9a:** T10 passes. **9b:** acts §6, nine forms: on the 400 the typed value is kept, the ErrorSummary takes focus and links the field; on the 403 the Notice takes focus. **9c:** acts §7, rows kept on all three, an alert beside the button, and "Try again" on Visits and Activity. |
| 10 Help | 3 | **10d:** "any term on the page a walker asks the meaning of fails". Priya asked about "Care"/"End care", "Left to bill", "Not yet scheduled" and "Last changed … by Priya Raman". Lena asked "Care Plan" next to "Birth Plan", "Void", "written off", "Owner or Admin", and "Last Visit: Wed Dec 9" under "Coming up". Dee asked "Void" versus "Write off", "Reverse" versus "Refund", "Start care"/"End care", and "Offer this work". | **10a (T6)** passes. **10b:** live 1280×800. Grace: "On call starts Tue Feb 9, 2027", "Start the Care Plan", "Start the Birth Plan", "Invoices start once Grace signs the Contract.", and "Nobody has been offered this work yet. Offer this work". Ingrid: "No Contract yet … Create a Draft Contract", "No Visits yet. Add a Visit", "No Messages yet. Ingrid has not set up Client sign-in yet. Invite Ingrid to sign in" (no reply row; it says why), and "Nothing of this kind yet." Imani: "This is postpartum care." Mira: "The birth outcome is recorded." Imogen: "No due date yet … Give the due date". Erased: "the Client was erased, so nobody can be invited". **10c:** acts §3, Imani's paragraph on what voiding does. |

**Total: 38/40.**

## 2. Tasks

| Task | Result | Actions | Evidence |
| --- | --- | --- | --- |
| T1 | pass | 2 | Live 375×740 on Camille: "Birth Plan", then "Comfort and pain relief". The answer's `dd` sits at 370–420 in the 740 frame. The whole plan is folded into 4 parts ("13 of 15 questions answered"). "Print or save as a PDF" and "Change the Birth Plan" are under the plan. The line is on the first screen at 375×740 (515) and at 320×640 (586), in Priya's session (reads §10a). Priya's walk read the answer. |
| T2 | pass | 0 | reads §1 at 1280×800: the three facts, and the exact marks on all five Clients. |
| T3 | pass | 2 | acts §5 at 375×740. After the Visits line the past note is at 685–1027 (one scroll). Its Change puts focus in the Notes textarea. Add a Visit puts focus on the h4, with the field next. The save comes from Priya's walk: "Visit saved", notes updated in place, and the new Dec 17 Visit under "Coming up" with no reload. |
| T4 | pass | 1 | acts §5: focus is in "Message Millie" (684–728) and the newest Message is at 527–670, inside 740. The first line reads "Unanswered since Sat Dec 12, 1:02pm.". The save is in acts §14 (201): the line goes from "Messages, Unanswered since today" with its warning mark to "Messages" with no mark, and the pane reads "You answered …". Priya's walk: the reply is at the bottom, the box empties and keeps focus, and the mark clears with no reload. |
| T5 | pass | 1 / 2 | acts §5: Owed $750.00 and Due Dec 26 after the line. Record payment shows after the row press (2) and opens a dialog (press 3) with focus in its first field. Dee's walk: the save updates the row, Owed reads $0.00, and the dialog closes with no reload. Void this Contract asks first (Dee's goal 4). |
| T6 | pass | 2 each | acts §9: "Contract sent — Renata Alvarez, Oct 10 10:30am" (Contract and money); "Doula added: Bethany Kroll — Renata Alvarez" and "Time a Doula cannot be reached recorded — Renata Alvarez" (Doulas and on call). Each filter sends `?kind=` to the BFF. Newest first, with When, What and Who on each entry. |
| T7 | pass | n/a | reads §10c and acts §12. Camille's address gives Lena "Page not found" and a 404 with no data. Her fee, terms and paid state come from the walk ("Your fee $450.00", "Your terms …", "Paid $450.00 on Dec 12, 2026, by check"). The Invoices she sees carry no amounts. Every act drawn answers 400; every act not drawn answers 403 with its words. |
| T8 | pass | n/a | reads §1: h1 "Millie Boyd" and nav "Millie Boyd". Marked lines are "On call, Nobody tonight" (the gap starts tonight at 6:00pm), "Messages, Unanswered since today", "Invoices, $600.00 overdue since Nov 30", "Contract, Void requested", "On call, no Doula on this work" and "…, could not be read". Unmarked lines carry only their name. Both tel links read "Call Millie Boyd, (585) 555-0142". Changes are named "Change the due date" and "Change the Doulas". |
| T9 | pass | 7 | reads §10b at 1280×800, Renata, after the skip link: Message the Client; Call Millie Boyd, (585) 555-0142; End care; Change the due date; Change the Doulas; On call, Nobody tonight; Birth Plan. That is 7. The ring is a 2px outline, 9.07:1 (light) and 9.13:1 (dark). acts §13: `hiddenUnderTheRow: []` at 375 and 1280. |
| T10 | pass | n/a | reads §5: each of the 12 reads refused alone. Each pane says "We could not load the …" with one "Try again". Each line is named "{Section}, could not be read" with the red mark, and On call keeps tonight's answer. The other lines and panes stand, and none shows a false zero. The record's own read refused gives "You cannot view this … Go to your Practice overview". |

## 3. Craft

| Row | C1 | C2 | C3 | C4 | C5 |
| --- | --- | --- | --- | --- | --- |
| Header and list | pass | pass | pass | pass | pass |
| On call | pass | pass | pass | pass | pass |
| Birth outcome | pass | pass | pass | pass | pass |
| Contract | pass | pass | pass | pass | pass |
| Visits | pass | pass | pass | pass | pass |
| Care Plan | pass | pass | pass | pass | pass |
| Birth Plan | pass | pass | pass | pass | pass |
| Invoices | pass | pass | pass | pass | pass |
| Offers | pass | pass | pass | pass | pass |
| Doula fees | pass | pass | pass | pass | pass |
| Messages | pass | pass | pass | pass | pass |
| Activity | pass | pass | pass | pass | pass |
| Details | pass | pass | pass | pass | pass |

| Dim | Score | Failed | Evidence |
| --- | --- | --- | --- |
| C1 | 4 | none | Domain-specific elements: the Pregnancy cell's 42-week line, tonight's on-call answer with cover buttons, and the folded Birth Plan. The Refuse-list items present were each chosen in DESIGN.md: the 2px current-line bar (Record sections), the three Invoices figures (#3034), and the dialogs for money acts ("A dialog is for a pane that holds other things"). There are no eyebrows, gradients or glass. |
| C2 | 4 | none | Hanken Grotesk is self-hosted (h1 600 at 34.96px). Tabular-nums on DataTable cells, Activity `<time>` and Visit times (live 1280×800). The Visit note is 652px at 17.9px, about 72ch. Roles match the Client record and the Invoices list (reads §12). The 17.9 against 17.773px gap is a sub-pixel difference from fluid sizing; I note it and do not fail on it. |
| C3 | 4 | none | reads §13, both themes: themed caret, thin palette scrollbar, tinted selection, underline offset 3.58px, focus rings 9.07:1 and 9.13:1. Tokens: warning L45% (light) and L72% (dark) against surface L99% and L21.5%; error L50.6% and L75%. Strip secondaries are tinted: "until Dec 19" in the info hue, "Dec 12" in the success hue. |
| C4 | 4 | none | The list top and pane heading are level at 351. Heading text is at 311, with the icon hanging; content is at 281 on every pane (live 1280×800). On each line picked, the first screen holds the pane's job (8a). |
| C5 | 4 | none | DESIGN.md names one signature, the activity ledger, on records only. There is no authored motion: the one keyframe is the skeleton's opacity reveal, marked `motion:ignore`. Elsewhere the screen is quiet. |

**Total: 20/20.**

## 4. Findings (ranked)

1. **10d: terms walkers had to ask about.** Every pane, all three walkers, at 375 and 1280.
   - Priya, on Camille: "End care", "Left to bill", "Not yet scheduled", and "Last changed by Priya Raman" on a plan she never changed.
   - Lena, on Morgan Grier: "Care Plan" next to "Birth Plan", "Void", "written off", and "Last Visit" sitting under "Coming up".
   - Dee, on Camille and Imani: "Void" versus "Write off", "Reverse" versus "Refund", and "Start care"/"End care".
   - Fix: give each a one-line hint where it first appears ("Left to bill: the part of the fee no Invoice covers yet").
   - Move "Last Visit: Sat Nov 28" out of the "Coming up" row, onto the "Earlier" heading.
   - Name the unscheduled Visit ("A Visit with no date yet").
   - Explain the seeded "Last changed by" in the seed, or show who actually saved.
2. **2a: "Left to bill" is not a GLOSSARY.md term.** Invoices pane, Camille and Imani, all widths. Priya asked what it means. Fix: add the term (and Owed and Billed) to GLOSSARY.md with a Client says word, or use a term the glossary already holds.

Notes outside the score (no check names them):

- **Writing with no signal does not work.** acts §11: no service worker is registered, nothing is stored on the device, and a Visit note or a Message written with no signal fails with "We could not reach the service". CLAUDE.md's offline-maybe commitment (ADR-0059) says a Doula writes Visits and Messages with no signal.
- **At 375 the name scrolls away.** reads §15: picking a line at 375×740 scrolls the h1 off the screen on 10 of 11 lines. 8a is scoped to 1280; the "← Millie Boyd" Back link carries the name instead.
- **Billing question on Camille.** Its Change is absent because Left to bill is $0.00. 3b names it on Camille, so a reader of the rubric may expect it there.
- **Dee's walk.** The Overview "Needs cover" entry for Millie stopped being a link after a save. That is the Overview, not this screen.
- **Doula fees.** The "Paid" strip's icon is a checked square that reads as a form checkbox (owner-fee-paid-invoice-void-doula-fees-dark-375.png).
