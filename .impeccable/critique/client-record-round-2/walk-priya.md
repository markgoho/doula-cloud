# Persona walk: Priya Raman, round 2, 375×740 frame

## Setup

- Origin: `http://127.0.0.1:5773`, signed in as `priya.raman@sim.doula.cloud` (seeded local demo password).
- Practice: Rooted Birth Collective, `df81dc02…`. Client ids: Millie Boyd `d083fb43…` (her care `1f173072…`), Priscilla Okoye `084ded14…`, Joanna Ferreira `5824fda7…`, Lucia Montague (id not gathered), Alma Sutherland `b979503c…`, Nadine Pereira `d4b1d410…` and `f4116bfd…`.
- Frame: a same-origin iframe, 375×740, added to the signed-in Overview page; `contentWindow.innerWidth === 375` was confirmed. Every act happened inside the frame. Inside the frame, `documentElement.clientWidth` was 365 because the frame shows its own scrollbar.
- How acts were made: the first tap (Millie on Overview), the menu, Clients, and the typed note text were real clicks and real typing at screen coordinates. Real typing into the search box was bounced twice by the tool's review. After that, search values and the 4,000/4,001-letter note were set by script (the native value setter plus an `input` event). Taps after that were `.click()` on elements in `contentDocument`. "Back" was `history.back()` inside the frame.
- To get to the search page for Goals 3, 4, 5 and 8, the frame's `src` was set straight to `/clients/search`. The menu-to-Clients-to-"Find or add a Client" path was walked once, for Goal 2. Acts are counted from arrival on each Client's page, as the brief asks.
- The tool's safety review bounced many calls with "repeat the identical call". Each one was resent unchanged.

## Act log

### Goal 1: Millie Boyd at 3 a.m.

0a. Overview: "Clients waiting on a reply" lists **"Millie Boyd"**, "Last message 2 minutes ago". I tapped it. → `/engagements/1f173072…`. **The tap opened her care record, not her person page.** The care record's first screen showed: "Millie Boyd", "Message the Client", "(585) 555-0142", "Care phase Active Mark care complete", "Pregnancy 37 weeks Due Dec 31 Change", "Doulas Priya Raman, Bethany Kroll", then the sections On call (warning icon), Birth Plan, Visits, Messages (warning icon), Care Plan, Contract, Invoices, Birth outcome, Activity, Details. The only way from here to the person page is **"View Client" inside the Details section at the bottom**. The care record's "Details" lists the email as **"camille.boyd@sim.doula.cloud"** for Millie Boyd.
0b. Went again from Overview: menu (hamburger), then "Clients". → `/clients?mine=true`, "Showing 5 of your Clients, soonest due first, then most recently ended." Tapped "Millie Boyd". → `/clients/d083fb43…`. **This is where acts are counted from.**

Arrival, first screen: "← Clients", "Millie Boyd", **"(585) 555-0142"** next to "+ Start new work". Below them: "Care Birth, Active", "Doula **Bethany Kroll and Priya Raman**", "Owed $750.00", "Client since Oct 2026". Then the section list: Care, Details, Practice questions, Notes, Activity.
- The number is on the first screen, at top 219px. It is a `tel:+15855550142` link with the accessible name "Call Millie Boyd, (585) 555-0142". **One tap starts a call.**

