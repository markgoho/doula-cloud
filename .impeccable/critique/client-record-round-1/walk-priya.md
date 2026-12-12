# Persona walk: Priya Raman, round 1, 375×740 frame

## Setup

- Origin `http://127.0.0.1:5773`. Signed in at `/login` as priya.raman@sim.doula.cloud, using the seeded local test password. The sign-in itself was done at desktop width, before the frame existed.
- A same-origin iframe of 375×740 was added after sign-in. `contentWindow.innerWidth === 375` was confirmed. Every act below happened inside it.
- Paths are shortened: practice `edb55dfa`, Millie `99c57d1f`, Millie's care `c9ef2719`, Priscilla `61b90c65`, Joanna `23efe4ba`, Lucia `7b24ea98`, Alma `f2347c03`.
- Presses were `.click()` on elements inside `contentDocument`, or real clicks and typing at on-screen coordinates. Both count as one act each.
- The Chrome tool's safety review often asked for a call to be sent again before it would run. That added time but changed nothing on screen.
- All goals were reached within the budget.

## Act log

### Goal 1: Millie Boyd at 3 a.m.

Start: Overview `/practices/edb55dfa`, screenshot taken. "Clients waiting on a reply" lists "Millie Boyd", last message "7 minutes ago". That link goes to the care record (`/engagements/c9ef2719`), not to Millie's own page, so it was not used.

1. Pressed "Menu". The menu opened with "Overview | Clients | Schedule | On call | Invoices | Contracts | Offers | Settings", and "Practice: Rooted Birth Collective" below.
2. Pressed "Clients". Path: `/practices/edb55dfa/clients`. **The menu stayed open over the list after the page changed**, and "Clients" showed as current. Screenshot taken.
3. Pressed the X ("Close menu"). The list showed "Clients", "Find or add a Client", "Show only: Who owe money / Active, with no Contract / Mine (checked)", "Showing 5 of your Clients, soonest due first, then most recently ended." Millie's card: "Millie Boyd / Birth Active · Contract signed / $750.00 owed 1 Invoice / Due Dec 31, 2026 / You, Bethany Kroll". Screenshot taken.
4. Pressed "Millie Boyd". Path: `/clients/99c57d1f`. **Arrived on Millie's page.** Screenshot taken. The first screen showed, in full: "← Clients", "Millie Boyd", "(585) 555-0142", "+ Start new work", "Care: Birth, Active", "Doula: Bethany Kroll and Priya Raman", "Owed: $750.00", "Client since: Oct 2026", then the section links "Care", "Details", "Practice questions", "Notes", "Activity".
   - The phone number is a button on the first screen, 219px from the top, and its link is `tel:+15855550142`. One tap starts a call.
   - The legal name "Camille" does not appear on the first screen.
   - The care's phase ("Birth, Active") and its Doulas show on the first screen with 0 acts.
