# Grader C — Engagement record, second climb baseline

## 5. Expected and missing (written before reading the surface brief)

Written after reading only my brief, the rubric's jobs and a first look at Camille (Millie Boyd)'s record at full width (reached Clients list → Client record → "Birth" card; tab 1920 wide).

| # | Expected, could not | Where the expectation comes from |
| --- | --- | --- |
| E1 | A way up to the Client record this work belongs to (breadcrumb "Clients › Millie Boyd › Birth", or the name as a link). The record has no back link and no link to the Client record; the interactive tree in `main` holds none (only `#messages`, `tel:`, strip buttons, lines). Reaching the record took Clients list → Client record → "Birth"; going back up is browser Back only. | Linear (Team › Project › Issue breadcrumb), Stripe Dashboard (Payment → Customer link in the header), HubSpot deal → associated contact card, GOV.UK case-working "Back link" pattern |
| E2 | Previous / next record without returning to the list | Linear (j/k, arrows in the issue header), Gmail, Zendesk ticket views |
| E3 | A command menu or keyboard shortcuts for the record's acts | Linear (Cmd-K, single-key shortcuts), Stripe Dashboard (search, "/" shortcuts) |
| E4 | Copy the record's link / id | Linear ("Copy link", Cmd-Shift-,), Stripe (copy id beside the object) |
| E5 | One "More" overflow for less frequent acts (end care, void, etc.) instead of acts scattered across panes | Stripe Dashboard ("..." on a payment/customer), Linear issue "..." menu |
| E6 | Attachments / files on the record (a scan of a signed paper form, a hospital birth-preferences sheet) | HubSpot / Salesforce record "Attachments", Jane App chart files, Zendesk attachments |
| E7 | A free-form internal note / comment on the work, timestamped, separate from the Client thread | Zendesk internal notes, HubSpot "Notes", Linear comments |
| E8 | Tasks / follow-up reminders on the record ("call her Thursday") | HubSpot tasks, Salesforce activities |
| E9 | Search or filter within the record's history by text | Stripe events/logs search, Linear activity filter |
| E10 | Email the Client from the header (mailto beside the phone) | Stripe customer header (email shown under the name), HubSpot contact header actions (Email, Call) |
| E11 | Follow / subscribe to the record for notifications | Linear "Subscribe", Zendesk "Follow" |
| E12 | Next appointment in the header at a glance (not one action away) | Jane App patient header ("Next appt"), Calendly/Acuity client view |
| E13 | Print or export the whole record (not only the Birth Plan) | Jane App chart export to PDF, GOV.UK case "download a copy" |

