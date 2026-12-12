# Evidence pack, Client record, round 2

Gathered by the orchestrator on the round-2 build (branch tip `3648d958`), signed in as Renata Alvarez at `http://localhost:5773`, tab 1568×945, dark theme, 2026-12-11. A response was replaced in the page (`window.fetch` wrapped) to make a read or a save fail: "refused" is an HTTP 500 with the BFF's body `{"error":{"code":"INTERNAL","message":"internal"}}`; "foreign body" is a 500 with `{"error":"internal"}`; "no signal" is a rejected fetch (`TypeError: Failed to fetch`); "held" is the real response delayed 2 seconds. Words in quotes are the screen's.

Seeded Clients this round (Practice `df81dc02`): Millie (Camille) Boyd `d083fb43`, Alma Sutherland `b979503c`, Rosa (Rosalind) Quigley (reach by Find a Client, "Rosalind"), Dana Pruitt, Priscilla Okoye, Joanna Ferreira, Lucia Montague, Nadine Pereira (two), Morgan Grier. The walkers changed state: Dana now has a date of birth, email, address and the phone (585) 555-0199; Priscilla has a waiting postpartum request; one of Joanna's two requests is withdrawn; Lena's two-line note stands on Morgan.

## The record's own read

- Refused: tab title "Client record — DoulaCloud"; the page is "← Clients", "We could not load this Client's record.", "Try again". Focus on BODY.
- No signal: same title; "This record needs a connection. Check your connection, then try again.", "Try again".

## Loading (the Client's reads held 2s, opened from the Clients list)

- At 350ms: title " — DoulaCloud" (blank before the dash); no h1; "Start new work" is not drawn; one `aria-busy` block; the section list's top at y415.
- Landed: "Start new work" at x456; the section list's top at y415 (no vertical move for Millie: one piece of care, no overdue badge).
- Priya's walk measured a reload at 375: nothing moved after content appeared.
- Not measured this round: a Client with an overdue badge or two pieces under way (the builder reported about 29px of movement there).

## One side read refused (Millie, every read under the Client but the record itself)

- Header and Care stand, with their figures ("Owed $750.00"); no figure reads zero.
- Notes: "We could not load the notes." + "Try again"; the Add form and the line "Only Staff at this Practice see notes. The Client never does." stay.
- Activity: "We could not load the Activity." + "Try again".
- Erase data: "We could not check whether Millie's data can be erased." + "Try again".
- Not gathered this round: the care's standing read refused alone, and the Practice's name refused.

## Notes, a refused save (Millie, as Renata)

- Foreign body 500 on Add: "We could not add the note. Try again."; the box keeps its 26 characters; `aria-invalid="true"`. (Round 1 said "Adding a note needs a connection" here.)
- No signal on Add: "Adding a note needs a connection. Check your connection, then try again."
- Renata on Alma's notes: every note has Remove; her own also has Change. Accessible names: "Change the note Renata Alvarez wrote on Nov 28, 2026", "Remove the note Renata Alvarez wrote on Nov 28, 2026", and the same shape for other authors' notes.
- Priya's walk: the error line under the box stays after the box is corrected.
- Not gathered: an erased record's Notes (no erased Client was found by search: "Colette" finds nobody as Renata); the portal check (Camille's portal pages hold none of a note's words) was not repeated; source in round 1 showed only `api/internal/client/` reads `client_notes`.

## Activity (Rosa Quigley)

- Summary: "Rosa's record was joined with another record, most recently on Dec 9, 2026 by Renata Alvarez. Entries from the other record say so." (The join's entry and this line now give the same day.)
- "Load more" refused: entries kept; "We could not load more Activity."; "Try again", which holds focus.
- "Try again" answered: the next entries appear and focus moves to the first new entry ("Preferred name changed, Priya Raman, 1:16pm").

## A question page (Millie, details/phone, by the record's Change)

- Change links' accessible names: "Change given name", "Change family name", "Change preferred name", "Change date of birth", "Change email address", "Change phone number", "Change address". Visible words "Change".
- The question opens with "(585) 555-0142" in the box. Focus read 2 seconds after arriving: BODY. (Dee's walk reads focus on arriving at each question in the run.)
- Refused save: stays on the question; title "Error: What is Millie's phone number? (optional) — DoulaCloud"; the error summary takes focus: "There is a problem / We could not save the phone number. Try again."; the same line on the field; "(585) 555-0111" kept; `aria-invalid="true"`.
- No signal: "We could not save the phone number. Check your connection, then press Save again."
- Back (the page's link): lands on the record's Details; see Dee's walk goal 3 for the focus ring.

## Alma at desk width (1568×945), Care

- Sentence: "Postpartum care under way. The birth care before it ended Dec 6, 2025, 11 months earlier."
- The drawing sits to the right of the sentence, above the second card: 276×39px, `aria-hidden`, text "Birth 2025" (0–32% of its width) and "Today" (81–100%). Marks: one at 0–13% (the birth care), one at 97–100% (the postpartum care) and the Today tick at 99–100%. The postpartum mark has no label.
- Cards: Postpartum ("Intake since Nov 29, 2026", Doula Charlene Boateng, Contract "Sent Nov 30, not signed", Owed "Nothing owed"), bottom edge at 891; Birth ("Ended Dec 6, 2025", Born "Nov 26, 2025 (54 weeks postpartum)", Doula Aditi Sundaram, Contract "Signed Oct 17, 2025", Owed "$250.00", "339 days overdue"), bottom edge at 988, against a window 945 tall. At 1280×800 the builder's spec measures the cards' bottom at 721 plus a 60px top bar.
- Header: "Care: Postpartum, Intake", "Doula: Charlene Boateng", "Owed: $250.00, 339 days overdue", "Client since: Oct 2025". The owed figure is the birth care's; the header names only the postpartum care and its Doula beside it.
- At 375 (Priya's walk): the "Postpartum" label is drawn about halfway along the track while its mark is at the far right.

## Find a Client

- "Alma Sutherland": "Matched the name Alma Sutherland / Client since Oct 2025 · 2 pieces of care, postpartum under way with Charlene Boateng".
- "Rosalind": "Rosa Quigley / Matched the name Rosalind Quigley / Client since Dec 2023 · No care yet".
- Round-1 evidence that still stands (code unchanged): a running search says "Searching…" with `aria-busy`; a refused search says "We could not search. What you typed is kept. Try again."; no signal says "We could not reach the service. Check your connection and try again."
- This round the search page shows a no-connection notice before anything is typed (spec-proven; not re-checked in the browser with the network off).

## Console

- No error or exception on any page the orchestrator opened this round. Lena's walk saw one SvelteKit warning (`link_option_replaced`).

## Erase

- Not re-gathered this round; round 1's readings (the unsettled Invoice named with no button; Renata told a second factor is needed, with a link; the confirm step's words) are unchanged code. No erased Client was reachable.
