# Grader C, round 4: the Engagement record

**Usability: 37/40. Craft: 18/20.**

Notes on my session: Chrome was signed in as Renata the whole time; no /login. Every sized reading was taken in a same-origin iframe added to my own tab (frame `innerWidth × innerHeight` given beside each one). The tab is closed and the iframe was removed. I wrote no file other than this one. One test was invalid and is not counted: I opened End care on Imani with `.click()` from script. That never focuses the opener, so `document.activeElement` after Cancel was `body`. For focus return I rely on the pack's acts §1, which used real presses. The 45-minute budget ran out before I computed contrast for every token pair in tokens.css. C3 is scored on that gap (below).

## 5 (written first). Expected and missing

Written before I read the surface brief, after reading the rubric's jobs and looking once at Millie Boyd's record at full width:

1. **Step to the previous or next record in the list I came from.** Source: Linear issue view (`j`/`k`, up/down chevrons), Gmail older/newer, HubSpot record pager.
2. **Keyboard shortcuts for sections and acts.** Source: Linear (`?` lists them), GitHub `g`-chords.
3. **A breadcrumb or back link above the title.** Source: GOV.UK Back link, Stripe Dashboard's "Customers >" breadcrumb.
4. **Copy the record's link or ID.** Source: Linear "Copy link", Stripe's copy-ID chip.
5. **An overflow "More actions" menu.** Source: Stripe customer page "Actions", Linear `...`.
6. **Attach a file to the record.** Source: HubSpot and Salesforce Attachments, Jane App and SimplePractice client files.
7. **A follow-up task or reminder on the record.** Source: HubSpot Tasks.
8. **Text search inside the record's history.** Source: Stripe events filter, HubSpot timeline search.
9. **One combined timeline of Messages, Visits and changes.** Source: HubSpot and Salesforce activity timeline.
10. **Edit the Client's contact details from the record.** Source: Stripe customer "Edit", HubSpot inline properties.

The same items, marked against the brief's Category baseline:

