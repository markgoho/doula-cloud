# Walk: Dee Whitlock (Admin, not Owner), client record round 5

## Setup

- Browser: Claude in Chrome, own new tab, origin `http://dee.localhost:5773` only. Tab's own width (1568 x 772 screenshot frame; CSS viewport about 1920 x 945). No resize.
- Signed in at `/login` by clicking each box and typing the email and the local demo password, then Enter. Landed on Overview.
- Walked blind: no repository files were read.
- Tooling notes. Keyboard runs used real Tab and Enter key presses. Focus position and ring were read from `document.activeElement` and computed `outline` plus `:focus-visible` after each press, and checked against zoomed screenshots. The first Tab run produced bad readings: the keys queued, and each style was read after focus had already moved on. It was rerun one key at a time. The browser tool's site check bounced many calls once. Each was repeated once, as the brief says.
- Time: about 30 minutes. All 10 goals reached.

## Act log

### Goal 1: keyboard only on Millie Boyd's record

Path: Clients, then the "Millie Boyd" row link (2 acts). The record opened at the Care section.

Focus was reset to the top of the document, then Tab was pressed one stop at a time:

| # | Stop | Ring visible? |
|---|---|---|
| 1 | "Skip to main content" (appears top-left on focus) | Yes, 2px solid outline (seen in zoom) |
| 2 | Account button "DW" (name: "Your account, Dee Whitlock") | Yes, 2px solid, `:focus-visible` |
| 3 | Overview | Yes |
| 4 | Clients (current) | Yes (seen in zoom: box around "Clients") |
| 5–12 | Schedule, On call, Invoices, Contracts, Credits, Staff, Offers, Settings | Yes, 2px solid on each |
| 13 | "← Clients" back link | Yes |
| 14 | **Phone link "(585) 555-0142"** (accessible name "Call Millie Boyd, (585) 555-0142", `tel:` link) | Yes (seen in zoom) |
| 15 | "+ Start new work" | Yes |
| 16 | Section list: Care | Yes |
| 17 | Details | Yes |
| 18 | Practice questions | Yes |
| 19 | Notes | Yes |
| 20 | Activity | Yes |
| 21 | "Birth" (card title link in Care) | Yes |
| 22 | Leaves the page (to the browser) | n/a |

- The phone/call link is **stop 14**, the first stop after the back link.
- Header and section list: 21 stops before focus leaves the page. 11 of them are the app header (skip link, account, 10 nav links).
- From the top, 17 Tabs reached Details. Enter opened the Details section. URL became `#details`. **Focus landed on the "Details" H2**, with a visible ring around the heading (`:focus-visible`, outline auto). 1 act.
- Tab: the first stop is "Change" (name "Change given name"). 6 more Tabs reach "Change" with name "Change phone number". 7 Tabs in total, past family name, preferred name, date of birth, email "Change" and "Write an email".
- Enter on "Change phone number" opened a page titled "What is Millie's phone number? (optional)" with the box prefilled "(585) 555-0142". Focus landed on that H1, ring visible. The ring box ends tight against the closing ")" of the heading.
- Shift+Tab reached "← Back". Enter: back on Millie's record at `#details`. **Focus landed on "Change phone number"** with a visible 2px ring. The page was scrolled so the Phone number row is on screen. 2 acts.

Acts for goal 1: 2 to open + 17 Tab + 1 Enter + 7 Tab + 1 Enter + 1 Shift+Tab + 1 Enter = 31 key/click acts.

### Goal 2: true duplicate, Odette Fairweather

1. Clients, then "Find or add a Client", then type "Odette Fairweather" in Name, then Enter (3 acts). Heading "2 matches", focused with a ring.
   - "Odette Fairweather / Matched the name Odette Fairweather / Client since Dec 2026 · No care yet"
   - "Odette Fairweather / Matched the name Odette Fairweather / Client since Jul 2026 · Birth care is active with Rowan Petrosyan"
