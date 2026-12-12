# Persona walk: Dee Whitlock, round 3, desk

## Setup

- Origin `http://dee.localhost:5773`. Signed in as `dee.whitlock@sim.doula.cloud` (real typing), landed on Overview of "Rooted Birth Collective".
- Tab viewport: `innerWidth`×`innerHeight` = **1920×1080** (the screenshot frame was 1456×819, so the window was zoomed; all px below are CSS px from the page).
- Console tracking started right after sign-in (`read_console_messages` cleared at 6:05 PM).
- Browser: Claude in Chrome only, one new tab, closed at the end. The tool's safety review bounced many calls, and I resent each one unchanged. Those resends are not counted as acts.
- Practice id `ca6a9820-…`. Dana Pruitt `e9c43bf2-…`, Alma Sutherland `ae83c0fd-…`, Millie Boyd `40513390-…`, Priscilla Okoye `4ea05d2c-…`.
- Acts: one act is one press, or one typed field (select-all plus typing counts as one). Scrolling is not counted. In a few places I reached a page by typing its URL to save time, and I say so where I did.

## Act log

### Goal 1: Dana Pruitt, after intake

Getting there (before the count): Clients → typed "Dana" in Name → Enter. The page said "No Client is named "Dana". Turn on "Also show anyone not yet in care" to look among them." with a button reading "Search every Client for "Dana"". I pressed it and got 1 row, "Dana Pruitt · Not yet in care". Path `/clients?all=true`. **The typed name was not in the URL.** Opened Dana. Path `/clients/e9c43bf2…`.

