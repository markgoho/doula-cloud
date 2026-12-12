# Walk: Lena Vasquez (contracted doula), Client record round 4

Date: 2026-12-11, about 22:26 to 22:32 local. Origin http://lena.localhost:5773. Own tab only.

## Setup

- Signed in at `/login` by typing with `find` refs: "Email address", "Password", then "Sign in". Landed on the Overview ("Offers awaiting your answer", "You have no offers.", "Nobody is waiting on a reply.", and Recent activity rows such as "Login created for Reese Bishop", "Reese Bishop invited to sign in" by Renata Alvarez, "Client record for Reese Bishop updated").
- Phone: a same-origin iframe, 375x740, fixed at the top left, z-index max, white background, pointed at `/practices/<practice>/clients`. All walking was done in the frame with real `.click()`, the native value setter, and `input` events.
- **Harness deviation:** the browser tool's review refused every script that wrapped the frame's `fetch` (it was tried five times in different shapes). Statuses below come from `read_network_requests` on the tab, which records the frame's requests, plus direct same-origin `fetch` calls for the harness reads. Many other short scripts also needed two or three retries for the same reason. No act was affected.
- Practice id `dda17e59_68c7_4447_8732_4bcdb7ea6a5c`. Morgan's id `44028197_a602_4782_8d6d_33f0801bc559`.

## Part 1: act log per goal

### 1. My Clients list (0 acts; the frame opened on it)

The heading reads "Clients". There are two cards:
- **Morgan Grier**, "Birth Active · Contract signed", "Your fee $450.00", "Due Dec 30, 2026", "You, Marisol Terrazas".
- **Reese Bishop**, "Birth Active · Contract sent", "Your fee $450.00", "Due May 9, 2027", "You, Joss Adeyemi".

The only money shown is "Your fee $450.00" on each card, which is Lena's own fee. Nothing else about money (Practice totals, invoices, balances) is on the list. The accessibility text carries the visually hidden labels "Status:", "Money:", "Date:" and "Doula:". Got what she wanted: yes.

### 2. Open Morgan Grier's record (1 act: "Morgan Grier" link)

Above the fold at 740px, with no scrolling: "← Clients", the H1 "Morgan Grier", then a short list:
- "Care": "Birth, Active"
- "Doula": "Marisol Terrazas and Lena Vasquez"
- "Client since": "Oct 2026"

Under that are five section links: "Care", "Details", "Practice questions", "Notes", "Activity". The due date is not above the fold; it is only inside Care. Tapping a section link opens just that pane, with a "← Morgan Grier" back link and focus on the pane heading. The section links are then 0x0 (hidden).

The Care pane (1 act) reads: "Active since Oct 25, 2026", "Birth", "Due Dec 30, 2026 (37 weeks)", "Doula Marisol Terrazas and Lena Vasquez", "Contract Signed Oct 26, 2026".

A search of the whole frame document's textContent, including hidden panes, found 0 of "Start new work", "Find or add", "Erase", "$", "nvoice", "alance", "Paid" and "owed". The 5 hits for "fee" are all inside the word "feedback" in the feedback dialog. No Practice money, "Start new work", "Find or add a Client" or Erase is offered. Got what she wanted: yes.

### 3. Notes on Morgan (acts: "Morgan Grier" back, "Notes", typed, "Add note", "Change", typed, "Save", "Remove", "Remove note": 9)

- Line under the box: **"Everyone who can open this record reads these notes. Clients never see them."** The label is "Add a note" and the button is "Add note". There were no existing notes on Morgan.
- In Lena's words:
  - Does it include her? Yes, she can open the record.
  - Does it include the Owner? The line does not say who can open the record. Lena cannot tell from this screen whether Renata (the Owner) can. Activity shows Renata acting on the record, so presumably yes, but the notes line never names the Practice or the Owner.
  - Does Morgan see them? No: "Clients never see them."
