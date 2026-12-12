# Persona walk: Dee Whitlock, round 1, desk

## Setup

- Origin `http://dee.localhost:5773`, my own tab only. Already signed in as Dee Whitlock (top right "DW", "Rooted Birth Collective"). No sign-in needed.
- `window.innerWidth` = 1920. Screenshots were taken at a 1568x772 frame and scaled down.
- Practice id shortened: `edb55dfa`. Dana Pruitt `ee5abb92`, Millie (Camille) Boyd `99c57d1f`, Nadine Pereira (older) `161707f4`, Nadine Pereira (current) `19fd99f2`.
- Harness note: the browser tool often refused the first call after a page change ("repeat the identical call") and accepted it on the retry. This cost me time but changed nothing in the app. Where a refused call was a click, it did not reach the page.

## Act log

### Goal 1: Dana's missing details

1. Opened `/` and it went to Overview, `/practices/edb55dfa`. "Who is free tonight". Screenshot taken.
2. Pressed **Clients** in the top nav and landed on `/practices/edb55dfa/clients`. "Showing the first 30 of 55 Clients, soonest due first, then most recently ended." Dana was not in the first 30. Screenshot taken.
3. Typed "Dana" in Name (1 typed field).
4. Pressed **Apply**. The page said: "No Client is named "Dana". Turn on "Also show anyone not yet in care" to look among them." It also showed a button, "Search every Client for "Dana"". Screenshot taken.
5. Pressed **Search every Client for "Dana"** and landed on `/clients?all=true`. "Showing 1 Client named "Dana", including anyone not yet in care…". Row: "Dana Pruitt · Not yet in care". Screenshot taken.
6. Opened **Dana Pruitt** at `/clients/ee5abb92`. The page opened on the Details section: "1 of 11 details given." and a button, "Add Dana's details". On file: Given name Dana, Family name Pruitt, Phone (585) 555-0163. Missing: "Add a preferred name", "Add a date of birth", "Add an email address", "Add an address". Portal invite: "Not invited. Add an email address first." Screenshot taken.
   - Getting to Dana took 6 acts from Overview.
7. Pressed **Add Dana's details**. That is the one link that walks through what is missing. Landed on `/clients/ee5abb92/details/date-of-birth`. "Step 1 of 5 · Date of birth". "What is Dana's date of birth? (optional)". "For example, 3 12 1988." Boxes: Month, Day, Year. Screenshot taken.
8. to 10. Typed 3, 9 and 1994 (3 typed fields; I moved between boxes with Tab).
11. Pressed **Continue** and landed on `/details/email`. "Step 2 of 5 · Email address". "What is Dana's email address? (optional)". "We send the portal invite to this address." Focus was on BODY, not on the field or the heading. Screenshot taken.
12. Typed dana.pruitt@example.test.
13. Pressed **Continue** and landed on `/details/address`. "Step 3 of 5 · Address". "What is Dana's address? (optional)". "Where a Practice sends anything on paper, and where a Doula drives to." Boxes: Address line 1, Address line 2, City, State, ZIP code. Screenshot taken.
14. to 17. Typed 27 Alder Lane, Rochester, NY and 14610 (4 typed fields; Address line 2 left blank).
18. Pressed **Continue** and landed on `/details/sections/0`. "Step 4 of 5 · Birth setting". "Birth setting (optional)". "These are the questions your Practice asks. Every one of them can be left for later." Questions: Planned birth setting ("Not answered yet", Hospital, Birth center, Home, Not sure yet), Care provider, and "Who will be at the birth" (Partner, Mother, Sister, Friend). Screenshot taken.
19. Pressed **Continue** without answering anything, which is how you pass over a question. Landed on `/details/sections/1`. "Step 5 of 5 · Good to know". "Good to know (optional)". Questions: Partner's name, Allergies, Pets at home, "How you found us". Screenshot taken.
20. Pressed **Continue** without answering and landed on `/details/check`. "5 of 5 steps completed". "Check Dana's details before saving". Rows: "Date of birth Mar 9, 1994 Change", "Email address dana.pruitt@example.test Change", "Address 27 Alder Lane, Rochester, NY 14610 Change", then **Save**. Screenshot taken.
21. Pressed **Save** and landed on `/clients/ee5abb92#details`. The message said: "Date of birth, email address and address saved." Focus moved to that message, a `P`, but the page had already scrolled down to the Details heading, so the message was out of view above. The rows now read: "Date of birth Mar 9, 1994", "Email address dana.pruitt@example.test" with "Write an email", and "Address 27 Alder Lane, Rochester, NY 14610" with "Open in Google Maps (opens in new tab)". Portal invite now read: "Not invited. An invite is sent once work starts." The count read "4 of 11 details given." Screenshot taken.

