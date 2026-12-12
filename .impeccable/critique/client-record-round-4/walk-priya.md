# Walk: Priya Raman (employed Doula, no admin), Client record round 4

Date: 2026-12-11, ~10:25–10:33pm local.

## Setup

- Origin `http://127.0.0.1:5773`, own tab. Signed in at `/login` by typing for real (email, password, Enter). Landed on Overview.
- Phone: same-origin iframe 375×740, fixed top-left, white, z-index max, pointed at `/`. All walking inside it, driven by `.click()` on links/buttons and native-setter + `input` for typing.
- Fetch wrapper on the frame logged method, path (ids shortened), status, top-level keys, and any `can…` fields.
- Could not apply: about half of all browser tool calls were refused first time by the tool's own site check (shared browser with other walkers) and had to be repeated; no effect on the app. Goal 7's 150ms sample landed before anything drew (the frame document was blank), so only the 400ms sample has content. One offline step (Back to Millie's record, already loaded once, with no signal) did not get a reading: a script error cut it off.
- Note: the record panes not chosen are in the DOM but hidden; "first screen" readings below count only visible text.

## Act log per goal

### 1. Millie Boyd at 3 a.m.
- Overview → tap "Clients" (1). The list opened on "Mine": "Showing 5 of your Clients, soonest due first, then most recently ended." Millie is first: "Birth, Active, ·Contract signed / Money: $750.00, owed, 1 Invoice / Date: Due Jan 1, 2027 / Doula: You, Bethany Kroll".
- tap "Millie Boyd" (2). First screen, no scroll (page height 738, fits in 740):
  - "Millie Boyd", "(585) 555-0142", "Start new work"
  - "Care  Birth, Active" / "Doula  Bethany Kroll and Priya Raman" / "Owed  $750.00" / "Client since  Oct 2026"
  - section list: "Care", "Details", "Practice questions", "Notes", "Activity" (each a 44px link)
- Due date is **not** on the first screen. On the list line it is; on the record it is only inside the Care pane. tap "Care" (3): "Due  Jan 1, 2027 (37 weeks)", "Contract  Signed Oct 16, 2026", "Owed  $750.00, due Dec 25".
- Call link: `tel:` link "(585) 555-0142", one tap, at top 219px, 44px tall, 141px wide. Sits on the same row as "Start new work".
- Got it: mostly. Care, Doula, owed and phone yes; due date needed a 3rd tap.

### 2. Priscilla Okoye
- Not in "Mine". tap "Find or add a Client", typed "Priscilla Okoye", tap "Search" (3). "1 match / Priscilla Okoye / Matched the name Priscilla Okoye / Client since Dec 2026 · No care yet".
- tap "Priscilla Okoye" (4), tap "Care" (5): "No care yet. Start new work with Priscilla when the Practice takes it on." + "Start new work". Summary: "Care  No care yet", "Client since  Dec 2026". Activity: "Record added  Renata Alvarez  10:24pm" (today).
- No request shown, so no Doula asked for. No phone on the record header.
- Got it: the screen answered plainly, but there was no waiting request to read.

### 3. Start new work for a Hargrove with no care (Thalia Hargrove)
- From the Hargrove results, tap "Thalia Hargrove" (1), tap "Start new work" (2). Form "Ask to start new work with Thalia Hargrove": "Kind of work" Birth/Postpartum; "Due date" ("Optional for postpartum work"); "Who is the Doula?" with only "Priya Raman (you)" and "No Doula yet"; "Note (optional)" with "An Owner or an Admin reads this with your request."; buttons "Ask to start new work with Thalia" and "Go to Thalia's record without starting work".
- Chose Birth (3), Priya Raman (you) (4), due date Apr 15, 2027 (5), tap "Ask to start new work with Thalia" (6).
- Back on her record with banner "Your request to start birth work is waiting for approval." Summary "Care  Birth asked for". Care pane, word for word: "Care / Waiting for approval / Birth / Asked by  Priya Raman / Doula asked for  Priya Raman / Asked  Dec 11 / Withdraw the birth request".
- The due date entered is not shown anywhere in the Care pane. "Start new work" still shows at the top while the request waits.
- Back: tap the crumb "Find or add a Client" (7) → search page, same results: "Thalia Hargrove / Client since Oct 2026 · Birth asked for, waiting for approval". Current. Does not name the Doula asked for.
- Got it: yes.

### 4. Alma Sutherland
- Search "Alma Sutherland": "Client since Oct 2025 · 2 pieces of care, postpartum care is in intake · Doulas: Charlene Boateng, Aditi Sundaram". tap name (2 acts after search).
- First screen: "(585) 555-0176", "Start new work", "Care  Postpartum, Intake", "Doula  Charlene Boateng", "Owed  $250.00  339 days overdue  on the birth care that ended", "Client since  Oct 2025", section list.
- Care pane (tap "Care"): "Postpartum care is in intake. The birth care before it ended 11 months earlier." Then "Intake since Nov 29, 2026 / Postpartum / Doula Charlene Boateng / Contract Sent Nov 30, not signed / Owed Nothing owed", then "Ended Dec 6, 2025 / Birth / Born Nov 27, 2025 / Doula Aditi Sundaram / Contract Signed Oct 17, 2025 / Owed $250.00 339 days overdue".
- In her words: Alma had birth care with Aditi first; baby born Nov 27, 2025, care ended Dec 6, 2025. Now postpartum care with Charlene is in intake, contract sent and not signed. $250 is owed on the old birth care, overdue 339 days; nothing on the postpartum.
- Said twice on first screen: no. Said twice across summary + Care pane: Doula (summary names only Charlene, Care repeats), Owed $250 / 339 days overdue (summary and Care pane both). On Millie the Care pane repeats "Doula Bethany Kroll and Priya Raman" and "Owed $750.00" from the summary directly above it, both visible on one screen after tapping "Care".
- Got it: yes.

### 5. Notes on Alma
- tap "Notes". Line: "Everyone who can open this record reads these notes. Clients never see them." In her words: anyone at the Practice who can open Alma's record, so other Doulas, Owners, Admins, not just me; never Alma.
- Three notes by others (Renata, Dee, Aditi): no Change/Remove drawn on them.
- Add: typed "Priya walk test note, round 4.", tap "Add note" → "Note added." Note shows "Priya Raman / Dec 11, 2026, 10:29pm / Change / Remove" (labels: "Change the note Priya Raman wrote on Dec 11, 2026", "Remove the note …").
- Change: tap "Change" → heading "Change note", buttons "Save", "Cancel". Edited, tap "Save" → "Note changed." + "Changed Dec 11, 2026".
- Remove: tap "Remove" → "Cancel" and "Remove note" buttons appeared (the confirm text was not captured); tap "Remove note" → "Note removed."
- Empty: tap "Add note" with empty box → "Write something in the note before you save it." Focus stayed on the box.
- Over limit (5000 chars): "A note can be up to 4000 characters. Yours is 1000 over, so shorten it and save again." plus under the box "You have 1000 characters too many". Hidden (1px) text also present: "You can enter up to 4000 characters", "You have 1000 characters too many". At exactly 4000 chars the visible count read "You have 0 characters remaining" while a 1px copy still said "You have 1000 characters too many".
- Corrected: typed "Priya walk corrected note.", tap "Add note" → "Note added." (left in place).
- Empty Notes measure (Thalia Hargrove, no notes): between "Notes" heading bottom (443) and box top (542), 99px, **3 line boxes**: "Add a note" (label) and the who-reads line wrapping to 2 lines.
- Got it: yes. ~10 acts.

### 6. Search "Hargrove", "Odette"
- "Hargrove": "20 matches", lists 20 (Anneliese … Ursula), each "Client since … · No care yet" / "Birth care is in intake" etc. At the bottom: "5 more Clients match. Add a date of birth or a phone number to narrow it." then "None of these is the right Client?" / "Add a new Client". No control to see the other 5; only narrowing. The heading "20 matches" reads as the total, but there are 25.
- "Odette": "1 match / Odette Fairweather / Matched the name Odette Fairweather / Client since Jul 2026 · Birth care is active with Rowan Petrosyan". (Another walker was merging an Odette duplicate at the same time.)

### 7. Reload Millie
- At ~150ms: frame body empty (no text, no section list). At ~400ms: full record drawn (header, summary, section list). Section list "Care" link top: 443 before reload, 443 after. Nothing moved.

### 8. Harness: drawn vs allowed
- Session (`GET /api/practices/ID/session`): roles `["doula"]`, isContractor false, plus has… flags. No per-action permissions.
- Client read (`GET …/clients/ID`) keys: id, givenName, familyName, preferredName, email, phone, address…, dateOfBirth, fieldValues, resolvedFields, engagements, createdAt, owed, requests, history, standing, portalInviteStatus, portalInvite. **No `can…` field.**
- Notes (`GET …/notes`): per item `canChange`/`canRemove`. Alma: three others' notes false/false; own note true/true. Drawn matched exactly (Change/Remove only on own).
- Drawn without a response field backing it: on Millie's record 16 "Change" links in Details/Practice questions, "Start new work", "Write an email", "Open in Google Maps". Pressing one Change (given name) opened the change page. The Client read carries no flag saying a Doula may change details or start work.
- Not drawn: Erase (none on any record walked). No response field asked for it either.
- Requests seen: GET session, staff/session, clients, clients/doula_counts, clients/ID, clients/ID/notes, clients/ID/activity, engagement_request_doulas (keys items, callerIsOnlyDoula); POST clients/search (keys matches, moreCount), POST engagement_requests 201 (requestId, state), POST notes 201, PATCH notes/ID 200, DELETE notes/ID 204.

### 9. No signal (fetch to `/api/` rejects with TypeError "Failed to fetch")
- (c) Thalia's record loaded, tap "Start new work": "Start new work / This page needs a connection. Check your connection, then try again. / Try again / Back to the Client's record".
- tap "Back to the Client's record": "This record needs a connection. Check your connection, then try again. / Try again". The record already seen was not shown.
- (d) tap "Find or add a Client": form drew with the earlier results still under it ("20 matches / Thalia Hargrove …"). Search "Odette": "We could not reach the service. Check your connection and try again."
- (a) tap "Clients": "Your Clients did not load. / Try again". Filters drawn; no Clients listed, so Millie could not be reached from the list.
- (b) Millie open (loaded online), went offline, tap "Details", tap "Change" (given name): "Client details / This page needs a connection. Check your connection, then try again. / Try again / Back to the Client's record".
- No raw error text ("Failed to fetch", stack) on screen at any point. Fetch restored after.

### 10. Console
- No errors. Warning ×5: "[sveltekit] link_option_replaced `data-sveltekit-noscroll="true"` has been replaced with `data-sveltekit-reset="false"`". Rest are vite connect debug lines.

## Per goal

| Goal | Result | Acts |
|---|---|---|
| 1 Millie at 3 a.m. | partly (due date not on first screen) | 2 to record, 3 for due date |
| 2 Priscilla | done; no request to read | 5 |
| 3 Start new work | done | 7 |
| 4 Alma | done | 3 after search |
| 5 Notes | done | ~10 |
| 6 Search | done | 2 each |
| 7 Reload | done (150ms sample blank) | 1 |
| 8 Harness | done | — |
| 9 No signal | done ((a) dead end) | ~8 |
| 10 Console | done | — |

## What she reached for and did not find

- Due date on Millie's first screen (it is on the list line, not on the record summary).
- The due date she typed into the request, on Thalia's Care pane.
- Which Doula was asked for, on the search result line ("Birth asked for, waiting for approval").
- A way to see the other 5 Hargrove matches.
- Any Client with no signal: the list, a record already seen, search all said they need a connection.
- A phone link for Priscilla and Thalia (none on the record; no phone recorded?). Not checked further.

## Read wrong / cut off / overlapping / words she would not use

- "20 matches" heading while "5 more Clients match" below: reads as 20 total; it is 25.
- Alma summary "Doula Charlene Boateng" sits beside "Owed $250.00 … on the birth care that ended", which was Aditi's care.
- Millie Care pane repeats Doula and Owed right under the summary that already says them.
- Over-limit note: "You have 1000 characters too many" shows twice in the DOM (one 1px) and, after fixing to 4000, the 1px copy still says 1000 too many while the visible one says "0 characters remaining".
- "Start new work" still at the top while a request is already waiting.
- Words she would not use: none jarring; "pieces of care" on the Alma result line is odd.

## Money shown

- Millie: list "$750.00, owed, 1 Invoice"; record "Owed $750.00"; Care "Owed $750.00, due Dec 25".
- Tessa Moreau (list): "$1,500.00, paid". Imani Brooks (list): "$950.00, 12 days overdue, 1 Invoice".
- Alma: "Owed $250.00 339 days overdue on the birth care that ended"; postpartum "Nothing owed".

## Harness readings

See goals 8 and 9. Section-list top before/after reload: 443/443. tel link: 44×141 at top 219. Empty Notes gap: 99px, 3 line boxes.

## State changed

- Thalia Hargrove: birth request by Priya, Doula asked for Priya Raman, due date Apr 15, 2027, waiting for approval.
- Alma Sutherland: note "Priya walk corrected note." by Priya Raman, Dec 11, 2026, 10:30pm, left in place. (Earlier test note added, changed, removed.)