2. Opened the Dec 2026 one (1 act). It opened on the Details section: "5 of 7 details given." with the button "Add Odette's details". At the bottom of Details sits a heading "Same person as another record?" with "If Odette is already in DoulaCloud under another record, the two can be joined into one. Joining cannot be undone." and the link "Find the other record". Dee had to scroll past all of Details to find it.
3. "Find the other record" (1 act) opened "Find or add a Client" with the line "Find the record that is the same person as Odette Fairweather." **Name was already filled in: "Odette Fairweather".**
4. Enter in Name (1 act) gave "1 match". The record being changed is left out. Result: "Client since Jul 2026 · Birth care is active with Rowan Petrosyan". Clicked it (1 act).
5. The join page, titled "Is this the same person as Odette Fairweather?". Above the title: "Odette Fairweather · Client since Dec 2026". Lead: "Nothing has been saved yet. Here is what joining the two records would do. This cannot be undone."
   - **"Record kept: Odette Fairweather, Client since Jul 2026, birth care with Rowan Petrosyan"**
   - **"Record closed: Odette Fairweather, Client since Dec 2026, no care yet"**
   - Could the two be told apart from those lines alone? Yes, by "Client since" month and by care. Both carry the same name.
   - "Odette Fairweather's details after the join", then "The kept record's details stay. The other record only fills in what the kept record leaves blank."
     - Given name "Stays Odette"
     - Family name "Stays Fairweather"
     - Date of birth "Stays Apr 9, 1991"
     - Email address "Not set → odette.fairweather@sim.doula.cloud"
     - Phone number "Stays (585) 555-0147. (585) 555-0188 on the other record is not kept."
     - Care provider "Stays Dr. Lena Oyelaran, Strong Midwives"
     - How you found us "Not set → A friend"
   - "Added from the other record: None"
   - Info box: "Each Activity entry stays labeled with the record it was written on. Any Credits already spent stay spent."
   - **Cannot be undone**: in the lead line under the title ("This cannot be undone."). The record page also says "Joining cannot be undone." No other warning sits near the button.
   - Radios: "Yes, join the two records into one" / "No, these are different people" ("Keeps both records as they are."). Under them: "To keep a value that is not kept, change that detail on the kept record first, then join the two records."
   - **Button before a choice: "Continue". After choosing Yes: "Join the two records".**
6. Chose Yes, then "Join the two records" (2 acts). There was no second confirm.
7. Afterward: on the **kept record** (Client since Jul 2026, phone (585) 555-0147, Birth, Active, Rowan Petrosyan, "Nothing owed"), at `#details`. A green banner at the top says **"The two records are joined."** Focus is on the banner paragraph (no ring). The Care item in the section list shows a yellow warning triangle. Details still says "5 of 7 details given." and offers "Add Odette's details".
8. Activity (1 act). The lead says: "Odette's record was joined with another record, most recently on Dec 11, 2026 by Dee Whitlock. Entries from the other record say so." Entries:
   - Today: "Joined with another record", Dee Whitlock, 11:32pm
   - "Details changed (on the record that was closed)", Dee Whitlock, 11:32pm
   - Monday: "Record added (on the record that was closed)", Priya Raman, 2:20pm
   - Jul 24: "Birth work approved", Renata Alvarez, 10:00am / "Birth work asked for", Priya Raman, 7:00am
   - Jul 14: "Record added", Renata Alvarez, 9:30am

Acts for goal 2: about 11.

### Goal 3: the stop page, Dana Pruitt

1. Find or add a Client, then "Dana Pruitt", then the result (3 acts). Original phone **(585) 555-0163**. "3 of 7 details given."
2. Details, then "Change phone number", then typed (585) 555-0109, then Save (3 acts). **No warning.** "Phone number saved." The banner sits inside "How to reach Dana", and the row shows (585) 555-0109.
3. Read Alma's phone from her record: **(585) 555-0176** (3 acts).
4. Dana's phone page again, typed (585) 555-0176, then Save (3 acts). **The stop page came up**, titled "Is this the same person?":
   - "Nothing has been saved yet. What was typed matches a Client this Practice already has."
   - Radio "Alma Sutherland", with "Added Oct 12, 2025 · Birth, Postpartum · 1 open now · Doulas: Charlene Boateng, Aditi Sundaram", then "The phone number you typed, (585) 555-0176, is already on this record.", then "Keeps this record. The record you are changing is closed as a duplicate."
   - Radio "No, a different person", with "Saves what you typed on this record, as its own record. Nothing is joined."
   - **Before any choice, it shows what joining would do**:
     - "Record kept: Alma Sutherland, Client since Oct 2025, birth and postpartum care with Charlene Boateng and Aditi Sundaram"
     - "Record closed: Dana Pruitt, Client since Dec 2026, no care yet"
     - "Alma Sutherland's details after the join":
       - Given name "Stays Alma. You typed Dana. It is not kept."
       - Family name "Stays Sutherland. You typed Pruitt. It is not kept."
       - Email "Stays alma.sutherland@sim.doula.cloud"
       - Phone "Stays (585) 555-0176"
     - "Choosing an existing Client joins the two records into one. Care, requests, notes and portal sign-in move to the kept record, and the other record stops appearing anywhere. …" and "Joining cannot be undone. Each Activity entry stays labeled …"
   - **Button before choosing: "Review the join".**