1. Tapped "Care". → `#care`. The panel reads "← Millie Boyd", "Care", "Birth care under way.", then a card: "**Active** since Oct 2, 2026", "Birth" (a link), "Due Dec 31, 2026 (37 weeks)", "Doula Bethany Kroll and Priya Raman", "Contract Signed Oct 16, 2026", "Owed $750.00, due Dec 25". Phase: **Active**. Doulas: **Bethany Kroll and Priya Raman**.
2. Tapped "Birth". → `/engagements/1f173072…`, the same care record as 0a.
3. Back. → `/clients/d083fb43…#care`, scrollY 157. The Care panel shows again. `document.activeElement` inside the frame was BODY. I could not see a focus ring on the "Birth" row, though focus may be lost because the iframe itself was not focused.
4. Tapped "← Millie Boyd". → the person page with the section list again.
5. Tapped "Practice questions". → `#practice-questions`: "The questions Rooted Birth Collective asks about every Client." Under "Birth setting": "**Planned birth setting** Hospital Change", "**Care provider** Dr. Joan Whitaker, Highland Midwives Change", "Who will be at the birth Partner, Sister Change". Under "Good to know": "**Partner's name** Marcus Change", "Allergies Penicillin. Latex gloves too.", "Pets at home Yes", "How you found us A friend". Also "Preferred pharmacy Wegmans on Monroe Avenue **No longer asked** Your Practice no longer asks this. Millie's answer is kept."
- All three answers sit on one screen of the panel, each read whole with no truncation. "Partner's name Marcus" is at the bottom edge of the first screen.
- Acts: **1 act each (all three in "Practice questions") from a fresh person page.** From the Care panel it took 2 acts (← Millie Boyd, then Practice questions). The label reads "Planned birth setting", not "Planned setting".

### Goal 2: Priscilla Okoye, new postpartum work

0. Clients list (`?mine=true`, which shows only my 5 Clients; Priscilla is not among them). Tapped "Find or add a Client". → `/clients/search`, whose heading is **"Find a Client"**, not "Find or add a Client". Searched "Priscilla Okoye". The result: "1 match", "Priscilla Okoye", "Matched the name Priscilla Okoye", "Client since Dec 2026 · No care yet". Tapped the name.
- Arrival: "← Find a Client", "Priscilla Okoye", "+ Start new work", "Care No care under way", "Client since Dec 2026", then the section list. She has no phone number shown.
1. Tapped "Start new work". → `/engagement-requests/new`, "Ask to start new work with Priscilla Okoye". "Kind of work": Birth / Postpartum. "Due date" with "Optional for postpartum work". "Who is the Doula?": "Priya Raman (you)" / "No Doula yet". "Note (optional)" with "An Owner or an Admin reads this with your request." Button: "Ask to start new work with Priscilla". Link: "Go to Priscilla's record without starting…". **Nothing is preselected.** **1 act to reach it.**
2. Chose "Postpartum".
3. Chose "Priya Raman (you)".
4. Tapped "Ask to start new work with Priscilla". → `/clients/084ded14…#care`.
- After sending, a green banner at the top reads "**Your request to start postpartum work is waiting for approval.**" The summary reads "Care **Postpartum asked for**". The Care panel shows a card: "**Waiting for approval**", "Postpartum", "**Asked by Priya Raman**", "**Asked Dec 11**", and the button "Withdraw the postpartum request".
- It does say that it is waiting, who asked and when. "When" is a date only, with no time. "Asked by" names me as "Priya Raman", not "You".

### Goal 3: Joanna Ferreira, withdraw one of two requests

0. Searched for "Joanna Ferreira". The result line reads "Client since Dec 2026 · **No care yet**", even though she has two requests waiting. Tapped the name.
- Arrival: "Joanna Ferreira", "(585) 555-0184", "Start new work", "Care **Postpartum and birth asked for**", "Client since Dec 2026".
1. Tapped "Care". Two cards: "Waiting for approval / Postpartum / Asked by Priya Raman / Asked Dec 11 / **Withdraw the postpartum request**" and "Waiting for approval / Birth / Asked by Priya Raman / Asked Dec 9 / **Withdraw the birth request**". **Each Withdraw button is named for its kind.**
2. Tapped "Withdraw the birth request". **There was no confirmation.** The birth card was replaced in place by a green line, "**Birth request withdrawn.**", and focus moved to it (P "Birth request withdrawn."). The postpartum card stayed above it, unchanged. The summary now reads "Care Postpartum asked for". **2 acts.**

