# Walk: Priya Raman, Client record, round 5

## Setup

- Persona: Priya Raman, employed birth doula, no admin rights. 3 a.m., phone, one hand, tired; wants facts, does not explore.
- Walked blind (no repo files read). Claude in Chrome only, own tab, origin `http://127.0.0.1:5773`. Already signed in as Priya (no sign-in needed); landed on Overview.
- Phone frame: the tab's body replaced by a same-origin iframe 375 x 740, src = the app root. All reads (`contentDocument`) and taps (real `.click()` on elements) inside the frame. y values are relative to the frame's 740px viewport unless marked "page y" (document offset).
- Text entry inside the frame was done by setting the field value and firing `input`/`change` (not key-by-key typing); the 4,100-character entry in goal 6 especially was pasted in one go.
- Walking time: about 8 minutes of clock (console stamps 11:29 to 11:37 pm). All 11 goals reached; under the 25-minute budget.
- Frequent harness bounces ("repeat the identical call once") on the javascript tool; each was repeated once. No effect on the app.

## Act log per goal

### Goal 1: Millie Boyd from the Clients list

1. Tap "Menu" (top left). Menu opens.
2. Tap "Clients". List loads behind, but **the menu panel stays open over the page** (screenshot: menu covers the frame; the list is not visible).
3. Tap "Close menu". List visible: "Clients", "Find or add a Client", filters ("Show only" / "Who owe money" / "Active, with no Contract" / "Mine", "Name", "Due and order", "Apply"), then "Showing 5 of your Clients, soonest due first, then most recently ended." (y 444). First row Millie Boyd at y 522: "Birth Active · Contract signed", "$750.00 owed, 1 Invoice", "Due Jan 1, 2027", "You, Bethany Kroll".
4. Tap "Millie Boyd". Record, first screen, no scrolling:
   - y 153 "Millie Boyd"
   - y 228 "(585) 555-0142" (a `tel:` link, 44px tall) and "Start new work" side by side on one row
   - y 280 "Care — Birth, Active"
   - y 319 "Doula — Bethany Kroll and Priya Raman"
   - y 357 "Owed — $750.00"
   - y 396 "Client since — Oct 2026"
   - y 452–628 jump links: "Care", "Details", "Practice questions", "Notes", "Activity"
   - Answers: care = Birth, Active; Doulas = Bethany Kroll and Priya Raman; owed = $750.00; call = tap the phone number. **Taps to call: 1.**
   - The Doula line says "Bethany Kroll and Priya Raman", not "you".
5. Due date: tap "Care" (1 tap). Pane: "Active since Oct 2, 2026", "Birth", "Due Jan 1, 2027 (37 weeks)" (viewport y ~225), "Contract Signed Oct 16, 2026", "Owed $750.00, due Dec 25". **1 tap.**
   - Also tried "Details" first (1 wasted tap): it holds name, date of birth, email, phone, portal invite, address. No due date.
6. Planned birth setting, care provider, partner: back via "← Millie Boyd" (1 tap), tap "Practice questions" (1 tap). Pane reads "The questions Rooted Birth Collective asks about every Client.", then "Birth setting" group: "Planned birth setting — Hospital" (y ~260), "Care provider — Dr. Joan Whitaker, Highland Midwives" (y ~387), "Who will be at the birth — Partner, Sister"; "Good to know" group: "Partner's name — Marcus" (label y ~672, value y ~701, at the fold edge). Also Allergies "Penicillin. Latex gloves too.", Pets, "How you found us", Preferred pharmacy with "No longer asked" / "Your Practice no longer asks this. Millie's answer is kept."
   - **Birth setting: 1 tap; care provider: 1 tap; partner's name: 1 tap (sits on the fold).** Each counted from the record's first screen. All three sit under "Practice questions", a label Priya would not guess holds birth facts; she found them on the second try (after Details).
   - Every answer here has a "Change" link, though Priya has no admin rights.

### Goal 2: Hargrove with no care, Start new work

