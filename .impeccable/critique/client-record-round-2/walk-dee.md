# Persona walk: Dee Whitlock, round 2, desk

## Setup

- Persona: Dee Whitlock, office manager, Admin, never works a Visit. At a desk.
- Origin: `http://dee.localhost:5773`, signed in as `dee.whitlock@sim.doula.cloud` (seeded local demo password).
- Browser: Claude in Chrome, own new tab, desktop width. `innerWidth`×`innerHeight` = **1920×945** (screenshots come back at 1568×772, so screenshot px ≈ 0.817 × CSS px; all px below are CSS px unless marked).
- Theme seen: **dark** (system `prefers-color-scheme: dark` true). No theme control found on the page or in the account menu's visible items, so light was not checked.
- Date on the stack: Dec 11, 2026. Practice: Rooted Birth Collective.
- Saved screenshots: `/tmp/claude-chrome-screenshots-qaGxYv/screenshot-1797023202364-0.jpg` (goal 3, page Back), `.../screenshot-1797023216425-1.jpg` (goal 3, browser Back), `.../screenshot-1797023404541-2.jpg` (Millie Boyd first screen), `.../screenshot-1797023413797-3.jpg` (Alma Sutherland first screen), `.../screenshot-1797023428590-4.png` (zoom of the care-across-time drawing).
- Getting to Dana: Clients list, typed "Dana" in Name, Enter. Screen: "No Client is named "Dana". Turn on "Also show anyone not ye…" with a button **"Search every Client for "Dana""**. Pressed it; one row, "Dana Pruitt · Not yet in care". (4 acts to reach her page from the list.) The list URL became `/clients?all=true`; the name was not in it.

## Act log

### Goal 1: Dana's missing details

Arrival on Dana's page opened on the **Details** tab.

1. Read Details. Count sentence: **"3 of 14 details given."** Rows on the screen under Details: Given name (Dana), Family name (Pruitt), Preferred name ("Add a preferred name"), Date of birth ("Add a date of birth"), Email address ("Add an email address"), Phone number ((585) 555-0163), Portal invite ("Not invited. Add an email address first."), Address ("Add an address"). That is **7 detail rows (3 given, 4 missing)**, plus Portal invite. **The sentence says 14; I count 7.** The other 7 turn out to be Practice questions asked later in the run (3 under "Birth setting", 4 under "Good to know"), which live on a different tab, "Practice questions". 3 + 4 + 7 = 14, so the number is right only if you count a tab you are not looking at.
2. One link starts the run: **"Add Dana's details"** (one, directly under the count). Pressed it. Path: `/clients/{id}/details/name`. Screen: "Step 1 of 6 · Name", caption "Dana Pruitt · Client since Dec 2026", heading **"What is Dana's name?"**, "Only the given name is needed." Given name prefilled "Dana", Family name (optional) prefilled "Pruitt", Preferred name (optional) empty. **First question asks again for two things already answered** (given and family name) to reach the one missing one (preferred name). Focus on arrival: **BODY**.
3. Continue (preferred name left blank). Path `/details/date-of-birth`. "Step 2 of 6 · Date of birth", **"What is Dana's date of birth? (optional)"**, "For example, 3 12 1988." Month/Day/Year boxes. Focus: **the H1**.
4–9. Typed 6 / 18 / 1992 (3 clicks, 3 typings).
10. Continue. Path `/details/email`. "Step 3 of 6 · Email address", **"What is Dana's email address? (optional)"**, "The portal invite and each Invoice are emailed to this address." One box with **no visible label** (its label is the heading). Focus: **the H1** (its text includes the caption, "Dana Pruitt · Client since Dec 2026 What is Dana's…").
11–12. Typed `dana.pruitt@example.test`.
13. Continue. Path `/details/address`. "Step 4 of 6 · Address", **"What is Dana's address? (optional)"**, "Where a Practice sends anything on paper, and where a Doula drives to." Address line 1, Address line 2, City, State (a text box), ZIP code. Phone was skipped (already given): good.
14–22. Typed 418 Meigs Street / Tab / Apt 2 / Tab / Rochester / Tab / NY / Tab / 14607.
23. Continue. Path `/details/sections/0`. "Step 5 of 6 · Birth setting", **"Birth setting (optional)"**, "These are the questions your Practice asks. Every one of them can be left for later." Planned birth setting (select, "Not answered yet"), Care provider, Who will be at the birth (Partner / Mother / Sister / Friend). Continue button **below the fold**.
24. Continue (nothing answered). Path `/details/sections/1`. "Step 6 of 6 · Good to know", **"Good to know (optional)"**, Partner's name, Allergies, Pets at home, How you found us. Continue below the fold.
25. Continue. Path `/details/check`. "6 of 6 steps completed", **"Check Dana's details before saving"**. Rows: "Date of birth · Jun 18, 1992 · Change", "Email address · dana.pruitt@example.test · Change", "Address · 418 Meigs Street, Apt 2, Rochester, NY 14607 · Change". **One Save.** Only the three new values are listed: good.
26. Save. Back on her page, `…/clients/{id}#details`, scrollY 0. Green banner **"Date of birth, email address and address saved."** at the top, in view (top 229, bottom 296 of 945), and **keyboard focus is on that line** (a P). Details now reads **"6 of 14 details given."** Rows: Date of birth "Jun 18, 1992"; Email address "dana.pruitt@example.test" + "Write an email"; Address "418 Meigs Street, Apt 2, Rochester, NY 14607" + "Open in Google Maps (opens in new tab)". Portal invite changed to "Not invited. An invite is sent once work starts." "Add Dana's details" is still offered.