5. Chose "No, a different person" (1 act). The kept/closed preview went away. The paragraph "Choosing an existing Client joins the two records…" and "Joining cannot be undone." stayed on screen. **Button became "Save without joining".** Clicked it (1 act). There was no extra confirm.
6. Back on Dana's record with the banner **"Dana's details saved."** Header phone (585) 555-0176.
7. Changed it back to (585) 555-0163, then Save (3 acts). No stop page. "Phone number saved." Row reads (585) 555-0163.

Acts for goal 3: about 17.

### Goal 4: add missing details in one go (Zelda Hargrove)

1. From the "Hargrove" search (goal 6), opened **Zelda Hargrove**: "4 of 7 details given.", no preferred name, date of birth or address (1 act).
2. "Add Zelda's details" (1 act). It is **a 5-step flow, not one form**:
   - "Step 1 of 5 · Name", "What does Zelda like to be called? (optional)". Typed "Zel", then Continue.
   - "Step 2 of 5 · Date of birth", "What is Zelda's date of birth? (optional)". Typed 5 / 14 / 1994, then Continue. The ring box on the H1 clips the closing ")".
   - "Step 3 of 5 · Address", "What is Zelda's address? (optional)", "Where a Practice sends anything on paper, and where a Doula drives to." Filled line 1, line 2, city, state, ZIP, then Continue.
   - "Step 4 of 5 · Birth setting", "Birth setting (optional)", "These are the questions your Practice asks. Every one of them can be left for later." Planned birth setting (select) Hospital, Care provider, Who will be at the birth: Partner, then Continue.
   - "Step 5 of 5 · Good to know", "Good to know (optional)". Partner's name, Allergies (textarea), Pets at home (**a checkbox**, not a text box; Dee typed "One cat" into it and the space ticked it), How you found us: A friend, then Continue.
   - "5 of 5 steps completed", "Check Zelda's details before saving". A summary with a Change link per group, then **Save** (1 save).
   - About 25 acts across the five steps.
3. Saved line: **"Preferred name, date of birth, address and answers saved."** Focus was on that banner (no ring), scroll at the top.
4. The page title and record heading now read **"Zel Hargrove"** (preferred name), and the back link reads "Find or add a Client". The **"Add details" button is no longer offered.** The "x of 7 details given." line is also gone.
5. Activity entry: **"Preferred name, date of birth and address changed. Answers changed: Allergies, Care provider, How you found us and 4 more"**, Dee Whitlock, 11:35pm. Every one of these was empty before, but Activity calls them "changed", not added.

### Goal 5: change one phone alone (same Client)

- Details, then "Change phone number", then typed (585) 555-0299, then Enter (3 acts).
- Saved line: **"Phone number saved."**, inside the "How to reach Zel" group, above Email address.
- **Focus: on the "Phone number saved." banner, `:focus-visible` true, with a ring.** Banner top at 603px of a 945px viewport.
- **The changed Phone number row is on screen** (top 828px of 945px), reading (585) 555-0299.
- Restored to (585) 555-0224 at the end of the walk.

### Goal 6: find or add

