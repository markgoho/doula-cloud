# Persona walk: Priya Raman, round 3, 375×740 frame

## Setup

- Origin `http://127.0.0.1:5773`, own new tab, signed in at `/login` as `priya.raman@sim.doula.cloud` with real typing in both fields. Landed on Overview ("Rooted Birth Collective", nav: Overview, Clients, Schedule, On call, Invoices, Contracts, Offers, Settings).
- Phone frame: a same-origin iframe at top-left, src = the Practice's Overview path. With a 2px border, `innerWidth` read 371. Border swapped for an outline, then re-read: `contentWindow.innerWidth === 375`, `innerHeight === 740`. Host window 1920×1080, DPR 1.
- A `contentWindow.fetch` wrapper and `console.error`/`warn` capture went in on the frame's first load and stayed through in-frame SPA navigation (the frame never fully reloaded).
- Acts were pressed with element `.click()` inside the frame. Typing was real keyboard typing into a focused frame field, except where this file says the value was set by script. Arrivals were screenshotted by zooming the frame region.
- Time budget hit at about 30 min. **Goal 9 not gathered. Goal 11 only partly gathered. Goal 10 gathered for both pages, but without the "does the page draw it" check for every field.**
- The tool's safety review bounced about half the calls, each with the same "repeat the identical call" message. Every bounced call was resent unchanged.

## Act log

### Goal 1: Millie Boyd at 3 a.m.

0. From Overview, under "Clients waiting on a reply", tapped "Millie Boyd". → `/engagements/{494d}`, the care record, **not the person's page**. Header there: "Millie Boyd", "Message the Client", "(585) 555-0142", "Care phase Active", "Mark care complete", "Pregnancy 37 weeks", "Due Dec 31 Change", "Doulas Priya Raman, Bethany Kroll".
   - Restarted from the Clients nav: "Clients" → `/clients?mine=true` ("Showing 5 of your Clients, soonest due first, then most recently ended.") → tapped "Millie Boyd" → `/clients/{4051}`. Title "Millie Boyd — DoulaCloud". **Acts are counted from here.**
   - First screen, in order: "← Clients", "Millie Boyd", "(585) 555-0142", "+ Start new work", "Care Birth, Active", "Doula Bethany Kroll and Priya Raman", "Owed $750.00", "Client since Oct 2026". Below that, the section list: Care, Details, Practice questions, Notes, Activity.
   - **Number on the first screen: yes. One tap to call: yes.** It is a `tel:+15855550142` link whose accessible name is "Call Millie Boyd, (585) 555-0142".
1. Tap "Care" → `#care`. "Care", "Birth care under way.", "Active since Oct 2, 2026", "Birth", "Due Dec 31, 2026 (37 weeks)", "Doula Bethany Kroll and Priya Raman", "Contract Signed Oct 16, 2026", "Owed $750.00, due Dec 25". **The phase reads "Active"; the word "phase" does not appear on the person's page.** A "← Millie Boyd" link sits above the Care heading.
2. Tap "Birth" (the care card title) → `/engagements/{494d}`, the care record, at scrollY 0.
3. Back to the person: **the care record has no visible link to the person in its header.** The "Millie Boyd" link there points to the care record itself. The only way back is "View Client", inside the care record's "Details" section, which is hidden until Details is opened. My first press of "View Client" was a script click on that hidden element (bounding box top 0), so it does not count as a visible act. Re-done properly: browser back, tap "Details" (`#details`; "View Client" now visible at top 500), tap "View Client" → `/clients/{4051}`. **2 visible acts to get back to the person, 3 by the route I took.**
4. Tap "Details" → `#details`: "Who Millie is", "Given name Camille", "Preferred name Millie", "Date of birth Jun 18, 1992", "How to reach Millie", email, phone, "Portal invite Signed in to the portal Oct 9", "Where Millie lives", address. **None of the three fields asked for are here.**
5. Tap "Practice questions" → `#practice-questions`: "The questions Rooted Birth Collective asks about every Client." then "Birth setting" with "Planned birth setting Hospital Change", "Care provider Dr. Joan Whitaker, Highland Midwives Change", "Who will be at the birth Partner, Sister Change", and "Good to know" with "Partner's name Marcus Change", then Allergies, Pets at home, How you found us.
   - Measured, all inside x 16–349: label "Planned birth setting" top 231, value top 260; "Care provider" 358/387; "Partner's name" 672/701, and its Change button at 730, inside the 740 frame. No `dt`/`dd` overflowed (scrollWidth ≤ clientWidth).
   - **Each field took 2 acts (Practice questions; Details was a wrong guess). Each read whole. The label is "Planned birth setting", not "Planned setting".**