Order: Name → Date of birth → Email → Address → Practice questions. Matches the row order (Who Dana is, then How to reach Dana, then Where Dana lives), with Phone skipped.

### Goal 2: Change the phone alone

Change link accessible names on Details: **"Change given name", "Change family name", "Change date of birth", "Change email address", "Change phone number", "Change address"** (visible "Change" plus a hidden suffix).

1. Scroll down to the phone row (the row is below the first screen).
2. "Change" on Phone number. Path `/details/phone?from=record`. No step line. **"What is Dana's phone number? (optional)"**, "For a number outside the United States, include the country code." Box shows the number as it stands, **"(585) 555-0163"**. Focus on arrival: **BODY**.
3. Selected the text (triple-click).
4. Typed (585) 555-0199.
5. Save. Back on her page, `#details`, scrollY 0. Banner **"Phone number saved."**, focused, in view. The header phone button now reads (585) 555-0199. **The Phone number row itself is not in view**: its top is at 1312 px with innerHeight 945.

Acts: **5** (scroll, Change, select, type, Save); 4 if the scroll is not counted.

### Goal 3: Leave a question without saving

1. Change on Email address. Question page `/details/email?from=record`, box prefilled with dana.pruitt@example.test.
2. Page's **"Back"** link. Landed on Dana's page `#details`, scrolled (scrollY 331) so the Email row is on screen. **Focus on the "Change email address" link, focus ring visible**: `:focus-visible` true, solid 2px outline, oklch(0.79 0.095 250) (screenshot `screenshot-1797023202364-0.jpg`, box drawn round "Change").
3. Change on Email address again, then the **browser's Back**. Landed on the same page, scrollY 331, **focus on "Change email address", ring visible** (same 2px outline; screenshot `screenshot-1797023216425-1.jpg`). Caveat: the click and the Back went in quick succession; the history and focus match a round trip, but I did not screenshot the question page between them.

### Goal 4: Find before adding

From the Clients list, **"Find or add a Client"** (the first press did nothing visible; the second opened it). Path `/clients/search`. Heading **"Find a Client"** (not "Find or add a Client"), "Use whatever you have. One box is enough, and a name can be typed in any order." Boxes: Name; Date of birth (Month/Day/Year, "For example, 3 12 1988."); Email address; Phone number; Search.

After every search, focus went to the results heading ("1 match", ring visible) and the page scrolled so the heading **sat at the very bottom edge of the screen; the result itself was below the fold** each time.

