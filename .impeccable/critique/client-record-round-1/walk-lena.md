# Persona walk: Lena Vasquez, round 1, 375×740 frame

## Setup

- Origin `http://lena.localhost:5773`, own tab only, signed in as lena.vasquez@sim.doula.cloud with the seeded local test password. Landed on Overview ("Offers awaiting your answer", "You have no offers.", "Clients waiting on a reply", "Nobody is waiting on a reply.", "Recent activity", "Nothing has happened yet.").
- Same-origin iframe added, 375×740, `contentWindow.innerWidth === 375` confirmed. Part 1 done inside it, pressing by on-screen clicks or `.click()` on the element in `contentDocument` (each counted as one act). A screenshot (zoom of the frame) was taken of each new screen.
- Friction with the harness, not the app: the browser's permission classifier refused many calls once ("tab on a different site"), because other walkers share the browser. Each was repeated unchanged. This cost time, not acts.
- Time used: about 20 minutes.

## Part 1: act log

### 1. Getting to Morgan Grier's own page: 3 acts

| # | Act | Screen and its words |
|---|-----|-----------------|
| 1 | Press "Menu" (☰, top left) | Menu drawer: "DoulaCloud", "LV", then **Overview, Clients, Schedule, On call, Contracts, Offers, Settings**, then "Practice" / "Rooted Birth Collective". |
| 2 | Press "Clients" | "Clients" page. Two cards: **Morgan Grier**: "Birth Active · Contract signed", "Your fee $450.00", "Due Dec 29, 2026", "You, Marisol Terrazas". **Reese Bishop**: "Birth Active · Contract sent", "Your fee $450.00", "Due May 8, 2027", "You, Joss Adeyemi". |
| 3 | Press "Morgan Grier" | Morgan's own page (person, not care): `/clients/<id>`, tab title "Morgan Grier — DoulaCloud". |

**First screen of Morgan's page (375 wide), all of it:** "← Clients"; heading "Morgan Grier"; rows "Care: Birth, Active", "Doula: Marisol Terrazas and Lena Vasquez", "Client since: Dec 2026". Below that is a list of five section links, each with an icon: **Care, Details, Practice questions, Notes, Activity**. That is the whole first screen. At this width no section's contents are shown until you press its link. The page does not scroll; scrollHeight is 740.

**Reading every section.** Each section is opened by pressing its link and closed with "← Morgan Grier". That is 7 acts: Care, back, Details, back, Practice questions, back, Activity. The summary rows stay above each section.

- **Care** (`#care`): "Care", "Birth care under way since Oct 25, 2026.", then a card: "Active since Oct 25, 2026", link "Birth", "Due: Dec 29, 2026 (37 weeks)", "Doula: Marisol Terrazas and Lena Vasquez", "Contract: Signed Oct 26, 2026".
- **Details** (`#details`): "Details", "1 of 11 details given.", link "Add Morgan's details".
  - "Who Morgan is": "Given name Morgan [Change given name]", "Family name Grier [Change family name]", "Preferred name [Add a preferred name]", "Date of birth [Add a date of birth]".
  - "How to reach Morgan": "Email address morgan.grier@sim.doula.cloud [Write an email] [Change email address]", "Phone number [Add a phone number]", "Portal invite: Signed in to the portal Dec 11".
  - "Where Morgan lives": "Address [Add an address]".
- **Practice questions** (`#practice-questions`): "The questions Rooted Birth Collective asks about every Client.", link "Add Morgan's details".
  - "Birth setting": "Planned birth setting", "Care provider", "Who will be at the birth".
  - "Good to know": "Partner's name", "Allergies", "Pets at home", "How you found us".
  - Every one of these says "Add an answer".
- **Notes** (`#notes`): see step 3.
- **Activity** (`#activity`): "Activity", "Today", then four entries, each "Renata Alvarez 1:35pm": "Email address changed", "Birth work approved", "Birth work asked for", "Record added".

### 2. Start new work, search, money

