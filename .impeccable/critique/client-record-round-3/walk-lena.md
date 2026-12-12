# Persona walk: Lena Vasquez, round 3, 375×740 frame

## Setup

- Date: 2026-12-11, about 6:05pm to 6:10pm local (times as the app printed them).
- Origin `http://lena.localhost:5773`, own new Chrome tab (Claude in Chrome), closed at the end.
- Signed in at `/login` as `lena.vasquez@sim.doula.cloud` with the seeded local demo password, typed with real typing. Landed on `/practices/ca6a9820-1e47-4cb5-babe-c5fdf1aa5c92` ("Overview — DoulaCloud").
- Console tracking started right after sign-in (tab console cleared and read; frame `console.error`/`console.warn` also hooked).
- Phone frame: same-origin iframe, src = landing page, fixed top-left. The first version had a 2px border and measured 371×736; the border was swapped for an outline and `contentWindow.innerWidth === 375`, `innerHeight === 740` was confirmed. Every act was done inside it.
- Practice id: `ca6a9820-1e47-4cb5-babe-c5fdf1aa5c92`. Morgan Grier's record: `/clients/3e6e1799-63db-4c50-92b1-3812b937a1d3`.
- Method note: presses were real clicks at screen coordinates inside the frame; screen text was read from the frame's DOM (`innerText`) to quote it exactly, with a zoomed screenshot at each arrival. The tool's safety review bounced many calls once; each was resent unchanged.

## Part 1: act log

1. **Press the menu button (hamburger) in the frame header.** Path: `/practices/<id>` (overview). Menu opened: "Overview", "Clients", "Schedule", "On call", "Contracts", "Offers", "Settings", then "Practice" / "Rooted Birth Collective".
2. **Press "Clients".** Path: `/practices/<id>/clients`. Title "Clients — DoulaCloud". Two cards:
   - "Morgan Grier" / "Birth Active · Contract signed" / "Your fee $450.00" / "Due Dec 29, 2026" / "You, Marisol Terrazas"
   - "Reese Bishop" / "Birth Active · Contract sent" / "Your fee $450.00" / "Due May 8, 2027" / "You, Joss Adeyemi"
   - **The list shows money ("Your fee $450.00") on each card; the Client record itself shows none (see act 3 onward).** The accessible text reads "Status: Birth , Active , ·Contract signed Money: Your fee $450.00 Date: Due Dec 29, 2026 Doula: You, Marisol Terrazas" — stray commas and a "·" read aloud.
3. **Press "Morgan Grier".** Path: `/practices/<id>/clients/3e6e1799-…`. Title "Morgan Grier — DoulaCloud". Focus after arrival: `<body>` (not gathered as a heading). First screen, exactly:
   - "← Clients"
   - "Morgan Grier"
   - "Care" "Birth, Active"
   - "Doula" "Marisol Terrazas and Lena Vasquez"
   - "Client since" "Oct 2026"
   - Section links: "Care", "Details", "Practice questions", "Notes", "Activity"
   - **"Client since Oct 2026"**: agrees with Care's "Active since Oct 25, 2026" and Activity's "Oct 25 Record added Renata Alvarez".
   - No "Start new work" anywhere on the page. No link to find or add a Client (only "← Clients").
   - Money: a whole-document text search of the record for "$", "owe/owed/owes", "paid" found **zero hits**; no `progress`, `meter`, `role=progressbar` or `role=meter` element. No bar or proportion seen in any section.
4. **Press "Care".** Path: `…#care`. Focus: the "Care" h2. Text: "← Morgan Grier", "Care", "Birth care under way.", "Active since Oct 25, 2026", "Birth" (link), "Due" "Dec 29, 2026 (37 weeks)", "Doula" "Marisol Terrazas and Lena Vasquez", "Contract" "Signed Oct 26, 2026". The record header stays above the section.
5. **Press "← Morgan Grier".** Back to the section list (first screen as in act 3).
6. **Press "Notes".** Path: `…#notes`. Focus: the "Notes" h2. No notes yet. The empty section shows, exactly:
   - "Add a note"
   - "Only Staff at this Practice see notes. The Client never does."
   - an empty text box, and the button "Add note"
   - **That is two lines of text (label + hint) plus the button label; at 375 the hint wraps to two visual lines.** There is no "No notes yet" line.
