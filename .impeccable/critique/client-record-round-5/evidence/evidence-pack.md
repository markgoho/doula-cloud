# Evidence pack, Client record, round 5

Gathered by the orchestrator on the round-5 build (branch tip `9d1af7f7`), dark theme, 2026-12-11, on a fresh seed and **before any walker started**, so no walker's writes are in it. Every reading was taken on this build; nothing is carried from an earlier round. As Renata at `http://localhost:5773` unless a line names another session. A response was replaced in the page (`window.fetch` wrapped): "refused" is an HTTP 500 with the BFF's body `{"error":{"code":"INTERNAL","message":"internal"}}`; "foreign" is a 500 with a body the BFF does not send; "no signal" is a rejected fetch; "held" delays the answer 2 seconds. Role-bound readings (Priya, Lena, Marguerite) are real requests in that person's own session, nothing replaced. Words in quotes are the screen's. Buttons were pressed by script, so a focus reading after a press is given only where it is the app that moved focus.

Seed: the Clients of earlier rounds, 25 Clients whose family name is Hargrove, Odette Fairweather typed twice (a true duplicate, not yet joined when this was read), and a second Practice whose Owner, Marguerite Ellison, has a second factor.

## Built since round 4

The Client's read serves `can` (`changeDetails`, `startWork`, `join`), each from the rule its own action enforces, and the record draws Change links, "Add details", "Start new work" and "Find the other record" from it; "Add details" goes once all seven are given; the saved line names a changed name field as Activity does ("Preferred name saved."); the hidden note count updates the moment the limit is crossed; the Notes line reads "Everyone at this Practice reads these notes, the Owner too. Clients never see them."; "Note added." is scrolled into view; join pages name "Record kept" and "Record closed" each with when it was added and its care, show the result before the choice, say "This cannot be undone." before the choice, and a reader sent back is told why; "Find the other record" opens with the name filled in; search has a cursor, "20 of 25 matches" and "Show more"; Activity's suffix reads "(on the record that was closed)". The rubric's T4 was amended to #1716 (a searched name of two or more words is never split and reaches no box).

## What the record reads (Millie Boyd, opened from the Clients list)

`GET clients/ID`, `GET clients/ID/activity`, `GET clients/ID/notes`, `GET clients/ID/erasure`. The care's standing, the Doulas and what is owed arrive in `clients/ID` itself; there is no separate read for them. The Practice's name comes from the layout's `GET practices/ID/session`, read once for every page.

## Loading (Millie's reads held 2s)

- At 500ms: `role="status"` "Loading the Client", no h1, the back link "Clients" drawn; main is 832px tall and the section list's slot sits at y441.
- Settled: h1 "Millie Boyd"; main 832px; the section list at y441. Nothing moved.

## The record's own read

- Refused: tab title "Client record — DoulaCloud"; "Clients", "We could not load this Client's record.", "Try again".
- No signal: "This record needs a connection. Check your connection, then try again.", "Try again".

## One side read refused, the others standing (Millie)

In each, the h1 and the header's figures stand ("Owed $750.00"); nothing reads as zero or "Nothing owed".

| Read | Refused | No signal |
|---|---|---|
| Notes | "We could not load the notes." + "Try again"; the Add box and the who-reads line stay | "This page needs a connection. Check your connection, then try again." + "Try again" |
| Activity | "We could not load the Activity." + "Try again" | "We could not reach the service. Check your connection and try again." + "Try again" |
| Erase data | "We could not check whether Millie's data can be erased." + "Try again" | the same words as refused (no connection wording) |
| The Practice's session (its name) | The whole page becomes "Sorry, there is a problem / Something went wrong on our end, not because of anything you did." This is the layout's guard for every page, not the record's | The record stands whole |
| Staff list, Doula counts | The record stands whole | The record stands whole |

The three no-signal lines differ in wording from one section to the next.

## No signal before anything is typed

"Start new work" pressed on a loaded record, every request rejected: title "Start new work — DoulaCloud"; "Start new work / This page needs a connection. Check your connection, then try again. / Try again / Back to the Client's record".

## Notes (Millie; nothing saved)