- **"Start new work" control:** none on Morgan's page, in any section, visible or hidden. A text sweep of the whole frame document found no "Start new", "search" or "find".
- **Link to find or search Clients across the Practice:** none on Morgan's page, and none in the menu.
- **Money on Morgan's page:** none. The sweep of every section, hidden ones included, found no "$", "owed", "paid", "overdue", "balance", "invoice" or "standing", and no bar or proportion.
- **Money one step away:**
  - The **Clients** list, reached from the menu and from "← Clients", shows "Your fee $450.00" on Morgan's card and on Reese's.
  - The care page lists an **"Invoices"** section (I did not open it).
  - I did not open **Contracts** in the menu.
- **Menu items:** Overview, Clients, Schedule, On call, Contracts, Offers, Settings; Practice: Rooted Birth Collective. The same menu shows on Morgan's page.

### 3. Notes

Opening Notes from Morgan's page took 2 acts: "← Morgan Grier", then "Notes". Before typing, the section reads:

- "Notes"
- Label "Add a note"
- Hint: "Only Staff at this Practice see notes. The Client never does."
- An empty text box and an "Add note" button
- Empty state: "No notes yet. Write down what a Doula should know when care starts again."

Adding the note took 3 acts: press the box, type "Morgan's mother is staying through January.", press "Add note". A green box then said "Note added." and the text box cleared.

The note stands below the green box, under the form. At 375 it is below the fold, so seeing it took one more act (a scroll), 4 in all. It reads:

- "Morgan's mother is staying through January."
- "Lena Vasquez  Dec 11, 2026, 1:43pm"
- Buttons **Change** and **Remove**. Both are offered on Lena's own note. "Cancel" and "Remove note" are in the DOM, hidden, which looks like an edit or confirm step.

I left the note in place. The "Notes" link in the section list shows no count afterward. I did not check whether Activity records the note.

### 4. Care and back

- **To the care, 2 acts from Morgan's section list:** press "Care", then the "Birth" link. From the Notes view it took 3, starting with "← Morgan Grier".
  - The care page (`/engagements/<id>`) has heading "Morgan Grier" and a button "Message the Client".
  - Rows: "Care phase: Active", "Pregnancy: 37 weeks, Due Dec 29", with a progress bar, and "Doulas: Marisol Terrazas, Lena Vasquez".
  - Section list: On call, Visits, Contract, Invoices, Birth Plan, Messages, Care Plan, Birth outcome, Activity, Details.
  - The care page has no visible "← Clients" or link to the person on its first screen.
- **Back to Morgan's page, 3 acts:**
  1. Scroll. "Details" sits at y=778, below the 740 fold.
  2. Press "Details". It shows "MG Morgan Grier", "morgan.grier@sim.doula.cloud", "Portal invite: Accepted", **"View Client"**, "Add Morgan's details", then "Care: Birth, Started Oct 25".
  3. Press "View Client". This lands on Morgan's own page.
- **Trap on the care page:** after a section is opened, its back link reads **"← Morgan Grier"**, but it goes back to the care's own section list, not to Morgan's own page. The words are the same ones the person page uses for its own back link.

## Part 2: harness checks

**5. A Client Lena holds no attachment for** (`/clients/99c57d1f…`), opened in the frame:
- Tab title: "Page not found — DoulaCloud". Header: "Menu", "Rooted Birth Collective", "LV".
- Body: "Page not found" / "Check the web address is correct, or the page may have been removed. Trying again will not change that." / link "Go to your Practice overview".
- No name and no fact about the Client is shown. The way back is "Go to your Practice overview", plus the menu.

**6. `/clients/search/`** in the frame:
- The address resolved to `/clients/search`. Tab title: "Add a Client — DoulaCloud".
- Body: heading "Add a Client" / "Work at this Practice reaches you as an Offer, so there is no Client to search for or add here. To take on Clients of your own, set up a Practice." / link "Set up a Practice".
- **No search form is drawn.** There are 0 inputs in main. The one `<form>` in the document is outside the page content, likely the menu.
- The tab title and heading say "Add a Client" although Lena came looking for search.

**7. POST `/api/practices/<p>/clients/search` `{name:'Boyd'}`:** **403**, `code: FORBIDDEN`, message "You contract for this Practice, so you cannot search its Clients. Work reaches you as an Offer."