7. **Press in the text box, type "Prenatal visit 2 done, birth plan reviewed.", Shift+Return, type "Wants dim lights and her own playlist in labor."** Both lines showed in the box.
8. **Press "Add note".** Path unchanged. Focus stayed on the "Add note" button. Text box cleared. Below it: "Note added." (green check box), then the note:
   - "Prenatal visit 2 done, birth plan reviewed." / "Wants dim lights and her own playlist in labor."
   - "Lena Vasquez  Dec 11, 2026, 6:07pm"
   - "Change" "Remove" (accessible names: "Change the note Lena Vasquez wrote on Dec 11, 2026", "Remove the note Lena Vasquez wrote on Dec 11, 2026"). A hidden confirm sits in the DOM: "Remove this note? Warning It cannot be brought back. Cancel Remove note".
   - **Stands first, with her name and today's date and time: yes.** It is the only note, so "first" is trivially true; no other Staff's note existed to test which notes offer Change/Remove. Her own note offers both.
   - **"Remove" draws as a filled gray button, "Change" as an outlined one** — Remove looks the heavier of the two at rest.
   - Activity now reads: "Today Note added Lena Vasquez 6:07pm Email address changed Renata Alvarez 6:03pm Birth work approved Renata Alvarez 6:03pm Birth work asked for Renata Alvarez 6:03pm" then "Oct 25 Record added Renata Alvarez 6:03pm". **"Birth work asked for / approved" are stamped today, while Care says active since Oct 25** (seed timing, but it reads as if the work was approved today).
9. **Press "← Morgan Grier", then "Details".** Path: `…#details`. Focus: the "Details" h2. Text, exactly: "3 of 7 details given." / "Add Morgan's details" (button) / "Who Morgan is" / "Given name" "Morgan" "Change" / "Family name" "Grier" "Change" / "Preferred name" "Add a preferred name" / "Date of birth" "Add a date of birth" / "How to reach Morgan" / "Email address" "morgan.grier@sim.doula.cloud" "Write an email" "Change" / "Phone number" "Add a phone number" / "Portal invite" "Signed in to the portal Dec 11" / "Where Morgan lives" / "Address" "Add an address".
   - **Lena, a contractor, is offered Change on name and email and Add on every empty detail.** Practice questions also offer "Add an answer" on all seven ("0 of 7 questions answered.").
10. **Press "Add a preferred name".** Path: `…/details/name`. Title "What is Morgan's name? — DoulaCloud". Focus on arrival: **the h1 "What is Morgan's name?"**, not the Preferred name field she pressed for. Text: "← Back", "Morgan Grier · Client since Oct 2026", "What is Morgan's name?", "Only the given name is needed.", "Given name" [Morgan], "Family name (optional)" [Grier], "Preferred name (optional)" / "What Morgan is called day to day, if different" [empty], "Save".
    - **"Add a preferred name" opens the whole name question; the field she asked for is third, below two filled fields.**
11. **Press "← Back" (no save).** Path: `…#details`, scroll 338. Focus on return: **the "Change" link for given name (aria-label "Change given name"), not the "Add a preferred name" link she had pressed.** Nothing saved.

## Part 2: harness checks

6. **Typed addresses.**
   - `/practices/<id>/clients` (frame `location.href` set): draws the Clients list, title "Clients — DoulaCloud", same two cards as act 2 (Morgan Grier, Reese Bishop, each "Your fee $450.00").
   - `/practices/<id>/clients/search`: title "Add a Client — DoulaCloud". Text, exactly: "Add a Client" / "Work at this Practice reaches you as an Offer, so there is no Client to search for or add here. To take on Clients of your own, set up a Practice." / link "Set up a Practice".
7. **Search fetch from the frame's page context.** Before running it, the frame's `fetch` was wrapped and Morgan's record opened by a click: the page's own requests (`GET /api/practices/<id>/session`, `GET /api/staff/session`, `GET …/clients/<id>`, `…/activity`, `…/notes`) carried **no custom headers** (no CSRF header, no Idempotency-Key). No POST from the page was captured, so whether the app adds a header on POST is not gathered. `document.cookie` showed no readable cookie. Ran `POST /api/practices/<id>/clients/search` with `content-type: application/json`, `credentials: 'include'`, body `{"name":"Grier"}`:
   - **Status 403**, `application/json`. Body keys: `code`, `message`. `code`: "FORBIDDEN". `message`: "You contract for this Practice, so you cannot search its Clients. Work reaches you as an Offer."