1. **Declined** (row 17): "no job on record; Back returns to the list". This holds for these personas. None of them comes from Linear, and Back is measured to return to the list with its filter kept (3a passes). It would be weak for a reader Linear has trained.
2. **Declined** (row 16, #2956): "no persona asks for one on record", plus WCAG 2.1.4. This holds, and the WCAG reason is sound.
3. **Declined** (row 21b): the top bar marks the list, and the record draws no back link. The decline is conditional on 3a, which passes (5 Backs for k=3, filter and typed name kept). It holds.
4. **Declined** (rows 14 and 15): "no job on record; the address bar holds it". This holds for a reader Stripe has trained only weakly, but no job needs it.
5. **Declined** (row 28): each act sits beside the fact it changes, and a menu would add a disclosure. This holds. GOV.UK has no menu pattern, and Stripe readers still find each act in place.
6. **Declined** (row 30): no persona names a file. Attachments arrive in Messages, and the Contract and Birth Plan have PDFs. This holds.
7. **Declined** (row 31): the marks and the Overview do the job, and the loss persona treats prompts as a hazard. This holds.
8. **Not in the baseline as text search.** Row 9b builds a filter by kind, served by the BFF.
9. **Not in the baseline.** Row 20 puts money events in Activity, but Messages and Visits stay in their own panes.
10. **Built.** Details shows "Change Millie's details" (acts §1, Details text).

## 1. Usability (/40)

| # | 0–4 | Failed checks | Evidence for passes |
| --- | --- | --- | --- |
| 1 Visibility | 4 | none | **1a:** reads §14 (warm navigation from the Client record, each read held). The h1 "Millie Boyd" shows at 300ms. With the record held: 11 placeholder lines, the strip pending and the pane bars. `movedByLanding` is 0/0/0 on every hold; the heading only appears, at 351, and moves nothing. Marks are 0 while held. **1b:** strip "Care Active · Pregnancy 37 weeks On call since Dec 11 Due Jan 1, 2027 · Doulas"; Tamsin shows "No Doula yet" (shot). **1c:** On call pane first line "Nobody on call from 6:00pm: Priya Raman cannot be reached until Sun Dec 13, 10:00am", bottom 492 in a 1280×800 frame. **1c':** the On call line carries the amber mark and the strip does not. **1d:** reads §6 sets drawn strings beside the response values (Imani $600/$350; Morgan Calloway's next Visit from the Visits read). **1e:** reads §7, errors [] on all states and widths. |
| 2 Match | 4 | none | **2a:** case-insensitive find for "engagement" over the text and aria-labels of Camille's page in a 1280×800 frame: null. Lena: "'Engagement' never showed". **2b:** 37 weeks for Camille, 36 for Tamsin; Imani shows Born with no weeks (reads §1/§3). **2c:** acts §9: day headings (Today, Monday, Nov 28), and every `time` carries an ISO instant with -05:00. **2e:** Tamsin's Contract shows Draft, Sent and Signed with a day and who, plus "Waiting for Tamsin". Line names "Contract, Draft, not sent" and "Contract, Void requested". |
| 3 Control | 4 | none | **3a:** acts §8: Boyd applied plus `?owes=true`, k=3 then 5 Backs land on `clients?owes=true` with "Name: Boyd" kept. On call and Contracts each take k+1. **3b:** every form in acts §1 has a Cancel, and focus returns to its named opener (list in acts §1; for example "Change when Priya Raman cannot be reached, from Sat Dec 12, 6:00pm"). The two exempt rows are the reply and the Birth outcome question. Camille's billing-question Change is "not drawn" because Left to bill is $0.00, so there is nothing to bill. On Imani it has Cancel, and focus returns to it. **3c:** the Birth Plan page links "Millie" to `#birth-plan`, which opens. **3e:** `Clients/On call/Contracts=page`, and no back link above the name. |
| 4 Consistency | 2 | **4a:** at 1440×900 the Invoices pane's `stack-l.frame` block is 704px. The measure is 650, and the table's allowance is max-content 630 + 32 = 662 (reads §8). **4h:** text boxes are clipped at 375×740 and 320×640: Care Plan pencil labels `span.label sw=283 cw=28` "Change: Earlier births and how they went" (seven of them at 320); Invoices `span.label sw=49 cw=28` "Details"; Messages `strong sw=40 cw=1` "Millie" (reads §9). The rule is scrollWidth ≤ clientWidth, and these are not `.visually-hidden`. | **4b:** `.split` is 1359 and 1207 (≥ 800) at 1440 and 1280, side by side; 720, 598, 333 and 278 below that give the list alone. **4c:** `RecordDetail` takes `sectionList` (16 references). **4d'/4d:** Offers are status-headed cards; Owed is a neutral badge, Paid green, overdue red (shots). **4e:** see §5; every decline holds. **4f:** T8 passes. **4g:** T9 passes. |
| 5 Error prevention | 4 | none | **5a:** End care on Imani (1280×800 frame) asks "End care for Imani Brooks?" with a reason, then "End care" [destructive] and Cancel; focus goes to the first field. On Camille, End care asks first and sends you to record the outcome. Take off, Void this Contract, Withdraw, gap Clear, Remove payment, and Invoice Void and Write off each ask first in words, with "requests sent on the press: none" (acts §1). The top row holds only Message and the phone link. **5b:** the BFF grants End care to a Doula (`transition.go:54`) and serves Priya the Invoices read (200). **5c:** T7 passes. |
| 6 Recognition | 4 | none | **6a:** marks exactly as T2 (reads §1). **6b:** "Message the Client" plus the outline phone link; the strip's acts open dialogs; "Add a Visit" sits beside "Coming up". **6c:** first lines measured in a 1280×800 frame on Camille: On call's answer, Birth Plan's 3 facts (bottom 498), Visits "Coming up / Add a Visit", Care Plan "Only Staff see this; Millie never does.", Invoices Owed/Billed/Left to bill, Messages "Unanswered since Sat Dec 12, 1:50pm." (top 408), Activity filter then Today, Details card. Contract and Offers checked on Tamsin, Doula fees in Dee's walk ("Owed to Lena Vasquez since Dec 12"). **6d:** reads §2. Tamsin's marked On call line is 2nd, under a filled Contract (Sent). After an outcome, On call sits just before Activity, and Details is last. |
| 7 Efficiency | 4 | none | T1–T5 pass (§2). **7f:** acts §1 summaries. Every act takes 2 presses. Focus lands on the gap form's h3, the first radio "The baby was born alive", "Change the Draft Contract" h3, the Care Plan textarea, the Offer dialog's first radio, Mark fee paid's "Date paid", and the email link. |
| 8 Aesthetic | 4 | none | **8a:** 1280×800 frame. Each of the 11 lines was picked in turn, and each time scrollY = 0 and h1 bottom = 201. The heading, the state line and the first row end ≤ 800: On call 492, Birth Plan 498, Visits 599, Messages 706, Care Plan 633, Contract 642, Invoices row 634, Offers 447, Birth outcome fieldset 759, Activity "Today" 583 and its first entry, Details 743. **8b:** Priya at 375×740: the strip ends at 410, On call at 471, Birth Plan at 515. **8c:** tallest is Care Plan at 1708 (1440×900). **8d:** parts closed. Comfort and pain relief opened at 375×740; the answer sits at 370–420. **8e:** Tamsin's empty Visits reads "No Visits yet. Add a Visit". **8f:** acts §3. **8g:** the strip holds no mark. **8h:** 3 groups: top row, strip, list. **8i:** Priya's list bottom 746. |
| 9 Recovery | 4 | none | **9a:** T10 passes. **9b:** acts §6: on all nine forms the typed text is kept, the summary takes focus and names the field. **9c:** acts §7: rows are kept (68→68, 48→48, 30→30) and an alert appears beside the button. |
| 10 Help | 3 | **10d:** walkers asked what on-screen terms meant. Priya: "Care", as a section and in "End care"; "Left to bill"; "Not yet scheduled". Dee: "Start care"/"End care" ("I don't know when I'm meant to press them"); "Offer this work". Lena: "Care Plan" next to "Birth Plan"; "Void"; "written off"; "Owner or Admin"; "Last Visit" under "Coming up". | **10a:** T6. **10b:** Tamsin's empty Visits, Messages and Invoices panes ("Invoices start once Tamsin signs the Contract."); the pack's shots for the rest. **10c:** the void warning says "Voiding ends this Contract for good…" before the confirm. |