1. From the record, "Clients" breadcrumb (1), "Find or add a Client" (1). Page: "Use whatever you have. One box is enough, and a name can be typed in any order." Boxes: Name, Date of birth (Month/Day/Year, "For example, 3 12 1988."), Email address, Phone number, "Search".
2. Type "Hargrove" into Name, tap "Search" (2 acts). Heading "20 of 25 matches". First row "Anneliese Hargrove", "Matched the name Anneliese Hargrove", "Client since Nov 2026 · No care yet".
3. Tap "Anneliese Hargrove" (1). Record: "Care — No care yet", "Client since — Nov 2026", phone + "Start new work".
4. Tap "Start new work" (1). Page "Ask to start new work with Anneliese Hargrove": "Kind of work" (Birth / Postpartum), "Due date" with hint "Optional for postpartum work", "Who is the Doula?" ("Priya Raman (you)" / "No Doula yet"), "Note (optional)" with "An Owner or an Admin reads this with your request." The send button "Ask to start new work with Anneliese" is at y 1021, **below the fold**; under it "Go to Anneliese's record without starting work".
5. Tap Birth, tap "Priya Raman (you)", scroll, tap send (3 taps + scroll). Error: "There is a problem / Enter the due date" (focus on the error box, top of page). Priya left the due date blank; for birth it is required, which the hint only says in the negative ("Optional for postpartum work").
6. Enter due date May 10, 2027, tap send again (2 acts). Back on the record, scrolled to Care:
   - Banner (focused): "Your request to start birth work is waiting for approval."
   - Summary: "Care — Birth asked for"
   - Care pane: "Waiting for approval", "Birth", "Asked by — Priya Raman", "Doula asked for — Priya Raman", "Asked — Dec 11", then "Withdraw the birth request" (y ~790, below the fold).
   - **What is waiting: birth work. Who asked: "Priya Raman". Which Doula: "Priya Raman". When: "Dec 11".** The due date she just typed is not shown on the waiting request. "Asked by" names her in the third person, not "you".
7. Tap "Find or add a Client" breadcrumb (1). The search came back with "Hargrove" still in the box and results kept; Anneliese's line now reads "Client since Nov 2026 · Birth asked for, waiting for approval". **Current: yes.**
- Total: about 13 acts from the record to a sent request (2 of them lost to the due-date error).

### Goal 3: Joanna Ferreira, withdraw one of two

1. Search "Joanna Ferreira" (2 acts): "1 match", "Client since Dec 2026 · Birth and postpartum asked for, waiting for approval", then "Not the right Client?" / "Add a new Client".
2. Tap her (1). First screen: "Care — Birth and postpartum asked for".
3. Tap "Care" (1). Two blocks:
   - "Waiting for approval / Postpartum / Asked by Priya Raman / Asked Dec 11 / Withdraw the postpartum request"
   - "Waiting for approval / Birth / Asked by Priya Raman / Asked Dec 9 / Withdraw the birth request" (page y 915, below the fold)
   - No "Doula asked for" line on either.
4. Tap "Withdraw the postpartum request" (1). **Withdrew the postpartum one. No confirmation step: one tap withdrew it.**
   - The postpartum block is replaced by the line "Postpartum request withdrawn." (y 400, focused).
   - The birth block is still there with its own "Withdraw the birth request" (y 654).
   - Summary line updated to "Care — Birth asked for".

### Goal 4: Lucia Montague

1. Search "Lucia Montague" (2): "Client since Nov 2026 · Postpartum care is in intake". Nothing says a request was refused.
2. Tap her (1). First screen: "Care — Postpartum, Intake", "Doula — No Doula yet", "Owed — Nothing owed". No mention of a refusal on the first screen.
3. Tap "Care" (1). Top block: "Refused Nov 22, 2026 / Birth / Asked by Priya Raman / Refused by Renata Alvarez / Reason: Her due date is past the four months we take bookings for. Ask again in the new year." Then "Intake since Nov 30, 2026 / Postpartum / Doula No Doula yet / Contract No Contract yet / Owed Nothing owed".
- **Yes, a birth request was refused, by Renata Alvarez; the reason is quoted above. 2 taps from search results.**

### Goal 5: Alma Sutherland

1. Search, open (3). First screen:
   - "Care — Postpartum, Intake"
   - "Doula — Charlene Boateng"
   - "Owed — $250.00 / 339 days overdue / on the birth care that ended"
   - "Client since — Oct 2025"
   - jump links "Care", "Details", "Practice questions", "Notes", "Activity" (Activity at y 672)
   - **Said twice:** "Care" appears twice on the first screen: as the summary row label (y 280) and as the first jump link (y 496). Nothing else repeats on the first screen. In the Care pane, owed $250.00 / 339 days overdue is shown again under the ended birth care.