### Goal 2: Priscilla Okoye (no care)

1. Clients → "Find or add a Client" → `/clients/search`: "Find a Client", "Use whatever you have. One box is enough, and a name can be typed in any order.", fields Name, Date of birth (Month/Day/Year), Email address, Phone number.
2. Typed "Priscilla Okoye" (real typing), pressed Return → "1 match", "Priscilla Okoye", "Matched the name Priscilla Okoye", "Client since Dec 2026 · No care yet".
3. Tap "Priscilla Okoye" → `/clients/{4ea0}`: "← Find a Client", "Priscilla Okoye", "+ Start new work", "Care No care under way", "Client since Dec 2026".
4. Tap "Start new work" → `/clients/{4ea0}/engagement-requests/new`. Title: "Ask to start new work with Priscilla Okoye — DoulaCloud". Fields: "Kind of work" (Birth / Postpartum), "Due date" ("Optional for postpartum work"), "Who is the Doula?" (Priya Raman (you) / No Doula yet), "Note (optional)" ("An Owner or an Admin reads this with your request."). Buttons: "Ask to start new work with Priscilla" and "Go to Priscilla's record without starting work". Nothing was preselected.
5. Postpartum. 6. Priya Raman (you). 7. "Ask to start new work with Priscilla".
   → `/clients/{4ea0}#care`: banner "Your request to start postpartum work is waiting for approval."; header "Care Postpartum asked for"; card "Waiting for approval", "Postpartum", "Asked by Priya Raman", "Asked Dec 11", "Withdraw the postpartum request".
   - **4 acts from her page to reach the form, 3 more to send it.** The page says the request is waiting, who asked, and the day (no time). **The Doula I picked does not show on the waiting card.**

### Goal 3: Joanna Ferreira, withdraw one of two

1. "← Find a Client" from Priscilla's page. **The search page still showed my last result: "Priscilla Okoye … Client since Dec 2026 · No care yet". That line was stale; I had just asked for postpartum work for her.**
2. Typed "Joanna Ferreira", Return → "Client since Dec 2026 · Birth and postpartum asked for, waiting for approval".
3. Tap "Joanna Ferreira" → `/clients/{…}`: "(585) 555-0184", "Care Postpartum and birth asked for". **The search said "Birth and postpartum"; the page says "Postpartum and birth".**
4. Tap "Care": two cards, each "Waiting for approval": "Postpartum, Asked by Priya Raman, Asked Dec 11, Withdraw the postpartum request" and "Birth, Asked by Priya Raman, Asked Dec 9, Withdraw the birth request". **Each Withdraw button names its kind in its visible text (no aria-label).**
5. Tap "Withdraw the birth request". **No confirmation step** (no `confirm()`, no dialog). The birth card was replaced by "Birth request withdrawn.", which took focus (a `P` element). The postpartum card stayed and the header changed to "Care Postpartum asked for". **The line went in place, and the other stayed.**

### Goal 4: Lucia Montague

The name was set into the search box by script, not typed (time). Search line: "Client since Nov 2026 · Postpartum under way". Her page: "(585) 555-0191", "Care Postpartum, Intake", "Doula No Doula yet", "Owed Nothing owed".
Care section: "Postpartum care under way." then a card "Refused Nov 22, 2026", "Birth", "Asked by Priya Raman", "Refused by Renata Alvarez", "Reason Her due date is past the four months we take bookings for. Ask again in the new year." Below it: "Intake since Nov 30, 2026", "Postpartum", "Doula No Doula yet", "Contract No Contract yet".
- **Refused: yes, by Renata Alvarez, the reason quoted in full, dated. 2 acts from arrival (Care).** **The search says "under way" while the header says "Intake".** The refused card stands above the current care.

### Goal 5: Alma Sutherland

Name set by script. Search line: "Client since Oct 2025 · 2 pieces of care, postpartum under way · Doulas: Charlene Boateng, Aditi Sundaram".
- Header in full (first screen): "← Find a Client" / "Alma Sutherland" / "(585) 555-0176" / "+ Start new work" / "Care Postpartum, Intake" / "Doula Charlene Boateng" / "Owed $250.00 [339 days overdue] on the birth care that ended Dec 6, 2025" / "Client since Oct 2025". The section list follows, and "Care" carries a red alert icon.
  - **Money: "Owed $250.00" with the label "Owed" only. It does not say who owes it or to whom (Alma to the Practice). It says which care the debt is from ("on the birth care that ended Dec 6, 2025").** The header's Doula is the current one only.
