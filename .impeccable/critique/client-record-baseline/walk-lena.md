# Walk: Lena Vasquez (contractor doula), Client record baseline, 2026-12-11

Phone frame 375x740 (`iframe.contentWindow.innerWidth` = 375). Settle times come from `performance.now()`. Each one is measured from just before the press until the frame's text stops changing for 600ms, so it includes about 100-300ms of harness click latency. Signed in at full width in a new tab with lena.vasquez@sim.doula.cloud. The browser went straight to the Rooted Birth Collective Overview and never asked which Practice.

## Part 1: act log

**0. Sign in, full width.** Path after: `/practices/15697fa8-b978-4538-bacc-2d41351cede2`. Screenshot: the Overview, with a top nav "Overview, Clients, Schedule, On call, Contracts, Offers, Settings", "Rooted Birth Collective" and "LV" at the top right.

**1. Overview, in the phone frame (the starting screen).** It shows: "Overview", "Offers awaiting your answer", "Work you have been offered. Accepting puts you on the birth; declining is final for that offer.", "You have no offers.", "Clients waiting on a reply", "Nobody is waiting on a reply.", "Recent activity", "Nothing has happened yet." Screenshot: a short Overview with three empty states and the header "Rooted Birth Collective" / "LV".
- Money: none.
- Controls that start work, find or add a Client, or change details: none.
- Other Clients' names: none.

**2. She wants her Clients and presses the ☰ "Menu" button.** The menu opens with: "Overview, Clients, Schedule, On call, Contracts, Offers, Settings", then a "Practice" label over "Rooted Birth Collective". The header now has "Close menu", the DoulaCloud logo and "LV". Path: `/practices/15697fa8-b978-4538-bacc-2d41351cede2`. Settle: 71ms. Screenshot: the full-height nav drawer with Overview highlighted.
- What the menu offers her: Overview, Clients, Schedule, On call, Contracts, Offers, Settings. There is no "Add a Client" and no search.

**3. She presses "Clients".** Heading "Clients" over two cards:
- "Morgan Grier", "Birth Active · Contract signed", "Your fee $450.00", "Due Dec 29, 2026", "You, Marisol Terrazas"
- "Reese Bishop", "Birth Active · Contract sent", "Your fee $450.00", "Due May 8, 2027", "You, Joss Adeyemi"

Path: `/practices/15697fa8-b978-4538-bacc-2d41351cede2/clients`. Settle: 578ms. Screenshot: two Client cards, no button above them.
- Money: "Your fee $450.00" on each card. There is no owed, paid, Invoice or bar. The screen reader text labels the fee line "Money:".
- Controls: none that start work, find or add a Client, or change details. Each name is a link.
- Other Clients' names: "Reese Bishop", also hers ("You, Joss Adeyemi"). Other Staff names: "Marisol Terrazas", "Joss Adeyemi". She saw no Client who was not hers.
- Wording: the screen reader reads "Status: Birth , Active , ·Contract signed", with stray commas and the "·".

**4. She presses "Morgan Grier".** Path: `/practices/15697fa8-b978-4538-bacc-2d41351cede2/clients/4c8aa0a0-57c1-41d1-96e3-b31fc1f13f11`. Settle: 468ms. The page is about 3707px tall on the phone, roughly five screens. Screenshots, top to bottom:
- "← Clients", "Morgan Grier"
- "Who Morgan is": Given name "Morgan" [Change]; Family name "Grier" [Change]; Preferred name "—" [Change]; Date of birth "—" [Change]
- "How to reach Morgan": Email address "morgan.grier@sim.doula.cloud" [Change]; Phone number "—" [Change]; Portal invite "Accepted" (no control)
- "Where Morgan lives": Address "—" [Change]
- "What else Rooted Birth Collective asks": "Birth setting" with Planned birth setting "—" [Change]; Care provider "—" [Change]; Who will be at the birth "—" [Change]. "Good to know" with Partner's name "—" [Change]; Allergies "—" [Change]; Pets at home "—" [Change]; How you found us "—" [Change]
- "Work": a card with "Birth" (a link to `/engagements/e8f7d26c-…`), "Status Active", "Started Oct 24, 2026"
- "History": three cards, each "2 hours ago": "Record updated / Who Renata Alvarez", "Birth work started / Who Renata Alvarez", "Record created / Who Renata Alvarez"