(Each item is marked built / declined / not in the baseline in 5b below, after reading the surface brief's Category baseline.)

---

## Grader notes (method)

- Live: own tab in Claude in Chrome as Renata; every sized reading in a same-origin iframe (`innerWidth × innerHeight` beside each). Removed the iframe and closed the tab at the end. Never landed on /login. No tool failed; nothing is "unverified".
- Live readings taken: Camille at 375×740 (strip text; T1 walk), Camille at 1280×800 (8a: every line picked from the top), Tamsin at 1280×800 (Offers' Terms disclosure; contents of every line above the marked On call line). One misstep: my first 8a loop matched the top bar's "Invoices" link inside the frame and navigated the frame to the Invoices list; re-run with `main nav a[href="#…"]` gave the readings below.
- Everything else from `evidence/reads.md`, `evidence/acts.md`, `evidence/loading-1a.md`, the three walk logs and walk shots. Dark theme and forced colors judged from shots and source (tokens.css, base.css), said where used.

## 1. Usability (/40)

| # | Score | Failed checks | Evidence for passes |
| --- | --- | --- | --- |
| 1 Visibility | **1** | **1a**: the list and pane heading move 50px when held reads land (445→395), and with the record's read held no name is drawn for 4s (`loading-1a.md`). **1b**: at 375×740 the Pregnancy cell has no "on call since" (`.on-call {display:none}` below a 34rem container, `PregnancyLine.svelte:123-129`; my frame 375×740: strip reads "37 weeks / Due Jan 1, 2027", "Dec 11" not rendered); Jamie Bishop's strip has no Doula cell at all (`owner-completed-birth-outcome-dark-1280.png`: Care phase, Born only). **1d**: Morgan Calloway: BFF `visits.next` = Dec 22 1:00pm postpartum, the pane says "Coming up / No Visit scheduled." (`reads.json` §6). | 1c: On call pane's first line "Nobody on call tonight: Priya Raman cannot be reached until Sat Dec 12, 10:00am." on screen on arrival at 1280 (line bottom 445, row bottom 536, `reads.md` §8). 1c': only the On call line carries the amber mark; strip has no copy. 1e: `errors: []` on all sixteen states (§7). |
| 2 Real world | **3** | **2e**: the Draft step carries no day and no who on every Contract (Camille: "Draft , done / Sent , done Oct 10 by Renata Alvarez / Signed , done Oct 17 by Camille Boyd", `acts.md` §3; Grace shot `owner-intake-contract-sent-contract-light-1280.png`). | 2a: no "Engagement" in `main` textContent or aria/title/alt on Camille (my JS find, 0 hits). 2b: 37 / 36 / 28 weeks; none for Imani, Mira, Imogen (§3). 2c: day headings Today / Monday / Nov 28 / Oct 3, every time a `<time datetime>` with offset (`acts.md` §9, 5 of 5). 2d: capitals hold in text read. |
| 3 Control | **2** | **3a**: from the Clients list with search "Boyd", Back returns to the list with the search empty (`searchValueAtEnd: ""`, `acts.md` §8); the record is reached only through the Client record. **3b**: "Change days" (On call) opens a form with no Cancel (`hasCancel: false`, `acts.md` 744-866). | 3c: Birth Plan page's "Millie" link to `#birth-plan` opens that section. 3e: `aria-current=page` on Clients / On call / Contracts; no back link above the name. |
| 4 Consistency | **1** | **4a**: at 1440×900 the On call pane's summary lists (`dl`) are 1108px against a 650px measure (§8); 4a's list of blocks that may take their own widths names no summary list. **4e**: breadcrumbs/up-link decline rests on 3a passing (baseline row 21b says so) and 3a fails; see 5b E1. **4f** (T8 fails): the header's due-date and Doulas' Buttons are both named only "Change" (no label, no describedby; my JS on Camille). **4g** (T9 fails): forms opened do not take focus: "Record a time out of reach" → focus on BODY, "Change days" → focus stays on opener (`acts.md` §4, §1); Dee: after "Continue" in Record payment focus fell to BODY (walk-dee G2-4). | 4b: side by side at 1440 and 1280, list alone at 768 (split 720 < 800), 640 (598), 375, 320 (§8 split). 4c: `sectionList` prop at `EngagementScreen.svelte:4443`; the screen's grids are pane-internal. 4d', 4d: Offers and fees are status-headed cards; hues follow DESIGN.md Status (expired red, pending teal, overdue red). 4h: no overflow, no clipped visible text, no small targets at 375×740 and 320×640 (§9; clipped hits are hidden icon labels). |
| 5 Error prevention | **2** | **5a**: one press sends, with no ask: Offer "Withdraw" (POST withdraw), gap "Clear" (DELETE), Invoice "Void" and "Write off" on Imani and Camille (POST) (`acts.md` §2). **5c** (T7 fails). | 5b: Priya's responses carry the money she is shown (`contract/invoices` 200 with `owedCents`, §10d); no refused read is drawn. |
| 6 Recognition | **2** | **6c**: Contract's first line on Grace is not three steps each with day and who (Draft has neither; "Fee $1,500.00" stands first). **6d**: Tamsin's marked On call line is 8th, below five empty lines (Messages "No Messages yet…", Visits "No Visits yet.", Invoices "start once Tamsin signs…", Birth Plan and Care Plan "not started"; my frame 1280×800). | 6a: marks exact on all five Clients (Camille On call + Messages; Imani Contract amber + Invoices red; Tamsin On call; Odalys Contract only; Grace none, §1); facts labeled, untruncated. 6b: top row "Message the Client" + "(585) 555-0142"; strip acts beside facts; Add a Visit beside Coming up. |
| 7 Flexibility | **2** | **7c** (T3): "Add a Visit" puts focus on the h4 heading, not its first field (`acts.md` T3 press 2). **7f**: "Record a time out of reach" → focus BODY; "Change the Draft Contract", "Offer this work", "Mark fee paid" → focus on the h3, not the first field (`acts.md` §4). | T1, T2, T4, T5 pass (section 2 below). |
| 8 Aesthetic | **2** | **8c**: at 1440×900 Care Plan is 2097px and Visits 1866px, over 1800 (§8). **8i**: Priya's 10 lines end at 854 > 800 at 1280×800 (§10a). | 8a: my frame 1280×800, each line picked from the top: scrollY 0, h1 bottom 201, h2 bottom 432 on all nine; first rows ≤ 651 (§8). 8b: Priya 375×740, strip bottom 462, On call 523, Birth Plan 567. 8d: four parts folded; Comfort answer 370–420 in a 375×740 frame. 8f: Camille's Void is a link at the end; Imani's red Button beside Decline first; no other red fill (§3). 8h: Priya: top row (1), strip with acts (1), list (1) = 3. 8g: list 208px = 13rem. |
| 9 Recovery | **1** | **9a** (T10 fails). **9b**: Add a Visit refused 400: typed date not kept (`typedStillThere: []`), focus on Save, alert "Check what you entered." names no field; four forms have no BFF refusal in the pack. **9c**: no evidence for "Show earlier Messages" and Activity "Load more" (pack gap). | Visits' refused "Show earlier" keeps 60 rows and says so with Try again. |
| 10 Help | **3** | **10d**: walkers asked what "Care phase", "Mark care complete", "Gap in on-call cover", "Void" vs "Write off", "Reverse" vs "Refund", "Terms", "INV-0036", "The Practice never learned what happened" mean (walk-priya, walk-dee, walk-lena). | 10a: T6 passes. 10b: Tamsin's empties read in my frame say what they wait for with the start control. 10c: void warning words before confirm (`acts.md` §3). |
| **Total** | **19/40** | | |

## 2. Tasks

| Task | Result | Actions | Evidence |
| --- | --- | --- | --- |
| T1 | pass | 2 | My frame 375×740: "Birth Plan" line bottom 615 (Renata), "Comfort and pain relief", answer 370–420 on screen; "Print or save as a PDF" and "Change the Birth Plan" present. Line at 320×640 bottom 612 (§10a). Priya's walk G1 agrees. |
| T2 | pass | 0 | Marks exact (§1); strip's three facts on the first screen at 1280×800, labels over values. |
| T3 | **fail** | 2 / 2 | Note one scroll away, Change → Notes textarea focused (pass); "Add a Visit" → focus h4, not the field. Save clauses proven by Priya G3/G4. |
| T4 | pass | 1 | 375×740: focus in "Message Millie" (684–728), newest Message 584–727, first line "Unanswered since Sat Dec 12, 12:50am." (`acts.md` T4); send adds in place, keeps focus, clears mark (Priya G5). |
| T5 | pass | 1 / 2 | Owed $750.00 Due Dec 26 first line after the line; caret shows Record payment; save closes dialog, row and figures update in place (Dee G1, G2). Void asks first (Dee G4). Blemish: focus to BODY after Continue. |
| T6 | pass | 2 each | Contract sent: Oct 10, Renata (money filter); Bethany put on: Renata 12:50am (doulas filter); gap: Renata 12:50am; filter sends `?kind=`; Load more in place (`acts.md` §9). |
| T7 | **fail** | — | Morgan Grier: nothing on Lena's record says whether her fee is paid (found on /offers at action 7, walk-lena); no act refusal read from the BFF (only GET refusals in §10c), while "Write notes" on Marisol's Visits and "Record a time out of reach" are drawn for her. Camille's address → "Page not found", 404 (pass). |
| T8 | **fail** | — | h1 "Millie Boyd", nav named "Millie Boyd", one h2, marked lines named ("On call, Nobody tonight", "Messages, Unanswered since today", "Invoices, $950.00 overdue since Nov 30", "Contract, Void requested"), call link "Call Millie Boyd, (585) 555-0142" all pass; the two strip "Change" Buttons do not name their row. |
| T9 | **fail** | 7 stops | Renata after skip: Message the Client, Call Millie Boyd…, Mark care complete, Change, Change, On call, Birth Plan = 7 (pass, §10b); Priya 6. Fails on "a form, opened, takes focus": Record a time out of reach → BODY; Change days → opener; Continue → BODY. |
| T10 | **fail** | — | Ten reads pass ("We could not load the …" + Try again + red mark). Doula fees refused (Morgan Grier): pane says "No Doula on this work has an agreed fee.", no Try again, no mark. Details' Client read refused: pane draws a partial card (no email, phone) with no words that it could not read (§5). |

## 3. Craft (/20)

Pane × C1–C5 (shots at 1280 and 375, dark and light, on the 6c Client; dark/light read from walk shots).

| Pane | C1 | C2 | C3 | C4 | C5 |
| --- | --- | --- | --- | --- | --- |
| Header and list | pass | pass | pass | **fail**: at 1280 the Doulas cell wraps "Priya Raman, Bethany / Kroll" and pushes Change to a third line while the Pregnancy cell has ~200px empty (`owner-full-record-birth-plan-dark-1280.png`, `-visits-light-1280.png`) | pass |
| On call | pass | pass | pass | **fail**: summary rows 958px (1280) / 1108px (1440) with "Change days" at the pane's right edge, ~450px from its row's words (§8; my 1920 tab shot) | pass |
| Birth outcome (Jamie) | pass | pass | pass | pass | pass |
| Contract (Grace) | pass | pass | pass | pass | pass |
| Visits | pass | pass | pass | pass | pass |
| Care Plan | pass | pass | pass | pass | pass |
| Birth Plan | pass | pass | pass | pass | pass |
| Invoices (Imani) | pass | pass | pass | pass | pass |
| Offers (Tamsin) | pass | pass | pass | pass | pass |
| Doula fees (Reese) | pass | pass | pass | pass | pass |
| Messages | pass | pass | pass | pass | pass |
| Activity | pass | pass | **fail**: the current filter is not marked as the current place: All / Care and Visits / … are four identical underlined links (`owner-full-record-activity-dark-375.png`; Dee G9) | **fail**: filter links wrap raggedly at 375, "Doulas and on call" alone on a second row | pass |
| Details | pass | pass | pass | pass | pass |

| Dim | Score | Failed checks | Evidence |
| --- | --- | --- | --- |
| C1 | 4 | — | Pregnancy line with the 42-week track, "Nobody on call tonight" answer with cover Buttons, Birth Plan parts with answered counts, Visits as a notes log: none is an admin default. No hero metrics, gradient, glass, emoji. |
| C2 | 3 | Same role, same style "measured on 3 screens": not measured (only Client record vs this record, by eye) | Hanken Grotesk via `--font-family-base` (tokens.css:130); tabular nums (base.css:188); Invoices amounts right-aligned in column; notes at 650px measure. |
| C3 | 3 | Activity's current filter unmarked (One Blue Rule spends the primary on "the marker of the current place") | Selection, caret, scrollbar, underline offset in base.css:155-174; both themes from shots; status hues per DESIGN.md. |
| C4 | 2 | Spacing/grouping (header Doulas wrap); alignment (On call rows' actions at the far edge; Activity filter wrap) | Lines 49px each; pane heading level with list top (432/445). |
| C5 | 4 | — | DESIGN.md:171 names the activity ledger as signature; no scattered motion seen; nothing ornamental competes. |
| **Total** | **16/20** | | |

## 4. Findings, ranked by harm to a real person's job

1. **Morgan Calloway's next Visit is wrong** (Visits, Morgan Calloway, all widths): BFF serves Dec 22 1:00pm, pane says "No Visit scheduled." A Doula plans from this. Fix: render "Coming up" from `visits.next` (and the BFF's upcoming list), not from rows loaded. (1d)
2. **Lena cannot tell if she was paid** (Contract, Morgan Grier, 375): her fee and terms show, paid status only on /offers at action 7. Fix: add "Paid $450.00 on Dec 12, by check" or "Not paid yet" under "Your fee" from the BFF. (T7, 5c)
3. **Irreversible acts fire on one press** (Offers Withdraw on Tamsin; On call gap Clear on Camille; Invoice Void and Write off on Imani and Camille; Dee, Renata, 1280): Fix: confirm in place with words that say what it does, destructive Button and Cancel, as "Void this Contract" does. (5a)
4. **Two failed reads show as facts** (Doula fees on Morgan Grier; Details' Client read on Camille; 1280): "No Doula on this work has an agreed fee." stands for a refused read. Fix: "We could not load the Doula fees." + Try again + red line mark; same for Details. (T10, 9a)
5. **Refused saves lose input and name no field** (Add a Visit, Camille, Priya, 1280): date cleared, focus on Save, "Check what you entered." Fix: keep values, focus an ErrorSummary that links to the field with the BFF's detail. (9b)
6. **Tamsin's "no Doula" line sinks below five empty lines** (list, Tamsin, 1280): Fix: in `sectionOrder.ts`, never sort a marked line as empty. (6d)
7. **Forms open without focus in a field** (Record a time out of reach → BODY; Change days → opener; Add a Visit, Draft Contract, Offer, Mark fee paid → heading; Record payment Continue → BODY; Camille/Odalys/Tamsin/Reese, 1280 and 375): Fix: focus the first field on open; keep focus in the dialog after Continue. (T3, T9, 7f)
8. **Strip "Change" Buttons unnamed** (header, Camille, all widths): Fix: "Change the due date", "Change the Doulas" as accessible names (visually hidden suffix). (T8)
9. **Header facts incomplete** (strip): at 375 "On call since Dec 11" hidden; Jamie (completed) has no Doula cell. Fix: let the on-call date wrap under weeks below 34rem; draw the Doula cell in every phase. (1b)
10. **Back loses the Clients search** (Clients list "Boyd" → record → Back, 1280): Fix: keep list filters in the URL. (3a)
11. **Loading jumps 50px; name absent while the record loads** (all, 1280): Fix: reserve the strip's final height; draw the name from the Client record's data already held. (1a)
12. **Contract steps lack the Draft's day and who** (Contract, Grace and Camille): Fix: "Draft Oct 9 by Renata Alvarez". (2e, 6c)
13. **Priya's list runs past 800px** (list, Camille as Priya, 1280×800; bottom 854): Fix: tighten line height to 44px at desk widths or trim the strip's height. (8i)
14. **Care Plan 2097px, Visits 1866px at 1440** (Camille): over the 1800 budget. Fix: two-column Care Plan rows from 44rem already exist; tighten row padding, or page Earlier Visits at fewer rows. (8c)
15. **"Change days" has no Cancel** (On call, Camille, 1280). Fix: add Cancel under Save on-call days. (3b)
16. **On call summary rows span 1108px** (On call, Camille, 1440): Fix: cap the `dl` at `--measure` so "Change days" sits beside its row. (4a, C4)
17. **Words walkers had to ask about** (Care phase, Mark care complete, Gap in on-call cover, Void vs Write off, Reverse vs Refund, INV-0036): Fix: plain verbs and a hint line under each ("Write off: you stop asking for this money"). (10d)
18. Craft: Activity's current filter unmarked (Activity, 375/1280): mark it with `aria-current` styling (bold, no underline, primary bar). Header Doulas cell wraps at 1280 while Pregnancy has spare width: give the Doulas cell `min-content` priority. (C3, C4)
19. Not scored but seen: Dee's Void confirm buttons fell to y=819 below 800 at 1280; the "Terms" disclosure on Offers does open (my frame, `details.open` true after a click), contrary to Dee's walk.

## 5b. Expected and missing, marked against the Category baseline

| # | Expected | Verdict | Does the decline hold for a trained reader? |
| --- | --- | --- | --- |
| E1 | Up-link to the Client record / breadcrumb | Declined (row 21b), with "View Client" in Details (the last section) | **No.** Row 21b says the decline holds only if 3a passes; 3a fails (search lost; the record sits two hops below the list via the Client record). A Linear/Stripe reader expects the parent one press away in the header. |
| E2 | Previous / next record | Declined (row 17): "no job on record" | Holds; Back to the list serves it. |
| E3 | Command menu / shortcuts | Declined (row 16, #2956): WCAG 2.1.4, no persona asks | Holds. |
| E4 | Copy link / id | Declined (row 15): "the address bar holds it" | Holds. |
| E5 | Overflow "More" menu | Declined (row 28): acts beside their facts, a menu adds an action | Holds. |
| E6 | Files on the record | Declined (row 30): files arrive as Message attachments | Holds. |
| E7 | Internal Staff note | Built (row 29) as the Care Plan | Built (as a briefing, not timestamped notes). |
| E8 | Tasks / reminders | Declined (row 31): marks and Overview carry derived state | Holds. |
| E9 | Text search in history | Not in the baseline (row 9b builds kind filters only) | — |
| E10 | Email in the header | Not in the baseline for the header (row 27 puts email in Details) | — |
| E11 | Follow / subscribe | Not in the baseline | — |
| E12 | Next appointment / balance in the header | Declined by amendment of row 4 (#3042): one action away | Holds for Renata by the founder's decision; Dee reached for the balance there (walk-dee). |
| E13 | Print the whole record | Declined (row 18): no job; the Birth Plan prints | Holds. |