- Care (1 act): "Postpartum care under way. The birth care before it ended 11 months earlier." Card 1: "Intake since Nov 29, 2026 / Postpartum / Doula Charlene Boateng / Contract Sent Nov 30, not signed / Owed Nothing owed". Card 2: "Ended Dec 6, 2025 / Birth / Born Nov 26, 2025 / Doula Aditi Sundaram / Contract Signed Oct 17, 2025 / Owed $250.00 339 days overdue". **2 pieces of care, newest first. The gap is said in words: "ended 11 months earlier".**
- Fit: document scrollWidth was 365 (frame minus scrollbar). **No element in #care overflowed or went past x 375. Nothing cut off or overlapping.**
- Notes (1 act). The section opens: "Add a note", "Only Staff at this Practice see notes. The Client never does." (**said before the box: yes**), the textarea (`aria-describedby="note-add-hint"`), and "Add note". Then:
  - "Postpartum care starts with Charlene. Alma wants a gentle start… Maribel is there the first two Tuesdays, so plan around her." Renata Alvarez, Nov 28, 2026, 9:30am, **"Changed Nov 30, 2026"** (a date, no time).
  - "Texts reach her; calls go to voicemail…" Dee Whitlock, Aug 13, 2026, 1:25pm.
  - **Doula of her first birth: Aditi Sundaram, Nov 30, 2025, 4:10pm:** "Thirty-one hours, ending in the hospital. Alma wanted her sister in the room and the lights low…" (full text gathered; not reproduced at length).

### Goal 6: add, change, remove a note on Alma

1. Focused the note box and typed "Walk-through note line one", Shift+Return, "Line two of the note" (real typing). Value: `"Walk-through note line one\nLine two of the note"`.
2. "Add note" → "Note added." The new note stands **first**, with both lines, "Priya Raman", "Dec 11, 2026, 6:11pm", and buttons "Change" and "Remove".
3. "Change" → an edit box with the text, "Save", "Cancel". Typed " changed". "Save" → "Note changed." Body "…Line two of the note changed", "Changed Dec 11, 2026".
4. "Remove" → **an in-page dialog, one ask**: "Remove the note Priya Raman wrote on Dec 11, 2026?", "Warning It cannot be brought back.", "Cancel", "Remove note". The dialog box spanned x 0–365. "Remove note" → "Note removed." The note is gone.
- **Only my own note offered Change and Remove. Renata's, Dee's and Aditi's notes showed none.** Accessible names: "Change the note Priya Raman wrote on Dec 11, 2026" and "Remove the note Priya Raman wrote on Dec 11, 2026". The visible text is just "Change" and "Remove".

### Goal 7: errors on Alma's note box

1. "Add note" with the box empty → "Write something in the note before you save it." The box gets `aria-invalid="true"` and `aria-describedby="note-add-hint note-add-error"`.
2. Without saving, typed "Hello" → **the error went away** (`aria-invalid="false"`).
3. 4,001 letters (**set by script, not typed**), then "Add note" → "A note can be up to 4000 characters. Yours is 1 over, so shorten it and save again." plus "You can enter up to 4000 characters" and "You have 1 character too many" (that line appeared twice in innerText; one copy is probably a screen-reader-only live region, not checked).
4. Backspace once (real key) → length 4000. **The error went away** (`aria-invalid="false"`) and the count reads "You have 0 characters remaining" (also twice). Box cleared afterward; not saved.

### Goal 8: Find a Client

- "Nadine Pereira" → "2 matches":
  - "Client since May 2025 · 2 pieces of care, last: postpartum, ended Sep 2025 · Doulas: Kimiko Nakashima, Delia Marchetti"
  - "Client since Nov 2026 · Postpartum under way with Rowan Petrosyan"
  - **From the two lines alone: the May 2025 Nadine had Kimiko Nakashima and Delia Marchetti; the Nov 2026 Nadine has Rowan Petrosyan.** Which Doula did which of the first Nadine's two pieces of care is not said.
- "Joanna Ferreira" (before the withdraw) → "Client since Dec 2026 · Birth and postpartum asked for, waiting for approval".

### Goal 9: reload Millie's page

Not gathered (time budget).

## Per goal