**Total: 37/40.**

## 2. Jobs

| Job | Result | Actions | Evidence |
| --- | --- | --- | --- |
| T1 | pass | 2 | 375×740 frame: the Birth Plan line at 563 (Renata's header; Priya's is 515, and 586 at 320×640). Pressing "Comfort and pain relief" shows "No epidural unless I ask twice…" at 370–420. "Print or save as a PDF" and "Change the Birth Plan" are present. Priya's walk Act 7. |
| T2 | pass | 0 | reads §1, read before any walk saves. Camille: On call amber and Messages amber only. Imani: Contract amber and Invoices red. Tamsin: On call amber. Odalys: Contract amber. Grace: none. All three facts are labeled. |
| T3 | pass | 2 | acts §5. After the line, the Nov 28 entry starts at 685 (one scroll); its Change puts focus in the "Notes" textarea. Add a Visit gives focus to its h4. Priya's walk: "Visit saved" in place, and the new Thu Dec 17 sits under "Coming up" with no reload. |
| T4 | pass | 1 | acts §5. "Message the Client" shows the newest Message at 527–670 and the focused reply field at 684–728 in 740. The pane's first line is "Unanswered since Sat Dec 12, 1:02pm." acts §14 and Priya Acts 22–23: the reply appends in place, focus stays in the field, and the mark clears with no reload. |
| T5 | pass | 1 / 2 | Dee's walk: Owed "$750.00 Due Dec 26" after 1 action; Details then Record payment. Saving updates Owed to $0.00 and the row to "Paid Dec 12 Check" in place. Void this Contract asks first. |
| T6 | pass | 2 each | acts §9 (BFF `?kind=` requests). Contract sent: Renata, Oct 10, 10:30am. Doula added Bethany: Renata, 1:03pm. Gap recorded: Renata, 1:03pm. Load more keeps rows in place. |
| T7 | pass | n/a | reads §10c: Lena reads "Your fee $450.00 … Paid … by check". Camille's address gives Page not found with a 404 and no body. Doula fees and Offers return 403 and are not drawn. acts §12: every drawn act returns 400 and every undrawn act returns 403 with its message. |
| T8 | pass | n/a | h1 "Millie Boyd"; nav named "Millie Boyd"; one visible h2. Line names include "Invoices, $600.00 overdue since Nov 30" and "On call, no Doula on this work"; unmarked lines carry the bare name. Both call links read "Call Millie Boyd, (585) 555-0142". Change buttons name their rows. |
| T9 | pass | 7 | reads §10b. Stops: Message the Client, Call…, End care, Change the due date, Change the Doulas, On call line, Birth Plan line. acts §13: `hiddenUnderTheRow` [] at 375 and 1280. |
| T10 | pass | n/a | reads §5. Each of the 12 reads refused alone gets "We could not load the …" plus Try again in the pane and the red mark "{Section}, could not be read". On call keeps "Nobody tonight". The record's own read refused shows "You cannot view this … Go to your Practice overview". |

## 3. Craft (/20)

Grid. Cells are pass or fail. The shots were viewed at 1280 and 375, dark and light, on the 6c Clients; the measurements are from reads §12–13 and my frame.

