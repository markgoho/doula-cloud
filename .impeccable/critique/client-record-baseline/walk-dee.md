# Persona walk: Dee Whitlock (Admin), client record baseline

Walker: persona-walker (blind), Claude in Chrome, own tab only. Desk walk.
Window: `innerWidth` 1920, `innerHeight` 945 at sign-in (889 later in the walk: the browser's own chrome changed; the window was not resized).
Settle time = `performance.now()` from the press to the last DOM change with 400 ms quiet after it (the 400 ms is not included). The date rolled from Dec 10 to Dec 11, 2026 during the walk (the Clients list went from "62 days overdue" to "63 days overdue").
Counting: a "press" is a click, an Enter, or one typed field. Tab keys are listed but not counted. Scrolls are separate entries, not presses.

## Act log

### Sign in
1. Wanted: sign in. Typed email and password at `/login` ("Sign in", "For doulas, practice owners, and office staff."), pressed Enter. Landed on Overview: "Who is free tonight", "Needs cover: Millie Boyd", "Visits that need a new Doula". Path `/practices/15697fa8-…/`. Nothing typed in `location.href`. Settle not captured (single-page navigation; about 2 s by wall clock). Screenshot: Overview with top nav Overview, Clients, Schedule, On call, Invoices, Contracts, Credits, Staff, Offers, Settings.

### Goal 1: Dana Pruitt's details from the intake call
2. Wanted: find Dana. Pressed "Clients" in the nav. Screen: "Clients", buttons "Find or add a Client →" and "Download CSV", filters "Show only: Who owe money / Active, with no Contract / Also show anyone not yet in care", Name, Doula, Due, Order, "Apply", and the line "Showing the first 30 of 56 Clients, soonest due first, then most recently ended." Path `…/clients`. Settle 229 ms. Screenshot: Clients table, Casey Estrada first.
3. Typed "Dana" into the Name filter (press 2, 3: click and type). Pressed Enter (4). Screen: chip "× Name: Dana" and the line "No Client is named "Dana". Turn on "Also show anyone not yet in care" to look among them." with a button "Search every Client for "Dana"". Path `…/clients`, typed name NOT in `location.href`. Settle 52 ms. Screenshot: empty state under the filters.
4. Pressed "Search every Client for "Dana"" (5). Screen: checkbox "Also show anyone not yet in care" ticked, chips "× Including anyone not yet in care", "× Name: Dana", "Clear filters", line "Showing 1 Client named "Dana", including anyone not yet in care, soonest due first, then most recently ended.", one row "Dana Pruitt · Not yet in care". `location.href` = `…/clients?all=true` (the name is not in it). Settle 199 ms. Screenshot: one-row table.
5. Pressed "Dana Pruitt" (6). Screen: "← Clients", "Dana Pruitt", link "Start new work with Dana", sections "Who Dana is" (Given name Dana, Family name Pruitt, Preferred name —, Date of birth —), "How to reach Dana" (Email address —, Phone number (585) 555-0163, Portal invite Never invited), "Where Dana lives" (Address —), "What else Rooted Birth Collective asks" (Planned birth setting, Care provider, Who will be at the birth, Partner's name, Allergies, Pets at home, How you found us, all —), "Work: No work started yet.", History "2 hours ago · Record created · Renata Alvarez". Every row has its own "Change". No "edit all" or "add details" control. Path `…/clients/0f7a3011-…`. Settle 186 ms. Screenshot: top of Dana's page.
6. Pressed "Change" beside Date of birth (7). New page: "← Back", "What is Dana's date of birth? (optional)", "This is what separates two Clients with the same name, next year and the year after. For example, 3 12 1988.", Month / Day / Year boxes, "Save". Focus stayed on the page body, not on Month. Path `…/details/date-of-birth?from=record`. Settle 199 ms. Screenshot: three small boxes and Save.
7. Clicked Month, typed "3" (8), Tab, typed "9" (9), Tab, typed "1994" (10), pressed Enter (11). Back on Dana's page, scrolled to the top (scrollY 0), green banner "Dana's details saved." above the name; Date of birth reads "Mar 9, 1994". Focus moved to the banner. Path `…/clients/0f7a3011-…`. Settle 85 ms. Screenshot: banner and "Who Dana is".
8. Scroll: down 3 ticks to reach "How to reach Dana". (Not a press.)
9. Pressed "Change" beside Email address (12). Page "What is Dana's email address? (optional)", "An email address is what a Client uses to reach the portal. It can be added later.", one box, "Save". Focus on body. Path `…/details/email?from=record`. Settle 140 ms. Screenshot: one box.
10. Clicked the box and typed "dana.pruitt@example.test" (13), pressed Enter (14). Back on Dana's page at the top, "Dana's details saved." Path `…/clients/0f7a3011-…`, nothing typed in the URL. Settle 79 ms. Screenshot: banner again; the email row is below the fold.
11. Scroll: down 5 ticks to see "Where Dana lives". Email row now reads "dana.pruitt@example.test". (Not a press.)
12. Pressed "Change" beside Address (15). Page "What is Dana's address? (optional)", "Where a Practice sends anything on paper, and where a Doula drives to.", boxes Address line 1, Address line 2, City, State, ZIP code; Save below the fold at this window height. Path `…/details/address?from=record`. Settle 170 ms. Screenshot: five empty boxes.
13. Clicked Address line 1, typed "77 Harvard Street" (16), Tab Tab past line 2, typed "Rochester" (17), Tab, "NY" (18), Tab, "14607" (19). Screenshot: all filled, State a plain text box. Pressed Enter (20). Back on Dana's page at the top, "Dana's details saved." Address reads "77 Harvard Street, Rochester, NY 14607". History now: three rows "just now · Record updated · Dee Whitlock" above "2 hours ago · Record created · Renata Alvarez" (the rows do not say what was updated). Settle 99 ms.

Goal 1 tally: 6 presses to reach Dana's page from the Overview (the list's own name filter first said no one was named Dana), then 14 presses on her page (DOB 5, email 3, address 6), 2 scrolls, 2 Tab hops past Address line 2. Pages: 3 separate question pages, and 4 loads of Dana's page. Dee was not asked anything already answered, and did not have to skip the unanswered questions one at a time, because each field is its own page and Dee only opened the three needed. Each save said the same thing: "Dana's details saved." and put Dee at the top of the page, never at the row just changed.

### Goal 2: correct Dana's phone
14. Scroll: down 5 ticks to the phone row (not a press). Phone shows "(585) 555-0163".
15. Pressed "Change" beside Phone number (1). Page "What is Dana's phone number? (optional)", "For a number outside the United States, include the country code.", one box filled in with "5855550163" (bare digits, not the "(585) 555-0163" shown on the record). Focus on body. Path `…/details/phone?from=record`. Settle 150 ms. Screenshot: filled box.
16. Selected the box text and typed "(585) 555-0164" (2), pressed Enter (3). Back on Dana's page at the top (scrollY 0), banner "Dana's details saved."; Phone number row reads "(585) 555-0164", below the fold. Settle 75 ms.

Goal 2 tally: 3 presses plus 1 scroll from Dana's page and back. The number being changed was filled in, but as bare digits. Dee landed at the top of the page under the banner, not at the phone row.

### Goal 3: is Camille Boyd (Millie) on file?
17. Pressed "Clients" then "Find or add a Client →" (2 presses). Page "Find a Client": "Search for a Client already on file before adding a new one. Name, date of birth, email and phone all match — use whatever you have, one on its own is enough." Boxes Name, Date of birth (Month/Day/Year, "For example, 3 12 1988."), Email address, Phone number, button "Search". Focus on body. Path `…/clients/search`. Settle 444 ms. Screenshot: search form; Search button just below the fold.
18. Name "Camille Boyd", Enter. Result: "No matches. Nothing at this Practice matches what was typed. Add a new Client instead." and "Add a new Client". The page scrolled so the "No matches" heading (focused) sits at the bottom edge of the window; the rest is below the fold. URL unchanged, name not in it. Settle 23 ms.
19. Name "boyd camille", Enter. "No matches" (same text). Settle 17 ms.
20. Name "Boyd, Camille", Enter. "No matches". Settle 16 ms.
21. Name "camille  boyd" (two spaces), Enter. "No matches". Settle 22 ms.
22. Name "Millie Boyd", Enter. "No matches". Settle 18 ms. (Millie Boyd is on the Clients list and on the Overview as "Needs cover".)
23. Name "Camille", Enter. "1 match": "Millie Boyd", "Added Oct 1, 2026 · Birth · open now", "Not the right Client?", "Add a new Client". Settle 20 ms. Only the heading "1 match" was in view; the result itself was below the fold.

Goal 3 order of results: only the one-word search "Camille" found her (shown as "Millie Boyd"). Every two-word form, in any order, punctuation or spacing, and "Millie Boyd" itself, said "No matches" and offered "Add a new Client". Following the screen, Dee would have added a duplicate.

### Goal 4: phone-only search
24. Cleared Name, typed "585-555-0142" in Phone number, Enter. "No matches". Settle 22 ms.
   `read_network_requests` for this search: one request, `POST http://localhost:5773/api/practices/15697fa8-…/clients/search`, status 200. The address has no query string, so the typed number is not in it, and the page URL stays `…/clients/search`. The tool does not show request bodies, so the walker could not see the body itself. A POST with nothing in the address means the value went in the body.
25. "(585) 555-0163", Enter. "No matches" (this was Dana's old number, changed in goal 2). Settle 17 ms.
26. "5855550184", Enter. "No matches". Settle 17 ms.
27. "585.555.0191", Enter. "No matches". Settle 17 ms. (The harness redacted the field value when it was read back; the screenshot shows "585.555.019…" in the box.)
28. Check by Dee, who knows a number on file: "(585) 555-0164" (Dana's new number), Enter. "1 match: Dana Pruitt, Added Dec 10, 2026 · No work started yet". So phone search works and the box keeps what was typed after each search; the four numbers in the brief are not on file in any format tried.

### Goal 5: Nadine Pereira, whose doula was Delia Marchetti
29. Name "Nadine Pereira", Enter. "No matches … Add a new Client instead." Settle 20 ms. Stuck on the full name, the same as goal 3.
30. Dee tried the family name alone: "Pereira", Enter. Settle 19 ms. "2 matches":
    - "Nadine Pereira" / "Added May 19, 2025 · Birth, Postpartum · most recent ended Sep 26, 2025"
    - "Nadine Pereira" / "Added Nov 19, 2026 · Postpartum · open now"
    - "None of these is the right Client?" / "Add a new Client"
   Scroll: down 5 ticks to see both. From the results alone Dee could NOT tell which one Delia Marchetti worked with: no Doula name, no date of birth, no phone or email on either line. Dee guessed the first one (past birth work).
31. Pressed the first "Nadine Pereira". Record: DOB "Mar 14, 1989", email "nadine.pereira@sim.doula.cloud", phone —, Work "Birth · Completed May 29, 2025", "Postpartum · Completed Aug 12, 2025" (the column header reads "Kind Status Started"), History: work requested by Priya Raman, approved by Renata Alvarez. Delia Marchetti appears nowhere on the page, so Dee still could not confirm. (The search line said "most recent ended Sep 26, 2025", and this page shows no Sep 26 date.) Path `…/clients/48400035-…`. Settle 576 ms.
32. Pressed the page's own back link "← Clients". It went to the Clients LIST (`…/clients`, heading "Clients", full table "Showing the first 30 of 56 Clients…"), not back to Find a Client. The search, its boxes and results were gone; scrollY 0. Settle 703 ms. Screenshot: Clients table.
33. Got back to the search: "Find or add a Client →", typed "Pereira", Enter (3 presses), scroll. Same 2 matches. Opened the first again.
34. Pressed the browser's Back. Landed on `…/clients/search` ("Find a Client"), with every box EMPTY (Name, DOB, email, phone all "") and NO results on the page; scrollY 114. 511 ms from the Back press to the read.
35. Re-typed "Pereira", Enter, opened the second "Nadine Pereira": DOB "Aug 2, 1994", phone "(585) 555-0158", Work "Postpartum · Intake Nov 20, 2026", History: record created by Priya Raman Nov 19, 2026; postpartum work requested by Priya Raman, approved by Dee Whitlock. No Doula named here either. Delia Marchetti appears on neither record.

Goal 5: Dee could not tell the two apart from the search results, and could not confirm from either record which one was Delia's Client. Both ways back (the page's link and the browser's Back) lost the search.

### Goal 6: someone not on file
36. "Clients", "Find or add a Client →", Name "Odalys Finch", Phone "585-555-0177", Enter (5 presses). "No matches … Add a new Client instead." Settle 24 ms.
37. Pressed "Add a new Client" (6). New page "What is the Client's name?", "Only the given name is needed to save the record. The rest can be added at any time.", then "You searched for "Odalys Finch". Type the name into the fields below." Given name, Family name (optional), Preferred name (optional, "What the Client is called day to day, if different") all EMPTY. Below: "From your search, also saved with the name: Phone number (585) 555-0177". Button "Save and continue". Path `…/clients/new/name`, nothing typed in the URL. Settle 444 ms. Stopped here; nothing saved.
   So the phone was carried over and reformatted; the name was not, and the screen tells Dee to type it again.

### End
38. Pressed "DW" (account menu): "Dee Whitlock", "dee.whitlock@sim.doula.cloud", "Account", "Tell us what you think", "Sign out". Pressed "Sign out". Landed on `/login`. Closed the tab.

## Per goal

| Goal | Result | Presses |
|---|---|---|
| 1. DOB, email, address on Dana's page | Done | 6 to reach Dana from the Overview + 14 on her page (3 question pages, 4 loads of her page, 2 scrolls) |
| 2. Change phone | Done | 3 + 1 scroll; prefilled as bare digits "5855550163"; landed at the top under the banner, not at the phone row |
| 3. Camille Boyd / Millie | Partly: found only with "Camille" alone | 2 to reach + 2 per search; 5 of 6 searches said "No matches" and offered "Add a new Client" |
| 4. Phone-only searches | Done (searches ran); all 4 numbers "No matches"; POST with nothing in the address | 2 per search |
| 5. Nadine Pereira (Delia's Client) | Not: Dee could not tell which Nadine; the search was lost both ways back | about 16 |
| 6. Odalys Finch | Done up to the add form; phone carried over, name not | 6 |

## What Dee reached for and did not find
- One "Add details" or "Edit all" form for an intake call: three facts took three round trips, each through its own page.
- After a save, landing back at the row just changed. Every save went to the top of the page.
- A cursor already in the box on each question page (focus was on the page body each time, so Dee had to click into Month, the email box, and Address line 1).
- A full-name search ("Camille Boyd", "Nadine Pereira") that finds the person. The Find page says "Name … all match", but only a single word worked.
- A search that matches a preferred name ("Millie Boyd").
- On search results, a Doula, date of birth or phone to tell two people with the same name apart.
- On the Client record, any line saying who the Doula was or is.
- A way back to the search with the results still there: "← Clients" goes to the list, and the browser's Back empties the search.
- The name carried over from the search into the new-Client form (the phone was; the name was not).
- History rows that say what changed ("Record updated" × 3 with no detail).

## Read wrong, cut off, overlapping, or in words Dee would not use
- Clients list Name filter: "No Client is named "Dana"" when Dana is on file, just not yet in care.
- "No matches … Add a new Client instead." for a Client who is on file (Camille/Millie Boyd, Nadine Pereira). This invites a duplicate.
- After a search the page scrolls so only the result heading ("No matches", "1 match", "2 matches") sits at the bottom edge of the window; the results and "Add a new Client" are below the fold at 1920×889.
- The phone box prefill "5855550163" does not match the record's "(585) 555-0163".
- Nadine's search line "most recent ended Sep 26, 2025" does not match the record's "Completed Aug 12, 2025". The record's Work table header says "Started", but its cells say "Completed <date>".
- "You searched for "Odalys Finch". Type the name into the fields below." asks Dee to retype what was already typed.
- The date-of-birth help "This is what separates two Clients with the same name, next year and the year after." reads oddly.
- Address "State" is a free text box; Save on the address page is below the fold at this height.
- Nothing overlapped or was clipped at 1920 wide.