| Typed in Name | Result count | First result | Matched line |
|---|---|---|---|
| Camille Boyd | 1 match | Millie Boyd | "Matched the name Camille Boyd" |
| boyd camille | 1 match | Millie Boyd | "Matched the name Camille Boyd" |
| Boyd, Camille | 1 match | Millie Boyd | "Matched the name Camille Boyd" |
| camille  boyd (two spaces) | 1 match | Millie Boyd | "Matched the name Camille Boyd" |
| Millie Boyd | 1 match | Millie Boyd | "Matched the name Millie Boyd" |

Each line under it: "Client since Oct 2026 · Birth under way with Bethany Kroll and Priya Raman", then "Not the right Client?" and "Add a new Client".

Phone 585.555.0142 (Name cleared): 1 match, Millie Boyd, **"Matched the phone number"**. Same second line.

### Goal 5: Two Nadines

Searched "Nadine Pereira": **"2 matches"**.

- "Nadine Pereira" / "Matched the name Nadine Pereira" / **"Client since Nov 2026 · Postpartum under way with Rowan Petrosyan"**
- "Nadine Pereira" / "Matched the name Nadine Pereira" / **"Client since May 2025 · 2 pieces of care, last: postpartum with Kimiko Nakashima, ended Sep 2025"**

From the lines alone: the newer Nadine has Rowan Petrosyan; the older one's last care was with Kimiko Nakashima. **The older Nadine's first piece of care names no Doula**, so I cannot tell who had her the first time. Then "None of these is the right Client?" / "Add a new Client".

### Goal 6: Coming back

1. Opened the first Nadine. Her page has a back link **"← Find a Client"**.
2. Pressed it. Back on `/clients/search`: **Name still "Nadine Pereira", both results still there**, focus on the "2 matches" H2 (`:focus-visible` false after a mouse press).
3. Opened the first Nadine again, then the browser's Back. Same: **Name kept, both results kept**, focus on "2 matches".

### Goal 7: No such person

1. Searched "Zelda Fairweather": **"No Clients match."**, "Nothing at this Practice matches what was typed. Add a new Client instead.", link "Add a new Client" (below the fold).
2. "Add a new Client". Path `/clients/new/name`. **"What is the Client's name?"**, "Only the given name is needed to save the record. The rest can be added at any time." Then **"You searched for "Zelda Fairweather". Type the name into the fields below."** Given name, Family name (optional), Preferred name (optional, "What the Client is called day to day, if different") are **all empty**. Button "Save and continue". **It names what I typed but makes me type it again.** Focus on arrival: BODY. Did not save.
3. Page's "Back": the search page with "Zelda Fairweather" still in Name and "No Clients match." still shown.
4. Cleared Name, typed Month 13, Day 40, Year 1990, Enter. Error box at the top, **"There is a problem"**, link **"Month must be between 1 and 12"**; above the boxes, in red, **"Month must be between 1 and 12"**. **Only the Month box is marked** (red border, `aria-invalid=true`); **Day 40 is not marked or mentioned.** Focus went to the error box. Title became "Error: Find a Client — DoulaCloud". **The old "No Clients match." from the Zelda search stays on the page under the form** next to this error.

### Goal 8: Address bar

After every search (five name forms, the phone, Nadine, Zelda, the bad date, Alma) the address bar was `/clients/search` (or `/clients/search?for={Dana's id}` for goal 9). **Nothing typed ever appeared in the address.** The new-Client page was `/clients/new/name`, with no name in it either.

### Goal 9: Same person