| Pane | C1 | C2 | C3 | C4 | C5 |
| --- | --- | --- | --- | --- | --- |
| Header and list | pass | pass | fail (contrast not computed from tokens) | pass | pass |
| On call | pass | pass | fail (same) | pass | pass |
| Birth outcome | pass | pass | fail (same) | pass | pass |
| Contract | pass | pass | fail (same) | pass | pass |
| Visits | pass | pass | fail (same) | pass | pass |
| Care Plan | pass | pass | fail (same) | pass | pass |
| Birth Plan | pass | pass | fail (same) | pass | pass |
| Invoices | pass | fail: the time/date role is 17.9/27.745 on the record but 17.773/26.66 in the Invoices list's DataTable (reads §12) | fail (same) | pass | pass |
| Offers | pass | pass | fail (same) | pass | pass |
| Doula fees | pass | pass | fail (same) | pass | pass |
| Messages | pass | pass | fail (same) | pass | pass |
| Activity | pass | fail (same role drift, ActivityLog time against the list's cells) | fail (same) | pass | pass |
| Details | pass | pass | fail (same) | pass | pass |

| Dim | 0–4 | Failed checks | Evidence |
| --- | --- | --- | --- |
| C1 | 4 | none | Domain-only parts: the Pregnancy cell with its 42-week line and on-call band, "Nobody on call from 6:00pm" with a "Put Bethany on call tonight" act, the Birth Plan folded by part, and the Care Plan's "Only Staff see this". No card grid, hero metric, gradient or emoji. |
| C2 | 3 | "Same role same style on every Staff screen": the time role is 17.9px/27.745 on the record and 17.773px/26.66 on the Invoices list (reads §12, light and dark). | Hanken Grotesk, self-hosted with a fallback. Tabular numbers measured on Invoices `td`/`dd` and Activity `time`. Prose at 650px measure. No overflow at 320 except 4h's clipped labels (counted under usability). |
| C3 | 3 | Contrast in both themes is not evidenced for text and controls. I measured only the focus ring (9.07 light, 9.13 dark) before the budget ran out. | Palette from the use scene in both themes (shots). Selection is tinted (oklch 0.82 0.033 256). Scrollbar is tinted and thin. Underline offset is 3.58px. Ring is 2px Ink Blue. Caret is explicit Ink. One meaning per hue: amber marks act, red marks error or overdue, green marks Paid. |
| C4 | 4 | none | Pane heading tops are 351 on every line and the list top is 351 (aligned). Strip and table share the 281→931 edges in the Invoices shot. Related, group and section spacing read clearly in the Care Plan and Offers shots. The job fills the first screen at 1280 and 375 (8a, 8b). |
| C5 | 4 | none | DESIGN.md names one signature, the activity ledger. The one motion is the fold scroll, smooth and instant under `prefers-reduced-motion` (DESIGN.md "Folded plan"). Nothing else is ornament. |

**Total: 18/20.**

## 4. Findings, ranked by harm to a real person's job

1. **10d: words readers had to ask about** (all panes, Camille, Imani, Tamsin and Morgan Grier, every width).
   - Priya asked about "Care" and "End care", "Left to bill" and "Not yet scheduled".
   - Dee said "I don't know when I'm meant to press" Start/End care.
   - Lena asked about "Care Plan" next to "Birth Plan", "Void", "written off", "Owner or Admin", and "Last Visit" under "Coming up".
   - Fix: one short hint line under "End care" and "Start care" in their dialogs and on the strip (for example "When the last postpartum Visit is done"). Rename the "Not yet scheduled" Visit row to "No date yet". Under Invoices, add a hint for "Left to bill" ("of the fee, not yet on an Invoice"). Move "Last Visit: …" out of the "Coming up" run, to the "Earlier" heading. Give the Care Plan heading its "Only Staff see this" line in the list's accessible name, or a subtitle.
2. **4h: clipped text boxes** (Care Plan pencils, Invoices "Details" caret, Messages "Millie"; Camille; 375×740 and 320×640).
   - `span.label` scrollWidth is greater than clientWidth: 283/28, 49/28 and 40/1.
   - Fix: if these labels are meant to be hidden, use the `.visually-hidden` class (clip-path with 1px), not a width clamp, so nothing is clipped mid-glyph. If they are meant to show, let the button grow or wrap.
3. **4a: the Invoices frame is wider than the measure** (Invoices, Camille, 1440×900).
   - `stack-l.frame` is 704px against a measure of 650 and a table allowance of 662.
   - Fix: drop the frame's negative inline margins (the hanging tint ground for an opened row), or put them on the opened row's ground only, so the block is ≤ 650.
4. **C2: time and date type drifts between the record and the Invoices list** (Activity and Invoices, every width).
   - 17.9px/27.745 on the record against 17.773px/26.66 in the Invoices list's DataTable.
   - Fix: one token for data cells and log times, used by both `DataTable` and `ActivityLog`.
5. **C3: contrast in both themes not evidenced** (every pane).
   - This is my gap, not a finding of a failure.
   - Fix (for the pack): add a computed contrast table from tokens.css for Secondary Ink on surface and on surface-container, the amber mark, the Offers status strip's text on its tint (dark), and badge text, in both themes.

Noted, not scored:

- Lena can read Marisol's private reason for a gap ("Her daughter's recital in Buffalo").
- Create Invoice posts on its first press (no form; acts §1), which matches the billing-question design.
- The Messages line's accessible name says "since today" with no time, while the pane gives the time.
