# Evidence pack, Client record, round 4

Gathered by the orchestrator on the round-4 build (branch tip `b9403d41`), signed in as Renata Alvarez at `http://localhost:5773`, dark theme, 2026-12-11, after the three walkers had finished. Every reading here was taken on this build; nothing is carried from an earlier round. A response was replaced in the page (`window.fetch` wrapped): "refused" is an HTTP 500 with the BFF's body `{"error":{"code":"INTERNAL","message":"internal"}}`; "foreign" is a 500 with a body the BFF does not send, `{"error":"internal"}`; "no signal" is a rejected fetch (`TypeError: Failed to fetch`). Words in quotes are the screen's.

Seed this round (Practice `dda17e59`): the Clients of earlier rounds, plus 25 Clients whose family name is Hargrove, and Odette Fairweather typed twice (a true duplicate). The walkers changed state: Dee joined the two Odette records, gave Kaveri Hargrove her details, and changed Dana Pruitt's phone and put it back; Priya sent a birth request for Thalia Hargrove naming herself, and left a note on Alma Sutherland; Lena changed and restored Morgan Grier's family name. Priscilla Okoye has no waiting request on this seed.

## Built since round 3

The kept record's values stay in a join and the other record only fills blanks (the founder's decision, ADR-0040's 2026-12-11 amendment), and both join pages show each fact's result with any value that is not kept; the saved line sits beside the changed row after a single Change; a waiting request names the Doula asked for, and the stop page's match line names the other record's Doulas; one word per state ("in intake", "active"; "Birth and postpartum"; "Find or add a Client"); an erased record's Portal invite row reads "Erased" and an erased record is found only by "Erased"; Activity names only answers that changed; the Notes line says who reads notes; the Care sentence is dropped where one piece of care is all there is; `details/check` focuses its h1 and sends a reader with no run back to the record.

## The record's own read (Millie Boyd)

- Refused: tab title "Client record — DoulaCloud"; "Clients", "We could not load this Client's record.", "Try again".
- No signal: "This record needs a connection. Check your connection, then try again.", "Try again".

## One side read refused, the others standing (Millie)

- Notes: "We could not load the notes." + "Try again"; the Add box and "Everyone who can open this record reads these notes. Clients never see them." stay. Header stands with its figures ("Owed $750.00").
- Activity: "We could not load the Activity." + "Try again". Header stands.
- Erase data: "We could not check whether Millie's data can be erased." + "Try again". Header stands.

## Millie's first screen (tab width)

"Clients | Millie Boyd | (585) 555-0142 | Start new work | Care: Birth, Active | Doula: Bethany Kroll and Priya Raman | Owed: $750.00 | Client since: Oct 2026 | [sections] | Care | Active since Oct 2, 2026 | Birth | Due Jan 1, 2027 (37 weeks) | Doula … | Contract Signed Oct 16, 2026 | Owed $750.00, due Dec 25". The Care sentence is not drawn (one piece of care).

## Notes, a refused add (Millie; nothing saved)

- Refused: "We could not add the note. Try again."; the box keeps its text; `aria-invalid="true"`; focus in the box.
- Foreign 500: the same words.
- No signal: "Adding a note needs a connection. Check your connection, then try again."
- Priya's walk: after an over-limit note is corrected to 4,000 characters, a visually hidden "You have 1000 characters too many" remains while the visible line says "0 characters remaining".

## A question page, a refused save (Millie's phone; nothing saved)

- No signal: title "Error: What is Millie's phone number? (optional) — DoulaCloud"; the error summary takes focus, "There is a problem / We could not save the phone number. Check your connection, then press Save again."; the same words on the field; the typed value kept; `aria-invalid="true"`. A refused save reads "We could not save the phone number. Try again." in the same places.

## No signal before anything is typed

- "Start new work" pressed on a record that had already loaded (Thalia Hargrove), every request rejected: title "Start new work — DoulaCloud"; "Start new work / This page needs a connection. Check your connection, then try again. / Try again / Back to the Client's record".
- Priya's walk (signed in as herself, 375 frame): the Clients list, a record already seen, a Change link and the search each say they need a connection; no raw error text.

## Find or add a Client

- "Hargrove": heading "20 matches", 20 results, then "5 more Clients match. Add a date of birth or a phone number to narrow it." No control shows the other five; the last control on the page is "Add a new Client".
- "a": 20 results, none erased. "Client": no result. "Erased": the two erased records.
- "Thalia Hargrove": one result; her record's Care reads "Waiting for approval / Birth / Asked by Priya Raman / Doula asked for Priya Raman / Asked Dec 11 / Approve or refuse".

## Erase

- Millie, as Renata: "Millie's data cannot be erased yet. Settle or void this Invoice first." and "$750.00 Invoice from Nov 20, 2026". No button.
- **The confirm step was not reached.** The seed adds an Owner with a second factor (Marguerite Ellison, a second Practice) and prints a session for her; the app refuses that session (`GET /api/staff/session` answers 401 "invalid session"), so nobody on this stack can open the Erase dialog. Its words can be read only from source (`EraseSection.svelte`).
- Dee (Admin, not an Owner) finds no Erase on a live record (her walk).

## Not gathered

- The BFF refusing an employed Doula (neither Owner nor Admin) the join. Lena, a contractor, opening the join page by address was returned to the record with no message and no join request sent (her walk).
- That a real Client who is not hers is refused to Lena: no other Client's id reached her browser; a made-up id gave "Page not found" and 404.
- The portal holding none of a note's words: source only (no portal handler reads `client_notes`).
- A keyboard pass over Millie's record: Dee's walk did not reach it this round.
- Priya's page against her responses: her walk has it (the Client's read carries no `can…` field while the page draws Change links and "Start new work"; notes carry `canChange` and `canRemove` and the page matches them).
- Console: no error in any walk; SvelteKit's `link_option_replaced` warning repeats (#3218).