1. Dana's Details, "Same person as another record?", "If Dana is already in DoulaCloud under another record, the two can be joined into one. Joining cannot be undone." Link **"Find the other record"** (below the fold).
2. Pressed it. `/clients/search?for={id}`. "Back", **"Find a Client"**, "Find the record that is the same person as Dana Pruitt.", the same form. **No result line and no "No Clients match" before searching.** Focus: BODY.
3. Typed "Alma Sutherland", Enter. "1 match": "Alma Sutherland" / "Matched the name Alma Sutherland" / "Client since Oct 2025 · 2 pieces of care, postpartum under way with Charlene Boateng".
4. Picked her. `/clients/{Dana}/details/duplicate?match={Alma}`. Full page:
   - "Back"
   - Caption "Dana Pruitt · Client since Dec 2026"
   - Heading **"Is this the same person as Dana Pruitt?"**
   - **"Nothing has been saved yet. Here is what joining the two records would do."**
   - This record: "Dana Pruitt · Client since Dec 2026 · No care yet"
   - The other record: "Alma Sutherland · Client since Oct 2025 · 2 pieces of care"
   - Record kept: **"Alma Sutherland's record. The other is closed."**
   - Moves to the record kept: **"Nothing"**
   - Given name: **"Dana, from the record that is closed"**
   - Family name: "Pruitt, from the record that is closed"
   - Date of birth: "Jun 18, 1992, from the record that is closed"
   - Email address: "dana.pruitt@example.test, from the record that is closed"
   - Phone number: "(585) 555-0199, from the record that is closed"
   - Address line 1: "418 Meigs Street, from the record that is closed"
   - Address line 2: "Apt 2, from the record that is closed"
   - City: "Rochester, from the record that is closed"
   - State: "NY, from the record that is closed"
   - ZIP code: "14607, from the record that is closed"
   - Info box: "Each record's Activity stays apart, labeled with the record it came from. Any Credits already spent stay spent."
   - Radio: **"Yes, join the two records into one"** with "This cannot be undone." under it; radio **"No, these are different people"** with "Keeps both records as they are."
   - Button: **"Continue"**.

   Dates and phone numbers are in the same form as on the record (Jun 18, 1992; (585) 555-0199). **"This cannot be undone." sits under the "Yes" radio, not next to the button**; the button just says "Continue". **Every fact row is Dana's value, "from the record that is closed", and Alma's own values are not shown anywhere**. Read literally, Alma Sutherland's kept record takes the name Dana Pruitt, and nothing says what Alma's own name, phone and birth date become. "Moves to the record kept: Nothing" contradicts the ten rows below it, which each bring something across. The page is 1923 px tall; Continue is at about 1820, two screens down. Focus on arrival: **BODY**.
5. Scrolled up and pressed the page's **"Back"**. Landed on **Dana's page `#details`** (not the search), focus BODY. **Did not press Continue or choose a radio.**

### Goal 10: Two records at a glance

**Millie (Camille) Boyd**, first screen at 1920×945, no scroll (screenshot `screenshot-1797023404541-2.jpg`): "← Clients", "Millie Boyd", button "(585) 555-0142", "+ Start new work". Strip: Care "Birth, Active" | Doula "Bethany Kroll and Priya Raman" | Owed "$750.00" | Client since "Oct 2026". Side tabs Care (current), Details, Practice questions, Notes, Activity. "Care" / "Birth care under way." One card: "Active since Oct 2, 2026" / "Birth" / Due "Dec 31, 2026 (37 weeks)" / Doula "Bethany Kroll and Priya Raman" / Contract "Signed Oct 16, 2026" / Owed "$750.00, due Dec 25". All on the first screen. **"Camille" appears nowhere on the first screen**, though search found her by it. The right two-thirds of the screen is empty.

**Alma Sutherland**, no scroll, no click (screenshot `screenshot-1797023413797-3.jpg`): strip Care "Postpartum, Intake" | Doula "Charlene Boateng" | Owed "$250.00" with chip "339 days overdue" | Client since "Oct 2025". Care tab has a red alert icon (accessible name "Care, an Invoice overdue"). Sentence: "Postpartum care under way. The birth care before it ended Dec 6, 2025, 11 months earlier."

| | Card 1 | Card 2 |
|---|---|---|
| Kind | Postpartum | Birth |
| Phase | Intake ("Intake since Nov 29, 2026") | Ended ("Ended Dec 6, 2025") |
| Date | Intake since Nov 29, 2026 | Born Nov 26, 2025 **(54 weeks postpartum)** |
| Doula | Charlene Boateng | Aditi Sundaram |
| Contract | Sent Nov 30, not signed | Signed Oct 17, 2025 |
| Owed | Nothing owed | $250.00, 339 days overdue |