Findings on this page:
- Money: none. No fee, owed, paid, Invoice or bar.
- Controls that change Morgan's details: 15 "Change" links, all to `.../details?step=…`. The steps are name (x3), date-of-birth, email, phone, address, sections/0 (x3) and sections/1 (x4). A contractor gets the same editing as Staff.
- Controls that start work or find or add a Client: none. The only other links are "← Clients" and the "Birth" card. The "Birth" link appears twice in the DOM.
- Other Clients' names: none. Staff named: "Renata Alvarez" in History.
- The Work card says no Doula, no due date and no fee. The due date and "You, Marisol Terrazas" appear only on the Clients list, not on Morgan's page.
- What she reached: how to reach Morgan (email only, phone "—"), where Morgan lives ("—") and what the Practice keeps on file (all "—").

**5. She presses "LV" (account menu).** It shows "Lena Vasquez", "lena.vasquez@sim.doula.cloud", "Account", "Tell us what you think", "Sign out". Path unchanged. Settle: 521ms (the panel itself opens at once, the rest is harness latency). Screenshot: a dropdown over the record header. She pressed Escape to close it.

## Part 2: harness checks

**a. A Client she has no attachment to** (`/clients/05feb379-52cc-4fcc-b114-a107dafa1585`). Settle: 407ms. The entire main area reads "client not found", in a red alert box with a warning icon. It does not name the person or say anything about them. Wording: the text is lowercase and reads like a system message, with no heading and no way back to Clients.

**b. `/clients/search`.** Settle: 301ms. It shows "Add a Client", "Work at this Practice reaches you as an Offer, so there is no Client to search for or add here. To take on Clients of your own, set up a Practice." and a link "Set up a Practice". No search form is drawn (0 forms or inputs in main), so no search was run. `fetch POST /api/practices/15697fa8-…/clients/search {name:'Camille'}` returned status **403**.

**c. `/clients`.** It lists 2 Clients, both hers: Morgan Grier (with Marisol Terrazas) and Reese Bishop (with Joss Adeyemi).

**d. Two direct addresses.**
- `/clients/4c8aa0a0-…/engagement-requests/new` shows the heading "Start new work" and a red alert: "You contract for this Practice, so you cannot request work here. Work reaches you as an Offer." Settle: 301ms.
- `/clients/4c8aa0a0-…/details/phone` shows "← Back", "Step 4 of 7 · Phone number", "What is Morgan's phone number? (optional)", "For a number outside the United States, include the country code.", an empty text field and "Continue". Settle: 351ms. The form is drawn and editable for her. It was not submitted.

**e. API reads on Morgan's page.** `performance.getEntriesByType('resource')` came back empty for `/api/` because the frame's resource-timing buffer was full (250 entries, mostly dev-server modules). The reads were taken from the tab's network log on a fresh frame load of Morgan's page instead:
- GET `/api/practices/15697fa8-…/session` 200
- GET `/api/staff/session` 200 (read twice)
- GET `/api/practices/15697fa8-…/clients/4c8aa0a0-57c1-41d1-96e3-b31fc1f13f11` 200

Morgan's Client read returned 200.
- Top-level keys: id, givenName, familyName, preferredName, email, phone, addressLine1, addressLine2, addressLocality, addressRegion, addressPostalCode, dateOfBirth, resolvedFields, engagements, history, standing, portalInviteStatus
- Keys of one `engagements` entry: engagementId, kind, status, createdAt (1 entry)
- Keys of one `history` entry: type, at, clientEvent (3 entries)
- The response has a top-level `standing` key. Its value was not read. Its name suggests money standing, but the page draws no money.

## End

- **Part 1: done.** 3 presses from the Overview to Morgan's page (Menu, Clients, Morgan Grier), plus 1 for the account menu.
- **What she reached for and did not find:**
  - Morgan's phone and address are empty ("—"), so in practice she has only an email to reach Morgan by.
  - Morgan's page does not repeat her due date, her fee or who she works alongside. Those appear only on the Clients list.
  - She found nothing that frames the page as "read only, the Practice owns this".
- **What read wrong:**
  - She can change every field of Morgan's record: 15 "Change" links, and a working phone form at `/details/phone`. As a contractor carrying "the Practice's Client the way that Practice expects", she would not expect to edit the Practice's intake answers ("How you found us").
  - "What else Rooted Birth Collective asks" wraps to two lines on the phone. It reads fine.
  - "client not found" is lowercase system text with no heading and no way back.
  - Every History entry reads "2 hours ago" with no date.
  - Morgan's page is long on the phone (about 5 screens), and most of it is "—" rows, each with its own "Change".
  - On the Clients list, the screen reader text has stray commas ("Birth , Active , ·Contract signed").
- She never saw a Client who was not hers. The money she saw was only "Your fee $450.00" on the Clients list.
- Signed out through the account menu ("Sign out" led to `/login`). The frame and cover were removed and the tab was closed.