5. Pressed "Care". Path: `#care`. Screenshot taken. The section said: "Care", "Birth care under way since Oct 2, 2026.", then a card "Active since Oct 2, 2026": "Birth" (a link), "Due Dec 31, 2026 (37 weeks)", "Doula Bethany Kroll and Priya Raman", "Contract Signed Oct 16, 2026", "Owes $750.00, due Dec 25".
6. Pressed "Birth". Path: `/engagements/c9ef2719`. **The care's own record opened.** Screenshot taken. It showed "Millie Boyd", "Message the Client", "(585) 555-0142", "Care phase Active · Mark care complete", "Pregnancy 37 weeks, Due Dec 31 · Change", "Doulas Priya Raman, Bethany Kroll", then "On call" and "Messages" (each with a warning icon), "Birth Plan", "Visits", "Care Plan", "Contract", "Invoices", "Birth outcome", "Activity", "Details". The heading "Millie Boyd" is not a link. The way back to the person is a "View Client" link further down the page.
7. Pressed the browser's back button. Path: `/clients/99c57d1f#care`.
8. Pressed "Details". Screenshot taken. The section said: "Who Millie is: Given name Camille / Family name Boyd / Preferred name Millie / Date of birth Jun 18, 1992", each with "Change". "How to reach Millie: Email address … Write an email / Phone number (585) 555-0142 / Portal invite: Signed in to the portal Oct 9". "Where Millie lives: Address 418 Meigs Street, Apt 2, Rochester, NY 14607, Open in Google Maps (opens in new tab)". It does not include her birth setting, care provider or partner.
9. Pressed "← Millie Boyd".
10. Pressed "Practice questions". Path: `#practice-questions`. Screenshot taken. The section said: "The questions Rooted Birth Collective asks about every Client." "Birth setting: Planned birth setting Hospital / Care provider Dr. Joan Whitaker, Highland Midwives / Who will be at the birth Partner, Sister." "Good to know: Partner's name Marcus / Allergies Penicillin. Latex gloves too. / Pets at home Yes / How you found us A friend / Preferred pharmacy Wegmans on Monroe Avenue — No longer asked: Your Practice no longer asks this. Millie's answer is kept." Birth setting, care provider and partner's name all fit in the first 740px, so no scroll was needed.

**Goal 1 result:** 4 acts to reach Millie's own page: Menu, Clients, Close menu, Millie. Three of those went to opening and closing the menu, because the menu did not close on its own.
- Call: yes, from the first screen, through a `tel:` link, in 1 tap.
- Care phase and Doula: 0 acts, because the summary shows them. The care card takes 1 act (Care).
- The care's own record: 2 acts (Care, then Birth).
- Birth setting, care provider and partner's name, all read whole: 1 act from arriving, if she picks "Practice questions" first. She looked under "Details" first, which cost 3 acts.

### Goal 2: Priscilla Okoye, no care

1. Pressed "← Millie Boyd". (Counted from the Practice questions section.)
2. Pressed "Clients". Path: `/clients?mine=true`. The "Mine" filter was still on.
3. Typed "Priscilla" in "Name".
4. Pressed "Apply". The screen said "None of your Clients is named "Priscilla". Clear the filters to widen the list." The page text holds this sentence twice. On screen it showed once, with a "Search every Client for "Priscilla"" button. Screenshot taken.
5. Pressed "Search every Client for "Priscilla"". The screen said "Showing 1 Client named "Priscilla", including anyone not yet in care, …" with chips "× Including anyone not yet in care" and "× Name: Priscilla". The disclosure label changed from "Due and order" to "More filters and order". The card said "Priscilla Okoye / Not yet in care". Screenshot taken.
6. Pressed "Priscilla Okoye". Path: `/clients/61b90c65`. The page showed "Priscilla Okoye", "+ Start new work", "Care: No care under way", "Client since: Dec 2026", and the sections. There is no phone button, so it appears no number is on file. Screenshot taken.
7. Pressed "Start new work". Path: `/clients/61b90c65/engagement-requests/new`. The form said: "Ask to start new work with Priscilla Okoye". "Kind of work: Birth / Postpartum". "Due date — Optional for postpartum work" (a mm/dd/yyyy date field). "Who is the Doula? Priya Raman (you) / No Doula yet". "Note (optional) — An Owner or an Admin reads this with your request." Buttons: "Ask to start new work with Priscilla" and "Go to Priscilla's record without starting work". Screenshot taken.
8. Chose "Birth".
9. Typed the due date 06/15/2027.
10. Chose "Priya Raman (you)".
11. Pressed "Ask to start new work with Priscilla".

After sending she was back on Priscilla's page at `/clients/61b90c65#care`, scrolled to Care. Screenshot taken. A green banner at the top said "Your request to start birth work is waiting for approval." and was partly scrolled out of view. The summary now said "Care: Birth asked for". The Care card said "Waiting for approval / Birth / Asked by Priya Raman / Asked Dec 11 / Withdraw the birth request".