2. Tap "Care" (1): "Postpartum care is in intake. The birth care before it ended 11 months earlier." Then newest first:
   - "Intake since Nov 29, 2026 / Postpartum / Doula Charlene Boateng / Contract Sent Nov 30, not signed / Owed Nothing owed"
   - "Ended Dec 6, 2025 / Birth / Born Nov 27, 2025 / Doula Aditi Sundaram / Contract Signed Oct 17, 2025 / Owed $250.00 / 339 days overdue"
- **Care she has had, in order: birth care first (Doula Aditi Sundaram; born Nov 27, 2025; ended Dec 6, 2025), then postpartum care now in intake (since Nov 29, 2026, Charlene Boateng). The screen lists them newest first.**
- The first-screen Doula ("Charlene Boateng") is the postpartum one, while the first-screen Owed ($250.00) belongs to the ended birth care; the words "on the birth care that ended" carry that.

### Goal 6: Notes on Alma

1. From the record, tap "Notes" (1). Pane: "Add a note", line under it: **"Everyone at this Practice reads these notes, the Owner too. Clients never see them."**, textarea, "Add note" (y 311 to 321). Existing notes: Renata Alvarez (Nov 28, 2026, "Changed Nov 30, 2026"), Dee Whitlock (Aug 13, 2026), Aditi Sundaram (Nov 30, 2025).
   - Who Priya thinks reads them: everyone at the Practice, Owner included; not Clients.
   - **Change/Remove on others' notes: none.** The only control in the Notes section was "Add note" before she added one.
2. Add: type a short note, tap "Add note" (2). Result:
   - "Note added." at y 0 (role=status, 51px tall, flush against the top edge of the frame), the new note at y 80, "Priya Raman / Dec 11, 2026, 11:33pm" y 113, "Change" / "Remove" y 156.
   - **Both on screen: yes ("Note added." y 0, new note y 80).** Focus stayed in the add textarea, which had scrolled off the top (y -180 to -80).
3. Change: tap "Change" on her note (1). Inline editor "Change note", textarea, "Save" (y 238), "Cancel" (y 294); "Note added." is gone. Edit text, tap "Save" (2). "Note changed." (y 67), note shows "Changed Dec 11, 2026"; focus on the note's "Change" button.
4. Remove: tap "Remove" (1). Dialog: "Remove the note Priya Raman wrote on Dec 11, 2026?" / "It cannot be brought back." / "Cancel" (focused) / "Remove note". Tap "Remove note" (1). "Note removed." (y 67, focused); note gone.
   - The dialog names Priya in the third person about her own note.