### Goal 4: Lucia Montague, refused request

0. Searched "Lucia Montague". Result: "Client since Nov 2026 · Postpartum under way". Tapped.
- Arrival: "Lucia Montague", "(585) 555-0191", "Start new work", "Care Postpartum, Intake", "Doula No Doula yet", "Owed Nothing owed", "Client since Nov 2026". **Nothing on the first screen says a request was refused.**
1. Tapped "Care". "Postpartum care under way." Then a grey card: "**Refused Nov 22, 2026**", "Birth", "Asked by Priya Raman", "**Refused by Renata Alvarez**", "**Reason** Her due date is past the four months we take bookings for. Ask again in the new year." Then "Intake since Nov 30, 2026", "Postpartum" (a link), "Doula No Doula yet", "Contract No Contract yet", "Owed Nothing owed".
- **1 act.** The card says refused, by whom and why, all in full. The refused card (Nov 22) is listed above the newer Intake card (Nov 30). The intro calls Intake "Postpartum care under way."

### Goal 5: Alma Sutherland, first screen, drawing, Notes

0. Searched "Alma Sutherland". Result: "Client since Oct 2025 · 2 pieces of care, postpartum under way with Charlene Boateng". Tapped.
- Arrival, first screen: "← Find a Client", "Alma Sutherland", "(585) 555-0176", "+ Start new work", "Care Postpartum, Intake", "Doula Charlene Boateng", "Owed $250.00" with a red pill "**339 days overdue**", "Client since Oct 2025". Section list: Care (red ! icon, accessible name "Care, an Invoice overdue"), Details, Practice questions, Notes, Activity.
- **The first screen does not say how many pieces of care there are, their order, or the time between them.** It names only the current postpartum care. "Owed $250.00" belongs to the earlier birth care, as Care shows, but **the first screen puts it beside Charlene Boateng's postpartum care.**
1. Tapped "Care". "Postpartum care under way. The birth care before it ended Dec 6, 2025, 11 months earlier." Then the drawing, then the cards newest first: "**Intake** since Nov 29, 2026 / Postpartum / Doula Charlene Boateng / Contract Sent Nov 30, not signed / Owed Nothing owed", then "**Ended** Dec 6, 2025 / Birth / Born Nov 26, 2025 (54 weeks postpartum) / Doula Aditi Sundaram / Contract Signed Oct 17, 2025 / Owed $250.00 339 days overdue".
- Two pieces of care, newest first, 11 months apart. The gap is stated in words.
- **The drawing**: one thin horizontal track, full width (16–349px). It has three labels above it: "Birth 2025" at the left, "Postpartum" in the middle, and "Today" at the right. On the track there is a grey bar from 0% to 13% (16–59px) for the birth, a small bar at 97–100% (340–349px, class `under-way`) for the postpartum care, and a 2px "today" tick at the right end.
  - The labels are legible at 375, about 13px.
  - **The "Postpartum" label is not over its bar.** The label sits at `inset-inline-start: 52.89%` (192–275px), but its bar is at 97% (340–349px). The label reads as if postpartum began mid-track, about halfway between the births. The label boxes do not overlap each other ("Postpartum" ends at 275, "Today" starts at 305), and nothing is cut off.
  - The whole drawing is `aria-hidden="true"`.
  - It tells nothing the words do not. The sentence already says "11 months earlier", and the drawing gives no dates or durations beyond "2025" and "Today". The misplaced label makes it misleading.
2. Tapped "← Alma Sutherland".
3. Tapped "Notes". → `#notes`. "Add a note", "**Only Staff at this Practice see notes. The Client never does.**", the box, "Add note". The notes are listed newest first:
  - "Postpartum care starts with Charlene. … so plan around her." — "Renata Alvarez Nov 28, 2026, 9:30am", "**Changed Nov 30, 2026**" (date only, no time).
  - "Texts reach her; calls go to voicemail. …" — "Dee Whitlock Aug 13, 2026, 1:25pm".
  - "Thirty-one hours, ending in the hospital. Alma wanted her sister in the room and the lights low, … She would rather not be asked to rate her pain." — "**Aditi Sundaram Nov 30, 2025, 4:10pm**".