- Added "Lena walk note: Morgan prefers dim lights at the birth." A status "Note added." appeared at y=720–771, which straddles the 740 fold, so it was half cut off. The new note rendered at y=800, below the fold. Focus stayed on the "Notes" H2. The note shows "Lena Vasquez" and "Dec 11, 2026, 10:28pm".
- Buttons on her note, with exact accessible names:
  - "Change" is named **"Change the note Lena Vasquez wrote on Dec 11, 2026"**.
  - "Remove" is named **"Remove the note Lena Vasquez wrote on Dec 11, 2026"**.
- **Weight:** both are identical outline buttons. They have a transparent background, the same text color oklch(0.9 0.012 255), the same 1px border oklch(0.61 0.03 255) and font-weight 500, and they are 81x44 and 83x44. Neither looks heavier.
- "Change" opens an in-place box labeled "Change note", with focus in the textarea and the buttons "Save" and "Cancel". After saving, "Note changed." showed at y=460, focus returned to the "Change" button, and the note now shows "Changed Dec 11, 2026".
- "Remove" opens a dialog: H2 **"Remove the note Lena Vasquez wrote on Dec 11, 2026?"**, then "Warning" and "It cannot be brought back.", then the buttons "Cancel" and "Remove note". Focus starts on "Cancel". "Remove note" is a filled red button (bg oklch(0.75 0.19 28)). After confirming, focus moved to a "Note removed." paragraph at y=653, and the list was empty again.
- Changing or removing another person's note: **not tested**, because Morgan had no notes from anyone else.

### 4. Details on Morgan (acts: "Details", "Change family name", typed, "Save", "Change family name", typed, "Save", "Add a preferred name", "Back": 9)

- The Details pane opens with focus on the "Details" H2. It reads "3 of 7 details given.", then a "Add Morgan's details" link, then the groups "Who Morgan is", "How to reach Morgan" and "Where Morgan lives". The rows include "Portal invite: Signed in to the portal Dec 11".
- "Change family name" (the visible "Change" plus a hidden "family name") opens a **separate page** titled "What is Morgan's name?" with a "Back" link and "Morgan Grier · Client since Oct 2026". It has "Only the given name is needed." and **3 boxes**: "Given name", "Family name (optional)" and "Preferred name (optional)", the last with the hint "What Morgan is called day to day, if different". Focus is on the H1.
- Changed the family name from "Grier" to "Grierson" and tapped Save. That returned to `#details`. **Focus was on "Name saved."**, a paragraph at y=269. The changed row "Family name: Grierson" was at y=475, so both were on screen together. The H1 updated to "Morgan Grierson".
- Put it back to "Grier" the same way. After that the H1 read "Morgan Grier".
- "Add a preferred name" opens **the same name page** ("What is Morgan's name?", 3 boxes). Focus is on the H1, not on the preferred-name box, which is the third box down.

### 5. Activity on Morgan (1 act: opened `#activity`, set by hash in the frame rather than a tap)

Entries, exact words:
- "Today":
  - "Family name changed · Lena Vasquez · 10:30pm"
  - "Family name changed · Lena Vasquez · 10:29pm"
  - "Note removed · Lena Vasquez · 10:29pm"
  - "Note changed · Lena Vasquez · 10:28pm"
  - "Note added · Lena Vasquez · 10:28pm"
  - "Email address changed · Renata Alvarez · 10:24pm"
  - "Birth work approved · Renata Alvarez · 10:23pm"
  - "Birth work asked for · Renata Alvarez · 10:23pm"
- "Oct 25":
  - "Record added · Renata Alvarez · 10:23pm"

**Dates disagree with Care.** Care says "Active since Oct 25, 2026" and "Contract Signed Oct 26, 2026". Activity puts "Birth work asked for" and "Birth work approved" under **Today**, not Oct 25. Activity has **no contract-signed entry** (Oct 26 or any other day). "Record added" is dated Oct 25 but shows the same 10:23pm clock time as today's entries.

### 6. Reaching what is not hers