1. Number and one-tap call on the first screen: yes. Care: 1 act. Care record: 2. Back to the person: 2 more visible acts (Details, View Client), and no header link back. Planned birth setting, Care provider, Partner's name: 1 act each once in Practice questions (2 counting the Details miss), each read whole. **Overview's Millie link goes to the care record, not the person.**
2. Start new work: 1 act from her page; sending it: 3 more. After sending: waiting, Asked by Priya Raman, Asked Dec 11. The chosen Doula is not shown.
3. Each Withdraw named for its kind: yes. Line goes in place: yes. Other stays: yes. No confirmation.
4. Refused by Renata Alvarez, Nov 22, 2026, with the reason in full.
5. Header quoted above; it says how much and from which care, not whose money. 2 pieces of care, newest first, gap said in words. Fits 375. Aditi Sundaram's birth note is there, named and dated. A changed note is marked with a date only. Who sees notes is said before typing.
6. Stands first, my name, today, both lines: yes. Change: yes. Remove: asks once (dialog). Only my own note offers Change/Remove.
7. The empty-note error clears when typing; the over-length error clears when back under the limit.
8. Nadine lines tell the two apart by Doulas. Joanna's line names both requests and says waiting.
9. Not gathered.

## What she reached for and did not find

- A link from the care record's header back to the person. "Millie Boyd" in the care record's header links to the care record itself; "View Client" is buried in the hidden Details section.
- Practice-asked fields (birth setting, care provider, partner) under "Details". They live under "Practice questions".
- The Doula named on her own waiting request (Priscilla).
- A time on "Changed Nov 30, 2026".
- Who owes the money in the header ("Owed").

## Read wrong, cut off, overlapping, or in words she wouldn't use

- "Planned birth setting" vs the brief's "Planned setting". Not wrong, just longer.
- Search "Birth and postpartum asked for" vs page "Postpartum and birth asked for" (order flips).
- Lucia and Alma: search "Postpartum under way" / "postpartum under way" vs header "Postpartum, Intake" vs care "Postpartum care under way." with "Intake since …". "Under way" and "Intake" are said of the same care.
- **Stale search result**: going back to Find a Client after the request still showed Priscilla as "No care yet".
- Overview "Clients waiting on a reply → Millie Boyd" lands on the care record, and the person's page has a "Message the Client" counterpart only on the care record.
- Millie's email is camille.boyd@…, and the page shows "Given name Camille / Preferred name Millie". That is correct, but a person searching "Millie" was not tried.
- Nothing cut off or overlapping was seen at 375 on Millie (Practice questions), Alma (Care, Notes) or the Remove dialog.

## Money shown

- Clients list (mine): Millie "$750.00, owed, 1 Invoice"; Tessa Moreau "$1,500.00, paid"; Imani Brooks "$950.00, 12 days overdue, 1 Invoice".
- Millie header "Owed $750.00"; care card "Owed $750.00, due Dec 25".
- Lucia "Owed Nothing owed".
- Alma header "Owed $250.00 · 339 days overdue · on the birth care that ended Dec 6, 2025"; postpartum card "Owed Nothing owed"; birth card "Owed $250.00 339 days overdue".
- No header names the payer or the payee.

## Harness readings

### Goal 10: network responses (ids shortened to 4 chars)