**Goal 2 result:** 6 acts to reach her page (from Millie's Practice questions section) and 5 acts to send the request.
- It is waiting: "Waiting for approval".
- Who asked: "Priya Raman".
- When: "Dec 11". The card shows no time and no year.
- The card does not show the due date she entered or the Doula she chose.

### Goal 3: Joanna Ferreira, withdraw one of two requests

1. Pressed "← Clients", which went back to the list with "Mine" on.
2. Typed "Joanna".
3. Pressed "Apply". The screen said "None of your Clients is named "Joanna"…", although Joanna's record was created by Priya.
4. Pressed "Search every Client for "Joanna"".
5. Pressed "Joanna Ferreira". Path: `/clients/23efe4ba`. The page showed "(585) 555-0184", "Care: Postpartum and birth asked for", "Client since Dec 2026". Screenshot taken.
6. Pressed "Care". The section held two cards. The first: "Waiting for approval / Postpartum / Asked by Priya Raman / Asked Dec 11 / Withdraw the postpartum request". The second: "Waiting for approval / Birth / Asked by Priya Raman / Asked Dec 9 / Withdraw the birth request". Screenshot taken.
7. Pressed "Withdraw the postpartum request". **She withdrew the postpartum request.** No confirmation was asked. The postpartum card was gone and a green banner said "Postpartum request withdrawn." The birth card stayed as it was: "Waiting for approval / Birth / Asked by Priya Raman / Asked Dec 9 / Withdraw the birth request". The summary changed to "Care: Birth asked for". Screenshot taken.

**Goal 3 result:** 5 acts to reach her page, 1 act to find the requests and 1 to withdraw one. The withdrawn line disappears completely: no struck-through line, and no record on this section that it ever existed. The other request is unchanged.

### Goal 4: Lucia Montague, refused request

1. Pressed "← Clients", with "Mine" on.
2. Typed "Lucia".
3. Pressed "Apply". The screen said "None of your Clients…".
4. Pressed "Search every Client for "Lucia"". The card said "Lucia Montague / Postpartum, Intake, · No Contract yet / — No due date / No Doula yet".
5. Pressed "Lucia Montague". Path: `/clients/7b24ea98`. The page showed "(585) 555-0191", "Care: Postpartum, Intake", "Doula: No Doula yet", "Owed: Nothing owed", "Client since: Nov 2026". Screenshot taken.
6. Pressed "Care". Screenshot taken. The section said "Postpartum care under way since Nov 30, 2026." A grey card read "× Refused Nov 22, 2026 / Birth / Asked by Priya Raman / Refused by Renata Alvarez / Reason: Her due date is past the four months we take bookings for. Ask again in the new year." The next card read "Intake since Nov 30, 2026 / Postpartum (a link) / Doula No Doula yet / Contract No Contract yet / Owes Nothing owed".

**Goal 4 result:** 1 act from arriving, 6 acts in all. Refused by "Renata Alvarez", on "Nov 22, 2026". The reason, in Renata's words: "Her due date is past the four months we take bookings for. Ask again in the new year."

### Goal 5: Alma Sutherland, Notes

1. Pressed "← Lucia Montague".
2. Pressed "← Clients", with "Mine" on.
3. Typed "Alma".
4. Pressed "Apply". The screen said "None of your Clients…".
5. Pressed "Search every Client for "Alma"".
6. Pressed "Alma Sutherland". Path: `/clients/f2347c03`. The page showed "(585) 555-0176", "Care: Postpartum, Intake", "Doula: Charlene Boateng", "Owed: $250.00" with a red badge "339 days overdue", and "Client since: Oct 2025". A red warning icon sat beside the "Care" link. Screenshot taken.
7. Pressed "Notes". Path: `#notes`. Screenshot taken.

The section, before anything was typed, said: "Notes / Add a note / Only Staff at this Practice see notes. The Client never does." There was an empty text box, then an "Add note" button.

The notes run newest first:

1. "Postpartum care starts with Charlene. Alma wants a gentle start, … so plan around her." Renata Alvarez, Nov 28, 2026, 9:30am. **"Changed Nov 30, 2026"**.
2. "Texts reach her; calls go to voicemail. … Her sister Maribel is her backup contact and knows about the care." Dee Whitlock, Aug 13, 2026, 1:25pm.
3. "Thirty-one hours, ending in the hospital. … She would rather not be asked to rate her pain." Aditi Sundaram, Nov 30, 2025, 4:10pm.

None of these three notes offers Change or Remove to Priya. The only visible button in the section was "Add note".

**Goal 5 result:** 1 act from arriving (7 from Lucia's page). The section says who can see notes before anything is typed. There are 3 notes, newest first, and only Renata's says it was changed (Nov 30, 2026). None offers Change or Remove, because none is hers.

### Goal 6: Add, change and remove a two-line note

1. Tapped the "Add a note" box.
2. Typed "Prefers texts over calls."
3. Pressed Enter. This made a new line and did not submit.
4. Typed "Sister Rosa is the backup contact."
5. Pressed "Add note". A green banner said "Note added." The note stood at the **top** of the list. It read "Prefers texts over calls." and "Sister Rosa is the backup contact." on **two lines**, with "Priya Raman", "Dec 11, 2026, 1:46pm", and buttons "Change" and "Remove". Focus went back to the empty "Add a note" box. Screenshot taken.
6. Pressed "Change". The note became a "Change note" box holding both lines, with focus in it at the end, and buttons "Save" and "Cancel". Screenshot taken.
7. Tapped at the end of line one.
8. Pressed End.
9. Typed " After 6pm only."
10. Pressed "Save". A banner said "Note changed." The note read "Prefers texts over calls. After 6pm only." and "Sister Rosa is the backup contact.", then "Priya Raman", "Dec 11, 2026, 1:46pm", and "Changed Dec 11, 2026". The note stayed at the top. Screenshot taken.
11. Pressed "Remove". A dialog asked **once**: "Remove this note?" with a warning icon and "It cannot be brought back.", and buttons "Cancel" (focused) and "Remove note" (red). The dialog does not say which note it would remove. Screenshot taken.
12. Pressed "Remove note". The dialog closed. A banner said "Note removed." and took focus. Renata's note was back at the top of the list. Screenshot taken.

**Goal 6 result:** Add took 5 acts, change took 5 and remove took 2. The two lines were kept as two lines throughout. The name and day were "Priya Raman", "Dec 11, 2026, 1:46pm". The change was shown as "Changed Dec 11, 2026", with no time. Removing asked once, in the words "Remove this note? / It cannot be brought back."

### Goal 7: Empty note and a 4,000-letter note

1. Pressed "Add note" with the box empty. Nothing was sent. A red message above the box said "Write something in the note before you save it." The box got a red border, `aria-invalid=true`, and focus. Screenshot taken.
2. Pasted 4,000 letters "a" with no breaks. The box accepted all 4,000.
3. Pressed "Add note". The screen said "Note added." and gave no warning about length. The note wrapped inside its column into many rows of "aaaa…". At 375 the readings were `scrollWidth 365`, `clientWidth 365`, so **there was no sideways scroll**. Screenshot taken.
4. Changed the frame width to 320, which is not a persona act. The readings were `innerWidth 320`, `scrollWidth 310`, `clientWidth 310`, and the note was 278px wide, so **there was no sideways scroll at 320 either**. Screenshot taken.
5. Pressed "Remove" on the long note. At 320 that button sat about 4,100px down the page, which is roughly 6 screens of scrolling. The scroll was done by script and was not counted as acts.
6. Pressed "Remove note" in the same "Remove this note? / It cannot be brought back." dialog. The screen said "Note removed." and the long note was gone. The frame was set back to 375.

**Goal 7 result:** The empty note was refused in place, with a clear message. The 4,000-letter note was accepted and wrapped, with no sideways scroll at 375 or at 320. Removing it meant a very long scroll past it to reach its Remove button.

## What she reached for and did not find

- A link from Overview to Millie's own page. "Clients waiting on a reply → Millie Boyd" goes to the care record instead.
- The menu closing after she picked "Clients". It stayed open over the list and needed a separate press of X.
- Her own Clients when she searched by name. The list always comes back with "Mine" on (`?mine=true`). Joanna, whose record she created and who has two requests of hers waiting, and Lucia and Alma, all needed an extra "Search every Client for …" press. Getting to any of them cost 5 acts every time.
- Birth setting, care provider and partner under "Details". They live under "Practice questions" instead.
- On the care record, a link back to the person from her name. "Millie Boyd" there is plain text, and "View Client" is further down.
- On a waiting request, the due date she entered and the Doula she chose. Neither shows.
- After withdrawing a request, any trace of it on Care beyond the passing "Postpartum request withdrawn." banner. She did not check Activity.
- In the remove dialog, which note is being removed. It does not quote or name the note.
- A Remove control near the top of a long note. It sits under the whole text.

## Read wrong, cut off, overlapping, or in words she wouldn't use

- The menu panel stayed open over the Clients list after she chose a page from it.
- On Lucia's page, "Postpartum care under way since Nov 30, 2026." sits beside the "Intake since Nov 30, 2026" card and "Care: Postpartum, Intake". "Under way" reads wrong for care that is still at intake.
- On Priscilla's page after sending, the "Your request to start birth work is waiting for approval." banner was partly scrolled off the top, because the page jumped to `#care`.
- On the Clients list, the "Due and order" toggle became "More filters and order" after widening the search, with nothing else changing.
- On the empty-result list, the page text holds "None of your Clients is named "…". Clear the filters to widen the list." twice. On screen it showed once.
- On Alma's page, "339 days overdue" sits on her summary. That is a lot of alarm for a doula at the door.
- "Owes" on the care cards and "Owed" in the page summary are two forms of one idea.
- Words she would not use: "Intake" for a phase, and "Mark care complete". These were not cut off.
- Nothing ran off the side, at 375 or at 320, even with the 4,000-letter note.

## Money shown

- Clients list: Millie "$750.00 owed 1 Invoice". Tessa Moreau "$1,500.00 paid". Imani Brooks "$950.00, 12 days overdue, 1 Invoice".
- Millie's page summary: "Owed $750.00". Millie's Care card: "Owes $750.00, due Dec 25". Millie's care record lists an "Invoices" section, which she did not open.
- Lucia's summary: "Owed Nothing owed". Lucia's Postpartum card: "Owes Nothing owed".
- Alma's summary: "Owed $250.00", with a red "339 days overdue" badge, and a red warning icon beside her "Care" link.

## Harness readings

- Millie's page in the 375 frame: `innerWidth 375`, `scrollWidth 365`, `clientWidth 375`, so there is no sideways scroll. An earlier reading in the same session gave 365 against 375 too.
- The first screen's full visible text on Millie's page: "Skip to main content | Menu | Rooted Birth Collective | PR | Your account, Priya Raman | Clients | Millie Boyd | (585) 555-0142 | Start new work | Care | Birth, Active | Doula | Bethany Kroll and Priya Raman | Owed | $750.00 | Client since | Oct 2026 | Care | Details | Practice questions | Notes | Activity".
- Console errors: none. This was read with `read_console_messages` (pattern `.`, onlyErrors true) after reloading the tab at Millie's page.
- Width checks on Alma's Notes with the 4,000-letter note: at 375, `scrollWidth 365` and `clientWidth 365`. At 320, `scrollWidth 310` and `clientWidth 310`.
- Data changed during the walk:
  - Priscilla now has a waiting birth request from Priya, due 2027-06-15, Doula Priya.
  - Joanna's postpartum request was withdrawn. Her birth request is still waiting.
  - Two notes were added to Alma and both were removed.
- My tab was closed at the end.
