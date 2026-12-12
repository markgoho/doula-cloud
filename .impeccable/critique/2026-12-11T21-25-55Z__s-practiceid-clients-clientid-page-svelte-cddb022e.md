---
target_identity: "file:/home/mark/github/doula-cloud/.claude/worktrees/climb-2754-client-record/app/src/routes/practices/[practiceId]/clients/[clientId]/+page.svelte"
target_fingerprint: "sha256:e55e4b9d76535344799c3e8c2cc9cbc839b11a206f8372cac04f46c951ab8386"
target_path: /home/mark/github/doula-cloud/.claude/worktrees/climb-2754-client-record/app/src/routes/practices/[practiceId]/clients/[clientId]/+page.svelte
timestamp: 2026-12-11T21-25-55Z
slug: s-practiceid-clients-clientid-page-svelte-cddb022e
---
Method: round 2, the Client record and the pages under it at `3648d958` with a fresh seed. Three blind Opus graders, median per item (reports: `client-record-round-2/grader-A.md`, `-B.md`, `-C.md`). Priya (375×740 frame), Dee (tab width) and Lena (375×740 frame) walked at the same time, each signed in on its own loopback origin of the one stack (`client-record-round-2/walk-*.md`); the orchestrator's failure, slow and no-signal evidence is `client-record-round-2/evidence/evidence-pack.md`.

The browser was Claude in Chrome alone. Narrow widths were read in a same-origin frame; forced colors and the other theme were judged from source. A walker was a general-purpose agent told to use the browser alone: its blindness is by instruction, not by its tools.

Built between rounds 1 and 2: the care cards side by side, the loading state, focus after "Load more" and after a save, the Notes gates and names, the details count and run order, named Change links, the refused-save words, the search line's Doula on ended care, the date-part message, the two seed dates, the same-person and join pages, and the care-across-time drawing (variant A, the founder's choice of 2026-12-11).

## Usability 26/40 at the median (graders 21, 26, 28) · Craft 16/20 (15, 17, 17)

Medians: H1 2, H2 4, H3 4, H4 3, H5 1, H6 3, H7 1, H8 1, H9 3, H10 4. Craft: C1 4, C2 3, C3 4, C4 2, C5 3.

Round 1: 20/40 and 18/20. Baseline: 11/40 and 16/20.

Up: H1 1→2, H4 1→3, H9 1→3, H10 1→4, C3 3→4. Down: H8 3→1, C2 4→3, C4 3→2, C5 4→3. The care drawing is named by all three graders under H8 and C5; the cards past the fold and the header's split facts under C4.

Tasks: T1, T5 and T8 pass for all three. T9 and T12 pass for B and C; T7, T10 and T11 pass for C on what was verified. T2, T3, T4 and T6 fail for all three. A and B fail T6, T7, T10 and T11 for evidence the pack does not hold, not for what the screen does.

## Defects in today's code

1. **The join preview misstates the result** (all three): "Moves to the record kept: Nothing" above ten rows that each bring the closed record's value; the kept record's own values are never shown; "cannot be undone" sits under the radio and the button says "Continue". 5c.
2. **Alma's header puts the money beside the wrong care** (all three): "Owed $250.00, 339 days overdue" next to "Postpartum, Intake" and Charlene Boateng; the debt is the ended birth care's.
3. **Alma's Birth card runs past the first screen at 1280×800** (all three, measured in a frame): its Owed row at y805–835. T2, 6a.
4. **The care drawing** (all three): at 375 the "Postpartum" label is at 53% of the track while its mark is at 97%; at desk width the postpartum mark has no label; no forced-colors rule, so marks vanish there; the birth mark is about 1.6:1; it says nothing the sentence beside it does not. 8e, 8h, C5.
5. **The details run re-asks the given and family names** when only the preferred name is blank (all three). T3.
6. **After a phone-only Change the phone row is off screen** (top 1312 in a 945 window) (all three). T3.
7. **The older Nadine's line names only her last Doula** (all three). T4.
8. **Month 13 with Day 40 names and marks only the Month** (all three). 5g.
9. **Joanna's search line says "No care yet"** while her record says work is asked for (C; Priya's walk).
10. **"3 of 14 details given" sits over seven rows**: the other seven are on Practice questions (Dee's walk).
11. **The error line under the note box stays after the box is corrected** (Priya's walk).
12. **No header skeleton while the record loads**; the tab title is blank until it lands (B, C). 1a.
13. **The ended date is drawn twice in Alma's Care pane** (C). 8c.
14. **A fact's value is drawn at two near-identical sizes** in the header and a card (18.99px, 19.18px) (A, B). C2.
15. **The email and phone questions put the caption inside the h1**; the other questions do not (A).

By design, not a defect: a miss's "Add a new Client" quotes a name of two or more words and fills no box (#1716, #1758). The search page's own no-match copy must not promise a carry it does not make (C read it as promising one): check the line.

Not the app's: the unnamed 0×0 tab stop Dee's walk and grader A saw is a `div` the browser tool adds after the app's root (B, C).

## Evidence the pack did not hold (each fails or is unverified until gathered)

The duplicate stop on a phone collision (5b) on this build; the BFF refusing a Doula the join; Priya's page against her network responses (T6); Lena at Camille's address and her search POST refused (T7); an erased Client (none is reachable: the seed needs one a search finds) and the Erase confirm step (1d, T11); the care's standing and the Practice's name refused alone, and Change and "Start new work" with no signal (T10); the portal holding none of a note's words (T12); a search with more than 20 matches (9d).

## Findings that are not defects (filed, not built)

A text-message link beside the call link (4e, A: Alma's own note says texts reach her); the legal name and the next Visit on the person (4e, B and C); an empty Notes pane heavier than two lines (8d); the desk header's dead middle and the empty right two-thirds of the page (C4).