8. **Another Doula's Client** (`/clients/40513390-0e04-4da0-8607-20139e7911d3`): title **"Page not found — DoulaCloud"**. Text, exactly: "Page not found" / "Check the web address is correct, or the page may have been removed. Trying again will not change that." / link "Go to your Practice overview". **No name, nothing saying the person exists.** The page's own API statuses were not gathered (the frame's resource-timing buffer was full at 250 entries); re-issuing the same reads from the frame gave: `GET …/clients/40513390-…` **404**, `…/activity` **404**, `…/notes` **404**, each body keys `code`, `message` = "NOT_FOUND" / "client not found".
9. **Console.** Across the walk (tab console, which included the frame's documents, plus the frame hook): one warning, no errors.
   - WARNING (6:06:34 PM, from `@vite/client`): "[sveltekit] link_option_replaced `data-sveltekit-noscroll="true"` has been replaced with `data-sveltekit-reset="false"`" on `nav.svelte-q0b5g0`. It appeared when opening the Clients list / the record.
   - Otherwise only `[vite] connecting...` / `[vite] connected.` debug lines on each full load.

## What Lena reached for and did not find

- **Her pay for this birth on the record.** The list card says "Your fee $450.00"; the record she opens from it says nothing about her fee or whether she has been paid. As a contractor, that is the one money figure that is hers.
- **Morgan's phone number.** Details says "Add a phone number": nothing to call or text her on, which a doula on call reaches for first. Only email ("Write an email").
- **The birth plan / practice answers.** "0 of 7 questions answered": planned birth setting, care provider, who will be at the birth, allergies all blank.
- **Who to contact at the Practice** about this Client (the lead or owner); the record names the Doulas, not who runs the work.
- A visit log or schedule entry for this Client from the record (no Visits section seen on the record).

## Read wrong, cut off, overlapping, or in words she wouldn't use

- "Add a preferred name" lands on "What is Morgan's name?" with given and family names above the field she came for; focus is on the h1, and coming back puts focus on "Change given name" instead of the link she pressed.
- The list card's accessible text: "Status: Birth , Active , ·Contract signed" — stray spaced commas and a middle dot read aloud.
- Activity "Birth work asked for" / "Birth work approved" stamped "Today 6:03pm" while Care says "Active since Oct 25, 2026" — reads as if her work was approved today.
- "Remove" drawn heavier (filled) than "Change" (outlined) on her own note.
- "Only Staff at this Practice see notes." — a contractor may not count herself as "Staff"; it does not say whether the other Doula on the birth (Marisol) sees it. (Presumably yes, as Staff.)
- "Set up a Practice" offered to a contractor on the search page — a sales pitch where she expected to find a Client.
- Nothing cut off or overlapping at 375 on any screen visited; "Marisol Terrazas and Lena Vasquez" wraps to two lines in the header without collision.

## End

- 1 (find Morgan, first screen, Client since): reached. "Client since Oct 2026" agrees with "Active since Oct 25, 2026".
- 2 (Start new work / find-add link / money): reached. None of the three on the record; no "$", "owed/owes", "paid", no bar.
- 3 (notes): reached. Note added, first, with name and today's date/time; hint "Only Staff at this Practice see notes. The Client never does."; her note offers Change and Remove; **which other people's notes offer Change/Remove: not gathered** (no other notes existed). Empty state: two text lines plus the button, quoted above.
- 4 (details change, focus): reached. She can change details; focus on arrival = h1; on return = "Change given name" link.
- 5 (reached for, not found): reached.
- 6 (typed addresses): reached.
- 7 (search fetch): reached; 403 FORBIDDEN. Header used by the app on POST: not gathered.
- 8 (another Doula's Client): reached; "Page not found", no disclosure; API 404s from re-issued reads (page's own read statuses not gathered).
- 9 (console): reached; one SvelteKit warning, no errors.