- The questions came in this order: date of birth, email, address, Birth setting (section), Good to know (section). None of them asked for something already on file. Name and phone were not asked.
- Preferred name was missing but was never asked.
- There was one check page showing what would be saved, and one Save press.

### Goal 2: Change Dana's phone

1. On Dana's page, pressed **Change** on the Phone number row and landed on `/details/phone?from=record`. "What is Dana's phone number? (optional)". "For a number outside the United States, include the country code." The box opened showing "(585) 555-0163". Focus was on BODY. Screenshot taken.
2. Triple-clicked the box to select the old number.
3. Typed (585) 555-0199.
4. Pressed **Save** and landed back on `/clients/ee5abb92#details`. The message said "Phone number saved." The Phone number row, "(585) 555-0199", was in view at the bottom of the window, and the header phone button also read "(585) 555-0199". `document.activeElement` was the P "Phone number saved.", sitting above the top of the window (top = -206 px), so focus was on something I could not see. Screenshot taken.

- 4 acts from Dana's page.

### Goal 3: Leave a question page without saving

1. Pressed **Change** on Email address and landed on `/details/email?from=record`. "What is Dana's email address? (optional)", prefilled "dana.pruitt@example.test". The only controls were "← Back" and **Save**; there was no Cancel. Screenshot taken.
2. Pressed **← Back** and landed on `/clients/ee5abb92#details`, scrolled to the Details section. Focus was on the "Change" link of the Email address row (inside the window, top = 753 px). In the zoomed screenshot I saw no visible focus ring on it. Screenshot taken.

### Goal 4: Find before adding

1. Clients, then **Find or add a Client**, landed on `/clients/search`. "Find a Client". "Use whatever you have. One box is enough, and a name can be typed in any order." Boxes: Name, Date of birth (Month, Day, Year, with "For example, 3 12 1988."), Email address, Phone number, then **Search**. Screenshot taken. (2 acts from the Clients list.)
2. Searched "Camille Boyd" (type plus Enter, 2 acts): "1 match". "Millie Boyd" / "Matched the name Camille Boyd" / "Client since Oct 2026 · Birth under way with Bethany Kroll and Priya Raman". Then "Not the right Client?" and "Add a new Client". Focus moved to the "1 match" heading, which showed a visible box. Screenshot taken.
3. "boyd camille": 1 match. The lines were the same as above ("Matched the name Camille Boyd").
4. "Boyd, Camille": 1 match. The lines were the same.
5. "camille  boyd" (two spaces): 1 match. The lines were the same.
6. "Millie Boyd": 1 match. "Millie Boyd" / "Matched the name" / "Client since Oct 2026 · Birth under way with Bethany Kroll and Priya Raman". The second line stops at "Matched the name" with nothing after it. Screenshot taken.
7. Cleared Name, typed "585.555.0142" in Phone number, and pressed Enter: 1 match. "Millie Boyd" / "Matched the phone number" / "Client since Oct 2026 · Birth under way with Bethany Kroll and Priya Raman". It found Millie. Screenshot taken.

### Goal 5: Two Nadines

1. Typed "Nadine Pereira" and pressed Enter: "2 matches".
   - First: "Nadine Pereira" / "Matched the name" / "Client since May 2025 · 2 pieces of care, last: postpartum, ended Sep 2025"
   - Second: "Nadine Pereira" / "Matched the name" / "Client since Nov 2026 · Postpartum under way with Rowan Petrosyan"
   - Then "None of these is the right Client?" and "Add a new Client". Screenshot taken.
   - From the lines alone I can tell them apart: one is the older, ended record and the other is current. Only the current one names a Doula. The ended one does not say who her Doulas were.

### Goal 6: Coming back to results

1. Opened the first Nadine at `/clients/161707f4`. Back link: "← Find a Client". Header: "Care No care under way · Owed Nothing owed · Client since May 2025". Care: "Postpartum care ended Sep 27, 2025, following the birth care." Cards: "Ended Sep 27, 2025 Postpartum" and "Ended Aug 8, 2025 Birth". Both read "Born Jul 29, 2025 (71 weeks postpartum)". Doulas: Kimiko Nakashima and Delia Marchetti. Screenshot taken.
2. Pressed **← Find a Client** and landed on `/clients/search`. The Name box still held "Nadine Pereira", "2 matches" was still showing, and focus was on the H2 "2 matches". As I left it.
3. Opened the second Nadine at `/clients/19fd99f2`. "(585) 555-0158", "Care Postpartum, Intake · Doula Rowan Petrosyan · Owed Nothing owed · Client since Nov 2026". "Postpartum care under way since Nov 21, 2026." Card: "Intake since Nov 21, 2026". Screenshot taken.
4. Pressed the browser Back and landed on `/clients/search`. Name "Nadine Pereira", "2 matches", focus on H2 "2 matches". As I left it. Screenshot taken.
5. Reloaded `/clients/search`. Every box was empty and no results showed.