- "Hargrove" in Name, then Enter (2 acts). Heading **"20 of 25 matches"**, focused with a ring. Each result: "<Name> Hargrove / Matched the name <Name> Hargrove / Client since Nov 2026 · No care yet" (or "Birth asked for, waiting for approval", "Birth care is in intake", "Postpartum care is in intake").
- How to see the rest: **"5 more Clients match. Add a date of birth or a phone number to narrow it."** and a **"Show more"** button.
- Pressed Show more (1 act). Heading became **"25 matches"**. **The earlier 20 stayed**, and Vesna, Winifred, Xiomara, Yara and Zelda were added below. Scroll stayed where it was. **Focus fell to the page body**, so no element was focused and there was no ring, because the button had gone.
- One word that matches nobody, "Quillsworth": **"No Clients match."** then "Nothing at this Practice matches what was typed. Add a new Client instead. **The name goes into Given name on the next page.**" Pressed "Add a new Client". Page "What is the Client's name?", "Only the given name is needed to save the record. The rest can be added at any time." **Given name = "Quillsworth", Family name empty, Preferred name empty.** Button "Save and continue". Not saved.
- Two words that match nobody, "Marisela Quillsworth": **"No Clients match."** then "Nothing at this Practice matches what was typed. Add a new Client instead. **You will type the name on the next page.**" Pressed "Add a new Client". The page now also says "You searched for 'Marisela Quillsworth'. Type the name into the fields below." **All three name boxes are empty.** Not saved.
- Month 13 / Day 32 / Year 1990, then Enter. Error summary **"There is a problem"** with a link **"Month must be between 1 and 12, and day between 1 and 31"**. The same message appears inline above Month/Day/Year, and Month and Day are outlined red. The page title is prefixed "Error:".

### Goal 7: erased Client

- Search "Erased": "2 matches", both named **"Erased Client"**, with "Erased Dec 11, 2026" and "Erased Dec 2, 2026". There is no "Client since" or care line.
- Opened the Dec 2 one. Header **"Erased Client"**. Facts: "Record: Erased Dec 2, 2026", "Client since: Nov 2026". There is no phone and no "Start new work". Care: "No care yet."
- Details: every value reads "Erased". Group headings read **"Who Erased Client is"**, **"How to reach Erased Client"**, **"Where Erased Client lives"**. Practice questions: every answer "Erased". Notes: "No notes." Activity: "Dec 2, Data erased on request, Renata Alvarez 11:15am" and "Nov 1, Record added, Renata Alvarez 10:00am".
- **Controls offered**: only "← Find or add a Client" and the section links (Care, Details, Practice questions, Notes, Activity). There are no Change, Add, join or call links.

### Goal 8: Alma Sutherland in a 1280 x 800 same-origin iframe

- **Both pieces of care are fully on the first screen, with no room to spare.** The Postpartum card runs from 515.8 to 764.6px. The Birth card runs from 515.8 to **799.8px**, so its bottom border sits 0.2px inside the 800px frame. Birth is taller because its Owed row carries a "339 days overdue" badge.
- Header Owed cell: "$250.00" then badge "339 days overdue", then the line "on the birth care that ended".
  - **Gap from owed figure to badge: 10.2px** (figure right edge 877.5, badge left 887.7).
  - **Gap from badge to the line under it: 0px.** The badge bottom is 349.9 and the line top is 349.9. The badge also starts 4.2px above its own line box (badge top 321.5, line top 325.7), so it rides higher than the "$250.00" beside it and touches the line below.
- Other first-screen content: "Postpartum care is in intake. The birth care before it ended 11 months earlier." and a red alert icon on the Care item in the section list.

### Goal 9: Erase on a live record

- Scanned every link and button on Millie Boyd's record, hidden sections included: **none mention erase.**
- Keyboard pass through the header, section list and the whole Details section: the account button, nav, back link, call link, "Start new work", the section links, Change links for each detail, "Write an email to Millie Boyd", "Open in Google Maps (opens in new tab)", "Change address", "Find the other record", then off the page. **No Erase stop.** The Care tab pass (goal 1) also had none.
- **Answer: Erase is not offered to Dee on a live record.**

### Goal 10: console

- The console was read once, after the last record load (Millie Boyd). Tracking starts when the tool is first called, so earlier pages are not covered.
- **0 errors. 1 warning, 1 distinct:** `[sveltekit] link_option_replaced`: `data-sveltekit-noscroll="true"` has been replaced with `data-sveltekit-reset="false"` (from `nav.svelte`). There were also 2 debug lines: "[vite] connecting…" and "connected."
- The final phone save on Zelda logged no errors or warnings.

