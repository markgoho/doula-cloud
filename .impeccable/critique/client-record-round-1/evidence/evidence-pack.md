# Evidence pack: Client record round 1 (2026-12-11)

Gathered by the orchestrator in Claude in Chrome, signed in as Renata Alvarez (Owner), 1568px tab, on commit `11c65496` with a fresh seed. The method is the rubric's changelog entry of 2026-12-10: the tab's `window.fetch` is wrapped to answer 500, to reject, or to hold two seconds, and each page is opened by a link from the Clients list. Quoted text is the `main` element's text.

**Two shapes of 500.** Where a row says "500 (BFF shape)" the wrap answered `{"error":{"code":"INTERNAL","message":"…"}}`, the shape the BFF's own refusals carry. Where it says "500 (foreign body)" it answered `{"error":"internal"}`, which no BFF handler sends; it stands in for a proxy's or a host's error page.

The record reads, as Renata: the Staff session, the Client (`/clients/{id}`), its Activity (`/activity`), its notes (`/notes`), and erase eligibility (`/erasure`).

| Case | What the page drew |
| --- | --- |
| The Client read answers 500 (foreign body), Camille | The back link "Clients", then "We could not load this Client's record." and a "Try again" button. The browser tab's title is " — DoulaCloud" (no words before the dash). |
| The Client read is rejected (no signal), Camille | "Clients", then "This record needs a connection. Check your connection, then try again." and "Try again". Pressing "Try again" with the network back draws the record. The tab's title is " — DoulaCloud". |
| The notes read answers 500 (foreign body), Alma, Notes open | The header and section list stand. Notes shows "Add a note", "Only Staff at this Practice see notes. The Client never does.", "Add note", then "We could not load this page. Try again." and a "Try again" button. |
| The Activity read answers 500 (foreign body), Alma, Activity open | The header stands. Activity shows "We could not load the Activity." and "Try again". |
| Erase eligibility answers 500 (foreign body), Camille, Erase data open | "We could not check whether Millie's data can be erased." and "Try again". No button that erases. |
| Every `/api/` answer held two seconds, record opened by a link, read at 300ms | `main` holds "Clients" and "Start new work" and one element with `aria-busy="true"`. The Client's name is not yet drawn; the "Start new work" link is. |
| No signal (every `/api/` request rejected), `details/phone`, Dana | "Client details", "This page needs a connection. Check your connection, then try again.", "Try again", "Back to the Client's record". |
| No signal, `engagement-requests/new`, Dana | "Start new work", "This page needs a connection. Check your connection, then try again.", "Try again", "Back to the Client's record". |
| No signal (`navigator.onLine` false, `offline` event sent, every request rejected), `clients/search` | The search form draws as usual: "Find a Client", the hint, the boxes and "Search". No word about a connection before anything is typed. (A search was not submitted.) |
| No signal, same way, the record | As the rejected read above. |
| A note's save answers 500 (BFF shape), Alma | The typed text stays in the box. The box is `aria-invalid="true"` and its description reads "Only Staff at this Practice see notes. The Client never does." then "We could not add the note. Try again." Focus is in the box. |
| A note's save answers 500 (foreign body), Alma | As above, but the line on the field reads "Adding a note needs a connection. Check your connection, then try again." The network was up. |
| Erase, Camille (an unsettled Invoice) | "Millie's data cannot be erased yet. Settle or void this Invoice first." then a link "$750.00 Invoice from Nov 20, 2026". No button that erases. |
| Erase, as Renata with no second factor, Dana (no care, no Invoice) | "You need two-factor authentication before you can erase Dana's data." and the link "Set up two-factor authentication". No button that erases. Erase data is the last row of the section list and is not in the header. |
| Notes as Renata (Owner), Alma, three seeded notes | "Remove" on each of the three; "Change" on one, the note Renata wrote. The three Remove buttons have the same accessible name, "Remove"; none names its note. |
| Activity, Alma, after Priya's walk | "Today: Note removed, Priya Raman, 1:47pm. Note changed, Priya Raman, 1:47pm. Note added, Priya Raman, 1:46pm. Nov 30: Note changed, Renata Alvarez, 3:05pm. Nov 29: Postpartum work approved, Dee Whitlock, 2:10pm. Postpartum work asked for, Priya Raman, 11:10am. Nov 28: Note added, Renata Alvarez, 9:30am. Aug 13: Note added, Dee Whitlock, 1:25pm. Nov 30, 2025: Note added, Aditi Sundaram, 4:10pm. Oct 12, 2025: Birth work approved, Renata Alvarez, 10:00am. Record added, Renata Alvarez, 9:40am. Birth work asked for, Priya Raman, 7:00am." No entry holds a word of any note. |
| Console, the record opened at its address (Camille, Dana, Morgan) | No error or exception (the walkers' readings, after a reload). |

## A defect found while gathering, and what was done about it

**One Client's record drawn under another Client's address.** With Alma's record open, a link straight to Camille's record (no other page between) changed the address to Camille's and left Alma's name, header, sections and details on screen; the tab's title still read "Alma Sutherland". The same happened with a failed read: Camille's "needs a connection" screen stayed on screen at Alma's address until "Try again" was pressed. Cause, from source: the record reads its Client once, when the page mounts (`+page.svelte`, `onMount`), and SvelteKit keeps the page mounted when only `clientId` changes. The record's own forward from a joined-away record to the one it was joined into (`goto` in that same `onMount`) takes this path.

This was fixed before the graders read the screen, by keying the pages under `clients/[clientId]` on the Client id. The three walks were made before the fix; none of them took a record-to-record link.

## Not gathered, and to be marked unverified, not failed

- **A refused save on `details/phone`.** The script that drove it failed before pressing Save. Dee's walk saved the phone on the real path (4 acts, the question opened showing the number); the refused case is not evidenced this round.
- **Nothing of a note on the portal, in the browser.** Camille's sign-in link was spent on an origin the portal does not serve. From source instead: `client_notes` is read only inside `api/internal/client/` (`notes.go`, `notes_erase.go`, `merge.go`, `merge_plan.go`); no portal package and no file under `app/src/routes/portal` names a note.
- **The erase confirm step with both conditions met:** the demo Practice has no Owner with a second factor (the Auth emulator has no TOTP).
- **Colette's erased record:** an erased Client is in no list and no search, so her id was not found from the screen.
- **A removed Staff member's name in Activity or on a note:** none is seeded.

## Seeded Clients (this stack; ids change on every start)

Practice `/practices/edb55dfa-8b77-4acd-b682-e57c796c65f0`. Client record at `<practice>/clients/<id>`. The graders' stack is this one, restarted or not as the brief's header says; if an id here opens "Page not found", find the Client by name on Find a Client.

| Client | id |
| --- | --- |
| Camille "Millie" Boyd | `99c57d1f-bb86-42c5-a6a7-cb09c0332c3e` |
| Alma Sutherland (came back) | `f2347c03-8b95-4834-bcdc-6deffe04877b` |
| Dana Pruitt (no care; Dee's walk filled details in) | `ee5abb92-e271-4fbe-9590-a07aaf1a82b9` |
| Priscilla Okoye (no care) | `61b90c65-5738-4936-afdc-ecb3e35d299d` |
| Joanna Ferreira (two waiting requests before Priya's walk) | `23efe4ba-8cf9-4af0-8f40-47c53a0fbd0f` |
| Lucia Montague (refused, withdrawn, approved) | `7b24ea98-6758-4c97-9a9e-50f4a37570c0` |
| Rosalind Quigley (joined from two records) | `f93cf790-b90e-4394-aeec-1faee6cb5851` |
| Nadine Pereira | `161707f4-d2c9-4109-83dd-45345f7c4407` (two pieces of care) and `19fd99f2-74e1-4e81-a0eb-c99ad12d8bad` |
| Morgan Grier (Lena's) | `5ce388e4-0b31-47d4-aaf4-4fc3653c9deb` |

## How the walks were made

Each walker was a general-purpose agent told to use the browser alone and to read no file; its blindness is by instruction, not by its tools. The three walked at the same time, each signed in on its own loopback origin of the one stack (`127.0.0.1`, `dee.localhost`, `lena.localhost`), so each held its own session; they shared one database, and what one wrote another could read. Priya and Lena walked in a 375×740 same-origin frame; Dee at the tab's width. Lena's Part 2 is typed-address and same-origin request checks, run in her session.
