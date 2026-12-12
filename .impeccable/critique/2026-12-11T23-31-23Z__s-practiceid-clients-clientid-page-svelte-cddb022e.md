---
target_identity: "file:/home/mark/github/doula-cloud/.claude/worktrees/climb-2754-client-record/app/src/routes/practices/[practiceId]/clients/[clientId]/+page.svelte"
target_fingerprint: "sha256:b5e3cabf726d65fcaedb3478ac638aa30d5d01c9f099448bb063eae62625e90a"
target_path: /home/mark/github/doula-cloud/.claude/worktrees/climb-2754-client-record/app/src/routes/practices/[practiceId]/clients/[clientId]/+page.svelte
timestamp: 2026-12-11T23-31-23Z
slug: s-practiceid-clients-clientid-page-svelte-cddb022e
---
Method: round 3, the Client record and the pages under it at `68781810` with a fresh seed. Three blind Opus graders, median per item (reports: `client-record-round-3/grader-A.md`, `-B.md`, `-C.md`). Priya (375×740 frame), Dee (tab width, with a 1280×800 frame for Alma) and Lena (375×740 frame) walked at the same time, each signed in on its own loopback origin of the one stack (`client-record-round-3/walk-*.md`); the orchestrator's failure, slow and no-signal evidence is `client-record-round-3/evidence/evidence-pack.md`.

The browser was Claude in Chrome alone. Narrow widths were read in a same-origin frame; forced colors and the other theme were judged from source. A walker was a general-purpose agent told to use the browser alone: its blindness is by instruction, not by its tools.

Built between rounds 2 and 3: the header says whose the owed money is; Alma's cards end on the first screen at 1280×800; the page holds still while it reads; the changed row scrolls into view; the join page shows each fact before and after and names its act; stale note errors clear; the details run asks only what is missing and each section counts its own rows; the search line says waiting work and every Doula; every wrong date part is named. The care drawing was removed (the founder's decision of 2026-12-11, after round 2's graders and three personas' records gave it no support; the revisit is #3202).

## Usability 31/40 at the median (graders 30, 30, 34) · Craft 18/20 (17, 19, 16)

Medians: H1 4, H2 3, H3 4, H4 2, H5 2, H6 3, H7 4, H8 3, H9 3, H10 3. Craft: C1 3, C2 4, C3 4, C4 3, C5 4.

Round 2: 26/40 and 16/20. Round 1: 20/40 and 18/20. Baseline: 11/40 and 16/20.

Up: H1 2→4, H5 1→2, H7 1→4, H8 1→3, C2 3→4, C4 2→3, C5 3→4. Down: H2 4→3, H4 3→2, H10 4→3, C1 4→3.

Tasks: T1, T2, T3, T4, T5, T7 and T8 pass for all three; T11 for all three on what could be verified. T6 and T9 fail for all three. T10 fails for A and B, T12 for B, each for evidence the pack does not hold.

## Defects in today's code

1. **After a single Change's Save, focus sits on a saved line scrolled off screen** (all three): the page scrolls to the row and "Phone number saved." is at −584px. T9, 4h.
2. **Activity names answers that did not change** (A): a save that added only "Apt 2" reads "Answers changed: Birth setting, Good to know"; the BFF's activity response lists two section headings as changed questions. 2e.
3. **The join pages** (all three): the page reached from a save's collision shows no before and after values; "Record kept: Alma Sutherland's record" stands above "Given name: Alma → Dana"; the copy says "history" ("does not join the two histories") and contradicts "joins the two records into one"; it does not say what "No, a different person" does with what was typed. 5c, 2b.
4. **The waiting request does not show the Doula who was chosen** (all three). T6, 5d.
5. **`details/check` puts focus on BODY** (C; Dee's walk).
6. **One phase in several words** (A, C): "Intake" in the header against "under way" in the search and the Care sentence; "Birth and postpartum" against "Postpartum and birth"; "No care under way" against "No care yet"; "Find or add a Client" against "Find a Client". 4f.
7. **An erased record's Portal invite row says "Not invited. Add an email address first."** (C; the pack).
8. **A search result drawn before a request was sent still says "No care yet"** on return (B, C; Priya's walk).
9. **With no signal, "Start new work" shows the failed-record page**, not the request page's own words (B; the pack). 9a.
10. **Kind and phase are drawn three times in one view on Millie; "Dec 6, 2025" twice on Alma** (B; Dee's walk). 8c.
11. **`details/check` opened with no run warns that the record's own name matches an existing Client** (B).
12. **On a note, Remove is filled and Change is outlined**, so the destructive act is the heavier (C; Lena's walk). C3.
13. **Alma's header: "$250.00" touches its overdue badge; owed figures and badges do not line up** (A, C). C2, C4.
14. **`engagement-requests/new` has no "Name · Client since" line and no Back at the top** (A). 6d.
15. **Erased records rank first on short searches** ("a", "Client"), matching their placeholder name (B).

## Evidence the pack did not hold

The BFF refusing a Doula the join; a search with more than 20 matches; the Erase confirm step (no demo Staff member has a second factor); the portal holding none of a note's words (source only); the request page with no signal; Priya's page against her network responses in full.

## Findings that are not defects (filed, not built)

A text-message link beside the call link (A and B: Alma's own note says texts reach her); "Only Staff at this Practice" read by a contractor as perhaps not her (10f); an Activity entry that cannot be opened to its old and new values (C); icons on every section name, heading and Activity row (C1, C); the facts strip spanning the full width over a narrow pane at wide widths (C4, all three); `invoiceCount` and a signed Contract's `sentAt` served and not drawn (B); an empty Notes pane of three line boxes at 375 (8d).