- Count: 5,000 characters, hidden text "You have 1000 characters too many"; cut to 4,000, 200ms later hidden "You have 0 characters remaining", the same as the visible line; 3,990, hidden "You have 10 characters remaining".
- Add refused: "We could not add the note. Try again."; text kept; `aria-invalid="true"`. No signal: "Adding a note needs a connection. Check your connection, then try again."

## Activity, "Load more" (Rosalind, 60 entries shown)

- Refused: "We could not load more Activity." + "Try again"; the 60 entries stay.
- No signal: "We could not reach the service. Check your connection and try again." + "Try again"; entries stay.
- Allowed: 80 entries, and "Load more" is gone.

## A question page, a refused save (Millie's phone; nothing saved)

- Refused: title "Error: What is Millie's phone number? (optional) — DoulaCloud"; summary "There is a problem / We could not save the phone number. Try again."; value kept; `aria-invalid="true"`.
- No signal: "We could not save the phone number. Check your connection, then press Save again."; the same.

## Find or add a Client

- While a search is held: the button reads "Searching…" with `aria-busy="true"`.
- "Hargrove": heading "20 of 25 matches"; 20 results; "5 more Clients match. Add a date of birth or a phone number to narrow it."; "Show more"; then "None of these is the right Client?" and "Add a new Client".
- "Show more" refused: "We could not show more Clients. The ones above are kept. Try again."; the 20 stay; the button stays. No signal: "We could not reach the service. Check your connection and try again."; the 20 stay.
- "Show more" allowed: heading "25 matches", 25 results, no "Show more"; focus on the heading; nothing in the address.
- A search refused: "We could not search. What you typed is kept. Try again."; the Name box keeps "Boyd". A foreign 500: the same words. No signal: "We could not reach the service. Check your connection and try again."; the box keeps its text.
- "Erased": two results, "Erased Client / Erased Dec 11, 2026" and "Erased Client / Erased Dec 2, 2026".

## An erased record (from "Erased")

"Find or add a Client | Erased Client | Record: Erased Dec 11, 2026 | Client since Nov 2026 | Care, Details, Practice questions, Notes, Activity | Care | Intake since Nov 21, 2026 | Postpartum | Doula Aditi Sundaram | Contract Voided by erasure | Owed Nothing owed". Controls drawn: the back link, the five section links, the care's link. No Change, no "Start new work", no Erase section.

## Erase

- Millie, as Renata: "Millie's data cannot be erased yet. Settle or void this Invoice first." and "$750.00 Invoice from Nov 20, 2026". No button.
- **The confirm step, as Marguerite Ellison (Owner with a second factor) on her Client Corinne Delacroix**, at `http://owner.localhost:5773`:
  - Section: "Erase data | Erasing removes Corinne's name, contact details, date of birth and answers to your Practice's questions for good. It cannot be undone. | Erase Corinne's data".
  - Dialog: "Erase Corinne's data | Warning | This permanently erases Corinne's name, email, phone, address, date of birth and answers to your Practice's questions. Contracts not yet signed are voided. Corinne's work, signed Contracts, Invoices and Visits stay in your Practice's financial and clinical record. Stripe cannot erase a payment record until 90 days after its Invoice. Messages keep their words as written, even where they name Corinne. This cannot be undone. | Cancel | Erase Corinne's data".
  - Focus opens on "Cancel". Cancel closes the dialog and focus returns to the "Erase data" heading.
  - The dialog does not mention the Client's notes, which erasure deletes (`notes_erase.go`).
- Round 4's pack said the app refused Marguerite's session. That was wrong: the tab already held a session that script could not replace. On a clean origin the seed's session is accepted.
- Not gathered: Renata's "a second factor is needed" line. Every Client of hers that was opened has another block first.

## The join, read before anyone joined (the two Odette Fairweathers)