### Goal 7: No such person

1. Typed "Zelda Fairweather" and pressed Enter. "No Clients match." "Nothing at this Practice matches what was typed. Add a new Client instead." Link: "Add a new Client". Screenshot taken.
2. Pressed **Add a new Client** and landed on `/clients/new/name`. "What is the Client's name?" "Only the given name is needed to save the record. The rest can be added at any time." "You searched for "Zelda Fairweather". Type the name into the fields below." Given name, Family name (optional) and Preferred name (optional) were all empty. "What the Client is called day to day, if different". Button: **Save and continue**. What I typed did not come along into the fields; the page only quoted it back to me. Screenshot taken.
3. Pressed **← Back** and returned to `/clients/search`, with "Zelda Fairweather" still in Name and "No Clients match." still showing. Nothing was added.

### Goal 8: Address bar

- After every search, `location.href` was `http://dee.localhost:5773/practices/edb55dfa_…/clients/search`. Nothing I typed (names, phone) appeared in it.
- The Clients list Name filter is different: after "Search every Client for "Dana"" the address was `/clients?all=true`, with no name in it.

### Goal 9: Camille (Millie) Boyd's page

1. Searched "Millie Boyd" and opened the result at `/clients/99c57d1f`. Screenshot taken. The first screen, top to bottom:
   - "← Find a Client"
   - "Millie Boyd", "(585) 555-0142" (a call link, "Call Millie Boyd, (585) 555-0142"), "+ Start new work"
   - "Care Birth, Active", "Doula Bethany Kroll and Priya Raman", "Owed $750.00", "Client since Oct 2026"
   - Side list: Care, Details, Practice questions, Notes, Activity
   - "Care". "Birth care under way since Oct 2, 2026."
   - Card "Active since Oct 2, 2026", "Birth", "Due Dec 31, 2026 (37 weeks)", "Doula Bethany Kroll and Priya Raman", "Contract Signed Oct 16, 2026", "Owes $750.00, due Dec 25"
   - The name "Camille" appears nowhere on this screen.
2. Money owed: "Owed $750.00" in the header, and on the card "Owes $750.00, due Dec 25". Neither says whether it is overdue, or links to the invoice.
3. Pressed **Activity** in the side list and landed on `#activity`. Screenshot taken. The list (newest first):
   - "Yesterday": "Phone number changed", Dee Whitlock, 5:20pm
   - "Dec 2": "Address changed. Answers changed: Birth setting, Good to know", Renata Alvarez, 1:05pm
   - "Nov 11": "Answers changed: Allergies, Birth setting, Care provider and 7 more", Priya Raman, 4:40pm; "Note added", Priya Raman, 10:30am
   - "Oct 31": "Preferred name changed", Priya Raman, 10:15am
   - "Oct 9": "Date of birth, phone number and address changed. Answers changed: …and 7 more", Renata Alvarez, 2:20pm
   - "Oct 2": "Birth work approved", "Birth work asked for", Renata Alvarez, 11:05am; "Record added", Renata Alvarez, 11:04am
   - The last phone change was by Dee Whitlock, "Yesterday" (Dec 10), at 5:20pm. It took 1 act from her page. The row does not say what the number was before or after.

### Goal 10: Keyboard only on Camille's page, after a reload

I pressed Tab 25 times. 24 focus stops were recorded on the page; one press went outside the page, between the last page stop and the wrap-around. Screenshots were taken after stops 1, 5, 10, 15, 20 and 24.

1. "Skip to main content": focus ring visible (screenshot).
2. "DW Your account, Dee Whitlock" (button, top right): comes before the nav even though it sits on the far right.
3. "Overview"
4. "Clients"
5. "Schedule": focus ring visible (screenshot).
6. "On call"
7. "Invoices"
8. "Contracts"
9. "Credits"
10. "Staff": focus ring visible (screenshot).
11. "Offers"
12. "Settings"
13. "Find a Client" (back link)
14. "Call Millie Boyd, (585) 555-0142"
15. "Start new work": focus ring visible (screenshot).
16. "Care"
17. "Details"
18. "Practice questions"
19. "Notes"
20. "Activity": focus ring visible (screenshot).
21. "Birth" (card link)
22. An unnamed DIV with no text. I did not see what it was.
23. "Skip to main content" (wrapped around)
24. "DW Your account, Dee Whitlock": focus ring visible (screenshot).

- Every stop I screenshotted had a visible ring. The unnamed DIV at stop 22 has nothing to read.

### Goal 11: Console

- Camille's page after a reload, errors only: "No console errors or exceptions found".
- Dana's page after a reload, errors only: "No console errors or exceptions found".

