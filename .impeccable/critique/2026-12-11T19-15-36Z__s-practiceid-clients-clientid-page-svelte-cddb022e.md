---
target_identity: "file:/home/mark/github/doula-cloud/.claude/worktrees/climb-2754-client-record/app/src/routes/practices/[practiceId]/clients/[clientId]/+page.svelte"
target_fingerprint: "sha256:10e768769269e3fa8d1c4f15653bd7b8ebc547e2087efc19e8ec38cabb8a21a6"
target_path: /home/mark/github/doula-cloud/.claude/worktrees/climb-2754-client-record/app/src/routes/practices/[practiceId]/clients/[clientId]/+page.svelte
timestamp: 2026-12-11T19-15-36Z
slug: s-practiceid-clients-clientid-page-svelte-cddb022e
---
Method: round 1, the Client record and the pages under it at `11c65496` with a fresh seed, plus one fix made between the walks and the grading (below). Three blind Opus graders, median per item (reports: `client-record-round-1/grader-A.md`, `-B.md`, `-C.md`). Priya (375×740 frame), Dee (tab width) and Lena (375×740 frame) walked at the same time, each signed in on its own loopback origin of the one stack (`client-record-round-1/walk-*.md`); the orchestrator's failure, slow and no-signal evidence is `client-record-round-1/evidence/evidence-pack.md`.

The browser was Claude in Chrome alone. Narrow widths were read in a same-origin frame; forced colors and the other theme were judged from source. A walker was a general-purpose agent told to use the browser alone: its blindness is by instruction, not by its tools.

**Fixed between the walks and the grading.** A link straight from one Client's record to another's left the first Client on screen under the second's address (the record read its Client once, on mount). The pages under `clients/[clientId]` are now keyed on the Client id. No walk took that path.

## Usability 20/40 at the median (graders 21, 17, 22) · Craft 18/20 (18, 16, 17)

Medians: H1 1, H2 4, H3 4, H4 1, H5 1, H6 3, H7 1, H8 3, H9 1, H10 1. Craft: C1 4, C2 4, C3 3, C4 3, C5 4.

Baseline: 11/40 and 16/20.

Tasks: T1, T7 and T12 pass for all three. T6 and T11 pass for A (C passes T11 on what was verified), T8 for A and C. T2, T3, T4, T5, T9 and T10 fail for all three.

## Defects in today's code

1. **Alma's second piece of care is below the fold at 1280×800** (all three): the care cards stack in one column. T2.
2. **The details run never asks a blank preferred name** (all three). T3.
3. **"N of 11 details given" miscounts** (A, C; both walkers): 1 where three are filled, 4 where six are.
4. **The ended Nadine's search line names no Doula** (all three), so two people of one name are not told apart. T4.
5. **"Millie Boyd" answers "Matched the name" with nothing after it** (C; Dee's walk).
6. **A miss's "Add a new Client" quotes the typed name and leaves the boxes empty** (all three).
7. **Rosalind's join has two days**: the summary says Dec 11, the entry sits under Dec 9 (all three). T5.
8. **An erased record offers "Add a note"**, which the BFF refuses (B). T11.
9. **A 500 with a body the BFF does not send reads "needs a connection"** on a note's save (all three, from the pack).
10. **With no signal, Find a Client says nothing before a search** (all three). T10.
11. **A failed read leaves the tab's title blank** (A; the pack).
12. **Keyboard** (all three, in parts): after Save, focus is on the saved line 206px above the window; an unnamed tab stop follows the last care link; "Load more" drops focus to the body; the Change link focused after Back shows no ring. T9.
13. **Every note's Remove and every row's Change has the same accessible name**; the remove dialog does not say which note (A, B).

## Failed for want of evidence in the pack, not for a known defect

1a and 1b (skeletons, layout shift), 1g (console on the nine pages and after saves), 5b and 5c (the duplicate stop and the join), 9b (a refused "Load more"), 9e (a refused search), and T6's comparison against Priya's network responses. Round 2's pack gathers each.

## Smaller

"Owed" in the header and "Owes" on each piece of care; ended care reads "71 weeks postpartum"; each piece of care shows its start day twice; the call link names the whole name where the naming rule gives the first; a bad date does not say which part is wrong; the empty Notes line says "when care starts again"; `details/email` does not say what the address is used for; Activity says "and 7 more"; "Client since Dec 2026" beside care under way since October (Lena's walk); the menu stays open over the page at 375 after an item is pressed (Priya's walk); the Clients list comes back with "Mine" on.

## Expected and missing (before reading the brief), not in the Category baseline

An allergy or alert line at the top of the record; documents on the person; tags; archive apart from Erase (judged an unsound decline by A and B for a reader Jane has trained); a message link from the person's record; the given name near the title when the preferred name differs.

## Unverified (not counted)

The erase confirm step (no Owner with a second factor); a refused save on `details/phone`; nothing of a note on the portal, in the browser (from source, only `api/internal/client/` reads `client_notes`); a removed Staff member's name; the search over 20 matches.