- The Doula of her first birth (Aditi Sundaram, per the Care card) wrote the note about the 31-hour hospital birth, with her name and "Nov 30, 2025, 4:10pm". Notes do not say which piece of care they belong to; I matched them by name.
- A changed note is marked "Changed Nov 30, 2026", with no time.
- The section says who can see notes above the box, before I type.
- **No Change or Remove is offered on anyone else's notes.**

### Goal 6: add, change, remove a note on Alma

1. Tapped the "Add a note" box (real click).
2. Typed "Walk round 2 test note, line one." then Return, then "Line two: call after 1pm." (real typing).
3. Tapped "Add note". → "**Note added.**" My note stands first: "Walk round 2 test note, line one. / Line two: call after 1pm." — "**Priya Raman Dec 11, 2026, 4:08pm**", with "Change" and "Remove" under it. Both lines are kept, and my name and today's date are on it. Focus stays in the add box (TEXTAREA).
   - Accessible names: Change = "**Change the note Priya Raman wrote on Dec 11, 2026**"; Remove = "**Remove the note Priya Raman wrote on Dec 11, 2026**". Both have `aria-describedby="note-…-meta"`.
4. Tapped "Change". An edit box opens below the add form, labeled "Change note", holding the text and focused, with "Save" and "Cancel".
5. Typed " Changed once." at the end (real typing).
6. Tapped "Save". → "**Note changed.**" The note shows "Priya Raman Dec 11, 2026, 4:08pm", "**Changed Dec 11, 2026**". Focus returns to the "Change…" button.
7. Tapped "Remove". A modal dialog opens: "**Remove the note Priya Raman wrote on Dec 11, 2026?**", "It cannot be brought back.", "Cancel" (focused), "Remove note". **It asked once.**
8. Tapped "Remove note". → "**Note removed.**" Focus moves to that line, and the note is gone.
- **Only my own note offered Change and Remove.** Renata's, Dee's and Aditi's notes offer neither.

### Goal 7: empty note, then 4,000 letters

1. Tapped "Add note" with the box empty. → a red error above the box: "**Write something in the note before you save it.**" The box gets `aria-invalid="true"` and `aria-describedby="note-add-hint note-add-error"`, and focus stays in the box. Nothing is saved.
2. Set a 4,000-letter value. Before saving, the page shows "You can enter up to 4000 characters" and "You have 0 characters remaining" (in the text twice, probably one visible and one live-region copy). **The empty-note error "Write something in the note before you save it." stayed on screen while the box held 4,000 letters.**
3. Tapped "Add note". → "**Note added.**" The 4,000-letter note was saved and shown in full: it wraps inside 16–349px, with no sideways scroll, and is **2,643px tall** (about 3.5 screens). There is no "show more", so the other notes are pushed far down.
4. (Extra check) Set 4,001 letters. Before saving: "You have 1 character too many". Tapped "Add note". → a red error: "**A note can be up to 4000 characters. Yours is 1 over, so shorten it and save again.**" The box is `aria-invalid="true"` and nothing is saved.
5. Cleanup: emptied the box, then removed the 4,000-letter note (Remove, then Remove note). → "Note removed." **The 4,001 error ("Yours is 1 over…") stayed on screen after the box was emptied and another note was removed.**

### Goal 8: Nadine Pereira