5. Length: put 4,100 characters into the add box, then cut to exactly 4,000 (2 acts). The textarea grows to about 500px tall (y 319 to 818), so the visible count sits **below the fold** (y 822).
   - At 4,100: `aria-live="polite"` text "You have 100 characters too many".
   - At 4,000: visible count "You have 0 characters remaining" (y 822, below the fold); `aria-live="polite"` text "You have 0 characters remaining". A hidden hint "You can enter up to 4000 characters" is tied to the box. `aria-invalid` was "false" at both lengths.
   - Other live regions in the section at the time: status "Note removed." and status "Warning It cannot be brought back." (the dialog's warning, still in the DOM after the dialog closed).
   - The box was cleared afterwards; nothing saved.

### Goal 7: Millie's preferred name, change and back

1. Search "Millie Boyd", open, "Details", "Change" beside Preferred name (5 acts). Page "What is Millie's name?": "Only the given name is needed.", Given name [Camille], Family name (optional) [Boyd], Preferred name (optional) [Millie], "What Millie is called day to day, if different", "Save" (y 600).
2. Change to "Mills", tap "Save" (2). Back on the record at Details: heading "Mills Boyd", "Who Mills is", **"Preferred name saved."** (y 169, focus on it), the changed row "Preferred name — Mills" at **y 531** (on screen).
3. Change back to "Millie", "Save". Confirmation **"Preferred name saved."** (y 169, focus on it), row "Millie" at **y 531**.
4. An accidental second save with no change (same value) gave **"Name saved."** (y 169, focus on it), row y 531. So the wording differs when nothing changed. End state: preferred name Millie.

### Goal 8: Search Hargrove, see the rest; no-match name

1. Search "Hargrove" (2). Heading (h2) **"20 of 25 matches"**; 20 result links. At the end (page y ~3401): "5 more Clients match. Add a date of birth or a phone number to narrow it.", button **"Show more"**, then "None of these is the right Client?" / "Add a new Client". The rest is reachable only after scrolling past 20 results (~3,400px).
2. Tap "Show more" (1). Heading becomes "25 matches", 25 links. **Focus jumps to the heading at the top (y 77)**, so Priya is taken back to result 1, not to result 21.
3. Search "Wren Quillfeather" (2). Page: **"No Clients match."** / **"Nothing at this Practice matches what was typed. Add a new Client instead. You will type the name on the next page."** / "Add a new Client" (y 671).
4. Tap "Add a new Client" (1). Page "What is the Client's name?": "Only the given name is needed to save the record. The rest can be added at any time." / "You searched for "Wren Quillfeather". Type the name into the fields below." **Name boxes: Given name empty, Family name (optional) empty, Preferred name (optional) empty.** "Save and continue" at y 729 (at the fold). Not saved; tapped "Back".

### Goal 9: Harness, Millie's record

API requests from "Back" on the new-Client page through the search to Millie's record opening (all GET unless noted, all 200):

- `GET /api/practices/{p}/session` 200
- `POST /api/practices/{p}/clients/search` 200 (twice: the earlier search re-ran, then the Millie search)
- `GET /api/practices/{p}/session` 200
- `GET /api/staff/session` 200
- `GET /api/practices/{p}/clients/{c}/activity` 200
- `GET /api/practices/{p}/clients/{c}` 200
- `GET /api/practices/{p}/clients/{c}/notes` 200

Millie's own Client read, fetched in the frame on the same path (200):

- `can`: `{"changeDetails":true,"startWork":true,"join":false}`
- Owed/fee/invoice-like keys: **yes**: `owed`, `owed.invoiceCount`, `engagements[0].owedCents`, `engagements[0].owedDueAt`.

What the page draws: **15 "Change" links** in the record (7 under Details, the rest under Practice questions; none visible on the first screen), **1 "Start new work"**, **0 "Find the other record"**, **0 Erase**.

### Goal 10: No signal (fetch wrapped to reject `/api/` with `TypeError('Failed to fetch')`)

The tool allowed the wrap.

- (a) Clients list (Menu, Clients, Close menu): filters render, then **"Your Clients did not load."** / "Try again". No Clients shown.
- (b) Millie's record (browser back): page title "Client record", **"We could not load this Client's record."** / "Try again". Nothing about Millie, not even her name or phone.
- (c) Change link (record loaded once with signal, then cut; Details, "Change" phone number): heading "Client details", **"We could not load this page. Try again."** / "Try again" / "Back to the Client's record".
- (d) Start new work (back to record failed again with "We could not load this Client's record."; reloaded with signal, cut, tapped "Start new work"): heading "Start new work", **"We could not load this page. Try again."** / "Try again" / "Back to the Client's record".
- (e) Search ("Clients" breadcrumb, "Find or add a Client", "Millie Boyd", "Search"): the form stays; **"We could not reach the service. Check your connection and try again."** appears at y 733 to 809, **mostly below the fold**; it is also in a live region.
- The wrap was removed afterwards (confirmed `fetch` restored).

### Goal 11: Console

- Errors: **0**.
- Warnings: **8**, one distinct message: `[sveltekit] link_option_replaced` — "`data-sveltekit-noscroll="true"` has been replaced with `data-sveltekit-reset="false"`" (from `nav`).
- Debug: 4 (`[vite] connecting...` / `[vite] connected.`, twice).

## Per goal: done / partly / not reached

| Goal | Result | Note |
|---|---|---|
| 1 Millie first screen, call, due date, setting, provider, partner | done | call 1 tap; due date 1 tap (Care); setting/provider/partner 1 tap each (Practice questions), after 1 wasted tap on Details |
| 2 Hargrove: start birth work | done | due-date error first; record shows waiting/asked by/Doula/when; search line current |
| 3 Joanna: withdraw one | done | postpartum withdrawn in one tap, no confirm; birth kept with own Withdraw |
| 4 Lucia: refused? | done | refused by Renata Alvarez, reason shown; only under Care |
| 5 Alma: said twice, care order | done | "Care" twice on first screen; birth (ended) then postpartum (intake), listed newest first |
| 6 Notes add/change/remove, reader line, 4,000 | done | count below the fold at 4,000; focus left in off-screen box after add |
| 7 Preferred name change and back | done | "Preferred name saved.", focus on it, row y 531 both times |
| 8 Hargrove more; no-match add | done | "Show more" works but returns focus to the top; name boxes empty on Add |
| 9 Harness | done | `can` has no money flag; owed keys present |
| 10 No signal | done | every screen says it did not load; nothing kept on the device |
| 11 Console | done | 0 errors, 8 warnings (1 distinct) |

## What she reached for and did not find

- Birth setting, care provider and partner's name: she reached for "Details" first; they are under "Practice questions".
- A due date on her own waiting request (Anneliese): she entered May 10, 2027; the Care pane does not show it.
- Any sign of Lucia's refused request on the first screen or in the search line; it is only inside Care.
- Anything at all with no signal: no Clients list, no Millie record, no name or phone number to call.
- A way back to result 21 after "Show more"; focus returns to the top of the list.
- The visible character count at 4,000: below the fold, under a tall box.

## Read wrong / cut off / overlapping / words she would not use

- Tapping "Clients" in the menu leaves the menu open over the list; it takes another tap ("Close menu") to see the list.
- "Asked by — Priya Raman", "Doula asked for — Priya Raman", the Doula row "Bethany Kroll and Priya Raman", and the remove dialog "Remove the note Priya Raman wrote on Dec 11, 2026?" all name her in the third person on her own screen.
- "Due date" hint "Optional for postpartum work" does not say it is required for birth; she hit "Enter the due date".
- The send button on Start new work is at y 1021, below the fold.
- Withdraw needs no confirmation (one tap), while removing a note asks.
- "Note added." sits flush at y 0 against the top edge, and focus stays in the add box scrolled off the top.
- At 4,000 characters the count ("You have 0 characters remaining") is at y 822, below the fold.
- Partner's name sits at the fold (label y ~672, value y ~701).
- The no-signal search message is at y 733 to 809, mostly below the fold.
- "Care" twice on the first screen (summary label and jump link).
- The confirmation wording varies: "Preferred name saved." after a change, "Name saved." after a save with no change.
- "Practice questions" and "Good to know" are not where she would look for birth setting or her Client's partner.
- The dialog warning "It cannot be brought back." stays in a live region after the dialog closes.
- The search result line says "Matched the name Millie Boyd" though her given name on file is Camille.
- Third-person "Her" in Lucia's refusal reason is Renata's own words, not app copy.

## Money shown

Priya has no admin rights. Money shown to her:

- Clients list: Millie "$750.00 owed, 1 Invoice"; Tessa Moreau "$1,500.00 paid"; Imani Brooks "$950.00 12 days overdue, 1 Invoice"; a "Who owe money" filter.
- Millie's record: first screen "Owed — $750.00"; Care pane "Owed $750.00, due Dec 25".
- Alma's record: first screen "Owed — $250.00 / 339 days overdue / on the birth care that ended"; Care pane repeats it on the ended birth care; postpartum "Owed Nothing owed".
- Lucia: "Owed — Nothing owed".
- API: Millie's Client read carries `owed`, `owed.invoiceCount`, `engagements[0].owedCents`, `engagements[0].owedDueAt`; `can` has no money flag.

## State changed

- Anneliese Hargrove: a birth work request sent, Doula asked for Priya Raman, due date May 10, 2027. Now waiting for approval.
- Joanna Ferreira: postpartum request withdrawn; birth request left waiting.
- Alma Sutherland: one note added, changed, then removed (net: no note left, but the add/change/remove is recorded).
- Millie Boyd: preferred name changed to "Mills", then back to "Millie" (saved twice with "Millie"; net unchanged).
- No new Client saved ("Wren Quillfeather" not saved). The 4,000-character note was never saved.