Total owed: **$250.00** (strip). Card bottoms: Postpartum **891**, Birth **988**, innerHeight **945**. **The Birth card does not end on the first screen**: its "339 days overdue" chip is cut at the bottom edge.

Drawing of care across time: sits **to the right of the summary sentence, directly above the Birth card** (left 725, top 558; 276 px wide, **39 px tall** in all: a 27 px label row and a **12 px track**). It shows the label **"Birth 2025"** at the left and **"Today"** at the right (19.18 px text, light gray on dark, readable), a dark gray bar 36 px wide at the left edge (the birth care), a thin line across, a light 8 px bar at the right end (postpartum under way) and a 2 px "today" tick. **The dark birth bar is low contrast** (oklch 0.335 on a near-black background) and has no label of its own beyond "Birth 2025". It tells me birth came first (left) and that most of the width is a gap, but **gives no number for the gap**; the "11 months earlier" is only in the sentence beside it. The postpartum bar has **no label**. The whole drawing is `aria-hidden="true"`. Seen in dark only; no theme control found.

### Goal 11: Keyboard only, Millie Boyd's page after a reload

Fresh load, focus on BODY, then Tab ×40:

1. link "Skip to main content"
2. button "DW Your account, Dee Whitlock"
3. link "Overview"
4. link "Clients"
5. link "Schedule"
6. link "On call"
7. link "Invoices"
8. link "Contracts"
9. link "Credits"
10. link "Staff"
11. link "Offers"
12. link "Settings"
13. link "Clients" (back link)
14. link **"Call Millie Boyd, (585) 555-0142"** (the call link: 14th stop, first after the back link)
15. link "Start new work"
16. link "Care"
17. link "Details"
18. link "Practice questions"
19. link "Notes"
20. link "Activity"
21. link "Birth" (the care card title)
22. **DIV, no name, 0×0, top 0, no visible ring** (`:focus-visible` false, outline none)
23. → wraps to "Skip to main content", and stops 24–40 repeat 2–18.

Every named stop showed a 2 px solid outline with `:focus-visible` true. The page has 21 real stops. **Stop 22 is an unnamed, zero-size DIV with no ring**; I could not identify it from the screen (no element with a tabindex attribute matched; it may be a focusable scroll container or a sentinel, not gathered).

### Goal 12: Console

Read on the last page (Millie Boyd, after a full navigation): only `[vite] connecting...` and `[vite] connected.` (debug). **No errors or warnings.** Console on earlier pages: not gathered (the tool returns messages since the last full navigation).

## Per goal

| Goal | Reached | Acts |
|---|---|---|
| 1 Dana's missing details | Reached | 26 from arriving on her page (1 link, 6 Continues, 1 Save, 18 typing/field acts) |
| 2 Phone alone | Reached; row not in view on return | 5 (4 without the scroll) |
| 3 Leave a question | Reached, both ways | 2 each |
| 4 Find before adding | Reached; Millie first in all six | 3 per search (select, type, Enter) |
| 5 Two Nadines | Partly: the first Doula of the older Nadine is not on the line | 3 |
| 6 Coming back | Reached, both ways | 2 each |
| 7 No such person | Reached; name not carried; Day not marked | 2 to the name page; 8 for the date error |
| 8 Address bar | Reached: nothing typed ever in the URL | — |
| 9 Same person | Reached the preview; did not join | 4 to the preview, then Back |
| 10 Two records | Reached; Alma's Birth card runs past the first screen | 0 (read only) |
| 11 Keyboard | Reached; one unnamed, ringless stop | 21 Tabs to wrap |
| 12 Console | Last page only | — |

## What Dee reached for and did not find

