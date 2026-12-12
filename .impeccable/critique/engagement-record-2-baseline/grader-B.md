# Grader B: Engagement record, second climb baseline

Grader notes: live readings in Claude in Chrome, my own tab, as Renata, in same-origin iframes (frame size beside each reading). No tool failed in my session. Forced colors not read; dark/light judged from the walk shots. Live ids differ from the pack's (reseeded); Clients and states match.

## 5 (written first). Expected and missing, before reading the surface brief

Written after reading only my brief and the rubric's jobs and looking at Camille (Millie Boyd)'s record at full width as Renata.

1. A way back to the list above the name (breadcrumb or back link). Source: Stripe Dashboard customer page ("Customers >"), GOV.UK "Back" link, Linear issue breadcrumb.
2. Previous / next record without returning to the list. Source: Linear (j/k), Gmail, HubSpot record pager.
3. A command palette or keyboard shortcuts on the record. Source: Linear (Cmd+K), Stripe Dashboard (Cmd+K, "?").
4. Copy link / copy ID for the record. Source: Linear ("Copy issue URL"), Stripe (ID chip with copy).
5. A link from the header to the person's own record (the Client record). Source: Stripe (payment -> customer link in header), HubSpot (deal -> associated contact card).
6. Counts on the section lines (how many Visits, Messages, Invoices). Source: GitHub repo tabs ("Issues 12"), Linear project tabs, HubSpot association cards "(3)".
7. A free-text internal note on the record as a whole, apart from Messages. Source: HubSpot "Note" composer, Stripe customer "Notes", Linear comments.
8. Files / attachments on the record. Source: HubSpot attachments card, Salesforce Files related list.
9. Search or text filter within Activity. Source: Stripe events log, GitHub audit log search.
10. Hovering a day-grouped time shows the full instant. Source: GitHub / Linear time tooltips.
11. An overflow ("...") menu for the rare record acts. Source: Stripe ("..." on customer), Linear issue menu.

Against the brief's Category baseline (read after the list above):