## Per goal

| Goal | Result |
|---|---|
| 1 Keyboard on Millie's record | Done |
| 2 True duplicate join | Done |
| 3 Stop page (Dana / Alma) | Done (first number drew no warning; used Alma's real number) |
| 4 Add missing details | Done (but it is a 5-step flow, not one form) |
| 5 Change one phone alone | Done |
| 6 Find or add | Done |
| 7 Erased Client | Done |
| 8 Alma in 1280 x 800 iframe | Done |
| 9 Erase for an Admin | Done (not offered) |
| 10 Console | Partly (only the last pages are covered) |

## What Dee reached for and did not find

- The way to say "same person" is not near the top of the record. It sits at the very bottom of Details, under "Same person as another record?". She had to scroll past every detail to reach it.
- "Add <name>'s details" promised one go. It is five pages plus a check page. Dee types from a paper form and expected one screen with every box.
- After "Show more", focus did not move to the first new result. It dropped to the page body, so she has to find her place again.
- After the join, the screen names neither record. "The two records are joined." and the Activity entry "Joined with another record" do not say which record was closed (for example, its Client since date).
- Two-word no-match search: the name she already typed is not carried over. She has to retype it ("Type the name into the fields below.").
- "Pets at home" looked like a question to type into, but it is a yes/no checkbox.

## Read wrong / cut off / overlapping / words Dee would not use

- **Overlap:** on Alma's header, the "339 days overdue" badge touches the line "on the birth care that ended" (0px gap). It also sits 4px higher than the "$250.00" next to it.
- **Cut off / tight:** on the phone, date-of-birth and address question pages, the focus ring on the H1 ends right on, or clips, the closing ")" of "(optional)".
- **Tight fit:** in the 1280 x 800 frame, the Birth card's bottom border is 0.2px from the bottom edge.
- **Read wrong:** Activity after the join shows "Details changed (on the record that was closed)" by Dee at the moment of the join. Dee changed nothing on the closed record.
- **Read wrong:** Activity says "Preferred name, date of birth and address changed" for values that were blank before. To Dee they were added, not changed.
- **Read wrong:** after choosing "No, a different person" on the stop page, "Choosing an existing Client joins the two records into one…" and "Joining cannot be undone." stay on screen. That is the opposite of what she chose.
- **Read wrong:** the join lead "Odette's record was joined with another record, most recently on …" says "most recently". This was the only join she made.
- **Words:** "1 open now" on the stop page (open what?). "How you found us" and "Your care provider" are the Client's voice, shown to an office manager. "These are the questions your Practice asks" reads oddly to the person who runs the Practice. "Record closed" / "Record kept" are clear. "Review the join" as a button before a choice is unclear about what happens next. On the erased record, "Who Erased Client is" and "Where Erased Client lives" read as broken sentences.
- **Inconsistent:** the record heading switches to the preferred name ("Zel Hargrove") once one is added. Search and the earlier header said "Zelda Hargrove". Dee filed her as Zelda.
- **Screen-reader names:** "Change Birth setting" and "Change Planned birth setting" (capital B and P) next to "Change given name" (lowercase).
- **Time:** Activity times read 11:32pm and 11:35pm for acts done at the walk's real time. Whether that matches Dee's local clock was not checked.

## State changes left behind

- **Odette Fairweather:** the Dec 2026 record was joined into the Jul 2026 record (kept). The Dec 2026 record is closed. **Cannot be undone.**
- **Zelda Hargrove:** preferred name "Zel", date of birth May 14, 1994, address 42 Linden Street, Apt 3, Rochester, NY 14607, planned birth setting Hospital, care provider "Dr. Ames, Highland Hospital", who will be at the birth: Partner, partner's name Theo, allergies Penicillin, pets at home: yes, how you found us: A friend. Phone changed to (585) 555-0299 and then **restored to (585) 555-0224**. Activity holds those entries.
- **Dana Pruitt:** phone changed to (585) 555-0109, then (585) 555-0176 (saved without joining), then **restored to (585) 555-0163**. Activity holds those entries.
- No new Client was saved. No Erase was used. The tab was closed.