0. Searched "Nadine Pereira" on "Find a Client". The frame's `src` was set to `/clients/search`; the list-to-search link was walked in Goal 2. Result: "2 matches", and focus moved to the "2 matches" heading, which sat at the bottom edge of the frame. The results themselves were below the fold.
   - "Nadine Pereira / Matched the name Nadine Pereira / Client since Nov 2026 · **Postpartum under way with Rowan Petrosyan**"
   - "Nadine Pereira / Matched the name Nadine Pereira / Client since May 2025 · **2 pieces of care, last: postpartum with Kimiko Nakashima, ended Sep 2025**"
- From the lines alone: the Nov 2026 Nadine has Rowan Petrosyan, and the May 2025 Nadine had Kimiko Nakashima for her last (postpartum) care. **The Doula of the May 2025 Nadine's other piece of care is not named.** Both links have the same accessible name, "Nadine Pereira".

### Goal 9: reload Millie's page and watch

Sampled every 40–50ms after the in-frame reload (two runs: one with a fresh `?r=` query, one with `location.reload()`):

| ms | "Start new work" left | section list top | body text |
|---|---|---|---|
| 51–76 | none | none | empty |
| 236–251 | none | none | "Skip to main content / Menu / Clients" (33 chars) |
| 288–312 | **165px** (top 219px) | **443px** | the full first screen |
| to 3,500 | 165px | 443px | unchanged |

- **Nothing moved after the first paint of content.** The page is blank, then shows only a skeleton with "Menu / Clients" for about 50ms, then the whole first screen at once.

## Per goal