- The rest of the "14" on the Details tab: Details shows 7 rows and says "of 14". The other 7 are on the Practice questions tab.
- A way to add just the preferred name without being shown the given and family names again first: the run starts on the name page with both already filled in.
- The phone row on return after "Phone number saved.": it is 367 px below the fold.
- The name she had just searched, filled in on the new-Client name page: the page quotes "Zelda Fairweather" and leaves the boxes empty.
- Which Doula had the older Nadine the first time.
- Alma's own values on the join preview, and a plain sentence of whose name, phone and birth date the joined record ends up with.
- "This cannot be undone" next to the button that does it; the button says only "Continue".
- "Camille" on Millie Boyd's page.
- A number on the care-across-time drawing for the gap between the two pieces of care.
- A theme control to check light.

## Read wrong, cut off, overlapping, or in words Dee would not use

- "3 of 14 details given." / "6 of 14 details given." disagrees with the 7 rows under it.
- Search results land with the "1 match" / "2 matches" heading on the bottom edge and the results below the fold: after every search she scrolls to see who it is.
- "Find or add a Client" (button) opens a page titled "Find a Client".
- Join preview: "Moves to the record kept: Nothing", then ten rows that each bring Dana's value across. "Given name: Dana, from the record that is closed" on a page that keeps Alma's record reads as "Alma becomes Dana".
- Join preview: "from the record that is closed" repeated on every row; Dee would say "from Dana's record".
- Bad date: "Month must be between 1 and 12" only; Day 40 goes unmentioned, and the previous search's "No Clients match." still sits under the form.
- Alma: the Birth card's "339 days overdue" chip is cut off at the bottom of the first screen.
- Alma: an ended birth card reads "Born Nov 26, 2025 (54 weeks postpartum)", which is postpartum talk on the birth card, a year on.
- Alma's drawing: the dark birth bar is hard to see; the postpartum bar has no label.
- Email question: the box has no label of its own beside it, only the heading.
- Pressing "Find or add a Client" the first time did nothing visible; the second press worked.

## Harness readings

- Viewport: 1920×945 CSS px; screenshot frame 1568×772.
- Focus on arrival at question pages: Step 1 Name **BODY**; Step 2 Date of birth **H1**; Step 3 Email **H1**; Step 4 Address not gathered; Practice-question steps not gathered; Check page not gathered; single Change question (phone, email) **BODY**; new-Client name page **BODY**; Find the other record page **BODY**; join preview **BODY**.
- Focus after Save: the saved line (a P), in view at top 229–296 of 945, scrollY 0, both times.
- Focus after leaving a question (page Back and browser Back): the "Change email address" link, `:focus-visible` true, outline solid 2px oklch(0.79 0.095 250), scrollY 331.
- Focus after search: results H2 ("1 match", "2 matches", "No Clients match."), ring visible after a keyboard Enter; after returning from a record, `:focus-visible` false.
- Focus after the bad-date search: error summary DIV ("There is a problem…").
- Date boxes on the bad date: Month `aria-invalid=true`; Day and Year `aria-invalid=false`; all three `aria-describedby="client-search-date-of-birth-hint client-search-date-of-birth-error"`.
- Change link accessible names: "Change given name", "Change family name", "Change date of birth", "Change email address", "Change phone number", "Change address". Header call link: "Call Millie Boyd, (585) 555-0142" / "Call Alma Sutherland, (585) 555-0176". Alma's Care tab: "Care, an Invoice overdue".
- A hidden status on Dana's page still read "Date of birth, email address and address changed" after the later phone save (hidden; seen in the accessibility tree only).
- Alma: Postpartum card 620–891, Birth card 620–988, innerHeight 945. Timeline DIV 276×39 at (725, 558), `aria-hidden="true"`; track 12 px; birth mark 36×12 oklch(0.335 0.027 258); under-way mark 8×12 oklch(0.8 0.018 255); today tick 2×12; labels 19.18 px oklch(0.8 0.018 255).
- Join preview page height 1923; Continue at about 1820.
- Keyboard: 21 named stops, all with a 2 px visible ring; stop 22 an unnamed 0×0 DIV with no ring.
- Console: Millie Boyd page only, vite debug lines, no errors or warnings; other pages not gathered.
