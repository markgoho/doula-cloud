# Evidence pack: Client record baseline (2026-12-11)

Gathered by the orchestrator in Claude in Chrome, signed in as Renata Alvarez (Owner), 1920px tab, on commit `7ee75553` with a fresh seed. The method is the rubric's changelog entry of 2026-12-10: the tab's `window.fetch` is wrapped (SvelteKit's dev fetch calls it) to answer 500, to reject, or to hold two seconds, and the record is opened by a link each time. Quoted text is the `main` element's text.

**A caution on the 500 cases.** The wrap's 500 carries the body `{"error":"internal"}`, which is not the BFF's own error shape. Where the page drew that body word for word, the finding is that the page draws whatever message it is handed; whether the BFF's real 500 reads as a sentence was not tested.

The record reads four addresses as Renata: the Practice session, the Staff session, the Client (`/clients/{id}`), and erase eligibility (`/clients/{id}/erasure`).

| Case | What the page drew |
| --- | --- |
| The Client read answers 500 (Camille) | `main` holds only `{"error":"internal"}`. No heading, no link, no button, no way back inside `main`. |
| Erase eligibility answers 500 (Camille) | The record draws in full. No Erase part and no line saying it could not be read; nothing offers "Try again". |
| Every `/api/` answer held two seconds, record opened by a link, read at 300ms | The Clients list is still on screen (address and text unchanged). No skeleton, no `aria-busy`, no sign that anything is loading. The record replaces it when the read lands. |
| No signal (every request rejected, `navigator.onLine` false, `offline` event sent), record | `main` holds only "Failed to fetch". |
| No signal, `details/phone` | "Client details" then "Failed to fetch". |
| No signal, `clients/search` | The search form draws as usual, with no word about a connection. (A search was not submitted.) |
| No signal, `engagement-requests/new` | "Start new work" then "Failed to fetch". |
| Save refused (500 on the write), Dana's phone, reached by the record's Change | The page stays on the question. "There is a problem" then `{"error":"internal"}`, in the error summary, which takes focus. The typed value "(585) 555-0199" is kept in the box. No message on the field itself. |
| The phone question as it opens (Dana) | The box shows `5855550163`; the record shows "(585) 555-0163". Focus on arrival is on `body`, not the box. |
| `details/phone` opened at its address, not by Change | It is "Step 4 of 7" of a seven-step run and its button is "Continue", which goes on to "Step 5 of 7 · Address". |
| Erase, as Renata with no second factor, Dana (no care, no Invoice) | Last part of the page, after History: "Erase Dana's data. You need two-factor authentication before you can erase Dana's data." and the link "Set up two-factor authentication". No destructive button. |
| Erase, Camille (an unsettled Invoice) | Not read: the text gathered stopped at History. A grader reads it on the page. |

Not gathered, and to be marked unverified, not failed:
- The erase confirm step with both conditions met: the demo Practice has no Owner with a second factor (the Auth emulator has no TOTP).
- Colette Brandvold's erased record: her id was not found from the screen (an erased Client is in no list and no search). A grader who finds a way to it from the screen says so.
- A removed Staff member's name in History: none is seeded.

## Seeded Clients (this stack; ids change on every start)

Practice `/practices/b78f86b4-38f5-4c96-abf5-62f6d8fb3202`. Client record at `<practice>/clients/<id>`.

| Client | id |
| --- | --- |
| Camille "Millie" Boyd | `077bbdc1-6ac8-4ae8-9200-34f5c7d5f97d` |
| Alma Sutherland (came back) | `dcf7e092-6ab8-4244-9cf3-016311c11f19` |
| Dana Pruitt (no care, phone only) | `9defa5e4-4737-481f-adbb-551ac49e7b11` |
| Priscilla Okoye (no care, email only) | `35931eb8-9062-4615-8cb1-7bd985a543d5` |
| Joanna Ferreira (two waiting requests) | `1da85bde-e5ee-4539-8fff-0de099c47975` |
| Lucia Montague (refused, withdrawn, approved) | `52f4caf6-9bda-45c1-bd81-539576c7281e` |
| Rosalind Quigley (joined from two records) | `acbbb39b-a109-4365-aca0-40ef3627dc73` |
| Nadine Pereira | `437d7f87-2520-4148-8c14-49a3a780be68` and `8309b283-6d73-4d2b-acdb-ae538e2d527d` |
| Mira Castellanos (a loss) | `fae8bdc0-32cd-4b52-a7d1-c9534acb907a` |
| Morgan Grier (Lena's) | `0c34854a-010c-4152-90c2-038e6e300615` |
| Evangeline "Zuri" Rutherford | `4ff2f0e3-39c3-4f5f-8f80-01a0174b411e` |

The walks ran on the stack before this one, so the ids in the walk logs differ; the people and what the walks did are the same seed, and what a walk changed (Priscilla's request, Joanna's withdrawn request, Dana's details) is not on this stack.

## How the walks were made

Each walker was a general-purpose agent told to use the browser alone and to read no file; its blindness is by instruction, not by its tools. Priya and Lena walked in a 375×740 same-origin frame; Dee at the tab's width (1920). Lena's Part 2 is the orchestrator's typed-address checks, run in her session.