**8. Notes and API paths:**
- **GET `/api/practices/<p>/clients/99c57d1f…/notes`:** **404**, `code: NOT_FOUND`, message "client not found".
- **API paths Morgan's page requested.** I captured these on a client-side navigation from Clients to Morgan, after clearing the resource timings. On a full reload the frame's resource buffer filled at 250 entries with dev-server modules, so I used the navigation instead. The paths:
  - `/api/practices/edb55dfa/session`
  - `/api/staff/session`
  - `/api/practices/edb55dfa/clients/5ce388e4`
  - `/api/practices/edb55dfa/clients/5ce388e4/activity`
  - `/api/practices/edb55dfa/clients/5ce388e4/notes`
- **Money-looking paths:** invoice, not requested. Standing, not requested as a path. Owed, not requested. Balance, not requested.
- **The `standing` field.** The Client response (GET 200) has these top-level keys: id, givenName, familyName, preferredName, email, phone, the address fields, dateOfBirth, resolvedFields, engagements, createdAt, requests, history, **standing**, portalInviteStatus, portalInvite.
  - Its value is `"live"`, a record state, not money.
  - Each engagement has keys engagementId, kind, status, createdAt, dueDate, doulas and contract. None of them is a money key.

**9. Layout and console:**
- At 375: `scrollWidth` 365, `clientWidth` 375. No overflow.
- At 320, section list: `scrollWidth` 310, `clientWidth` 320.
- At 320 with the Notes, Details and Care sections each open: `scrollWidth` 310, `clientWidth` 310, because a scrollbar took 10px. No element's right edge passed 321.
- At 320 the Care card wraps cleanly in the screenshot ("Birth care under way since Oct / 25, 2026.").
- Console errors after reloading the tab at Morgan's page (pattern `.`, onlyErrors): **none**. I read the console twice; tracking was armed by the first read, and the second covered a fresh reload.

## What Lena reached for and did not find

- **Her care for Morgan from the first screen.** "Care: Birth, Active" in the summary is not a link. Reaching the care takes Care, then Birth.
- **A way from the care page back to Morgan herself.** The only route is through "Details" (below the fold), then "View Client". The care's "← Morgan Grier" looks like that route and is not.
- **Her note, right after saving it.** At 375 the saved note sits below the fold, under the form and the "Note added." box, so a scroll was needed to see it.
- **Whether she counts as "Staff".** The notes hint says "Only Staff at this Practice see notes." Lena is a contractor from outside the business, and nothing tells her whether that includes her or who else exactly reads what she writes.
- **What is still open about Morgan.** "1 of 11 details given" sits beside three fields that are filled: given name, family name and email.

## Read wrong, cut off, overlapping, or in words she wouldn't use

- **"Client since: Dec 2026"** contradicts "Birth care under way since Oct 25, 2026" and "Contract: Signed Oct 26, 2026" on the same page. The record looks created in December, while the care started in October.
- **"1 of 11 details given."** reads wrong against three visibly filled details.
- **"← Morgan Grier"** means two different places: the person page on the record, and the care's section list on the care page.
- **"/clients/search" is titled "Add a Client".** The body copy is clear ("there is no Client to search for or add here"), but the heading answers a question Lena did not ask.
- **"Write down what a Doula should know when care starts again."** The capital "Doula" reads like a job title. "When care starts again" is odd on a Client whose care is active right now.
- **Contractor can edit Client details.** "Change given name", "Add a date of birth", "Add Morgan's details" and the rest are all offered to Lena on someone else's Client. This is not a wording issue; it is recorded here because it surprised the persona.
- **"Your fee $450.00" on the Clients list** is the only money she saw. It is one press from Morgan's page ("← Clients").
- **Fit at 375 and 320.** Nothing was cut off or overlapping. Activity rows are terse ("Birth work asked for", "Birth work approved"), and Lena would say "booked" or "assigned".

## End

All of Part 1 and Part 2 were done. Not done: opening Contracts and Invoices, and checking Activity for the note entry, because they were out of scope or time. The note "Morgan's mother is staying through January." was left in place on Morgan's record. My tab was closed. No other tab was touched.
