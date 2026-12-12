# Walk: Dee Whitlock (Admin, not Owner), Client record round 4

## Setup

- Origin `http://dee.localhost:5773`, own tab. Signed in at `/login` as dee.whitlock@sim.doula.cloud by typing (email, password, Enter). Landed on Overview of Rooted Birth Collective.
- Viewport (tab's own width): 1920 x 1080 (`innerWidth`/`innerHeight`). Screenshots came back in a 1456 x 819 frame.
- Harness: about every second browser call was bounced once by the tool's site check and had to be repeated. That cost time. The walk stopped at the 30-minute mark, so goal 10 was not reached and goals 8 and 11 are partly done.

## Act log per goal

### Goal 1: add missing details in one go (Kaveri Hargrove)

1. Clients, then "Find or add a Client", then typed "Hargrove" in Name, then Enter. 20 matches (see goal 4).
2. Clicked "Kaveri Hargrove". Details said "2 of 7 details given." Link: "Add Kaveri's details".
3. Clicked "Add Kaveri's details". That opened 7 pages, one question per page, each with a "Back" link, a "Step N of 7 · …" line, "Kaveri Hargrove · Client since Nov 2026", and a "Continue" button:
   - Step 1 of 7 · Name: "What does Kaveri like to be called? (optional)". Typed "Kav". Focus on arrival was on the H1 (y354).
   - Step 2 of 7 · Date of birth: "What is Kaveri's date of birth? (optional)" "For example, 3 12 1988." with Month, Day and Year boxes. Typed 4 / 17 / 1991.
   - Step 3 of 7 · Email address: "What is Kaveri's email address? (optional)" "The portal invite and each Invoice are emailed to this address." Typed kaveri.hargrove.dw@example.com.
   - Step 4 of 7 · Phone number: "What is Kaveri's phone number? (optional)" "For a number outside the United States, include the country code." Typed 585-555-0177.
   - Step 5 of 7 · Address: "What is Kaveri's address? (optional)" "Where a Practice sends anything on paper, and where a Doula drives to." Boxes: Address line 1, Address line 2, City, State, ZIP code. Typed 12 Elm Street / Rochester / NY / 14620.
   - Step 6 of 7 · Birth setting: "Birth setting (optional)" "These are the questions your Practice asks. Every one of them can be left for later." Questions: Planned birth setting (Not answered yet / Hospital / Birth center / Home / Not sure yet), Care provider, Who will be at the birth (Partner / Mother / Sister / Friend). Left blank and clicked Continue.
   - Step 7 of 7 · Good to know: same line. Questions: Partner's name, Allergies, Pets at home, How you found us (Not answered yet / A friend / Your care provider / Online search / Social media). Left blank and clicked Continue.
4. Check page: "7 of 7 steps completed", heading "Check Kaveri's details before saving". Rows: Preferred name Kav, Date of birth Apr 17, 1991, Email address …, Phone number (585) 555-0177, Address 12 Elm Street, Rochester, NY 14620. Each row has a "Change" link, and there is one "Save" button.
5. Clicked "Save". The page landed on the record at `#details` with scrollY 0. The saved line read "Name, date of birth, email address, phone number and address saved." It sat at y229–296, focus was on it (P with role status), and it had a solid 2px outline. Viewport height 1080, so both the line and the Details section were on screen.
   - The header now reads "Kav Hargrove" with (585) 555-0177 under it, and the tab title is "Kav Hargrove — DoulaCloud".
   - Details still shows the button "Add Kav's details" with all 7 given, and the "N of 7 details given" line is gone.
   - Portal invite: "Not invited. An invite is sent once work starts."
   - Acts: 1 open + 7 pages (7 Continue/Enter) + 1 check + 1 Save. One check page and one Save, as hoped.

### Goal 2: change one phone number alone (Kav Hargrove, old value (585) 555-0177)

1. Clicked "Change phone number". The page "What is Kav's phone number? (optional)" had a "Save" button (not Continue). Selected the box, typed 585-555-0178, clicked "Save".
2. Landed on the record at `#details`, scrollY 358. Saved words: "Phone number saved." This line sits inside the "How to reach Kav" group, above Email address, at y682–749. Focus was on that line (P), with a solid 2px green outline (oklch(0.72 0.15 145)), which showed in the screenshot. The Phone number row was at y914–944 in a 1080 viewport, so both were on screen. Acts: 3.
3. Put it back to 585-555-0177 the same way (after goal 3). The record shows (585) 555-0177 again.

### Goal 3: leave a question without saving

- Opened "Change phone number" and clicked the page's "Back". Landed on the record at `#details`, scrollY 358, with focus on the "Change phone number" link (y816–860, solid outline). No saved line showed.
- Opened it again (Enter on the focused link), then used the browser's Back. Landed the same way: `#details`, scrollY 358, focus on "Change phone number" (y816–860).

### Goal 4: find or add

- "Hargrove": heading "20 matches". Each row reads "Matched the name … Hargrove" and "Client since Nov 2026 · No care yet" (or "Birth care is in intake" / "Postpartum care is in intake"). Under the list: "5 more Clients match. Add a date of birth or a phone number to narrow it." There is no link or page to see the other 5. Then "None of these is the right Client?" and "Add a new Client".
- One word, no match ("Zephyrine"): "No Clients match." "Nothing at this Practice matches what was typed. Add a new Client instead. The name goes into Given name on the next page." Clicking "Add a new Client" opened "What is the Client's name?" with Given name = "Zephyrine" filled in. Family name and Preferred name were empty.
- Two words, no match ("Zephyrine Quillfeather"): "No Clients match." "Nothing at this Practice matches what was typed. Add a new Client instead. You will type the name on the next page." The add page opened with all three name boxes empty, so what I typed was dropped, as the line said it would be.
- Add page words: "Only the given name is needed to save the record. The rest can be added at any time." / "What the Client is called day to day, if different". Button: "Save and continue".
- Date 13 / 32 / 1990: tab title became "Error: Find or add a Client — DoulaCloud". Summary box "There is a problem" with "Month must be between 1 and 12, and day between 1 and 31" (focus went to the summary). The same words show above the date boxes. Month and Day are marked aria-invalid=true, Year is not. The typed values stayed in the boxes.

### Goal 5: true duplicate (Odette Fairweather)

1. Searched "Odette Fairweather" and got "2 matches": "Client since Jul 2026 · Birth care is active with Rowan Petrosyan" and "Client since Dec 2026 · No care yet".
2. Opened the Dec 2026 one: (585) 555-0188, odette.fairweather@sim.doula.cloud, DOB Apr 9, 1991, "5 of 7 details given." At the bottom: "Same person as another record?" "If Odette is already in DoulaCloud under another record, the two can be joined into one. Joining cannot be undone." Link: "Find the other record".
3. "Find the other record" opened a page with heading "Find or add a Client", the line "Find the record that is the same person as Odette Fairweather.", and a "Back" link. The search boxes were empty, so I typed the name again and got "1 match" (the Jul 2026 one). Clicked it.
4. Page "Is this the same person as Odette Fairweather?" Header line: "Odette Fairweather · Client since Dec 2026".
   - "Nothing has been saved yet. Here is what joining the two records would do."
   - This record: "Odette Fairweather · Client since Dec 2026 · No care yet"
   - The other record: "Odette Fairweather · Client since Jul 2026 · 1 piece of care"
   - Record kept: "Odette Fairweather's record. The other is closed."
   - "Care, requests and notes that come across": "None"
   - "Odette Fairweather's details after the join". "The kept record's details stay. The other record only fills in what the kept record leaves blank."
   - Given name: Stays Odette. Family name: Stays Fairweather. Date of birth: Stays Apr 9, 1991.
   - Email address: "Not set → odette.fairweather@sim.doula.cloud"
   - Phone number: "Stays (585) 555-0147. (585) 555-0188 on the other record is not kept."
   - Care provider: "Stays Dr. Lena Oyelaran, Strong Midwives". How you found us: "Not set → A friend"
   - Notice: "Each Activity entry stays labeled with the record it was written on. Any Credits already spent stay spent."
   - Choices: "Yes, join the two records into one" / "No, these are different people" ("Keeps both records as they are.")
   - "To keep a value that is not kept, change that detail on the kept record first, then join the two records."
   - Button before choosing: "Continue". After choosing Yes: "This cannot be undone." appears and the button becomes "Join the two records".
5. What Dee could tell from the page alone:
   - Which record is kept: "Record kept: Odette Fairweather's record". Both records carry that name, so the row does not say which one. I could only work it out from the phone row ((585) 555-0147 is not on this record) and the email row ("Not set →", but this record has the email). Both point to the Jul 2026 record being kept. The page never says why that one is kept.
   - Afterward: phone (585) 555-0147, email odette.fairweather@…, answers Care provider (stays) and How you found us (A friend, filled in).
   - Not kept: phone (585) 555-0188.
   - What moves: "None".
   - Undo: "This cannot be undone." shows only after choosing Yes. The record page said so earlier.
6. Clicked "Join the two records". Landed on the Jul 2026 record at `#details` with "The two records are joined." Header: (585) 555-0147, Care "Birth, Active", Doula Rowan Petrosyan, Owed "Nothing owed", Client since Jul 2026. Details: email odette.fairweather@sim.doula.cloud, phone (585) 555-0147, Portal invite "Not invited Send an invite", "5 of 7 details given."
   - Care pane: "Active since Jul 24, 2026 · Birth · Doula Rowan Petrosyan · Contract Drafted, not sent · Needs sending · Owed Nothing owed".
   - Notes: none.
   - Activity: "Odette's record was joined with another record, most recently on Dec 11, 2026 by Dee Whitlock. Entries from the other record say so." Under Today: "Details changed (from the joined record) Dee Whitlock 10:31pm" and "Joined with another record Dee Whitlock 10:31pm". Then Monday: "Record added (from the joined record) Priya Raman 2:20pm", Jul 24: "Birth work approved Renata Alvarez", "Birth work asked for Priya Raman", Jul 14: "Record added Renata Alvarez".

### Goal 6: the stop page (Dana Pruitt, phone set to Alma's)

- Read Alma Sutherland's number first: (585) 555-0176. Dana's old phone: (585) 555-0163.
- On Dana, clicked "Change phone number", typed 585-555-0176, then "Save". Page "Is this the same person?":
  - "Nothing has been saved yet. What was typed matches a Client this Practice already has."
  - Choice "Alma Sutherland": "Added Oct 12, 2025 · Birth, Postpartum · 1 open now · Doulas: Charlene Boateng, Aditi Sundaram" / "The phone number you typed, (585) 555-0176, is already on this record." / "Keeps this record. The record you are changing is closed as a duplicate."
  - Choice "No, a different person": "Saves what you typed on this record, as its own record. Nothing is joined."
  - "Choosing an existing Client joins the two records into one. Care, requests, notes and portal sign-in move to the kept record, and the other record stops appearing anywhere. The kept record's details stay. The other record only fills in what the kept record leaves blank."
  - "Joining cannot be undone. Each Activity entry stays labeled with the record it was written on. Any Credits already spent stay spent."
  - Button before choosing: "Continue". After choosing "No, a different person": "Save without joining". The join notice stays on screen.
  - This page names the other record's Doulas. Unlike the goal 5 page, it does not show the details after the join.
- Clicked "Save without joining". Saved line: "Dana's details saved." Dana's phone now shows (585) 555-0176.
- Put it back to 585-555-0163 and got "Phone number saved." Activity shows "Phone number changed" twice, then "Record added Renata Alvarez".

### Goal 7: Activity after goals 1 and 2 (Kav Hargrove)

Exact entries, under Today:
- "Phone number changed · Dee Whitlock · 10:29pm" (x2: the change and the change back)
- "Preferred name, date of birth, email address, phone number and address changed · Dee Whitlock · 10:28pm"
- Nov 1: "Record added · Renata Alvarez · 10:00am"

The entries name only the fields that changed, but they give no old or new value. Fields that went from empty to filled are called "changed". The saved line after goal 1 said "Name, …" and the Activity entry says "Preferred name, …".

### Goal 8: erased Client (partly)

- Search "Erased" gave "2 matches": "Erased Client / Erased Dec 2, 2026" and "Erased Client / Erased Dec 11, 2026".
- Opened the Dec 2 one. Header: "Erased Client", "Record Erased Dec 2, 2026", "Client since Nov 2026". Section links: Care, Details, Practice questions, Notes, Activity.
  - Care: "No care yet."
  - Details: "Who Erased Client is", then Given name, Family name, Preferred name, Date of birth all "Erased". "How to reach Erased Client": Email address, Phone number, Portal invite all "Erased". "Where Erased Client lives": Address "Erased".
  - Practice questions: "The questions Rooted Birth Collective asks about every Client." Every answer under Birth setting and Good to know is "Erased".
  - Notes: "No notes."
  - Activity: "Dec 2 Data erased on request Renata Alvarez 11:15am", "Nov 1 Record added Renata Alvarez 10:00am".
  - Acts in main: only "Find or add a Client" and the five section links. One hidden "Erased Client" link and the hidden "Cancel" / "Remove note" buttons of the remove-note dialog. No Change links, no buttons, no boxes on screen.
- I did not do the searches for "a" and "Client" (out of time).

### Goal 9: Alma Sutherland in a 1280 x 800 iframe

- Iframe inner size 1280 x 800, document height 841.
- Care cards: first "Intake since Nov 29, 2026 · Postpartum …" from y516 to 765. Second "Ended Dec 6, 2025 · Birth · Born Nov 27, 2025 …" from y516 to 800, ending exactly at the 800px edge. The two cards sit side by side.
- Owed rows inside the cards: y710–743 (first card, "Nothing owed") and y743–778 (second card, "$250.00 339 days overdue").
- Header Owed row: y281–389. The figure "$250.00" runs x813–877 (y326–349). The badge "339 days overdue" box runs x888–1083 (y322–350), so the horizontal gap is 11px. The note "on the birth care that ended" box starts at y350, the same pixel where the badge box ends (0px vertical gap, touching).

### Goal 10: keyboard on Millie Boyd

Not reached.

### Goal 11: Erase for an Admin who is not an Owner (partly)

- The full text of the Kav Hargrove, Odette Fairweather and Dana Pruitt records (all sections) shows no "Erase" link, button or sentence anywhere. I did not tab every stop.

### Goal 12: console

- `[DEBUG] [vite] connecting...`, `[vite] connected.`
- `[WARNING] [sveltekit] link_option_replaced` "`data-sveltekit-noscroll="true"` has been replaced with `data-sveltekit-reset="false"`" (nav.svelte-q0b5g0)
- No errors.

## Per goal

| Goal | Result | Acts (approx.) |
|---|---|---|
| 1 Add missing details | done | 1 open + 7 pages + check + Save = 10 (plus typing) |
| 2 Change one phone | done, put back | 3 each way |
| 3 Leave without saving | done | 2 + 2 |
| 4 Find or add | done | ~12 |
| 5 True duplicate join | done | search 3, open 1, find other 3, pick 1, choose 1, join 1 = 10 |
| 6 Stop page | done, put back | 4 + 3 |
| 7 Activity | done | 1 |
| 8 Erased | partly ("a" / "Client" searches not done) | 4 |
| 9 Iframe measure | done (script) | 0 |
| 10 Keyboard Millie Boyd | not reached | 0 |
| 11 Erase offered? | partly (text read, no tab-through) | 0 |
| 12 Console | done | 0 |

## What Dee reached for and did not find

- A way to see the 5 Hargroves beyond the first 20. The page only says "Add a date of birth or a phone number to narrow it."
- On "Find the other record", the name she was joining for already typed in. The boxes were empty, so she had to retype "Odette Fairweather".
- On the join page, a plain statement of which of the two same-named records is kept (for example "the July 2026 record") and why.
- On the stop page (goal 6), the "after the join" table that the goal 5 page has. Here she can't see what Alma's record would end up with.
- In Activity, the old and new value of a change ("Phone number changed" twice in a row looks like the same entry repeated).

## Read wrong / cut off / overlapping / words Dee would not use

- "Record kept: Odette Fairweather's record. The other is closed." Both records are Odette Fairweather, so this does not say which one.
- "Care, requests and notes that come across: None", yet the page also says the record with care is the one kept. It is not clear whether "come across" means to this record or to the other.
- The join page header names "This record … Client since Dec 2026", but the record kept is "The other record". Dee started from the one that gets closed and had to work that out.
- "Details changed (from the joined record)" in Activity is by Dee, at the join, on the kept record. It reads as if the details changed on the other record.
- After the full save: "Name, date of birth, email address, phone number and address saved." She added a preferred name, not a name. Activity says "Preferred name, …".
- After a stop page "No, a different person" save: "Dana's details saved.". A plain phone change says "Phone number saved.", so the same change gets two different lines.
- After the "No, a different person" choice, the line "Joining cannot be undone…" stays on screen.
- "Add Kav's details" stays as a button when all 7 details are given.
- "Where a Practice sends anything on paper" ("a Practice", not this one). "How you found us" is the Client's wording, shown on a Staff screen.
- The record header shows the preferred name ("Kav Hargrove") in place of the given name, so the search list and the record title now differ for the same person.
- The goal 4 date error leaves Year unmarked (correct), but the one sentence covers both month and day.
- Erased record: "Who Erased Client is", "How to reach Erased Client", "Where Erased Client lives" read oddly.
- Alma at 1280 x 800: the second care card ends exactly at 800px. In the header, the overdue badge and the "on the birth care that ended" note touch (0px). The gap between the figure and the badge is 11px.

## Harness readings

- Viewport 1920 x 1080; iframe test 1280 x 800.
- Focus after the multi-detail save: the status P at y229–296, with a 2px solid outline.
- Focus after the single phone save: the status P at y682–749, with a 2px solid outline in oklch(0.72 0.15 145). The changed row was at y914–944.
- Focus after Back (page or browser): the "Change phone number" link at y816–860, scrollY 358.
- Search date error: focus on the error summary DIV, and the title gets the prefix "Error: ".
- About half of all browser calls were bounced once by the tool's site check and had to be repeated. This was not the app.

## State changes left behind

1. Kaveri Hargrove (b4070b87…): preferred name "Kav", DOB Apr 17, 1991, email kaveri.hargrove.dw@example.com, phone (585) 555-0177, address 12 Elm Street, Rochester, NY 14620 added (previously blank). Phone was changed to 0178 and put back to 0177. Activity has 3 new entries.
2. Odette Fairweather: the two records are joined. The Dec 2026 record (a9af0ee3…) is closed into the Jul 2026 record (43d598bc…). Not reversible.
3. Dana Pruitt: phone changed to (585) 555-0176, then back to (585) 555-0163. Activity has 2 "Phone number changed" entries.
4. Alma Sutherland: no change (an iframe was added to my own page and then removed).
5. No new Client was saved (both add pages were left unsubmitted).