**Millie's page** (`/clients/{4051}`), 5 responses, all GET 200:
1. `/api/practices/{ca6a}/session`: practiceId, staffId, practiceName "Rooted Birth Collective", roles ["doula"], isContractor false, pendingDeletion false, secondFactor false, hasClients, hasOtherDoulas, hasMultipleDoulas, hasOtherStaff, hasOtherOwnerOrAdmin (all true), clientsCanPay false, billingMode "by_hand", timezone "America/New_York". Drawn: practice name in the top bar; the rest is not drawn.
2. `/api/staff/session`: name, email, workState "NY", workStateReportedAt, memberships (employmentType "employee"), soleOwner false. Drawn: the "PR" avatar and "Your account, Priya Raman" only.
3. `/api/practices/{ca6a}/clients/{4051}/activity`: items[9] with keys id, at, event, actorName, actorKind, changed, unreadable, changedQuestions, request. Events: updated phone by Dee Whitlock (Dec 10); addressLine2 by Renata Alvarez (Dec 2); a field update by Priya (Nov 11); note_added by Priya (Nov 11); preferredName by Priya (Oct 31); DOB, phone and address by Renata (Oct 9); request_approved and request_asked by Renata (Oct 2); created by Renata (Oct 2). hasMore. Drawn: the Activity section; its contents were not opened, so not checked line by line.
4. `/api/practices/{ca6a}/clients/{4051}`: givenName Camille, familyName Boyd, preferredName Millie, email, phone, address (5 parts), dateOfBirth 1992-06-18 (**all drawn in Details**). fieldValues and resolvedFields: 10 labels (Birth setting [header], Planned birth setting, Care provider, Who will be at the birth, Good to know [header], Partner's name, Allergies, Pets at home, How you found us, Preferred pharmacy) (**drawn in Practice questions; Preferred pharmacy was not seen in the measured list, which was truncated, not verified**). engagements[1]: kind birth, status active, createdAt, dueDate 2026-12-31, doulas [Bethany Kroll, Priya Raman] (**drawn**), contract {state signed, draftedAt, sentAt, signedAt Oct 16, voidedByErasure false} (**drawn: signed date only; drafted/sent not drawn**), owedCents 75000, overdueCents 0, owedDueAt 2026-12-25 (**drawn: "$750.00, due Dec 25"**). createdAt (**drawn: "Client since Oct 2026"**). owed {cents 75000, invoiceCount 1, oldestOverdueDays 0} (**drawn as "$750.00"; invoiceCount not drawn on this page**). requests {waiting [], refused []}. history[8] (client_event × 7, engagement_request × 1, each with diffs including from/to phone numbers and fieldValues; not drawn as such, Activity drew from the activity endpoint). standing "live" (not drawn). portalInviteStatus "accepted", portalInvite.acceptedAt Oct 9 (**drawn: "Signed in to the portal Oct 9"**).
   - **No `can…` or `actions` field anywhere in this response.** The page still offers "Start new work" and a "Change" for every Details and Practice-questions field. Those offers come from no permission in the payload.
5. `/api/practices/{ca6a}/clients/{4051}/notes`: items[1] {id, body "Marcus should be in the room for any Vis…", authorName Priya Raman, authorId, createdAt 2026-11-11 10:30, **canChange true, canRemove true**}, hasMore false. The Notes section was not opened on Millie, so whether it draws Change/Remove here is not gathered. On Alma, Change/Remove showed only on my own note, which is consistent with per-note can-flags; Alma's payload was not captured.
- Drawn with no response behind it: "Start new work" and all the "Change" links (no permission field); "Birth care under way." is derived from status.

**Priscilla's page** (`/clients/{4ea0}`), the same 5 endpoints, all 200:
- client: givenName, familyName, email priscilla.okoye@…, phone "", address "", dateOfBirth "", the 9 resolvedFields all null, engagements [], createdAt Dec 11 2026 (**drawn "Client since Dec 2026"**), owed 0/0/0 (**not drawn: no Owed row**), requests {waiting [], refused []}, history[1], standing "live". No `can…`/`actions` field. Drawn: "No care under way", "Start new work".
- notes: items [], hasMore false. activity: 1 item, "created by Renata Alvarez".

### Goal 11: no signal (partial)

`contentWindow.fetch` was replaced by `() => Promise.reject(new TypeError('Failed to fetch'))`.
- Clients nav from Alma's area → Clients page: the filter form draws, then "Your Clients did not load." and "Try again". **No raw error text.**
- Opening Millie from the list: impossible, because the list did not load and no "Millie Boyd" link existed.
- Find a Client: my script's pattern did not match "Find or add a Client", so it stayed on Clients. Not gathered.
- Change link on Details, and Start new work on Priscilla: not gathered.
- fetch restored afterward.

### Console

The read_console_messages tool reported none for the tab. That tool's tracking does not cover the iframe. The in-frame capture logged 6 warnings, all SvelteKit's `link_option_replaced`: "`data-sveltekit-noscroll="true"` has been replaced with `data-sveltekit-reset="false"`". No errors, no uncaught exceptions.

### Accessible names gathered

- "Call Millie Boyd, (585) 555-0142" (tel link)
- Details: "Change given name", "Change family name", "Change preferred name", "Change date of birth", "Write an email to Millie Boyd", "Change email address", "Change phone number", "Change address"; Practice questions: "Change Planned birth setting", "Change Care provider", "Change Who will be at the birth", "Change Partner's name", "Change Allergies", …
- "Withdraw the postpartum request" / "Withdraw the birth request" (visible text, no aria-label)
- "Change the note Priya Raman wrote on Dec 11, 2026" / "Remove the note Priya Raman wrote on Dec 11, 2026"
- Care record: "On call, Nobody tonight", "Messages, Unanswered since today"
