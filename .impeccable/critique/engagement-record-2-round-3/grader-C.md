# Grader C, Engagement record, second climb, round 3

Grader C. Tab 735199203 (closed at the end), signed in as Renata (Owner, Admin, Doula) at `http://localhost:5273`. Widths were read in a same-origin iframe, and each reading gives the frame's `innerWidth × innerHeight`. The tab's visible height was 726, so screenshots of the 800-tall frame are clipped. Every measurement came from `getBoundingClientRect` inside the frame, never from the screenshot. Dark and forced-colors were judged from the tokens and the walk shots. The browser's own scheme is dark, so the live frames rendered dark.

**Usability 33/40 · Craft 18/20**

Section 5 was written first and is placed last, as the brief orders. The pre-brief list itself is unchanged.

Protocol deviations: I did not reach the record by the nav from `/`. I loaded record addresses in the frame. The Back runs (3a) are taken from acts.md §8, not walked in my own tab. No tool failed in my session.

## 1. Usability

| # | Score | Failed checks | Evidence for passes |
| --- | --- | --- | --- |
| 1 Visibility | 3 | **1a**: "nothing moves more than 4px as each read lands". With the record's own read held at 375×740 (reads §14 warm, client-side from the Client record), the list's top and the last line's bottom both move **−52px** when the read lands (`movedByLanding: {listTop:-52, lastLineBottom:-52}`). The strip placeholder is taller than the strip. | 1b: the strip on 7 Clients (reads §3): Care, the Pregnancy cell, Doula(s); Tamsin "No Doula yet"; Imogen "Due: No due date / Give the due date"; on-call words not drawn below 34rem (375 shot). 1c/c': On call is Camille's first line at 1280 (`openPaneHeading:"On call"`, heading top 351); the line is marked amber; the pane's first line is "Nobody on call from 6:00pm: Priya Raman cannot be reached until Sun Dec 13, 10:00am." 1d: Morgan Calloway's "Coming up Tue Dec 22, 1:00pm" equals `upcoming[0].scheduledAt` in the Visits response; Owed $750.00 comes from the Invoices read. 1e: `errors: []` on all 16 states (reads §7). |
| 2 Real world | 4 | none | 2a: a live text-and-attribute sweep of `main` on Camille, Tamsin, Imani, Jamie, Erased and Ingrid (1280×800) found 0 hits for /engagement/i. 2b: 37/36/28 weeks; nothing for Imani, Mira and Imogen (reads §3). 2c: Activity has the day heading "Today", then sentence, who and time; every entry carries a `<time datetime="2026-12-12T11:43:31…-05:00">` (live, 1280×800). 2e: Grace's three steps with day and who, then "Waiting for Grace" (live); lines are named "Contract, Draft, not sent" and "Contract, Void requested" (reads §1). |
| 3 Control | 3 | **3b**: Imani's **billing question "Change"** (Invoices, Dee/Renata) opens Amount and due-date fields in place with **no Cancel**. It is a disclosure toggle (`aria-expanded` true→false on a second press), and focus stays on the opener (acts §1 "Billing question Change (Imani)": `hasCancel:false`, `focusAfterOpen: button "Change"`; confirmed live at 1280×800). The pack's note that it "has Cancel" is wrong. | 3a: 3 sections and 5 Backs return to `clients?owes=true` with "Name: Boyd" kept and focus on the row; the On call and Contracts runs take k+1 Backs (acts §8). 3c: the plan page's "Millie" link lands on `#birth-plan`, open. 3e: `aria-current=page` on the top bar's list; no back link above the name. Every other listed form has Cancel or Escape, the page is unchanged, and focus returns to the opener (acts §1, §1b). |
| 4 Consistency | 2 | **4f (T8)**: "each Change names its row". The billing question's button has the accessible name **"Change"**, with no `aria-label` or `aria-describedby` (live outerHTML, Imani, 1280×800). **4g (T9)**: "A form, opened, takes focus". The same billing form leaves focus on its opener (acts §1; live). | 4a: the Invoices table is 650 wide against a max-content of 622/630, within +32. Other blocks are at the 650 measure; Visits and Care Plan take their own widths. Activity's container measures 900, but its drawn rows end at the 650 measure (walk shot 281→931). 4b: side by side at 1440 and 1280 with the list top equal to the pane heading top (351); the list alone at 768×900 and at 640×400 (standing in for 200% zoom); no `@media` width query in the route, RecordDetail, InvoiceSection or MessageThread. 4c: `sectionList={{…}}` and no grid on the list. 4d/d': Offers and fees are StatusCards. 4e: I name no missing convention that fails it (section 5). 4h: `overflow.json` shows 0 overflowing; reads §9 shows scrollWidth ≤ clientWidth at 375 and 320, lines 44px, and small targets only the 1px visually-hidden file input and 25px summaries (≥24). |
| 5 Error prevention | 3 | **5a**: (i) **End care** on Imani confirms with **"Confirm completion" on the primary blue fill** (`oklch(0.79 0.095 250)`), not a destructive Button, and not in the F1 words (live dialog, 1280×800). (ii) On the completed record (Jamie), the strip's act reads **"Reopen (correction)"** where 5a and GLOSSARY:35 say "Start care" (`EngagementScreen.svelte:617`). | Take off: red "Take Priya Raman off" and Cancel. Void this Contract, Withdraw, Clear, Invoice Void and Write off each disclose a heading, words and Cancel, and send nothing on press (acts §1 summaries). 5b: Priya's responses carry the money she is shown (reads §10d: `contract.price`, invoice cents), and the due-date and status writes pass `refuseFactWrite` for a Doula (`transition.go:79-89`). 5c: T7 passes. |
| 6 Recognition | 4 | none | 6a: marks exactly match T2 on five Clients (reads §1): Camille On call and Messages; Imani Contract and Invoices; Tamsin On call; Odalys Contract; Grace none; header facts untruncated. 6b: the top row holds only "Message the Client" and the call link; the strip's acts open dialogs; "Add a Visit" sits beside "Coming up". 6c: every pane's first line was read on its named Client (On call, Jamie's outcome statement, Grace's steps, Coming up, the Care Plan's "Only Staff see this…", three Birth Plan facts including "Millie has not read it yet", Imani's Owed/Billed/Not billed yet with Create Invoice in the third, Tamsin's state line beside "Offer this work", "Owed to Lena Vasquez since Dec 12", "Unanswered since…", filter then "Today", the contact card). 6d: emptiness from the live record read (`has*`) against line order. Jamie, Mira, Grace, Tamsin and Imani all keep filled lines above empty ones; Tamsin's marked On call line is above every empty line; On call sits just before Activity after an outcome. |
| 7 Flexibility | 3 | **T4**: the clause "the line's mark clears without a reload (proven by Priya's walk log)" is not in walk-priya.md. Goal 5 records the pane line changing to "You answered…" and the Overview, never the Messages line's mark. No evidence, so it fails. | T1, T2, T3 and T5 pass (section 2). 7f: all seven acts take ≤2 presses, with focus on the heading or first field (acts §1 summaries). |
| 8 Aesthetic | 4 | none | 8a: every line picked after another at 1280×800 and 1440×900 keeps scrollY 0 with the h1 on screen; heading, first line and first row bottoms are ≤ 643 (reads §8, §17). I applied 8a's 1280×800 wording; the 375 h1 is off screen after a pick, which 8a does not score. 8b: Priya at 375×740 has the strip to 410 and On call/Birth Plan bottoms at 471/515. 8c: the tallest page is 1708 (Care Plan, 1440) ≤ 1800. 8d: a part opened at 375×740 spans 65→478, with "No epidural…" at 369→419 (live). 8e: an empty pane is its heading, one line and a control row (live: Ingrid Contract and Messages, Grace Invoices and Care Plan). 8f: acts §3, and Dee's walk goal 4. 8g: no repeat between strip and lines. 8h: 3 decisions. 8i: Priya's list bottom is 746. |
| 9 Recovery | 4 | none | 9a: T10 passes. 9b: nine forms with 400 and 403; typed text kept, summary or Notice focused, field named (acts §6). 9c: rows kept (68→68, 48→48, 30→30) and an alert beside the button (acts §7). |
| 10 Help | 3 | **10d**: walkers asked about terms on this record. Priya: "Care", "End care", "Ask an Owner or Admin to void this Contract", "Billed / Not billed yet", "Bank transfer". Dee: "Void" vs "Write off", "Reverse" vs "Refund", "Not billed yet". Lena: "Care", "Void". | 10a: T6 passes. 10b: live on the named Clients: Grace On call "On call starts Tue Feb 9, 2027, at 37 weeks."; Imogen "No due date yet… Give the due date"; Ingrid Contract and Visits; Grace Care Plan, Birth Plan, Invoices and Offers; Imani "This is postpartum care."; Mira "The birth outcome is recorded."; Ingrid Messages (invite first); Ingrid "Nothing of this kind yet."; the Erased Client's Details. 10c: the void warning is in words before the confirm. |

**Total 33/40.**

## 2. Tasks

| T | Result | Actions | Evidence |
| --- | --- | --- | --- |
| T1 | pass | 2 | Live 375×740: "Birth Plan" (line bottom 562 ≤ 740; Priya's 320×640 line bottom 586 ≤ 640, reads §10), then "Comfort and pain relief". The answer's box is 369→419 inside the frame; the plan is folded into 4 parts; "Print or save as a PDF" and "Change the Birth Plan" are each 44px. Priya's walk reached it in 2 from the record (7 from Overview, including a wrong turn on the Client page). |
| T2 | pass | 0 | reads §1: exact marks on five Clients; header three facts with labels. |
| T3 | pass | 2 | acts §5: Visits line, then the most recent entry at 685, with Change at 760→804 (one scroll). Change puts focus in the Notes textarea. Add a Visit puts focus on h4 "Add a Visit". Priya's walk G3/G4: saves in place and the new Visit appears under Coming up. |
| T4 | **fail** | 1 | acts §5: "Message the Client" puts focus in "Message Millie" (684→728) and the newest Message (527→670) on screen; "Unanswered since Sat Dec 12, 11:11am.". Send works in place with focus kept (walk G5). The line's mark clearing is not recorded in the walk, so it fails on missing evidence. |
| T5 | pass | 1 / 2 | Dee: Invoices line shows "Owed $750.00 Due Dec 26"; the Details caret shows Record payment (reached at 2). Dialog, confirm, then row, figures and Owed $0.00 in place (walk G2); Void this Contract asks first (G4). |
| T6 | pass | 2 each | acts §9: Contract and money gives "Contract sent", Renata, Oct 10; Doulas and on call gives "Doulas on call changed: Bethany Kroll…", Renata. Dee G9 shows the gap ("Time a Doula cannot be reached recorded", Renata, 11:11am) as the first entry under Doulas and on call. The filter is a BFF request (`?activity=doulas`); Load more works in place. |
| T7 | pass | - | Lena (reads §10c, acts §12, walk-lena): fee $450.00, terms, "Paid $450.00 on Dec 12, 2026, by check". Camille's address returns 404 "Page not found" with no data in its responses. Invoices show no amounts; doula-fees and offers return 403. Every drawn act probes 400 and every undrawn one 403. Start the Birth/Care Plan share one POST gated by the attachment rule (`plans/context.go:15`). |
| T8 | **fail** | - | h1 "Millie Boyd", nav named "Millie Boyd", one h2, marked lines named "On call, Nobody tonight" and "Messages, Unanswered since today", call links named "Call Millie Boyd, (585) 555-0142" (reads §1). Fails because the Invoices billing question's "Change" names no row (live). |
| T9 | **fail** | - | Renata's stops after the skip link are 7: Message, Call, End care, Change the due date, Change the Doulas, On call line, Birth Plan line (reads §10b). Priya's are 6. The focus ring is 2px with 9.07/9.13 contrast, and nothing is hidden under the docked row (acts §13). Fails because the billing form does not take focus. |
| T10 | pass | - | reads §5: all 12 reads refused. Each pane says "We could not load the …" with "Try again", and its line carries "{Section}, could not be read" with the red mark; On call keeps "Nobody tonight" while its pane says it could not load. The refused record read shows "You cannot view this… Go to your Practice overview". |

## 3. Craft

Pane × C1–C5 (1280 and 375, dark and light; the walk shots for the owner states, and the live dark frame for Grace, Jamie and Reese, which have no shots).

| Pane (Client) | C1 | C2 | C3 | C4 | C5 |
| --- | --- | --- | --- | --- | --- |
| Header and list (Camille) | pass | pass | pass | pass | pass |
| On call (Camille) | pass | pass | pass | pass | pass |
| Birth outcome (Jamie live; Camille shot) | pass | pass | pass | pass | pass |
| Contract (Grace live; Camille shot) | pass | pass | pass | **fail**: two right edges. The steps, rules and Fee end at x=761 while the button row ends at x=869 (`owner-full-record-contract-light-1280.png`). | pass |
| Visits (Camille) | pass | pass | pass | pass | pass |
| Care Plan (Camille) | pass | pass | pass | pass | pass |
| Birth Plan (Camille) | pass | pass | pass | pass (note: at 375 "Print or save as a PDF" keeps its own width above a full-width "Change the Birth Plan") | pass |
| Invoices (Imani) | pass | pass | pass | **fail**: "Create Invoice" wraps to two lines in a ~150px third cell at 1280, and the pane holds two primary fills (Create Invoice and Record payment), against DESIGN's One Blue Rule, "the accent is spent once" (`owner-postpartum-live-birth-invoices-dark-1280.png`). | pass |
| Offers (Tamsin) | pass | pass | pass | pass | pass |
| Doula fees (Reese live) | pass | pass | pass | pass | pass |
| Messages (Camille) | pass | pass | pass | **fail**: density. At 1280×800 the picked pane lands at scrollY 0 and the two unanswered Messages begin at 897px, below the docked reply row and the first screen. The reader sees only Renata's older Message (live). | pass |
| Activity (Camille) | pass | pass | pass | pass | pass |
| Details (Camille) | pass | pass | pass | pass | pass |

| Dim | Score | Failed checks | Evidence |
| --- | --- | --- | --- |
| C1 | 4 | none | The 42-week line, the on-call answer, the Birth Plan folds and the Contract steps exist only because of this domain. Copy such as "Nobody on call from 6:00pm", "Only Staff see this; Millie never does." There are no gradients, eyebrows or hero metrics. |
| C2 | 4 | none | Hanken Grotesk is self-hosted, one family. Body, label and meta share 17.9px; weights are 400/500/600. The same role has the same style on the record, the Client record and the Invoices list, within 0.13px from container clamps (reads §12). `tabular-nums` is on RecordFacts, DataTable, ActivityLog, StatusCard, VisitWhen and ContractStatus. Prose sits at the 650px measure. |
| C3 | 4 | none | Status hues follow DESIGN's rule; amber means act; the overdue mark and badge are red. Selection is tinted, the scrollbar is themed and thin, the underline offset is 3.58px, and the focus ring contrasts 9.07 (light) and 9.13 (dark) (reads §13). Contrast from tokens, using Y≈L³: muted on surface ~6.0:1 light and ~7.3:1 dark; outline ~4.3:1 and ~4.6:1; warning text 45% on 99% passes. |
| C4 | 2 | alignment (Contract's two right edges; Invoices' cramped and wrapping Create Invoice with two primaries); density (Messages at 1280 hides the unanswered Messages) | Spacing groups hold elsewhere: the list's top is level with the pane heading at 351, and ruled rows repeat. |
| C5 | 4 | none | DESIGN names the activity ledger as the one signature, on records only; no ornament competes with the work. |

**Total 18/20.**

## 4. Findings, ranked by harm to a person's job

1. **End care asks with a blue "Confirm completion"** (strip, Imani, 1280; 5a). Ending care is listed as an act that is not undone, yet the confirm looks like any primary and does not say "End care". Fix: make the dialog's confirm the destructive Button worded "End care", with Cancel beside it, the same way Take off works.
2. **Words walkers had to ask about** (10d): "Care" (strip phase, and the Details kind toggle headed "Care"), "Void" vs "Write off", "Billed / Not billed yet", "Reverse" vs "Refund". Fix: rename the Details toggle heading ("Kind of work: Birth | Postpartum"), and put a one-line hint under each Invoice act (as is already done for Void and Write off) for Refund and Reverse. Test "Left to bill" (Dee's own words) in place of "Not billed yet".
3. **The record's own read moves the list 52px at 375×740** (1a; header and list, Camille, 375). Fix: size the strip placeholder to the drawn strip's ruled-row height below 34rem, so the list does not jump when the read lands.
4. **Billing question "Change" on Invoices** (Imani, 1280; 3b, T8 → 4f, T9 → 4g). There is no Cancel, focus stays on the opener, and the accessible name is "Change". Fix: put Cancel under the fields, move focus to the form's heading or the Amount field on open and back to the opener on Cancel, and name it "Change the next Invoice's amount and due date".
5. **The Messages line's mark clearing after a send is unproven** (T4, Camille, 375). Fix: record it in the next Priya walk, or have the pack read the line's accessible name after a stubbed send.
6. **"Reopen (correction)" where the record's words are "Start care"** (strip, Jamie, 1280; 5a). Fix: use "Start care" and put the correction framing in the dialog's sentence.
7. **Messages at the desk lands on an old Message** (C4; Camille, 1280×800). The unanswered pair is at 897px, under the docked row. Fix: picking the Messages line should scroll the newest Message into view above the reply row at every width, as "Message the Client" already does at 375.
8. **Invoices' third figure cell squeezes "Create Invoice" to two lines, and the pane carries two primary fills** (C4; Imani, 1280). Fix: let the action sit under the three figures at its own width, or make it secondary while an overdue row is open.
9. **The Contract pane has two right edges** (C4; Camille and Grace, 1280). Fix: cap the button row at the steps' width, or let the steps and Fee rule span to the buttons' edge.

## 5. Expected and missing (written before reading the surface brief)

Written after reading only grader-brief-C.md and the rubric's jobs, and after one look at Camille (Millie Boyd)'s record at full width (On call open). Each item is something I expected on a record page of this kind and did not see on that first look. The last column was added after reading the brief's Category baseline.

| # | Expected | Taught by | Verdict after the Category baseline |
| --- | --- | --- | --- |
| E1 | A breadcrumb or back link to the list the record belongs to (Clients > Millie Boyd) | Stripe Dashboard customer page, Linear issue page, GOV.UK "Back" link | Declined (row 21b): "the top bar's current item returns to the list… the decline holds only if 3a passes". 3a passes, so the decline holds for a Stripe or Linear reader. |
| E2 | Previous / next record without going back to the list (j/k, arrows) | Linear, Gmail, Front | Declined (row 17): "no job on record". It holds; Back returns to the filtered list. |
| E3 | Keyboard shortcuts and a "?" sheet listing them | Linear, Stripe Dashboard, Gmail | Declined (row 16, #2956): "no keyboard shortcuts in v1… WCAG 2.1.4 would need a setting". It holds. |
| E4 | Copy the record's link or ID | Stripe (copy ID), Linear (copy link, Cmd+Shift+,) | Declined (rows 14, 15): "the address bar holds it". It holds, since every section is an address. |
| E5 | A "More" / overflow menu holding rare record-level acts | Stripe "Actions" menu, Linear "..." | Declined (row 28): acts sit beside the fact they change; a menu adds a disclosure. It holds. |
| E6 | Internal notes / comments on the record, by Staff for Staff, separate from the client thread | HubSpot notes, Stripe customer notes, Linear comments | Built (row 29): the Care Plan, "Only Staff see this; Millie never does." |
| E7 | Tasks or reminders attached to the record (follow up Thursday) | HubSpot tasks, Salesforce activities | Declined (row 31): "the list's marks and the Overview already do the job". It holds. |
| E8 | Attachments / files on the record (signed forms, scans) | HubSpot, Salesforce, Healthie, Practice Better | Declined (row 30): "no persona names a file a Staff member uploads"; files arrive as Message attachments. It holds. |
| E9 | Undo after an act (a toast with Undo) | Gmail, Linear | Not in the baseline. Ask-first confirms (5a) stand in for it; I do not count it as missing. |
| E10 | Follow / subscribe to the record for notifications | Linear subscribe, GitHub watch | Not in the baseline. I do not count it as missing for this screen. |
| E11 | A command palette / global search from inside the record | Linear Cmd+K, Stripe search | Not in the baseline. It belongs to the app shell, not the record. |
| E12 | "Last updated" or created stamp in the header | Stripe customer header, Salesforce record header | Not in the baseline. Activity answers it one press away; Details shows "Started Oct 3". |
| E13 | Print the whole record | EHRs (Healthie, SimplePractice chart export) | Declined (row 18): "no job on record for the whole record; the Birth Plan prints". It holds. |

For 4e, I name no missing convention as failing and no decline as unsound.