- On the Dec 2026 record, Details ends: "Same person as another record? | If Odette is already in DoulaCloud under another record, the two can be joined into one. Joining cannot be undone. | Find the other record".
- "Find the other record": "Find the record that is the same person as Odette Fairweather."; the Name box holds "Odette Fairweather"; the name is not in the address. Search gives one result: "Client since Jul 2026 · Birth care is active with Rowan Petrosyan".
- The join page, title "Is this the same person as Odette Fairweather? — DoulaCloud": "Nothing has been saved yet. Here is what joining the two records would do. This cannot be undone. | Record kept: Odette Fairweather, Client since Jul 2026, birth care with Rowan Petrosyan | Record closed: Odette Fairweather, Client since Dec 2026, no care yet | Odette Fairweather's details after the join | The kept record's details stay. The other record only fills in what the kept record leaves blank. | Given name: Stays Odette | Family name: Stays Fairweather | Date of birth: Stays Apr 9, 1991 | Email address: Not set → odette.fairweather@sim.doula.cloud | Phone number: Stays (585) 555-0147. (585) 555-0188 on the other record is not kept. | Care provider: Stays Dr. Lena Oyelaran, Strong Midwives | How you found us: Not set → A friend | Added from the other record: None | Each Activity entry stays labeled with the record it was written on. Any Credits already spent stay spent. | Yes, join the two records into one / No, these are different people (Keeps both records as they are.) | To keep a value that is not kept, change that detail on the kept record first, then join the two records."
- The button reads "Continue" until a choice is made, then "Join the two records" or "Keep both records".

## Priya (employed Doula), her own session at `http://127.0.0.1:5773`

- Her read of Millie: `can` = `{changeDetails: true, startWork: true, join: false}`. Her page draws 15 Change links and "Start new work", and draws no "Find the other record", no Erase section and no "Erase data" section link. The page matches the read.
- A join posted in her session for two Hargroves that share no email, phone or date of birth: `merge-preview` 403 and `merge` 403, "Only an Owner or an Admin can join two records that share no name, email address, phone number or date of birth. Ask one of them to join these." Both records were still there afterward.
- Joanna Ferreira: "Care: Birth and postpartum asked for"; two waiting requests, each with its own button, "Withdraw the postpartum request" and "Withdraw the birth request"; each reads "Asked by Priya Raman" with its day. (Withdrawing one is in Priya's walk.)
- Lucia Montague: "Refused Nov 22, 2026 | Birth | Asked by Priya Raman | Refused by Renata Alvarez | Reason: Her due date is past the four months we take bookings for. Ask again in the new year." (the reason is Renata's typed words).

## Lena (contractor Doula), her own session at `http://lena.localhost:5773`

- Camille (Millie) Boyd, a real Client she holds no attachment for: `GET clients/ID` 404 "client not found"; `/notes` 404; `/activity` 404; `/erasure` 403 (owner only). At the address the page reads "Page not found | Check the web address is correct, or the page may have been removed."
- A search posted in her session: 403, "You contract for this Practice, so you cannot search its Clients. Work reaches you as an Offer." The search page draws no box: "Work at this Practice reaches you as an Offer, so there is no Client to search for or add here. To take on Clients of your own, set up a Practice."
- Her Clients list read holds two Clients. Her read of Morgan Grier: `can` = `{changeDetails: true, startWork: false, join: false}`, and no owed, fee or invoice field. Her page draws Change links, no "Start new work", no Find link, no Erase, and no "$" anywhere in main.

## The portal and a note's words

No portal handler reads notes: the only non-test Go files that name the `client_notes` table are `client/notes.go` (Staff routes), `client/merge.go`, `client/merge_plan.go` and `client/notes_erase.go`. Camille's portal was not opened (her sign-in link is good for 15 minutes and had lapsed).

## Where Priya's walk and this pack disagree on no signal

Priya's walk (goal 10) reads "We could not load this Client's record." and "We could not load this page. Try again." with the network cut, where this pack reads "This record needs a connection…" and "This page needs a connection…". The walk rejected the frame's fetch with a `TypeError` made in the parent window, not in the frame, so inside the app it is not an instance of the frame's own `TypeError` and the app takes it for a refusal, not a lost connection. A browser's own failed fetch raises the frame's `TypeError`, which is what this pack's readings used (the wrap ran in the app's own window). Read the pack's words for the no-signal case; the walk's readings show the refused wording.

## Left to the walks

A keyboard pass over Millie's record (Dee); Priya's no-signal checks in a 375 frame; withdrawing one of Joanna's requests (Priya); the join itself (Dee).