## Per goal

| Goal | Result | Acts |
|---|---|---|
| 1. Fill in Dana's missing details | Done | 6 to reach Dana from Overview; 15 from Dana's page through Save (1 link, 8 typed fields, 5 Continue, 1 Save). One check page, one Save. |
| 2. Change only the phone | Done | 4 from Dana's page (Change, select, type, Save). Opened prefilled. Row in view after save; focus on the off-screen "Phone number saved." |
| 3. Back without saving | Done | 2 (Change, Back). Landed on Dana's Details with focus on the email row's Change link. |
| 4. Name and phone searches | Done | 2 to reach Find a Client from the Clients list, then 2 per search (type, Enter). All 5 name forms and the phone search found Millie. |
| 5. Two Nadines | Done | 2 |
| 6. Back from a result | Done | Page's back link: kept. Browser Back: kept. Reload: cleared. |
| 7. No such person | Partly | No match, and "Add a new Client" offered. The typed name did not come along into the fields; the page only quoted it. Left by Back; nothing added. |
| 8. Address bar | Done | No typed text in the URL. |
| 9. Camille's first screen and history | Done | Owed $750.00, due Dec 25. Last phone change: Dee Whitlock, Yesterday 5:20pm; 1 act (Activity). |
| 10. Tab order | Done | 25 presses, 24 stops listed. |
| 11. Problems and console | Done | No console errors on either page. |

## What Dee reached for and did not find

- **Finding Dana from the Clients list.** Typing "Dana" in Name and pressing Apply said there was no such Client, because she is "not yet in care". It took a second button to find her. The quick search box I would reach for first hides her.
- **Preferred name in "Add Dana's details".** It was missing on file but was never asked in the 5 steps.
- **A Cancel on the question pages.** There is only "← Back". It did not lose anything, but nothing on the page says leaving will not save.
- **The name carried into "Add a new Client".** After searching "Zelda Fairweather", the add page said "You searched for "Zelda Fairweather". Type the name into the fields below." I have to type it again.
- **"Camille" on Millie's page.** I searched Camille and the record only says Millie Boyd. Nothing on the first screen tells me her given name is Camille.
- **What the phone used to be.** The Activity row "Phone number changed" does not show the old or new number.
- **Who the Doulas were on the ended Nadine.** Her search line does not say.
- **Whether Millie's $750.00 is late, and which invoice it is.** The record does not say.

## Read wrong, cut off, overlapping, or in words Dee would not use

- "Matched the name" (searching "Millie Boyd") ends with nothing after it. The Camille searches read "Matched the name Camille Boyd".
- "1 of 11 details given." on Dana's page, while 3 details (given name, family name, phone) were showing. After saving 3 more it said "4 of 11", with 6 showing. The count does not match what I can see.
- "How you found us" is a question worded to the Client, but it is on a Staff screen I fill in.
- "Where a Practice sends anything on paper, and where a Doula drives to." reads oddly from inside my own Practice.
- "Born Jul 29, 2025 (71 weeks postpartum)" on an ended record, as if she is still being counted.
- "Due Dec 31, 2026 (37 weeks)": it is not clear whether 37 weeks is weeks pregnant or weeks until due.
- "Birth work approved" / "Birth work asked for" in Activity. "Work" is not a word I use for care.
- "2 pieces of care" in the search line: I would say "2 times in care" or name them.
- After Save (goals 1 and 2), the "saved" message was above the top of the window and focus sat on it, out of sight. The changed row was in view.
- After Back (goal 3), the focused "Change" link showed no ring in my screenshot.
- Tab stop 22 is an unnamed DIV with no text.
- On the Clients list the 30 visible rows ended with "Nadine Pereira Care ended" and "Load more"; Dana did not show up in this list until I asked to include people not in care.
- Nothing ran off the side or overlapped at 1920 wide.

## Harness readings

- `window.innerWidth`: 1920. `innerHeight`: 945.
- Address after the searches: `http://dee.localhost:5773/practices/edb55dfa_8b77_4acd_b682_e57c796c65f0/clients/search`, with nothing typed in it.
- Focus on arrival at each question page (date of birth was not checked): BODY.
- Focus after Save (goals 1 and 2): P "Date of birth, email address and address saved." and P "Phone number saved." (top -206 px, out of view).
- Focus after Back from email Change: A "Change" (email row), top 753 px.
- Focus after search: H2 "1 match" / "2 matches" / "No Clients match.", with a visible box.
- Console, errors only, after reload: none on Dana (`ee5abb92`), none on Millie (`99c57d1f`).
- The Clients list count went from 55 to 56 between my first and second visit, after I saved Dana's details.
- The browser tool repeatedly asked for calls to be sent again after page changes. No app action ran twice: each refused click did not reach the page.
