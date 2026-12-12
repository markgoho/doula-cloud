# Evidence pack, Client record, round 3

Gathered by the orchestrator on the round-3 build (branch tip `68781810`), signed in as Renata Alvarez at `http://localhost:5773`, tab 1568×945, dark theme, 2026-12-11. A response was replaced in the page (`window.fetch` wrapped) to make a read or a save fail: "refused" is an HTTP 500 with the BFF's body `{"error":{"code":"INTERNAL","message":"internal"}}`; "no signal" is a rejected fetch (`TypeError: Failed to fetch`); "held" is the real response delayed 2 seconds. Words in quotes are the screen's. Where this pack says a reading is from round 2, the code behind it did not change between the rounds.

Seeded Clients this round (Practice `ca6a9820`): Millie (Camille) Boyd `40513390`, Alma Sutherland, Rosa (Rosalind) Quigley (search "Rosalind"), Dana Pruitt, Priscilla Okoye, Joanna Ferreira, Lucia Montague, Nadine Pereira (two), Morgan Grier, and two erased Clients (search "Erased"). The walkers changed state: Dana has a date of birth, email, address and the phone (585) 555-0199; Priscilla has a waiting postpartum request; Joanna's birth request is withdrawn; Lena's note stands on Morgan.

The care drawing of round 2 is removed (the founder's decision of 2026-12-11): the sentence carries which care came first and how long between.

## What the record reads

Opening Millie's record sends these reads: `practices/ID/session`, `staff/session`, `practices/ID/staff`, `practices/ID/clients/ID`, `…/clients/ID/activity`, `…/clients/ID/notes`, `…/clients/ID/erasure`. There is no separate read for the care's standing or for the Practice's name: the care's facts and the owed figures come in the Client's own read, and the Practice's name comes with the session. So "the care's standing refused alone" and "the Practice's name refused alone" are not states this page has.

## The record's own read

- Refused: tab title "Client record — DoulaCloud"; "← Clients", "We could not load this Client's record.", "Try again".
- No signal: "This record needs a connection. Check your connection, then try again.", "Try again". (Round 2.)
- The session read refused: the app's own error page, "Sorry, there is a problem / Something went wrong on our end, not because of anything you did. Try again in a few minutes. / Go to your Practice overview". This is the Practice shell's, not this screen's.

## Loading (the Client's reads held 2s, opened from the Clients list)

- At 350ms: tab title "Client record — DoulaCloud"; no h1 yet; "Start new work" not drawn; one `aria-busy` block holding the header's and the pane's places; the section list's top at y441.
- Landed: title "Millie Boyd — DoulaCloud"; the section list's top at y441 (no movement).
- The builder's spec measures under 0.1px of movement for a Client with an overdue badge and for two pieces under way, at the wide layout.

## One side read refused (Millie)

- Notes: "We could not load the notes." + "Try again"; the Add form and the visibility line stay. Activity: "We could not load the Activity." + "Try again". Erase data: "We could not check whether Millie's data can be erased." + "Try again". The header and Care stand with their figures; none reads zero. (Round 2; code unchanged.)

## No signal, before anything is typed (as Renata; Priya's walk reached only the Clients list in this state)

- A Change link from Details (every read rejected): tab title "Client details — DoulaCloud"; "Client details / This page needs a connection. Check your connection, then try again. / Try again / Back to the Client's record". No raw error.
- "Start new work" from Priscilla's record (every read rejected): the record's own failure page showed instead, "We could not load this Client's record." + "Try again" (the navigation re-read the record, which was rejected). Not gathered: the request page's own no-signal words.
- Find a Client, after the browser's `offline` event: "This page needs a connection. Check your connection, then try again." above the form, before anything is typed; the form stays usable. Before the event fires (fetch rejected but the browser still reporting online) the page says nothing until a search is tried.
- Clients list (Priya's walk): "Your Clients did not load." + "Try again".

## Notes, a refused save

- A 500 with a body the BFF does not send: "We could not add the note. Try again."; the box keeps its text; `aria-invalid="true"`. No signal: "Adding a note needs a connection. Check your connection, then try again." (Round 2; code unchanged.)
- Priya's walk this round: both field errors clear as the note is corrected.
- Renata has Remove on every note and Change on her own; accessible names are "Change the note <author> wrote on <day>" and "Remove the note <author> wrote on <day>". (Round 2.)
- Portal: not walked. Source (round 1): only `api/internal/client/` reads `client_notes`; no portal handler does.

## Activity (Rosa Quigley) (round 2; code unchanged)

- Summary and the join's entry give the same day. "Load more" refused: entries kept, "We could not load more Activity.", "Try again" holds focus. Answered: focus moves to the first new entry.

## A question page, a refused save (round 2; the words' code is unchanged)

- Stays on the question; title "Error: …"; the error summary takes focus; "We could not save the phone number. Try again." in the summary and on the field; the typed value kept; `aria-invalid="true"`. No signal: "…Check your connection, then press Save again."

## Erase

- Millie (an unsettled Invoice): "Millie's data cannot be erased yet. Settle or void this Invoice first." and the Invoice named, "$750.00 Invoice from Nov 20, 2026". No button.
- Priscilla (nothing owed), as Renata, who has no second factor: "You need two-factor authentication before you can erase Priscilla's data." with a link "Set up two-factor authentication". No button.
- The confirm step could not be reached: no demo Staff member has a second factor. Its words are from source (`+page.svelte`, the Erase dialog) and round 1's reading; a grader may read the source for them.
- Dee (Admin, not an Owner) is drawn no erase control (her walk, goal 12).

## An erased record (search "Erased")

- Find a Client lists two: "Erased Client / Erased Dec 2, 2026" and "Erased Client / Erased Dec 11, 2026".
- The record: tab title "Erased Client — DoulaCloud"; h1 "Erased Client"; header "Record: Erased Dec 2, 2026", "Client since: Nov 2026"; sections Care, Details, Practice questions, Notes, Activity (no Erase data).
- Care: "No care yet." Details: every row reads "Erased", with no Change; but the row "Portal invite" reads "Not invited. Add an email address first." Practice questions: every answer "Erased". Notes: "No notes." with no Add form and no buttons. Activity: "Dec 2, Data erased on request, Renata Alvarez, 11:15am" and "Nov 1, Record added, Renata Alvarez".
- No call link, no "Start new work", no Change, no Add.

## Find a Client

- "Priscilla Okoye": "Client since Dec 2026 · Postpartum asked for, waiting for approval". (Priya's walk saw the line still read "No care yet" straight after she sent the request, in a results list drawn before it.)
- Round-1 readings that still stand: a running search says "Searching…" with `aria-busy`; a refused search says "We could not search. What you typed is kept. Try again."
- Lena's walk: her search POST is refused 403, "You contract for this Practice, so you cannot search its Clients…".

## Not gathered

- The BFF refusing a Doula the join (5c): no walker is a Doula who is neither Owner nor Admin with a reason to try; source has the rule.
- A search with more than 20 matches (9d).
- Priya's page against her network responses was gathered in part (her walk, goal 10): the Client's read carries no `can…` field; notes carry `canChange` and `canRemove`.
- Console: no error in any walk; SvelteKit's `link_option_replaced` warning repeats (8 times in Dee's walk).