| # | Verdict in the baseline | Does it hold for a reader those products trained? |
| --- | --- | --- |
| 1 | Declined (row 21b): the top bar marks the list; holds "only if 3a passes" | **Does not hold.** 3a fails: the Clients list's "Boyd" filter is empty after the Backs (`acts.md` §8, `searchValueAtEnd: ""`). By the brief's own condition the decline is unsound. |
| 2 | Declined (row 17), no job on record | Holds for now; a Doula working one Client at a time does not page records. |
| 3 | Declined (row 16, #2956, founder) | Holds; recorded decision with a WCAG 2.1.4 reason. |
| 4 | Declined (rows 14, 15) | Holds; the address bar carries it. |
| 5 | Built: Details has "View Client" (seen live on Ingrid, Morgan Grier) | Built, but only in the last section; a Stripe-trained reader looks in the header. Minor. |
| 6 | Not in the baseline | Not in the baseline. Weak case: lines carry marks, not counts; I name it but do not fail on it. |
| 7 | Built as the Care Plan (row 29) | Holds. |
| 8 | Declined (row 30, personas asked) | Holds. |
| 9 | Not in the baseline (9b filters by kind only) | Not in the baseline; kind filter answers T6 in 2. Not failed. |
| 10 | Not in the baseline | Not in the baseline; each time is a `<time datetime>` (acts §9) but there is no visible absolute instant beyond day + clock, which is enough. Not failed. |
| 11 | Declined (row 28) | Holds (two-action cost, GOV.UK has none). |

## 1. Usability (/40)

| # | Score | Failed checks | Evidence for passes |
| --- | --- | --- | --- |
| 1 Visibility | 2 | **1a**: list and pane heading move 50px when held pane reads land (445 -> 395, `loading-1a.md`); with the record read held, no name is drawn at 300/2300ms and the list moves 52px. **1d**: Morgan Calloway's Visits read serves `next.scheduledAt 2026-12-22T13:00` and `last 2026-12-11`; the pane says "Coming up ... No Visit scheduled." (`reads.json` §6, drawn vs responses) | 1b: strips on six Clients (`reads.md` §3): Tamsin "No Doula yet", Imogen "Due No due date / Give the due date", Lena's strip has no acts. 1c/1c': On call pane first line "Nobody on call tonight: Priya Raman cannot be reached until Sat Dec 12, 10:00am." (live 1280×800), amber mark on the line, nothing in the strip. 1e: 0 console errors on 32 state×width loads (`reads.md` §7). |
| 2 Real world | 3 | **2e**: Camille's Contract reads "Draft, done / Sent Oct 10 by Renata Alvarez / Signed Oct 17 by Camille Boyd": the Draft step has no day and no who (`acts.md` §3 pane text; Grace's live: "Draft, done Sent, done Dec 12 by …") | 2a: live find on Camille's page, visible text and aria-label/title: no "Engagement" (1280×800 frame). 2b: 37/36/28 weeks, none for Imani/Mira/Imogen (`reads.md` §3). 2c: day headings Today/Monday/Nov 28, `<time datetime>` 5/5 (acts §9). 2d: capitals hold in the strings read. |
| 3 Control | 2 | **3a**: Back from the Clients list with the "Boyd" filter returns to the list with the search empty (`acts.md` §8). **3b**: On call "Change days" opens a form with "Save on-call days" and no Cancel; focus stays on the opener (acts §1; confirmed live 1280×800: buttons after open "Change days, Save on-call days, Change days"). | 3c: Birth Plan page links "Millie" to `#birth-plan` and lands on it (acts §8). 3e: `aria-current` Clients=page; no back link above the name. Other forms' Cancel returns focus to the opener (acts §1). |
| 4 Consistency | 1 | **4a**: Invoices table 1108px at 1440 against max-content 649 (+32 = 681), InvoiceSection uses no `grows` column; On call's `dl` rows 1108 and card headings 845 against `--measure` 650 (`reads.json` §8). **4d**: an expired Offer's card head is red (Tamsin, `owner-no-doula-six-offers-long-note-offers-dark-1280.png`): red outside overdue/error/confirm breaks One Meaning Per Hue. **4e**: the breadcrumb decline (row 21b) is conditional on 3a, which fails. **4f**: T8 fails (below). | 4b: two columns at 1440/1280 (split 1359/1207 ≥ 800), list alone at 768/640(200% at 1280)/375/320 (split 720/598/333/278), no `@media` in the route, RecordDetail or panes (grep; only `@media print` on the Birth Plan page). 4c: `sectionList` prop on RecordDetail. 4d': Offers and fees are status-headed cards. 4g: T9 passes. 4h: 0 overflow, 0 clipped at 375/320 on all panes (`reads.md` §9); smallest named targets "Terms" summary 25px tall (≥24). Note: unnamed `input` 40×40 recur on every pane (not resolved; likely the attach control). |
| 5 Error prevention | 2 | **5a**: one press sends, with no ask: gap "Clear" (DELETE), Offer "Withdraw" (POST), Imani's "Void this Contract" with the request open (POST void), Invoice "Void" and "Write off" on Imani and Camille (acts §2). **5c**: T7 fails. | 5b: Priya's money reads are served her by the BFF (`contract/invoices` with amounts, `reads.md` §10d), so drawing them is not a refused read; "Mark care complete" is from `statusMoves`. |
| 6 Recognition | 3 | **6d**: Tamsin's On call line, amber-marked, sits 8th, under empty Invoices, Birth Plan and Care Plan (`reads.md` §2). | 6a: marks exactly as T2 lists on all five Clients (`reads.md` §1); strip's three facts on the first screen at 1280. 6b: two top-row moves, strip acts open dialogs, "Add a Visit" beside "Coming up". 6c: first lines read for On call, Birth Plan (three facts), Visits, Messages ("Unanswered since Sat Dec 12, 12:50am."), Care Plan ("Only Staff see this; Millie never does."), Invoices (Owed/Billed/Not billed yet), Offers (state line + "Offer this work"), Activity, Contract (Grace's steps), Details. |
| 7 Flexibility | 2 | **T3 (7c)**: "Add a Visit" puts focus on the `h4` "Add a Visit", not the first field (acts §5, 375×740 and 1280). **7f**: "Record a time out of reach" focuses the `h2` "On call" (live 1280×800; pack: `body`); "Change the Draft Contract", "Offer this work" and "Mark fee paid" focus their `h3`, not the first field (acts §4). | T1, T2, T4, T5 pass (section 2). Care Plan Add, Birth outcome answer and Details email reach a field/link in 2. |
| 8 Aesthetic | 1 | **8c**: at 1440×900 Care Plan's page is 2097px and Visits 1866px, over 1800 (`reads.json` §8). **8e**: Ingrid's empty Messages pane is heading + 3 line boxes + a button, Contract heading + 4 line boxes (live 1280×800: paragraphs 28/56 and 28/88 at line-height 27.7). **8i**: Priya's 10 lines end at 854px at 1280×800 (`reads.md` §10a). | 8a: every pane at 1280×800 scrollY 0, heading top 395, first row bottom ≤ 651, h1 on screen. 8b and 8h: Priya at 375 sees facts, On call and Birth Plan lines; three decisions (top-row list, strip group, section list). 8d: whole plan folded; pain-relief part 66–479px at 375×740 (live). 8f: Camille's "Void this Contract" link last, discloses in place, Cancel returns focus; Imani's red Button beside "Decline", no other red fill. 8g: list 208px (13rem), marks by shape. |
| 9 Recovery | 1 | **9a**: T10 fails. **9b**: 400 on Add a Visit, Visit notes, Care Plan Add and Offer this work leaves focus on the submit button (or a summary saying only "Check what you entered.") and names no field; Add a Visit keeps no typed value; Record payment, due date, gap and fee-paid have no BFF refusal in the pack (acts §6). **9c**: "Show earlier Messages" and Activity "Load more" have no refused-request evidence (acts §7, gap named in the pack). | Visits' "Show earlier" refused keeps 60 rows and says so with "Try again". Reply refusal: ErrorSummary focused, field named, text kept. |
| 10 Help | 3 | **10d**: walkers asked the meaning of "Care phase", "Mark care complete", "Void" vs "Write off", "Reverse" vs "Refund payment", "Gap in on-call cover", "Terms" (walk-priya, walk-dee, walk-lena). | 10a: T6 passes. 10b (live 1280×800): Grace's Invoices "Invoices start once Grace signs the Contract.", Offers "Nobody has been offered this work yet. Offer this work", Plans "not started yet" + Start; Ingrid "No Visits yet. Add a Visit", Activity money kind "Nothing of this kind yet."; Imani "No Birth Plan. This is postpartum care."; Mira "No Birth Plan. The birth outcome is recorded."; Imogen "No due date yet, so there are no on-call days."; Erased Client's Details says the invite cannot be sent. 10c: void warning words before confirm. |

**Total: 2+3+2+1+2+3+2+1+1+3 = 20/40.**

## 2. Tasks

| Task | Result | Actions | Evidence |
| --- | --- | --- | --- |
| T1 | Pass | 2 | Live 375×740: "Birth Plan", then "Comfort and pain relief"; "No epidural unless I ask twice. Nitrous if it is offered." at 370–420px; "Print or save as a PDF" (607) and "Change the Birth Plan" (663) under the plan. Line on first screen at 375 and 320 as Priya (bottoms 567/612, `reads.md` §10a). Priya's walk: 2. |
| T2 | Pass | 0 | Marks exact on Camille, Imani, Tamsin, Odalys, Grace (`reads.md` §1, before saves); facts in strip. |
| T3 | **Fail** | 2 / 2 | Visits line, note one scroll away (701–1051 at 740), "Change" focuses Notes. But "Add a Visit" focuses the `h4`, not its field (acts §5). Saves in place proven (walk-priya G3-4, G4-4). |
| T4 | Pass | 1 | "Message the Client": focus in "Message Millie" (684–728), newest Message 584–727 on screen, "Unanswered since Sat Dec 12, 12:50am." (acts §5). Send keeps focus, mark cleared (walk-priya G5-4). |
| T5 | Pass | 1 / 2 | Owed $750.00 Due Dec 26 after the Invoices line; Details caret then Record payment; save updates row and figures in place (walk-dee G1, G2). Void this Contract present and asks first (G4). Note: after "Continue" focus dropped to BODY. |
| T6 | Pass | 2 each | Contract and money: "Oct 10 Contract sent, Renata Alvarez"; Doulas and on call: "Put on this work as the Doula: Bethany Kroll, Renata Alvarez", "Gap in on-call cover added, Renata Alvarez" (acts §9); BFF `?kind=` requests; Load more in place. |
| T7 | **Fail** | n/a | Morgan Grier: fee and terms from the BFF (Contract pane), but nothing says whether it is paid (`reads.md` notes; walk-lena Goal 2). Camille's address 404 with no data; Invoices without amounts. |
| T8 | **Fail** | n/a | h1 "Millie Boyd", nav named "Millie Boyd", marked lines named correctly, call link "Call Millie Boyd, (585) 555-0142". But the strip's two acts are named "Change" and "Change" (`reads.md` §10b), not naming their rows. |
| T9 | Pass | 7 | Renata: Message the Client, Call Millie Boyd…, Mark care complete, Change, Change, On call, Birth Plan = 7; Priya 6 (`reads.md` §10b); outline 2px visible. |
| T10 | **Fail** | n/a | 10 of 12 say "We could not load the …" with Try again and the red-marked line (`reads.md` §5). Doula fees refused (Morgan Grier) shows "No Doula on this work has an agreed fee.", no mark, no Try again; Details refused shows the contact card with no failure words and no Try again (the line is marked). Record refused: "You cannot view this … Go to your Practice overview". |

## 3. Craft (/20)

Pane × C1–C5 (1280 and 375, dark and light walk shots on the 6c Clients, plus live frames):

| Pane | C1 | C2 | C3 | C4 | C5 |
| --- | --- | --- | --- | --- | --- |
| Header and list | pass | **fail**: Doulas value wraps mid-name ("Priya Raman, Bethany / Kroll") at 1280 while the Pregnancy cell floats "On call since Dec 11" between the weeks and Due (`owner-full-record-on-call-light-1280.png`) | pass | **fail**: Priya's 10-line list runs to 854 > 800 (density/first screen) | pass |
| On call | pass | pass | pass | **fail**: two right edges in one pane, tonight block at 650px, Doula rows and "Change days" at the pane edge 958px (`reads.json` §8; same shot) | pass |
| Birth outcome | pass | pass | pass | pass | pass |
| Contract | pass | pass | pass | pass | pass |
| Visits | pass | pass | pass | pass | pass |
| Care Plan | pass | pass | pass | pass | pass |
| Birth Plan | pass | pass | pass | pass | pass |
| Invoices | pass | pass (tabular-nums measured live) | pass | **fail**: figures strip ends at 650, table runs to 958/1108 with Method and Details pushed far right (`owner-full-record-invoices-dark-1280.png`) | pass |
| Offers | pass | pass | **fail**: expired head red (Tamsin dark 1280) | pass | pass |
| Doula fees | pass | pass | pass | pass | pass |
| Messages | pass | pass | pass | pass | pass |
| Activity | pass | pass | **fail** (state): the current filter "All" is drawn like the other three links (light 1280 shot; Dee's walk) | pass | pass |
| Details | pass | pass | pass | pass | pass |

| Dimension | Score | Failed checks | Evidence |
| --- | --- | --- | --- |
| C1 Specificity | 4 | none | Pregnancy cell with 42-week line, On call "covers tonight", Birth Plan folds: domain-born; no Refuse-list scaffold found. |
| C2 Typography | 3 | header composition: name wrap and floating "On call since" | Hanken Grotesk self-hosted, h1 600; `tabular-nums` on Invoices cells (live); prose at 650px measure. |
| C3 Color and surface | 3 | one color means one thing (Offers' red expired head; Activity filter state not drawn) | Caret, selection (`oklch(0.376 …)`), scrollbar color, underline offset 3.8px all set (live). |
| C4 Rhythm and composition | 2 | alignment (On call, Invoices two right edges); density (Doula's list past 800) | Spacing grouping otherwise consistent across panes in shots. |
| C5 Signature and restraint | 4 | none | Activity ledger as named signature; no scattered motion seen; quiet elsewhere. |

**Total: 16/20.**

## 4. Findings, ranked by harm to a person's job

1. **Irreversible acts fire on one press** (5a). Gap "Clear", Offer "Withdraw", Imani's "Void this Contract" (request open), Invoice "Void" and "Write off" (Imani, Camille), Dee/Renata, 1280. Fix: the Contract's in-place confirm pattern (words, destructive Button, Cancel) on each.
2. **Lena cannot read whether her fee is paid on Morgan Grier's record** (T7), 375. Fix: add the paid line (date, method) beside "Your fee" in the Contract pane, from the record read.
3. **Next Visit wrong on a long record** (1d). Morgan Calloway, Visits, 1280: "No Visit scheduled." while the BFF serves next Dec 22. Fix: draw "Coming up" from the read's `next`, not the loaded rows.
4. **Two refused reads look like real data** (T10). Doula fees (Morgan Grier) says "No Doula on this work has an agreed fee."; Details shows the card. 1280/375. Fix: the shared "We could not load …" + Try again + red mark.
5. **Back loses the list's filter** (3a). Clients list "Boyd", 1280. Fix: keep the filter in the URL/history state.
6. **Refused saves don't name the field or move focus** (9b). Add a Visit, Visit notes, Care Plan, Offer this work, 1280. Fix: map `details` keys to fields, focus ErrorSummary; keep typed values.
7. **Forms open with focus on a heading** (T3, 7f). Add a Visit (Camille, 375/1280), Record a time out of reach (Camille, 1280), Change the Draft Contract (Odalys), Offer this work (Tamsin), Mark fee paid (Reese). Fix: focus the first field.
8. **"Change days" has no Cancel** (3b). Camille, On call, 1280. Fix: add Cancel returning focus to the opener; focus the first date field.
9. **Strip "Change" buttons unnamed by row** (T8). Camille, 1280/375. Fix: "Change the due date", "Change the Doulas" (visually hidden suffix).
10. **Tamsin's marked On call line sorts below empty lines** (6d). 1280. Fix: in `sectionOrder.ts`, a marked line is never empty.
11. **Contract's Draft step has no day or who** (2e). Camille, Grace, 1280. Fix: serve and draw "Drafted {day} by {name}".
12. **Words walkers had to ask about** (10d): Care phase, Mark care complete, Void vs Write off, Reverse vs Refund, Gap in on-call cover, Terms. All widths. Fix: GLOSSARY words a doula says; a hint line under Void/Write off.
13. **Loading shift and missing name** (1a). Camille, 1280: 50px jump; name absent while the record read is held. Fix: reserve the strip's full height in the placeholder; draw the name from the nav state.
14. **Doula's list runs past the first screen** (8i). Priya, 1280: 854px. Fix: tighten the line to 44px or the header's height.
15. **Tall panes** (8c). Care Plan 2097px, Visits 1866px at 1440. Fix: denser Care Plan rows from a 44rem container; page Visits' Earlier.
16. **Empty states run long** (8e). Ingrid's Messages (3 lines) and Contract (4 lines), 1280. Fix: one line plus the act.
17. **Width rule broken** (4a). Invoices table 1108 vs 681; On call rows at pane width. Fix: shrink the table to max-content, or a `grows` column with a `track`; hold On call's rows to the measure.
18. **No evidence for two "Load more" refusals** (9c). Camille's Messages and Activity. Fix: the gather script must refuse the real next page (past the held rows).
19. Craft: red head on expired Offers (Tamsin; use neutral, red is overdue/error only); Activity's current filter not drawn as current (use the Clients list's selected style); header wraps "Bethany / Kroll" and floats "On call since" (Camille 1280); On call and Invoices two right edges.
20. Also seen, not scored: after Record payment's "Continue" focus drops to BODY (Dee); Void's confirm buttons below the 800px fold (Dee, 1280); at 375 picking a section scrolls the name off (Lena); "Answered." after a reply to only half the thread (Priya).
