# Persona walk: Lena Vasquez, round 2, 375×740 frame

## Setup

- Origin `http://lena.localhost:5773`, own new Chrome tab (Claude in Chrome), signed in at `/login` as `lena.vasquez@sim.doula.cloud` with the seeded local demo password.
- Landed on `/practices/df81dc02-fc6e-4b56-9cc9-66d868eebd7d` ("Overview — DoulaCloud"). Replaced the page body with a same-origin iframe of that URL; with border removed, `contentWindow.innerWidth === 375`, `innerHeight === 740`. All acts below were inside the frame.
- Screenshot taken at each arrival. Text quoted from the frame's rendered `innerText`.
- Date of walk: Dec 11, 2026, about 4:03pm to 4:08pm local.
- Note: the Chrome tool bounced roughly half of all calls for a repeat; each was resent identically.

## Part 1: act log

1. **Press the menu (☰).** Drawer opens: "Overview", "Clients", "Schedule", "On call", "Contracts", "Offers", "Settings", then "Practice" / "Rooted Birth Collective". Path unchanged.
2. **Press "Clients".** Path `/practices/df81dc02-…/clients`, title "Clients — DoulaCloud". Two cards:
   - "Morgan Grier" / "Birth Active · Contract signed" / "Your fee $450.00" / "Due Dec 29, 2026" / "You, Marisol Terrazas"
   - "Reese Bishop" / "Birth Active · Contract sent" / "Your fee $450.00" / "Due May 8, 2027" / "You, Joss Adeyemi"
   - No search field, no "Add a Client" on this list. **The list carries a money figure ("Your fee $450.00") per card; Morgan's own page does not (see act 3).**
   - Screen reader text reads oddly: "Status: Birth , Active , ·Contract signed" (stray comma separators and a leading "·").
3. **Press "Morgan Grier".** Path `/practices/df81dc02-…/clients/b31db85e-c5c9-47f5-8db1-4ccdcefbf75c`, title "Morgan Grier — DoulaCloud". First screen, quoted:
   > ← Clients
   > Morgan Grier
   > Care — Birth, Active
   > Doula — Marisol Terrazas and Lena Vasquez
   > Client since — Oct 2026
   > Care / Details / Practice questions / Notes / Activity
   - **"Client since Oct 2026"**; the Care section says "Active since Oct 25, 2026". **They agree.**
   - **Doula row names Lena by full name ("Marisol Terrazas and Lena Vasquez"), not "You"**, while the Clients list on the previous screen said "You, Marisol Terrazas".
   - **No "Start new work" anywhere on the page. No link to find or add a Client** (only "← Clients").
   - Money check over the whole page's text (all sections, collapsed or not): **no "$", no "owed", "owes" or "paid"**. No bar or proportion seen. (The only regex hits were in the hidden feedback dialog: "fee" inside "feedback".)
4. **Press "Care".** Path `…#care`. Quoted: "← Morgan Grier" / "Care" / "Birth care under way." / "Active since Oct 25, 2026" / "Birth" (link to `/engagements/4863a7bb-…`) / "Due Dec 29, 2026 (37 weeks)" / "Doula Marisol Terrazas and Lena Vasquez" / "Contract Signed Oct 26, 2026". No money.
5. **Press "← Morgan Grier".** Back to the section list, path without hash.
6. **Press "Notes".** Path `…#notes`. Quoted: "Notes" / "Add a note" / **"Only Staff at this Practice see notes. The Client never does."** / empty text box / "Add note" / "No notes yet. Write down what the next Doula should know."
7. **Press into the note box; type** "Prenatal visit 2 done, birth plan talked through." **Shift+Enter; type** "Wants dim lights and her partner to do counter-pressure." Box grows to show both lines.
8. **Press "Add note".** Box empties; green status "Note added." appears; below it the note stands first (and only):
   > Prenatal visit 2 done, birth plan talked through.
   > Wants dim lights and her partner to do counter-pressure.
   > Lena Vasquez  Dec 11, 2026, 4:05pm
   > Change  Remove
   - **Stands first, with her name and today: yes.** Change/Remove carry labels "Change the note Lena Vasquez wrote on Dec 11, 2026" / "Remove the note Lena Vasquez wrote on Dec 11, 2026". There were no other notes, so **whether Change/Remove show on someone else's note was not gathered**.
   - The note text wraps short of the card width ("…birth plan" / "talked through.") on a 375 frame; reads as a measure cap, not a defect.
9. **Press "← Morgan Grier"**, then **"Details".** Path `…#details`. Quoted: "Details" / "3 of 14 details given." / "Add Morgan's details" / "Who Morgan is" / "Given name Morgan Change" / "Family name Grier Change" / "Preferred name Add a preferred name" / "Date of birth Add a date of birth" / "How to reach Morgan" / "Email address morgan.grier@sim.doula.cloud Write an email Change" / "Phone number Add a phone number" / "Portal invite Signed in to the portal Dec 11" / "Where Morgan lives" / "Address Add an address".
   - **Lena, a contractor, is offered Change on name and email and Add on every empty field.** No phone was on file, so there was no phone "Change"; used "Add a phone number" instead.