| Goal | Reached | Acts (from the Client's page) |
|---|---|---|
| 1 Millie | Yes. Number on the first screen, one tap to call | Care 1, open care record 1, back 1; the three answers 1 act from a fresh page (2 from the Care panel). The Overview link lands on the care record, not the person. |
| 2 Priscilla | Yes | 1 to reach the form; 4 to send |
| 3 Joanna | Yes | 2 |
| 4 Lucia | Yes | 1 |
| 5 Alma | Yes | Care 1; Notes 2 more (back, Notes) |
| 6 Alma note | Yes | add 3, change 3, remove 2 |
| 7 Validation | Yes | 1 (empty), 2 (4,000) |
| 8 Nadine | Partly: the second Nadine's first Doula is not named | search only |
| 9 Reload | Yes, no movement seen | n/a |

## What she reached for and did not find

- From Overview, "Millie Boyd" under "Clients waiting on a reply" opens the care record. The only way from there to her person page is "View Client" at the bottom of the care record's Details section.
- On Alma's first screen: how many pieces of care, and when the earlier one was. The search result line says "2 pieces of care", but the record's first screen does not.
- On Lucia's first screen: any sign that a request was refused. It shows only "Postpartum, Intake".
- On the search line for the second Nadine: the Doula of her first piece of care.
- On notes: which piece of care a note belongs to.
- "Changed …" on a note: a time. Only the date is shown ("Changed Dec 11, 2026"), though the note's own date has a time.
- Withdrawing a request: no confirmation and no undo. The line "Birth request withdrawn." offers nothing to take it back.

## Read wrong, cut off, overlapping, or in words she wouldn't use

- **The drawing on Alma's Care**: the "Postpartum" label sits at 53% across (192–275px) while its bar is at 97–100% (340–349px). It reads as if postpartum began about halfway along the track. Nothing overlaps, and nothing is cut off.
- **The Owed figure on Alma's first screen**: "$250.00, 339 days overdue" sits beside the postpartum care and "Doula Charlene Boateng". The money belongs to the earlier birth care with Aditi Sundaram.
- Her own name in the third person: "Doula Bethany Kroll and Priya Raman" on Millie's page (the Clients list says "You, Bethany Kroll"), "Asked by Priya Raman", the "Remove the note Priya Raman wrote on Dec 11, 2026?" dialog title, and the Change and Remove accessible names. The request form says "Priya Raman (you)".
- The Joanna search line says "No care yet" while she has two requests waiting. Her record says "Postpartum and birth asked for".
- "Postpartum care under way." introduces care whose phase is "Intake" (Lucia, Alma). Lucia's search line also says "Postpartum under way" when nobody is assigned ("No Doula yet") and there is "No Contract yet".
- The "Find or add a Client" link opens a page headed "Find a Client".
- "Planned birth setting", not "Planned setting" (not wrong, just a different label).
- On the Clients list, "Mira Castellanos: Birth, Active, Contract signed, Date: Ended Dec 5, 2026": "Active" sits beside "Ended".
- On Millie's care record, Details lists the email "camille.boyd@sim.doula.cloud" for Millie Boyd.
- "4000" has no comma ("up to 4000 characters").
- Stale errors: the empty-note error stays while 4,000 letters are typed, and the 4,001 error stays after the box is emptied.
- When search results arrive, focus moves to "2 matches" at the bottom edge of the frame, and the results stay below the fold.

## Money shown

- Clients list (Mine): Millie Boyd "$750.00, owed, 1 Invoice"; Tessa Moreau "$1,500.00, paid"; Imani Brooks "$950.00, 12 days overdue, 1 Invoice".
- Millie's person page: "Owed $750.00" (summary) and, in Care, "Owed $750.00, due Dec 25".
- Lucia's page: "Owed Nothing owed" (summary and Postpartum card).
- Alma's page: "Owed $250.00 339 days overdue" (summary); in Care, the Postpartum card shows "Owed Nothing owed" and the Birth card "Owed $250.00 339 days overdue". The Care section-list icon is named "Care, an Invoice overdue".
- Millie's care record has an "Invoices" section and "Contract and money" Activity filter. Amounts there were not gathered.

## Harness readings

- Frame `innerWidth` 375; `documentElement.clientWidth` 365 (frame scrollbar). `scrollWidth` 365 with a 4,000-letter note on screen, so no sideways overflow.
- Millie's first screen: the phone link is `tel:+15855550142`, accessible name "Call Millie Boyd, (585) 555-0142". "Start new work" left 165px, top 219px. Section list top 443px.
- Care-record section-link names: "On call, Nobody tonight"; "Messages, Unanswered since today".
- Alma's Care link: "Care, an Invoice overdue".
- The drawing is `aria-hidden="true"`. Labels: "Birth 2025" 16–90px; "Postpartum" 192–275px (`inset-inline-start: 52.8896%`); "Today" 305–349px. Marks: birth 16–59px (`inline-size: 12.9958%`); `under-way` 340–349px (`inset-inline-start: 97.1593%`); "today" tick 347–349px.
- Note buttons: "Change the note Priya Raman wrote on Dec 11, 2026" and "Remove the note Priya Raman wrote on Dec 11, 2026", both `aria-describedby="note-<id>-meta"`. Add box: label "Add a note", `aria-describedby="note-add-hint"` (plus `note-add-error` when invalid). Edit box label: "Change note".
- Alma's Practice question links have accessible names like "Add an answer: Planned birth setting" and "Add an answer: Partner's name". Details links are named "Change given name", "Write an email to Alma Sutherland", and so on.
- Focus after acts:
  - Withdraw: focus goes to the "Birth request withdrawn." line.
  - Note added: focus stays in the add box.
  - Note changed: focus goes to its Change button.
  - Remove dialog: focus opens on "Cancel".
  - Note removed: focus goes to the "Note removed." line.
  - Search: focus goes to the "2 matches" heading.
  - Back to the Care panel: BODY (possibly a frame-focus artifact).
- Reload timing: content painted at 288–312ms, with no later movement up to 3,500ms.
- Console errors: none found. Console tracking was started late in the walk (after the reloads), so errors earlier in the walk were not gathered.
- State changes left behind:
  - Priscilla Okoye has a new waiting postpartum request (Doula: Priya Raman).
  - Joanna Ferreira's birth request is withdrawn.
  - The test notes on Alma were added and then removed.
