# Persona walk: Priya Raman (Doula only), Rooted Birth Collective, in a 375×740 phone frame

## Setup
- Opened my own tab at http://localhost:5773/login. It was already signed in as Renata Alvarez ("RA"), so I signed her out through the account menu (avatar, then "Sign out").
  - That session cookie is shared, so the other open tab (735197691, which I did not touch) is now signed out too.
- Signed in as priya.raman@sim.doula.cloud and landed on /practices/15697fa8-…/ (Overview).
- Added the iframe and cover; `iframe.contentWindow.innerWidth` = 375.
- How settle time was measured: from the pointerdown inside the frame until the frame's innerText had been stable for 500 ms. Where it says "no change" the text did not change; those were menu opens, scrolls and in-page reveals.
- Screenshots: the frame shows at about 305×605 in the screenshot coordinates, and every act has one. Frame address below is `/p/` = `/practices/15697fa8-b978-4538-bacc-2d41351cede2/`.

## Act log

**Goal 1: Millie, 3 a.m.**
1. **Find Millie.** The first screen of Overview showed "Offers awaiting your answer … You have no offers." and "Clients waiting on a reply" with a card "Millie Boyd / Last message 1 hour ago". She pressed "Millie Boyd".
   - Result: a page headed "Millie Boyd" with "Message the Client", a "(585) 555-0142" button, "Care phase Active · Mark care complete", "Pregnancy 37 weeks, Due Dec 31 Change", "Doulas Priya Raman, Bethany Kroll", then rows On call ⚠, Birth Plan, Visits, Messages ⚠, Care Plan, Contract, Invoices, Birth outcome, Activity, Details.
   - Frame: `/p/engagements/2f4ad053-…` (this is the care, not Millie's own page). Settle: 366 ms.
   - Screenshot: the care page's first screen.
2. **Scroll** the care page. The rest of the rows showed; nothing else. No change.
3. **Look for Millie's own page.** She pressed the ☰ Menu (top left).
   - The menu lists Overview, Clients, Schedule, On call, **Invoices**, **Contracts**, Offers, Settings, then "Practice: Rooted Birth Collective". Opened instantly (no text change).
4. **Pressed "Clients".**
   - Result: "Clients / Find or add a Client →". "Show only" has checkboxes "Who owe money", "Active, with no Contract" and "Mine" (ticked). Then a Name box, "Due and order", "Apply", and the line "Showing 5 of your Clients, soonest due first, then most recently ended."
   - First card: "Millie Boyd — Birth Active · Contract signed — **$750.00 owed 1 Invoice** — Due Dec 31, 2026 — You, Bethany Kroll".
   - Other cards: Tessa Moreau "$1,500.00 paid"; Imani Brooks "$950.00 12 days overdue 1 Invoice".
   - Frame: `/p/clients`. Settle: 164 ms.
5. **Pressed "Millie Boyd".** This counts as arriving on Millie's own page.
   - Result: "← Clients", "Millie Boyd", a link "Start new work with Millie", then "Who Millie is": Given name Camille / Change, Family name Boyd / Change, Preferred name Millie / Change.
   - Frame: `/p/clients/05feb379-…`. Settle: 96 ms.
   - **First screen:** no call control, no care, no doula. The page is 5047 px tall, about 7 phone screens.
6. **Scroll ×1 (5 ticks).** Date of birth Jun 18, 1992. "How to reach Millie": email camille.boyd@sim.doula.cloud, Phone number (585) 555-0142.
   - The phone number is plain text, not a tel: link, so she can't press to call.
7. **Scroll ×2.** Portal invite Accepted. "Where Millie lives": 418 Meigs Street, Apt 2, Rochester, NY 14607. Then the heading "What else Rooted Birth Collective asks" and "Birth setting".
8. **Scroll ×3.** One screen shows all three facts:
   - "Planned birth setting: Hospital"
   - "Care provider: Dr. Joan Whitaker, Highland Midwives"
   - "Who will be at the birth: Partner, Sister"
   - "Good to know — Partner's name: Marcus"
   - Every value is written out in full; nothing is cut off. Each field has its own "Change" link.
9. **Scroll ×4.** Allergies "Penicillin. Latex gloves too.", Pets at home Yes, How you found us "A friend". Preferred pharmacy "Wegmans on Monroe Avenue" with a "No longer collected" chip and "Kept, not collected".
10. **Scroll ×5.** The note reads: "Your Practice stopped asking this question. Millie's answer is kept and can be read. It cannot be changed, and it is not asked of a new Client."
    - Then "Work", with a card "Birth / Status Active / Started Oct 1, 2026".
    - **No doula is named anywhere on Millie's page.** I checked the text: the only "Priya" on the page is the account menu.
11. **Scroll ×6.** "History": Yesterday 5:20pm Record updated (Dee Whitlock); Dec 1, 2026 1:05pm Record updated (Renata Alvarez); and earlier entries back to "Oct 1, 2026, 11:04am Record created, Renata Alvarez".
12. **Get to the care.** She scrolled back up and pressed "Birth" in the Work card.
    - Result: the care page from act 1. The "(585) 555-0142" button here is a tel: link, so this is where she can call.
    - Frame: `/p/engagements/2f4ad053-…`. Settle: 178 ms.

**Goal 1 result: partly done.**

| What she needed | From Millie's own page | Readable in full? |
|---|---|---|
| Planned birth setting | 0 presses, 3 scrolls | yes |
| Care provider | 0 presses, 3 scrolls | yes |
| Partner's name | 0 presses, 3 scrolls | yes |
| Who her doula is | not on her page; 1 press ("Birth") after 5 scrolls | n/a |
| The care itself | 1 press after 5 scrolls | n/a |
| Calling Millie | not possible on her page; press "Birth", then the phone button (2 presses) | n/a |

- Overall: 1 press from Overview reached the care page, which has call, care and doula on its first screen, but not the three facts. Reaching Millie's own page took Menu, then Clients, then Millie (3 presses).

**Goal 2: Priscilla Okoye**
13. **Menu, then "Clients", then "Find or add a Client".**
    - Result: "Find a Client — Search for a Client already on file before adding a new one. Name, date of birth, email and phone all match — use whatever you have, one on its own is enough." Fields: Name, Date of birth (Month/Day/Year), Email, Phone, and a Search button.
    - Frame: `/p/clients/search`. Settle: 57 ms.
14. **Typed "Priscilla Okoye" and pressed Enter.**
    - Result: "**No matches** — Nothing at this Practice matches what was typed. Add a new Client instead." with an "Add a new Client" link. Settle: 49 ms.
    - **The full name found nothing**, even though she is on file.
15. **Retyped "Priscilla" only and pressed Enter.**
    - Result: "1 match — Priscilla Okoye — Added Dec 10, 2026 · No work started yet — Not the right Client? Add a new Client". Settle: 46 ms.
16. **Scrolled and pressed "Priscilla Okoye".**
    - Result: "Priscilla Okoye / Start new work with Priscilla / Who Priscilla is …". Most fields are "—". Portal invite "Never invited". Work: "No work started yet." History: "1 hour ago Record created Renata Alvarez".
    - Frame: `/p/clients/fe220ca5-…`. Settle: 89 ms.
17. **Pressed "Start new work with Priscilla".**
    - Result: "Ask to start work with Priscilla Okoye".
      - Kind of work: Birth / Postpartum.
      - Due date: "Optional for postpartum work" (mm/dd/yyyy).
      - Who is the Doula?: "Priya Raman (you)" / "No Doula yet".
      - Note (optional): "An Owner or an Admin reads this with your request."
      - Buttons: "Ask to start work with Priscilla" and a link "Go to Priscilla's record without starting work".
    - Frame: `/p/clients/fe220ca5-…/engagement-requests/new`. Settle: 91 ms.
18. **Pressed "Birth".** It was chosen. Choosing it removed the "Optional for postpartum work" line, so everything below moved up.
19. **Pressed "Priya Raman (you)".** **Missed**: because of the shift in act 18, the press landed on empty space. She pressed again and it was chosen.
20. **Pressed "Ask to start work with Priscilla"** with the due date blank.
    - Result: an error box "There is a problem — Enter the due date" and a red "Enter the due date" above the field. Instant, no address change.
21. **Typed a due date of 06/15/2027.** The brief gives none, so I made one up as the date Priscilla told her.
22. **Pressed "Ask to start work with Priscilla" again.**
    - Result: green "Your request to start work with Priscilla is sent." Then "Priscilla Okoye", "Start new work with Priscilla", a blue box "Birth work requested by Priya Raman on Dec 10, 2026", and a "Withdraw Birth request" button.
    - Further down, Work still says "No work started yet." History: "just now — Birth work requested — Priya Raman".
    - Frame: `/p/clients/fe220ca5-…`. Settle: 91 ms.
23. **Where it stands, later.** Menu, then Clients (default "Mine" list). Priscilla is **not in the list.** Neither are Joanna or Lucia; the same 5 Clients show as before. Settle: 180 ms.

**Goal 2 result: done**, in about 9 presses plus 2 typed searches and 1 typed date. The miss in act 19 and the missing due date in act 20 each cost an extra press.
- Afterwards she can see that her request exists ("Birth work requested by Priya Raman on Dec 10, 2026"), but only on Priscilla's own page.
- Nothing says who decides, that it is waiting, or when to expect an answer, and it does not show in her "Mine" list.

**Goal 3: Joanna Ferreira**
24. **Typed "Joanna" in the list's Name box and pressed "Apply"** (with "Mine" still ticked).
    - Result: chips "× Mine", "× Name: Joanna", "Clear filters". Message: 'None of your Clients is named "Joanna". Clear the filters to widen the list.' with a button 'Search every Client for "Joanna"'.
    - On the page the "None of your Clients…" sentence appears twice. Settle: 51 ms.
25. **Pressed 'Search every Client for "Joanna"'.**
    - Result: "Mine" is now unticked; chips "× Including anyone not yet in care", "× Name: Joanna". Line: 'Showing 1 Client named "Joanna", including anyone not yet in care…'.
    - Card: "Joanna Ferreira" with a blue chip "Birth & Postpartum request pending". The chip wraps to two lines and is fully readable. Settle: 133 ms.
26. **Pressed "Joanna Ferreira".**
    - First screen: "Start new work with Joanna", then two boxes, each with its own button:
      - "Postpartum work requested by Priya Raman on Dec 10, 2026" with "Withdraw Postpartum request"
      - "Birth work requested by Priya Raman on Dec 8, 2026" with "Withdraw Birth request"
    - Frame: `/p/clients/f4630d34-…`. Settle: 91 ms.
    - History reads in an odd order: "1 hour ago Postpartum work requested", then "1 hour ago Record created (Priya Raman)", then "Tuesday, 9:40am Birth work requested". So the record is shown as created after the Birth request.
27. **Pressed "Withdraw Postpartum request".** There was **no confirm step.**
    - Result: "Birth work requested by Priya Raman on Dec 8, 2026" and "Withdraw Birth request", then a green "Postpartum work request withdrawn". Settle: 91 ms.
    - **The "Withdraw Birth request" button moved up to the exact spot she had just pressed.** A second tap would have withdrawn the request she wanted to keep.
    - Back on the list, Joanna's chip now reads "Birth request pending".

**Goal 3 result: done** in 4 presses from the Clients list (Apply, Search every Client, Joanna, Withdraw), plus typing the name.

**Goal 4: Lucia Montague**
28. **Pressed "← Clients".** The filters were kept. She replaced the name with "Lucia" and pressed Apply.
    - Card: "Lucia Montague — Postpartum Intake · No Contract yet — '—' (No due date) — No Doula yet". Settle: 91 ms.
29. **Pressed "Lucia Montague".**
    - The first screen says **nothing about her requests**: just name, "Start new work with Lucia", "Who Lucia is". Settle: 97 ms.
30. **Scrolled about 25 ticks (about 4 screens) to Work and History.**
    - Work: "Postpartum / Status Intake / Started Nov 29, 2026".
    - History, newest first:
      - Nov 29, 2026, 1:30pm: Postpartum work approved, Dee Whitlock
      - Nov 29, 10:30am: Postpartum work requested, Priya Raman
      - Nov 22, 4:45pm: Postpartum work request withdrawn, Priya Raman
      - Nov 22, 3:20pm: Postpartum work requested, Priya Raman
      - Nov 21, 9:15am: "Birth work refused: Her due date is past the four months we take bookings for. Ask again in the new year.", Renata Alvarez
      - Nov 20, 10:05am: Birth work requested, Priya Raman
      - Nov 20, 10:00am: Record created
    - The refusal reason wraps onto 3 lines and is fully readable.
31. **Pressed "Postpartum" under Work.**
    - Result: "Lucia Montague", "Message the Client", "(585) 555-0191", "Care phase Intake · Mark care as active", "Doula — **No Doula yet** — Put me on this work".
    - Rows: Visits, Care Plan, Messages, Invoices, **Birth outcome**, Contract, **Birth Plan**, On call, Activity, Details. That is Birth Plan and Birth outcome on postpartum care.
    - Frame: `/p/engagements/6396f1d6-…`. Settle: 131 ms.

**Goal 4 result: done** in 3 presses after typing the name (Apply, Lucia, Postpartum), plus about 4 screens of scrolling.
- The answer (birth refused with a reason, postpartum approved by Dee but with no doula on it) is only in History, and the "who is the doula" part only on the care page.
- Nothing she was told surfaced to her: no line on Overview, no badge.

32. **Signed out** through the account menu inside the frame (PR, then "Sign out"); the frame went to `/login`. Removed the frame and cover, and closed my tab.

## What she reached for and did not find
- A way to call from Millie's own page. The phone number is plain text there; the call button exists only on the care page.
- Millie's doula on Millie's own page. "Doulas" is only on the care page, and the Work card on her page doesn't name anyone.
- The three things she needed at 3 a.m. are on Millie's own page, while the page Overview opens is the care page. On that care page they sit behind "Details" or "Birth Plan", which she did not try. Neither page has both the call button and those three facts.
- Her pending, refused and approved requests anywhere in her own lists:
  - Priscilla, Joanna and Lucia are all missing from "Mine".
  - Overview shows nothing about the Lucia refusal or approval.
  - Nothing says who answers a request or when.
- A confirm step, or a way to undo, after "Withdraw … request".
- Finding Priscilla by her full name.

## Read wrong, cut off, overlapping, or in words she wouldn't use
- **Find a Client:** the full name "Priscilla Okoye" gives "No matches … Add a new Client instead" while the first name alone finds her. This pushes her toward making a duplicate.
- **Layout shift on the request form:** choosing "Birth" removes "Optional for postpartum work", so the Doula radio moved and her press missed.
- **Layout shift after withdrawing:** "Withdraw Birth request" moved up under her finger.
- **Joanna's History order:** "Record created" is listed after the Birth request.
- **Duplicated message:** 'None of your Clients is named "Joanna"…' appears twice in the page text. Likely one copy is for screen readers; only one is visible.
- **Words she wouldn't say:**
  - "Work" and "Start new work with Millie", where she says "my client" or "the March one".
  - "Care phase", "Intake", "Mark care as active".
  - "Who Millie is", and "What else Rooted Birth Collective asks", which wraps to 2 lines.
  - "Kept, not collected".
  - "Message the Client", where she'd say "message her".
  - "Care Plan" is the label, not "Renata's notes".
- **Birth Plan and Birth outcome rows** show on Lucia's postpartum-only care.
- **Nothing was cut off or overlapping at 375 px.**
- **Speed:** every screen settled between 46 and 366 ms.

## Money on Millie's page
- **Millie's own page (/clients/05feb379…): no money at all.** I searched the page text for $, owed, paid, Invoice, price, fee, overdue and Contract and found none.
- Money elsewhere on the way:
  - The Clients list card for Millie: "$750.00 owed 1 Invoice". The same list shows Tessa "$1,500.00 paid" and Imani "$950.00 12 days overdue 1 Invoice", and has a "Who owe money" filter.
  - Millie's care page has "Contract" and "Invoices" rows.
  - The main menu has "Invoices" and "Contracts".
  - Priya never deals with any of this.
