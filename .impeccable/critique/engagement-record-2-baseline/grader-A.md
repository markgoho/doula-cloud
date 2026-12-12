# Grader A: Engagement record, second climb, baseline

## 5 (written first). Expected and missing, before reading the surface brief

Written after reading only my brief and the two rubrics, and looking at Camille (Millie Boyd)'s record live in my own tab at full width (1920 window), 2026-12-12. Marks against the brief's Category baseline are in section 5 at the end.

| # | Expected and could not do | Where the expectation comes from |
| --- | --- | --- |
| E1 | The Client's name in the header links to the person's own record (the Client record) | Stripe Dashboard (a payment's page links its Customer); HubSpot deal page links the contact; Linear issue links its project |
| E2 | A breadcrumb or back link above the name naming the list I came from | GOV.UK Back link pattern; Stripe "Payments >" crumb; Linear "Team > Issue" crumb |
| E3 | Previous / next record without returning to the list | Linear (j/k in issue view); Gmail older/newer; Zendesk ticket prev/next |
| E4 | A record-level overflow menu ("...") for rarer acts | Stripe Dashboard "..." on a customer; Linear issue "..." menu |
| E5 | Copy a link to the record or a section | Linear "Copy issue URL"; Stripe copy ID |
| E6 | Keyboard shortcuts / command palette to jump between sections | Linear Cmd-K; GitHub "?" |
| E7 | The Client's email in the header beside the phone | Stripe Customer header; HubSpot contact header |
| E8 | A "last updated / last activity" stamp at the header | Linear "Updated 2h ago"; Stripe "Last updated" |
| E9 | The next Visit stated at a glance in the header | Jane App, SimplePractice client header (next appointment) |
| E10 | A pinned or internal note at the top of the record | Stripe customer Notes; Zendesk/HubSpot pinned notes |
| E11 | Search or find within the record (messages, visits, activity) | Gmail/Front thread search; Linear search |

---

## Notes on method

- Live readings: my own tab (Renata), a same-origin iframe at 1280×800 (`innerWidth × innerHeight` 1280 × 800 read in-frame) and 375×740 (375 × 740). Iframe removed and tab closed at the end. Nothing created, sent or saved; one form opened and cancelled ("Record a time out of reach").
- Contrast computed from `tokens.css` OKLCH L (L³ as relative luminance, approximate): `--color-on-surface-variant` light L40% on `--color-surface` L99% ≈ 8.9:1; `--color-warning` light L45% on L99% ≈ 7.2:1; dark L72% on L21.5% ≈ 7.0:1.
- Dark theme and forced colors judged from walk shots (both themes) only; forced colors not read.
- Time limit hit before every pane×theme×width shot was opened; the shots I opened are named in the craft grid. Cells I did not open are marked "pass (not opened)" only where a live reading covers the same pane.

## 1. Usability (/40)

| # | Score | Failed checks | Evidence for passes |
| --- | --- | --- | --- |
| 1 Visibility | 2 | **a**: with the pane reads held, the list's top and the pane heading move 50px (445→395) when they land, and with the record's read held the name is not drawn at all and the list placeholder moves 52px (`loading-1a.md`). **d**: no drawn string for Morgan Calloway's next Visit sits beside the BFF's JSON in `reads.md` §6 (only the response); no evidence, fails | b: strips in `reads.md` §3 (Camille, Tamsin "No Doula yet", Imogen "Due No due date / Give the due date", Lena's Morgan Grier no acts). c: On call pane first at 1280 ("Nobody on call tonight: Priya Raman cannot be reached until Sat Dec 12, 10:00am.", live, tonight block bottom 704 in 1280×800); one action at 375 (Priya walk G2). c': On call line amber, strip carries none (`reads.md` §1). e: `errors: []` on all 32 state×width reads (§7) |
| 2 Real world | 3 | **e**: Camille's Contract pane reads "Draft, done" with no day and no who (acts §3 pane text; Priya walk G8-3 "Draft ✓"); the check asks each of the three steps with its day and who | a: no "Engagement" in Camille's page text (live `get_page_text`). b: 37/36/28 weeks; none for Imani, Mira, Imogen (§3). c: day headings ("Today", "Nov 21", "Oct 3"), every time a `<time datetime>` (acts §9: 5 with, 0 without). d: "Every Owner and Admin", "Contract", "Client" capitals as seen. Line names "Contract, Draft, not sent", "Contract, Void requested" (§1) |
| 3 Control | 2 | **a**: Clients list with "Boyd" in the search, open the record, 3 sections, 4 Backs: lands on the list with the search empty (`searchValueAtEnd: ""`, acts §8). **b**: "Record a time out of reach" opens its form in place and focus drops to `<body>` (acts §1, confirmed live 1280×800); "Change days" opens a form with no Cancel and focus stays on the opener; the gap's "Change" leaves focus on the opener and Escape leaves the form open; Dee's Record payment "Continue" drops focus to BODY (walk-dee G2-4) | c: Birth Plan page's "Millie" link lands on `#birth-plan` with the section open (acts §8). e: `Clients=page`, `On call=page`, `Contracts=page` on the record (acts §8) |
| 4 Consistency | 1 | **a**: at 1440×900 On call's Doula rows (`dl`, 1108px) and its `h3` (845px) exceed `--measure` 650px; at 1280×800 958 and 780 (`reads.md` §8); Visits' `h3` 845/780 too. **e**: the breadcrumb decline (baseline 21b) holds "only if 3a passes", and 3a fails. **f**: T8 fails. **g**: T9 fails | b: `sideBySide: true` at 1440 and 1280; split 720 at 768, 598 at 640 (200% zoom), 333 and 278 at 375 and 320, against a 800px 50rem (§8). c: `EngagementScreen.svelte` passes `sectionList={{…}}` (`:4443`) and its `<style>` sets no grid for the list (only `.details-split`, `.beside`). d': Offers and Doula fees are status-headed cards (shots). d: Badges and hues (overdue red, Awaiting blue, Withdrawn/Declined neutral). h: no horizontal scroll on any pane at 375 and 320 (`scrollWidth` 365/310 < 375/320), only visually-hidden spans clip; smallest target "Terms" summary 25px tall ≥ 24 (§9) |
| 5 Error prevention | 1 | **a**: four acts that are not undone send on their first press with no confirm: Offer "Withdraw" (POST …/withdraw), the gap's "Clear" (DELETE …/coverage-gaps), Invoice "Void" and "Write off" on Imani's and Camille's (POST …/void, …/write-off) (acts §2). **b**: Priya is drawn "Mark care complete" and the due date's "Change" (reads §10a, Tab order) with no BFF reading that she may do either; no evidence, fails. **c**: T7 fails | "Mark care complete" and "Take off" ask first in a dialog (acts §2); top row holds only "Message the Client" and the phone (§10e) |
| 6 Recognition | 2 | **c**: Reese Bishop's unpaid Doula fee card strip reads "Not paid yet" with no day (shot `owner-fee-unpaid-doula-fees-light-375.png`; walk-dee G8-1). **d**: Tamsin's marked On call line is 8th, below Birth Plan and Care Plan, both not started (§2; walk-lena / Dee G7 "not started") | a: marks exactly as T2 lists on Camille, Imani, Tamsin, Odalys, Grace (§1); facts with labels on first screen at 1280 (live h1 bottom 201, strip above 375). b: "Message the Client" 1 press → focus `textarea "Message Millie"` (acts §5 T4); phone outline link; strip acts open dialogs; "Add a Visit" beside "Coming up". c (others): On call, Contract (Grace "Waiting for"), Visits, Care Plan, Birth Plan facts, Invoices (Imani), Offers (Tamsin), Messages, Activity, Details as read |
| 7 Flexibility | 1 | **T3** (c): "Add a Visit" puts focus on its `h4`, not its first field (acts §5, 375×740). **T4** (d): on arrival the newest Message spans 584–727 and the docked reply row 684–728 in a 740 screen: the last 43px of the newest Message sit under the reply row (acts §5 T4; shot `owner-full-record-messages-dark-375.png`). **f**: "Record a time out of reach" ends at focus on `<body>` (acts §4, live) | T1 pass, T2 pass, T5 pass (below) |
| 8 Aesthetic | 2 | **c**: at 1440×900 Care Plan's page is 2097px and Visits' 1866px, over 1800 (§8). **i**: Priya's 10 lines at 1280×800 end at 854px (§10a) | a: live 1280×800, each of 11 lines picked from the top: `scrollY` 0, `h1` bottom 201, `h2` bottom 432, first row on screen (On call 704, Visits 502/780, Contract steps 583–734, Invoices 725, Care Plan first answer 712, Birth outcome first answer 606, Details 506–566). b: Priya 375: header bottom 462, On call line 523, Birth Plan 567 above 740 (§10a). d: parts folded, Care Plan add 2 actions (acts §10). e: Ingrid Visits "No Visits yet." + "Add a Visit"; Grace Invoices one line (shots). f: Camille's void link at end (top 862), disclosure + Cancel returns focus (acts §1); Imani's red Button beside Decline first; no other red fill. g: list 208px = 13rem. h: top row (1), strip group (1), list (1) = 3 |
| 9 Recovery | 1 | **a**: T10 fails. **b**: Add a Visit 400 and 403: focus stays on "Save Visit", the typed date is not kept (`typedStillThere: []`), no field named, generic "Check what you entered." (acts §6); Visit notes the same focus; Record payment, due date, gap form, Mark fee paid have no BFF refusal (pack gap). **c**: "Show earlier Messages" and Activity "Load more" sent no request, so no refusal is in the pack (acts §7) | c (Visits): 60 rows kept, alert "Something went wrong on our side." with "Try again" (acts §7) |
| 10 Help | 3 | **d**: walkers asked the meaning of "Care phase", "Mark care complete" (Priya, Dee, Lena), "Gap in on-call cover", "Void" against "Write off", "Reverse" against "Refund", "Terms" (Dee) | a: T6 passes. b: sampled Grace Invoices, Ingrid Visits (shots); Offers none "Nobody has been offered this work yet." (§11). c: "Voiding ends this Contract for good…" before the confirm (acts §3) |

**Total: 2+3+2+1+1+2+1+2+1+3 = 18/40**

## 2. Tasks

| Task | Result | Actions | Evidence |
| --- | --- | --- | --- |
| T1 | pass | 2 | Live 375×740: "Birth Plan" line bottom 615 (< 740), then "Comfort and pain relief": "No epidural unless I ask twice…" at 370–420; "Print or save as a PDF" and "Change the Birth Plan" under the plan; Birth Plan line on first screen at 320×640 (bottom 612, §10a) |
| T2 | pass | 0 | Marks exact on five Clients (§1); three facts labeled on first screen; 6c first lines per pane |
| T3 | fail | 2 | Visits line then Nov 28 entry one scroll away (entry 701–1051 at `scrollY` 463); "Change" focuses Notes textarea; **"Add a Visit" focuses its `h4`**, not the field. Save in place, "Coming up" shows Thu Dec 17 (walk-priya G3-4, G4-4) |
| T4 | fail | 1 | Focus in "Message Millie" on screen; "Unanswered since Sat Dec 12, 12:50am." first line; **newest Message's last 43px under the docked reply row**. Send adds in place, keeps focus, mark clears (walk-priya G5-4) |
| T5 | pass | 1 / 2 | Dee: Invoices line → "Owed $750.00 Due Dec 26" first; caret → "Record payment"; save updated row and "Owed $0.00" in place; "Void this Contract" disclosed with warning (walk-dee G1–G4). Defects noted: focus to BODY after Continue; void confirm's Buttons at y=819 below 800 |
| T6 | pass | 2 each | "Contract sent, Renata Alvarez, 10:30am, Oct 10"; "Put on this work as the Doula: Bethany Kroll, Renata Alvarez"; "Gap in on-call cover added, Renata Alvarez 12:50am", each 2 presses via the BFF `?kind=` read (acts §9) |
| T7 | fail | — | Lena reads her fee and terms in the Contract pane, but **nothing on Morgan Grier's record says whether the fee is paid** (walk-lena Goal 2, found at action 7 on `/offers`; reads §10 note). No refusal of any drawn control read from the BFF (her "Write notes" on Marisol's Visit opened freely; walk-lena Goal 7). Camille's address: 404, nothing told (§10c) |
| T8 | fail | — | h1 "Millie Boyd", nav named "Millie Boyd", one h2, marked lines named ("Invoices, $950.00 overdue since Nov 30"), call link "Call Millie Boyd, (585) 555-0142"; **the strip's two "Change" Buttons are named "Change" alone** (no label, no `aria-describedby`; live, and §10b Tab order) |
| T9 | fail | 7 | Stops after skip: Message the Client, Call Millie Boyd (585) 555-0142, Mark care complete, Change, Change, On call Nobody tonight, Birth Plan = 7; Priya 6 (§10b); rings `solid 2px`. **A form opened does not always take focus** ("Record a time out of reach" → body; "Change days", gap "Change" keep focus on the opener) |
| T10 | fail | — | Ten reads pass. **Doula fees refused (Morgan Grier) draws "No Doula on this work has an agreed fee.", no mark, no "Try again"**; **Details refused draws the card without email or phone, no failure words, no "Try again"** (line marked red) (§5) |

## 3. Craft (/20)

Grid (shots in `walk-shots/` unless "live"). "nm" = not measured screen-wide check, counted once on the header row.

| Pane (Client) | C1 | C2 | C3 | C4 | C5 |
| --- | --- | --- | --- | --- | --- |
| Header and list (Camille) | pass | fail: same role, same style on 3 Staff screens not measured | fail: page-drawn surfaces (selection, caret, scrollbars) not checked | pass | pass |
| On call (Camille) | pass | pass | pass | **fail**: two right edges, tonight block at 930px, Doula and gap rows to 1238 (`owner-full-record-on-call-light-1280.png`; §8 `dl` 958/1108); "Change days" ~560px from its row's words | pass |
| Birth outcome (Camille) | pass | pass | pass | pass (live 1280) | pass |
| Contract (Camille) | pass | pass | pass | pass (live 1280) | pass |
| Visits (Camille) | pass | pass | pass | **fail**: `ul.visit-log` 958/1108 against heading 650 (§8) | pass |
| Care Plan (Camille) | pass | pass | pass | pass (`owner-full-record-care-plan-dark-375.png`) | pass |
| Birth Plan (Camille) | pass | pass | pass | pass (live 375 shot) | pass |
| Invoices (Imani) | pass | pass | pass | pass (`owner-postpartum-live-birth-invoices-light-1280.png`) | pass |
| Offers (Tamsin) | pass | pass | pass | pass (`owner-no-doula-six-offers-long-note-offers-dark-1280.png`) | pass |
| Doula fees (Reese) | pass | pass | pass | pass (`owner-fee-unpaid-doula-fees-light-375.png`) | pass |
| Messages (Camille) | pass | pass | pass | pass (`owner-full-record-messages-dark-375.png`) | pass |
| Activity (Camille) | pass | pass | pass | pass (`owner-full-record-activity-light-1280.png`) | pass |
| Details (Camille) | pass | pass | pass | pass (live) | pass |

| C | Score | Failed checks | Evidence |
| --- | --- | --- | --- |
| C1 Specificity | 4 | — | "Nobody on call tonight: Priya Raman cannot be reached…", the 42-week Pregnancy line, Birth Plan parts with "3 of 4 answered", the Birth outcome question: a doula practice, nameless. No card grid, hero metric, eyebrow, gradient |
| C2 Typography | 3 | "same role, same style on 3 Staff screens" not measured by me (no evidence) | Committed self-hosted sans, not a platform face; prose capped at 650px; no overflow at 320 (§9); Invoices amounts and Activity times right-aligned in columns |
| C3 Color and surface | 3 | page-drawn surfaces not checked | Both themes committed (shots); one meaning per hue (amber act, red overdue/failed, blue waiting, neutral owed); contrast ≈ 7–9:1 computed above |
| C4 Rhythm | 2 | alignment: two right edges per pane on On call and Visits; spacing: On call's "Change days"/"Change"/"Clear" sit at the far edge, ~560px from the row they act on, so proximity no longer groups them | Density fills the first screen at 1280 (live 8a) and 375 (T1) |
| C5 Signature | 4 | — | Activity ledger is the one signature (ADR-0063), plain and passes T6; no motion seen; nothing ornamental |

**Total: 4+3+3+2+4 = 16/20**

## 4. Findings, ranked by harm to a real person's job

1. **Acts that are not undone go on one press** (5a). Offers "Withdraw" (Tamsin), On call gap "Clear" (Camille), Invoice "Void" and "Write off" (Imani, Camille), 1280. Dee one mis-tap from voiding a $950 bill. Fix: the Contract void's pattern: press discloses what it does, the destructive Button and Cancel in place; nothing sent until the confirm.
2. **Lena cannot see whether she was paid on the record** (T7). Morgan Grier, 375. Fix: put the fee's paid state ("Paid $450.00 on Dec 12, by check" / "Not paid yet") under "Your fee" in the Contract pane, from a BFF field on her record read.
3. **A refused read looks like an empty one** (T10). Doula fees on Morgan Grier says "No Doula on this work has an agreed fee."; Details on Camille draws a partial card with no failure words, 1280. Fix: both panes take the shared "We could not load the …" + "Try again" state, and Doula fees' line takes the red mark.
4. **Refused saves lose what was typed and don't say where** (9b). Add a Visit and Visit notes (Camille, Priya), 1280: focus stays on Save, the date is lost, no field named. Fix: keep the bound value, focus the ErrorSummary, link to the field named in `details`, field-level message.
5. **Forms that drop focus** (3b, T9, 7f). "Record a time out of reach" → `<body>` (Camille, 1280); "Change days", gap "Change" leave focus on the opener and lack Cancel or Escape; Record payment "Continue" → BODY (Dee). Fix: focus the first field (or the form heading) on open and the opener on Cancel/Escape; add Cancel to "Change days".
6. **Back loses the list filter** (3a). Clients list with "Boyd", 1280. Fix: hold the search in the URL so Back restores it; the breadcrumb decline depends on this.
7. **The newest Message sits under the reply row** (T4). Camille, 375×740: 43px covered. Fix: `scroll-padding-bottom` equal to the docked row's height when landing on the thread.
8. **Add a Visit focuses its heading** (T3). Camille, 375 and 1280. Fix: focus the date field; and add the Visit's type and Doula (Priya, Lena asked).
9. **The strip's "Change" Buttons don't name their row** (T8). Camille, every width. Fix: `aria-describedby` to "due date" and "Doulas" as On call's Buttons already do.
10. **Tamsin's marked On call line sinks** (6d). Tamsin, 1280: 8th, under two empty lines. Fix: in `sectionOrder.ts`, a line with a mark is never sorted as empty.
11. **Loading moves the page 50px and hides the name** (1a). Camille, 1280. Fix: reserve the strip's measured height in the placeholder; draw the name from the Client record already held during the navigation.
12. **Words walkers had to ask about** (10d): "Care phase", "Mark care complete", "Gap in on-call cover", "Void" vs "Write off", "Reverse" vs "Refund", "Terms" that does not open. Fix: GLOSSARY "Client says" words, a hint line under the destructive pair.
13. **Unpaid fee card has no day** (6c). Reese Bishop. Fix: "Not paid yet, since Dec 12" in the strip.
14. **Contract's Draft step has no day or who** (2e). Camille. Fix: "Drafted Oct 9 by Renata Alvarez".
15. **Doula's list runs past the desk screen** (8i). Priya, 1280: 854px. Fix: tighten the line to 44px at desk width (it is 49) or drop the 1px rules into the line box.
16. **Long panes** (8c). Care Plan 2097px, Visits 1866px at 1440×900. Fix: Care Plan question-beside-answer from 44rem is not engaging at 1108px pane width; verify, and trim Visits entry padding.
17. **Pack gaps that fail by rule**: 1d (Morgan Calloway drawn next Visit), 5b (Priya's strip acts against the BFF), 9c (Messages and Activity refusal). Fix: gather.
18. Craft (C4): **two right edges** on On call and Visits (1280 and 1440): rows run to 1238 while the state block stops at 930; "Change days" floats ~560px from its row. Fix: hold every row in those panes at `--measure`, Buttons at the row's end within it (also clears 4a).
19. Craft (C2, C3): not measured by me: typography role consistency across 3 screens; page-drawn surfaces (selection, caret, scrollbars).

## 5. Expected and missing, marked against the Category baseline

| # | Item | Mark | Verdict |
| --- | --- | --- | --- |
| E1 | Name links to Client record | built (Details' "View Client", baseline 27 area) | Holds; not from the header |
| E2 | Breadcrumb / back link | declined (21b: "the decline holds only if 3a passes") | **Unsound now**: 3a fails (filter lost), so by its own condition the decline does not hold for a reader Stripe or GOV.UK trained |
| E3 | Prev / next record | declined (17: "no job on record; Back returns to the list") | Holds for this reader; Priya asked only for faster moves between sections |
| E4 | Overflow menu | declined (28: "a menu puts each act behind a disclosure, two actions where there is one") | Holds |
| E5 | Copy link | declined (15: "no job on record; the address bar holds it") | Holds |
| E6 | Shortcuts | declined (16, #2956 founder decision) | Holds |
| E7 | Email in header | built in Details (27), header has the phone only | Holds |
| E8 | Last updated stamp in header | not in the baseline | — |
| E9 | Next Visit in header | declined (4, amended #3042: one action away in Visits) | Holds for Renata; Dee asked for the balance up top on the same grounds, worth watching |
| E10 | Internal note | built (29, Care Plan "Only Staff see this") | Holds |
| E11 | Search within record | not in the baseline | — |

4e (my vote): fail, on E2.