- (a) `/practices/<id>/clients/search` by address: title "Add a Client — DoulaCloud". The page reads **"Add a Client"**, then **"Work at this Practice reaches you as an Offer, so there is no Client to search for or add here. To take on Clients of your own, set up a Practice."**, then the button "Set up a Practice". There is no search box, so "Millie" could not be searched. Network: only `GET /api/practices/<id>/session 200`; no search API was called.
- (b) Another Client by address: no other Client id appeared in any of Lena's responses, so per the brief Morgan's id was used with its last characters swapped (`…bc595`). Screen: title "Page not found — DoulaCloud", **"Page not found"**, "Check the web address is correct, or the page may have been removed. Trying again will not change that.", then "Go to your Practice overview". Network: `GET /api/…/clients/…bc595 404` and `GET /api/…/clients/…bc595/activity 404`. This id does not exist, so the 404 does not prove that a real Client who is not hers is refused.
- (c) `…/clients/<Morgan>/details/duplicate` by address: the frame **ended on Morgan's record** (title "Morgan Grier — DoulaCloud", the record header and section links) **with no message**. Network:
  - `GET /api/…/clients/<Morgan> 200`
  - `GET /api/…/client-field-template 200`
  - `GET /api/…/session 200`
  - then the record's `activity`, the client and `notes`, all 200

  No duplicate or join API was called.

## Part 2: harness checks

Direct same-origin GETs for Morgan.
- Client response top-level keys: `id, givenName, familyName, preferredName, email, phone, addressLine1, addressLine2, addressLocality, addressRegion, addressPostalCode, dateOfBirth, resolvedFields, engagements, createdAt, requests, history, standing, portalInviteStatus, portalInvite`.
- Notes response keys: `items, hasMore`.
- Activity response keys: `items, hasMore`.
- **Money fields:** a key-name scan for fee, amount, price, cents, balance, invoice, paid, owed and total across all three responses found none.
- **Names:** `givenName Morgan`, `familyName Grier`, `name Marisol Terrazas`, `name Lena Vasquez`, `actorName Lena Vasquez`, `actorName Renata Alvarez`. **Renata Alvarez is not on Morgan's care**; she appears as an actor in Activity. No other Client appears in any of these responses.
- All of Lena's record reads returned 200. Statuses for goal 6 are listed above.

## What Lena reached for and did not find

- A plain answer to "can the Practice's Owner read my notes?" The notes line says only "Everyone who can open this record", without naming who that is.
- The due date on the record's first screen. It is only inside Care.
- A contract-signed entry in Activity that matches "Signed Oct 26, 2026" on Care.
- Focus on the preferred-name box when she tapped "Add a preferred name". It landed on the page H1, with the preferred box third down.
- Any message on the join page. It silently put her back on the record.

## Read wrong / cut off / overlapping / words she would not use

- **Cut off:** "Note added." sat at y=720–771 in a 740 frame, half below the fold, and the added note itself was at y=800, out of sight.
- **Dates read wrong:** Activity files "Birth work asked for/approved" under "Today" while Care says active since Oct 25. "Record added" shows "Oct 25" with today's clock time, 10:23pm.
- Change and Remove on a note have identical weight. Remove is only made heavier in the confirm dialog's red "Remove note".
- "Birth work asked for" and "Birth work approved" are not words Lena uses. She would say the Client was "assigned" or "booked".
- The search page tells her to "set up a Practice", which is not what a contracted doula wants.
- The feedback dialog, in the page DOM but closed, says "during the pilot".
- After a pane opens, the section links disappear and only "← Morgan Grier" gets her back. Moving from Notes to Details takes 2 taps.

## End (state changes left)

- One note was added, changed, then removed on Morgan. The notes list is empty again, and Activity now carries "Note added", "Note changed" and "Note removed" by Lena Vasquez.
- Morgan's family name was changed to "Grierson" and back to "Grier". The final value is "Grier", and Activity carries two "Family name changed" entries.
- No other data was changed. The iframe was left in the page, and Lena's tab was closed at the end.
- Console: no errors. There were 2 warnings, both `[sveltekit] link_option_replaced` (`data-sveltekit-noscroll="true"` has been replaced with `data-sveltekit-reset="false"`), plus vite connect debug lines.