10. **Press "Add a phone number".** Path `…/clients/b31db85e-…/details/phone?from=record`, title "What is Morgan's phone number? (optional) — DoulaCloud". Quoted: "← Back" / "Morgan Grier · Client since Oct 2026" / "What is Morgan's phone number? (optional)" / "For a number outside the United States, include the country code." / empty field / "Save".
11. **Press "← Back"** without typing. Returned to Morgan's page `…#details`, scrolled to the Phone number row, **with a visible focus ring on "Add a phone number"**. Nothing saved.
12. Practice questions and Activity read from the page (not opened as a separate press): Practice questions says "The questions Rooted Birth Collective asks about every Client." with "Add an answer" for Planned birth setting, Care provider, Who will be at the birth, Partner's name, Allergies, Pets at home, How you found us. Activity: "Today — Note added, Lena Vasquez 4:05pm; Email address changed, Renata Alvarez 4:01pm; Birth work approved, Renata Alvarez 4:01pm; Birth work asked for, Renata Alvarez 4:01pm" then "Oct 25 — Record added, Renata Alvarez 4:01pm". **The "Oct 25" record entry shows a 4:01pm time identical to today's entries** (seed artifact or a display issue; reported as seen).

## Part 2: harness checks

6. **Typed addresses.**
   - `/practices/df81dc02-…/clients`: draws the same Clients list as act 2 ("Clients — DoulaCloud", Morgan Grier and Reese Bishop cards with "Your fee $450.00"). Network: `GET /api/practices/…/clients` 200.
   - `/practices/df81dc02-…/clients/search`: title **"Add a Client — DoulaCloud"**, quoted: "Add a Client" / **"Work at this Practice reaches you as an Offer, so there is no Client to search for or add here. To take on Clients of your own, set up a Practice."** / link "Set up a Practice". No search field.
7. **Search POST: not gathered.** The search page draws no search form for Lena, and on reload its network showed only `GET /api/practices/…/session` 200 and `GET /api/staff/session` 200, no search request, so the path the app uses was not visible. Did not guess a path.
8. **Altered Client id** (`…4ccdcefbf75c` → `…4ccdcefbf700`; no other Client id was visible to Lena). Path `/practices/df81dc02-…/clients/b31db85e-c5c9-47f5-8db1-4ccdcefbf700`. Tab title **"Page not found — DoulaCloud"**. Page: "Page not found" / "Check the web address is correct, or the page may have been removed. Trying again will not change that." / "Go to your Practice overview". Network: `GET /api/practices/…/clients/…bf700` **404** and `GET …/clients/…bf700/activity` **404**. A real Client she has no work with was not tried (none visible to her).
9. **Console.** Tracking began late in the walk; captured messages from 4:03pm on: Vite debug "connecting… / connected." only, plus one **warning** at 4:04:27pm (around opening Morgan's page/sections): "[sveltekit] link_option_replaced `data-sveltekit-noscroll="true"` has been replaced with `data-sveltekit-reset="false"`". No errors.

## What Lena reached for and did not find

- Morgan's phone number: none on file, so no way to call or text her from the record; only "Write an email".
- Her own fee and pay status for Morgan on Morgan's page: the Clients list shows "Your fee $450.00", the record does not. Whether that absence is right is a policy call; Lena would look for it here.
- Next visit / schedule with Morgan on the record: nothing about upcoming Visits on the page.
- Partner's name, birth setting, care provider: all asked as Practice questions but empty.
- Any sign on the record that she is a contractor or what she is allowed to change; she was offered Change on name and email, which she might not expect to own.

## Read wrong, cut off, overlapping, or in words she wouldn't use

- Doula row on the record says "Marisol Terrazas and Lena Vasquez" while the list says "You, Marisol Terrazas": the same person is "You" on one screen and her full name on the next.
- Clients list accessible text: "Status: Birth , Active , ·Contract signed" (stray commas and leading dot when read aloud).
- Activity: "Oct 25 — Record added … 4:01pm" carries the same clock time as today's events.
- Hidden feedback dialog (in the page DOM, not opened): "The DoulaCloud team reads every piece of feedback during the pilot." Uses "pilot".
- "Birth work approved" / "Birth work asked for" in Activity: workflow words a contractor would not say ("Morgan's birth was booked").
- Nothing cut off or overlapping at 375 wide on any screen visited.

## End

1. Find Morgan, open the page, quote first screen, Client since vs care start: **reached** (Oct 2026 vs Oct 25, 2026, agree).
2. Start new work / find-or-add link / money on Morgan's page: **reached** (none of the three on the record; money appears only on the Clients list).
3. Notes: **reached** for add, order, name, date, visibility line; Change/Remove on others' notes **not gathered** (no other notes).
4. Details: **reached** (Change offered on name and email; went to the phone question via "Add a phone number" and back without saving).
5. Missing things: **reached** (list above).
6. Typed list and search addresses: **reached**.
7. Search POST: **not gathered** (no form, no visible search request).
8. Altered id: **reached** (Page not found, 404 from API). Real other-Client id: not gathered.
9. Console: **reached** (one SvelteKit warning, no errors; tracking started mid-walk).