On her page:
- Details says **"3 of 7 details given."** Rows: Given name (Dana), Family name (Pruitt), Preferred name (Add a preferred name), Date of birth (Add a date of birth), Email address (Add an email address), Phone number ((585) 555-0163), Portal invite ("Not invited. Add an email address first."), Address (Add an address). That is 8 rows. Portal invite is not a detail, so 7 detail rows with 3 filled. **The count and the rows agree.**
- Practice questions says "The questions Rooted Birth Collective asks about every Client." and "0 of 7 questions answered.", then Birth setting (Planned birth setting / Care provider / Who will be at the birth) and Good to know (Partner's name / Allergies / Pets at home / How you found us), each "Add an answer".
- **There are two "Add Dana's details" buttons**, one under Details and one under Practice questions. Both go to the same href, `/clients/e9c4…/details`. So there is one run, offered twice in the same words.

Acts:
1. Pressed "Add Dana's details" (in Practice questions). Path `/details/name`. Step line "Step 1 of 6 · Name". The h1 reads **"What does Dana like to be called? (optional)"**. It does not ask for the given or family name, which are already on file. Focus about 1 s after arrival: **H1**.
2. Left it blank and pressed Continue. Path `/details/date-of-birth`. "Step 2 of 6 · Date of birth", h1 "What is Dana's date of birth? (optional)", hint "For example, 3 12 1988." Focus: **H1**.
3. to 5. Typed Month 6, Day 18, Year 1992 (3 fields).
6. Continue. Path `/details/email`. "Step 3 of 6 · Email address", h1 "What is Dana's email address? (optional)", caption "The portal invite and each Invoice are emailed to this address." Focus: **H1**.
7. Typed dana.pruitt@example.test.
8. Continue. Path `/details/address`. "Step 4 of 6 · Address", h1 "What is Dana's address? (optional)", caption **"Where a Practice sends anything on paper, and where a Doula drives to."** Fields: Address line 1, Address line 2, City, State (a text box), ZIP code. Focus: **H1**.
9. to 13. Typed 418 Meigs Street / Apt 2 / Rochester / NY / 14607 (5 fields). **Continue sat below the fold at 1080 px tall.**
14. Enter, which submitted (Continue). Path `/details/sections/0`. "Step 5 of 6 · Birth setting", h1 "Birth setting (optional)", caption "These are the questions your Practice asks. Every one of them can be left for later." Focus: **H1, with a visible ring** (it followed a keypress).
15. Continue, passing over it. Path `/details/sections/1`. "Step 6 of 6 · Good to know", h1 "Good to know (optional)". Focus: **H1** (no ring visible after a mouse press).
16. Continue, passing over it. Path `/details/check`. "6 of 6 steps completed". h1 "Check Dana's details before saving". Rows: Date of birth "Jun 18, 1992" Change · Email address "dana.pruitt@example.test" Change · Address "418 Meigs Street, Apt 2, Rochester, NY 14607" Change · **Save**. Focus: **BODY, not the heading** (unlike every question page before it).
17. Save. Path `/clients/e9c4…#details`. Green banner **"Date of birth, email address and address saved."** (role=status). It names the fields, not the values. Each value shows in its own row: Date of birth "Jun 18, 1992", Email "dana.pruitt@example.test" plus a new "Write an email" link, Address "418 Meigs Street, Apt 2, Rochester, NY 14607" plus "Open in Google Maps (opens in new tab)". Details now says **"6 of 7 details given."** Portal invite changed to "Not invited. An invite is sent once work starts." **Focus was on the saved line (P role=status), top 229 / bottom 296, scrollY 0. It was in view.**

**Goal 1 took 17 acts from Dana's page. It was one run, the summary page was one page, there was one Save, and the saved line was in view.** The run's 6 steps include the 2 Practice-question pages. They are passable, but Dee has to press through them.

### Goal 2: phone alone

1. Pressed Change on Phone number (link name "Change phone number"). Path `/details/phone?from=record`. h1 "What is Dana's phone number? (optional)". The box showed the current number, "(585) 555-0163". Caption (a separate `p`, outside the h1): "For a number outside the United States, include the country code." The h1's DOM is `<h1 tabindex="-1"><label for="intake-phone">What is Dana's phone number? (optional)</label></h1>`, so **the heading and the caption are separate.** Focus: H1.
2. Selected all and typed (585) 555-0199.
3. Save. Path `/clients/e9c4…#details`.

**3 acts.** After landing: scrollY 813, phone row top **500** / bottom **580** against innerHeight 1080, so **the row was in view** and showed "(585) 555-0199". **Focus was on the status line "Phone number saved." at top −584 / bottom −517, scrolled out of view.** The page scrolled to the row, and the confirmation that focus sat on was above the screen.

### Goal 3: leave a question without saving

1. Pressed Change on Email address. Path `/details/email?from=record`, focus H1.
2. Pressed the page's "← Back". Landed on `/clients/e9c4…#details`, scrollY 358. **Focus was on the "Change email address" link** (top 753 / bottom 797), `:focus-visible` true, outline solid 2px. **The ring was visible** in the screenshot.
3. Pressed Change on Email address again.
4. Pressed the browser's Back. Landed on the same URL, scrollY 358, **focus on "Change email address", ring visible** (`:focus-visible` true).

Both exits come back to the row that was left, with a visible ring.

### Goal 4: find before adding (`/clients/search`)

Heading **"Find a Client"**. The button that opened it on the Clients list read "Find or add a Client". Intro: "Use whatever you have. One box is enough, and a name can be typed in any order." Fields: Name, Date of birth (Month/Day/Year), Email address, Phone number. Search. Focus on arrival: BODY.

Each search below is 1 typed field plus Enter. After each one the page scrolled itself (scrollY 325) and focus moved to the results h2.

| Typed in Name | First result | "Matched…" line | h2 top / first result top–bottom (innerHeight 1080) |
|---|---|---|---|
| Camille Boyd | Millie Boyd | "Matched the name Camille Boyd" | 672 / 747–899 |
| boyd camille | Millie Boyd | "Matched the name Camille Boyd" | 672 / 747–899 |
| Boyd, Camille | Millie Boyd | "Matched the name Camille Boyd" | 672 / 747–899 |
| "camille  boyd" (two spaces, kept in the box) | Millie Boyd | "Matched the name Camille Boyd" | 672 / 747–899 |
| Millie Boyd | Millie Boyd | "Matched the name Millie Boyd" | 672 / 747–899 |
| Phone 585.555.0142 (Name cleared) | Millie Boyd | **"Matched the phone number"** | 672 / 747–899 |

- Every search returned "1 match", with Millie first and only. Her line: "Client since Oct 2026 · Birth under way with Bethany Kroll and Priya Raman". The footer reads "Not the right Client?" then "Add a new Client".
- **The result's name reads "Millie Boyd", not "Millie (Camille) Boyd".** The given name Camille appears only inside the "Matched the name Camille Boyd" line.
- Each time, the results heading and the first result were in view without scrolling.

### Goal 5: two Nadines

Search "Nadine Pereira" gave "2 matches" (h2 top 493, first result 568–749, scrollY 504):
1. "Nadine Pereira" / "Matched the name Nadine Pereira" / **"Client since May 2025 · 2 pieces of care, last: postpartum, ended Sep 2025 · Doulas: Kimiko Nakashima, Delia Marchetti"**
2. "Nadine Pereira" / "Matched the name Nadine Pereira" / **"Client since Nov 2026 · Postpartum under way with Rowan Petrosyan"**

Footer: "None of these is the right Client?" then "Add a new Client".

From the lines alone, the 2025 Nadine had Kimiko Nakashima and Delia Marchetti, and the current Nadine has Rowan Petrosyan. **The lines do not say which of the 2025 Nadine's two pieces of care each Doula worked.**

Search "Joanna Ferreira": "1 match", line **"Client since Dec 2026 · Postpartum asked for, waiting for approval"**.

### Goal 6: coming back

1. Opened Joanna Ferreira, path `/clients/35fcc865…`. The back link reads "← Find a Client".
2. Pressed "Find a Client". Back on `/clients/search`, Name still "Joanna Ferreira", the same "1 match" result, scrollY 325, focus on the h2 "1 match".
3. Opened Joanna again.
4. Browser Back. Same: Name box "Joanna Ferreira", result present, scrollY 325, focus on the h2.

**The results and typed boxes were kept both ways.**

### Goal 7: no such person

1. to 2. Typed Name "Zelda Fairweather" and pressed Enter. h2 **"No Clients match."** with focus on it. Text: **"Nothing at this Practice matches what was typed. Add a new Client instead. You will type the name on the next page."** and the link "Add a new Client".
3. Pressed "Add a new Client". Path `/clients/new/name`. h1 "What is the Client's name?", "Only the given name is needed to save the record. The rest can be added at any time.", then **"You searched for "Zelda Fairweather". Type the name into the fields below."** Given name, Family name (optional) and Preferred name (optional) were **all empty**. Focus: BODY. I did not save.
4. Pressed Back, which returned to the search with "Zelda Fairweather" and "No Clients match." still there.
5. to 6. Typed "Zelda" and pressed Enter. The text read **"Nothing at this Practice matches what was typed. Add a new Client instead. The name goes into Given name on the next page."**
7. Pressed "Add a new Client". **Given name was filled with "Zelda"**, the other two were empty, and there was no "You searched for" line. It did what it said. I did not save.
8. Pressed Back. To have an older result on screen, I searched "Joanna Ferreira" (1 match) (2 acts).
9. to 13. Cleared Name, then typed Month 13, Day 40, Year 1990, then pressed Enter. The tab title became "Error: Find a Client — DoulaCloud". An error summary at the top reads **"There is a problem"** / **"Month must be between 1 and 12, and day between 1 and 31"**, and the same line sits above the date boxes. **Month and Day are marked** (aria-invalid=true, red borders). Year is not marked (aria-invalid=false). Focus was on the summary DIV. **The older Joanna result line was gone.**

### Goal 8: address bar

Across the whole walk, typed values never appeared in the URL. The search stayed `/clients/search`. The list filter "Dana" left `/clients`, then `/clients?all=true`, with no name in it. The from-record search was `/clients/search?for=<record id>` (an id, not typed text). Picking a match gave `/details/duplicate?match=<id>`, and the save collision page was `/details/duplicate`. **Nothing typed appeared in the address.**

### Goal 9: same person, from the record

Reached Dana's page by typing its URL. Then:
1. Pressed "Find the other record" (Details, under the heading "Same person as another record?" and the line "If Dana is already in DoulaCloud under another record, the two can be joined into one. Joining cannot be undone."). Path `/clients/search?for=e9c4…`. "← Back", h1 "Find a Client", **"Find the record that is the same person as Dana Pruitt."**, and the usual intro. **Before searching there was no result line and no "No Clients match".** Focus: BODY.
2. to 3. Typed "Alma Sutherland" and pressed Enter. "1 match": "Alma Sutherland" / "Matched the name Alma Sutherland" / "Client since Oct 2025 · 2 pieces of care, postpartum under way · Doulas: Charlene Boateng, Aditi Sundaram".
4. Pressed "Alma Sutherland". Path `/details/duplicate?match=ae83c0fd…`. **Focus: H1.**

The page in full:
- "← Back" · "Dana Pruitt · Client since Dec 2026"
- h1 **"Is this the same person as Dana Pruitt?"**
- "Nothing has been saved yet. Here is what joining the two records would do."
- This record: "Dana Pruitt · Client since Dec 2026 · No care yet"
- The other record: "Alma Sutherland · Client since Oct 2025 · 2 pieces of care"
- Record kept: **"Alma Sutherland's record. The other is closed."**
- h2 "Care, requests and notes that come across": **"None"**
- h2 **"Alma Sutherland's details after the join"**: "A value on the closed record replaces the one on the record kept. A blank replaces nothing."
  - Given name **"Alma → Dana"**
  - Family name **"Sutherland → Pruitt"**
  - Date of birth "Not set → Jun 18, 1992"
  - Email address "alma.sutherland@sim.doula.cloud → dana.pruitt@example.test"
  - Phone number "(585) 555-0176 → (585) 555-0199"
  - Address line 1 "Not set → 418 Meigs Street"; Address line 2 "Not set → Apt 2"; City "Not set → Rochester"; State "Not set → NY"; ZIP code "Not set → 14607"
- Info box: "Each record's Activity stays apart, labeled with the record it came from. Any Credits already spent stay spent."
- Radios: "Yes, join the two records into one" / "No, these are different people", with "Keeps both records as they are."
- Button **before choosing: "Continue"**. **After "Yes, join": "Join the two records"**, and the line **"This cannot be undone."** appears between the radios and the button. **After "No": "Keep both records"**, and the "cannot be undone" line disappears.
- The hidden buttons "Cancel" and "Yes, a different person" exist in the DOM but were not shown.

Each fact row shows what Alma's record holds now and what it will hold after. Dates and phones are in the record's own form ("Jun 18, 1992", "(585) 555-0176"). **From this page alone Dee could tell what Alma's record becomes: it would be renamed "Dana Pruitt", with Dana's email, phone and address.** The "Record kept" line says Alma's record is kept, but every name and contact value on it is replaced. Read quickly, "keeps Alma" and "Alma → Dana" pull against each other.

5. Pressed "← Back". Landed on `/clients/e9c4…#details` (Dana's page, not the search), focus BODY. **The join button was not pressed.**

### Goal 9b: same person, from a save

1. Pressed Change on Phone number. Path `/details/phone?from=record`.
2. Selected all and typed (585) 555-0176.
3. Save. Path `/details/duplicate`. **Focus: H1.** The page in full:
   - "← Back"
   - h1 **"Is this the same person?"**
   - "Nothing has been saved yet. What was typed matches a Client this Practice already has."
   - Radio **"Alma Sutherland"**: "Added Oct 12, 2025 · Birth, Postpartum · 1 open now" / **"The phone number you typed, (585) 555-0176, is already on this record."** / "Keeps this record. The record you are changing is closed as a duplicate."
   - Radio **"No, a different person"**: "Keeps this as its own separate record. Nothing here is joined."
   - "Choosing an existing Client joins the two records into one. Work, requests and portal access move to the record that is kept, and the other record stops appearing anywhere."
   - Info box: **"This cannot be undone, and it does not join the two histories. The combined Client keeps both records' history side by side, each labeled with the record it came from. Any Credits already spent stay spent."**
   - Button "Continue".

   It does say which fact matched (the phone, with the number) and what each choice does. **This page has no before/after fact table, unlike the Goal 9 page.** Dee cannot see here that the join would rename Alma to Dana. **"No, a different person" does not say whether the typed phone will then be saved onto Dana.** The line "it does not join the two histories" sits right after "joins the two records into one".
4. Pressed "← Back". Landed back on `/details/phone?from=record` with "(585) 555-0176" still typed in the box, focus H1.
5. Pressed "← Back" again. Dana's page shows **Phone number "(585) 555-0199"** in the row and in the header button. **It was not changed.**

### Goal 10: Alma's page in a 1280×800 frame

I added a same-origin iframe of 1280×800 at `/clients/ae83c0fd…`. Inside it innerWidth×innerHeight was 1280×800 and scrollY 0. No scrolling or clicks.

- Header: "Alma Sutherland", "(585) 555-0176", "Start new work"; Care "Postpartum, Intake"; Doula "Charlene Boateng"; **Owed "$250.00" "339 days overdue" "on the birth care that ended Dec 6, 2025"**; Client since "Oct 2025". **The header ties the money to a piece of care ("on the birth care…"). It does not say whose money it is**, whether the Client owes it or which Doula's work it is for.
- Care section: **"Postpartum care under way. The birth care before it ended 11 months earlier."**
- Card 1 (band "Intake since Nov 29, 2026"): **Postpartum**, phase Intake, Doula Charlene Boateng, Contract "Sent Nov 30, not signed", Owed "Nothing owed". **Card bottom 765, Owed row bottom 743.**
- Card 2 (band "Ended Dec 6, 2025"): **Birth**, ended, Born "Nov 26, 2025", Doula Aditi Sundaram, Contract "Signed Oct 17, 2025", Owed "$250.00 339 days overdue". **Card bottom 800 (exactly the frame's bottom edge), Owed row bottom 778.**
- The two cards sit side by side (both top 516).
- Total owed: $250.00 (header). Only the birth care owes money.
- What tells which came first: the sentence "The birth care before it ended 11 months earlier." and the bands' dates (ended Dec 6, 2025 against intake since Nov 29, 2026). **The postpartum card is placed first (left), with the earlier birth card on the right.**
- **The ended day "Dec 6, 2025" shows twice**, once in the header Owed line and once on the birth card's band.

### Goal 11: an erased record

1. to 2. Typed "Erased" and pressed Enter. "2 matches": "Erased Client" / "Erased Dec 2, 2026", and "Erased Client" / **"Erased Dec 11, 2026"** (today's date, so another session may have erased it during this round).
3. Opened the first one. Path `/clients/06e72a02…`.
   - Header: "← Find a Client", h1 **"Erased Client"**, "Record" **"Erased Dec 2, 2026"**, "Client since" "Nov 2026". There is no phone link and no "Start new work".
   - Care: "No care yet."
   - Details: "Who Erased Client is", then Given name / Family name / Preferred name / Date of birth each "Erased". "How to reach Erased Client": Email address "Erased", Phone number "Erased", **Portal invite "Not invited. Add an email address first."** "Where Erased Client lives": Address "Erased". There are no Change links and no "Same person" block.
   - Practice questions: "The questions Rooted Birth Collective asks about every Client.", then all 7 answers "Erased".
   - Notes: "No notes." There is no way to add a note.
   - Activity: "Dec 2: Data erased on request · Renata Alvarez · 11:15am", then "Nov 1: Record added · Renata Alvarez · 10:00am".
   - **Acts offered: none.** Visible links are only "Find a Client" and the 5 section links. There is no Start new work, call link, Change, Add a note or Erase.
   - It says what was erased (every field reads "Erased") and when ("Erased Dec 2, 2026", and Activity "Data erased on request" with who and when). The page does not say on whose request.

### Goal 12: erase on a live record

- Millie Boyd: the sections are Care, Details, Practice questions, Notes, Activity. **There is no "Erase data" section.** The last section is Activity. Searching the whole document for /eras/ found nothing. Details ends with "Same person as another record?" and "Find the other record".
- Priscilla Okoye (Client since Dec 2026, "Postpartum asked for", nothing owed): **no "Erase data" section, and no "erase" text anywhere in the document.**
- **Not reached. Signed in as Dee (Admin), there is no erase control on either live record**, so there was no confirm step to quote. Nothing was erased.

### Goal 13: keyboard only on Millie's page (after reload)

Stops in order, with `:focus-visible` read at the moment of focus. All 21 app stops showed a solid 2px outline:

1. link "Skip to main content"
2. button "DW Your account, Dee Whitlock"
3. to 12. links Overview, Clients, Schedule, On call, Invoices, Contracts, Credits, Staff, Offers, Settings
13. link "Clients" (back link)
14. **link "Call Millie Boyd, (585) 555-0142"** (visible text "(585) 555-0142")
15. link "Start new work"
16. to 20. section links Care, Details, Practice questions, Notes, Activity
21. link "Birth" (care card)
22. div "" 0×0, a direct child of body after the app. **This is the browser tool's div, not the app's.**
23. and on: wraps back to "Skip to main content".

- **No unnamed app stop. No hidden ring.** The call link falls at stop 14, after the back link and before Start new work.
- Only the open section's content is in the tab order, because the sections switch rather than stack. The Details "Change" links are reached only after picking Details.
- The first measurement pass used a 30 ms delayed read and showed false "ring=none". I discarded it and redid the pass with a synchronous read.

### Goal 14: console

From 6:05 PM to the end: **no errors.** There were 8 warnings, all the same:
"[sveltekit] link_option_replaced `data-sveltekit-noscroll="true"` has been replaced with `data-sveltekit-reset="false"`" (from `nav.svelte-q0b5g0`). Everything else was Vite debug lines ("[vite] connecting…/connected.").

## Per goal

| Goal | Reached | Acts |
|---|---|---|
| 1 Dana's missing details | Yes | 17 (from her page) |
| 2 Phone alone | Yes, but focus on an off-screen line | 3 |
| 3 Leave without saving | Yes (both ways back to the row, ring visible) | 2 each way |
| 4 Find before adding | Yes (Millie first every time; name shows as "Millie Boyd") | 2 per search |
| 5 Two Nadines | Partly (Doulas per Nadine yes, per piece of care no) | 2 + 2 |
| 6 Coming back | Yes, both ways | 2 each way |
| 7 No such person | Yes | about 13 |
| 8 Address bar | Yes, nothing typed in the URL | n/a |
| 9 Join from the record | Yes, stopped before joining | 4 + Back |
| 9b Join from a save | Yes, phone not saved | 3 + 2 Backs |
| 10 Alma in 1280×800 | Yes, both cards and both Owed rows inside 800 | 0 |
| 11 Erased record | Yes | 3 plus section presses |
| 12 Erase on a live record | **Not reached: no erase control for Dee** | n/a |
| 13 Keyboard | Yes, 21 stops | 21 Tabs |
| 14 Console | 0 errors, 8 warnings of one kind | n/a |

## What Dee reached for and did not find

- **Erase data** on Millie and on Priscilla. Nothing on either record.
- **Millie shown as "Millie (Camille) Boyd"** in results. She shows as "Millie Boyd", with Camille only in the "Matched the name…" line.
- **Which Doula worked which piece of care** on the 2025 Nadine's result line.
- **The before/after fact table on the save-collision page (9b).** It exists on the record-side join page (9) but not here.
- **What happens to the typed phone after "No, a different person"** on the 9b page.
- **Whose money the header Owed is.** It says "on the birth care that ended Dec 6, 2025", not who owes it.
- The Clients list's Name filter found nothing for "Dana" until she pressed the extra "Search every Client" button, because Dana is "Not yet in care".

## Read wrong, cut off, overlapping, or in words Dee would not use

- **"Find or add a Client" (button) leads to a page headed "Find a Client".**
- **"Where a Practice sends anything on paper, and where a Doula drives to."** reads impersonally. Dee would say "where we send…".
- **Join page (9): "Record kept: Alma Sutherland's record" sits next to "Given name Alma → Dana / Family name Sutherland → Pruitt".** Dee would read "kept" as "Alma stays Alma".
- **Join page (9b): "This cannot be undone, and it does not join the two histories."** comes right after "joins the two records into one". It is contradictory on a quick read.
- **Erased record: "Portal invite · Not invited. Add an email address first."** invites an act on a record that allows none. "Who Erased Client is" and "How to reach Erased Client" read oddly.
- **Two identical "Add Dana's details" buttons**, one in Details and one in Practice questions. On the Practice questions side the label does not say it covers the questions.
- Activity on Millie: "Yesterday · Phone number changed · Dee Whitlock · 5:20pm". This walk did not change Millie's phone, so it came from an earlier session.
- On the address question, Continue is below the fold at 1080 px. Enter worked.
- Alma's birth card ends exactly at the frame's 800 px bottom edge, with nothing to spare.
- Millie's record holds the same date of birth (Jun 18, 1992) and address (418 Meigs Street, Apt 2) that Dana now has. The app raised no same-person prompt when those were saved on Dana. Only the phone collision triggered one.

## Harness readings

- Viewport: 1920×1080 (tab). Frame for goal 10: 1280×800.
- Focus on arrival:
  - Run question pages: H1 (no ring after a mouse press, ring after Enter).
  - Check page: **BODY**.
  - After the run's Save: the status P, in view (229–296).
  - After the single phone Save: the status P **off-screen (−584 to −517)**, while the page was scrolled to the phone row (500–580).
  - Page Back or browser Back from a question: the "Change email address" link, ring visible.
  - Search page arrival: BODY. After each search: results h2.
  - Add-new name page: BODY.
  - Join pages (9 and 9b): H1.
  - Back from the 9 join page: BODY on Dana's record.
  - Error summary: the summary DIV.
- Search results geometry: h2 top 672, first result 747–899 at scrollY 325 (one match); two Nadines h2 493, first result 568–749 at scrollY 504; no-match h2 top 829 at scrollY 168.
- Goal 10: card 1 bottom 765 / Owed row 743; card 2 bottom 800 / Owed row 778 (frame height 800).
- Accessible names: phone header link "Call Millie Boyd, (585) 555-0142"; Change links "Change given name", "Change phone number" and so on; account button "DW Your account, Dee Whitlock"; Google Maps link "Open in Google Maps (opens in new tab)". No unnamed app stop.
- Invalid marking: Month and Day aria-invalid=true, Year false.
- Console: 0 errors; 8 × `link_option_replaced` warnings (`data-sveltekit-noscroll` → `data-sveltekit-reset`) from `nav.svelte-q0b5g0`.
- Not gathered: on-screen focus ring on the search results h2 after a keyboard search (I only searched with the mouse plus Enter, and screenshots showed an outline on the h2). Timing per act was not machine-captured.
