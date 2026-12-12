---
target_identity: "file:/home/mark/github/doula-cloud/.claude/worktrees/climb-2754-client-record/app/src/routes/practices/[practiceId]/clients/[clientId]/+page.svelte"
target_fingerprint: "sha256:07d78565251051051ccf99c58708cd0ade06a5eb508730da454ed7f5e58fb114"
target_path: /home/mark/github/doula-cloud/.claude/worktrees/climb-2754-client-record/app/src/routes/practices/[practiceId]/clients/[clientId]/+page.svelte
timestamp: 2026-12-12T03-46-58Z
slug: s-practiceid-clients-clientid-page-svelte-cddb022e
---
Method: round 4, the Client record and the pages under it at `b9403d41` with a fresh seed (25 Clients named Hargrove, Odette Fairweather typed twice). Three blind Opus graders, median per item (reports: `client-record-round-4/grader-A.md`, `-B.md`, `-C.md`). Priya (375×740 frame), Dee (tab width) and Lena (375×740 frame) walked at the same time on their own origins (`client-record-round-4/walk-*.md`); the orchestrator's evidence is `client-record-round-4/evidence/evidence-pack.md`.

**This round's score does not measure the screen and is not counted toward the plateau.** The pack said nothing was carried from round 3 and then did not gather again what round 3 had: the 2-second hold, a refused "Load more", a refused search and the search's running state. The walker briefs dropped checks round 3's carried (Joanna's two Withdraws, Lucia's refusal, Lena's own search). The rubric fails a check with no evidence, so H1, H5 and H9 fell on the pack. Grader A and grader B each fail six tasks, five of them for evidence that is missing. The round is run again with a complete pack after the defects below are fixed.

## Usability 27/40 at the median (graders 27, 27, 29) · Craft 15/20 (17, 14, 17)

Medians: H1 2, H2 4, H3 4, H4 3, H5 1, H6 3, H7 3, H8 3, H9 1, H10 3. Craft: C1 4, C2 3, C3 3, C4 2, C5 3.

Round 3: 31/40 and 18/20. Round 2: 26/40 and 16/20. Round 1: 20/40 and 18/20. Baseline: 11/40 and 16/20.

Up on the screen's own account: H2 3→4, H4 2→3. Down on the pack's: H1 4→2, H5 2→1, H9 3→1.

Tasks: T1, T2, T3, T5, T8 and T9 pass for all three; T9 (keyboard) passes for all three for the first time. T4 fails for all three (round 3: pass), on the two-word miss below. Graders A and B fail T6, T7, T10, T11 and T12 on evidence the pack did not hold (T7 passed in round 3); grader C passes T6, T7, T10 and T12 on what was verified and leaves T11 unverified.

## Defects in today's code

1. **A hidden note counter goes stale** (all three): after an over-limit note is cut back to 4,000 characters, visually hidden text still says "You have 1000 characters too many" while the visible line says 0 remaining. 9f.
2. **The join page does not say which record is kept** (all three): "Record kept: Odette Fairweather's record" is true of both records of a true duplicate; "come across" is unclear; "This cannot be undone." appears only after Yes is chosen; the stop page reached from a save shows no result before a choice. 5c, 10f.
3. **A search past one page is a dead end** (all three): 20 of 25 shown, the heading "20 matches" reads as the total, and nothing reaches the other five. 4e.
4. **"Add details" stays offered after all seven are given** (B; Dee's walk).
5. **The saved line says "Name" where Activity says "Preferred name"** for the same change (A; Dee's walk). 4f.
6. **Priya is drawn Change links and "Start new work" that her Client read does not vouch for** (A, B): the read carries no `can…` field. 5d.
7. **The notes line is still vague about who reads** (A; Lena's walk): "Everyone who can open this record" does not say that is Staff at the Practice, or whether the Owner is among them.
8. **Alma's overdue badge touches the line under it** (all three, craft C4), and the facts strip leaves a wide empty band at desk widths.
9. **"Find the other record" opens with empty boxes** (Dee's walk).
10. **A contractor opening the join page by address is returned to the record with no word** (Lena's walk).
11. **"Note added." lands half below the fold at 375** with the new note off screen (Lena's walk).
12. **The Erase confirm step was not reached** (T11). The seed's printed session for its Owner with a second factor did not take in the orchestrator's tab: the cookie was not set (the tab already held a session that script cannot replace), so the 401 does not show the seed's session is bad. Untested on a clean origin; the evidence pack's "the app refuses that session" overstates it.
13. **Activity's dates disagree with Care's** on seeded Clients (Lena's walk): the seed backdates only the first entry (#3215).

## Decisions the graders failed, not defects

- A two-word search that finds nobody does not carry the name to "Add a new Client" (T4): #1716 and #1758 decided a searched name is never split, and the page says so. The rubric's T4 ("carrying what was typed") is amended to that decision before round 5.
- An empty Notes pane takes three lines at 375 (8d): the line that says who reads notes was cut to fit two and no longer read as a sentence; it was restored.
- "No care yet" where the rubric's 1d says "No care under way": the two now mean different things (never had care; had care that ended).

## Evidence the pack did not hold

The 2-second hold (1a, 1b); a refused "Load more" (9b); a refused search and its running state (9e); the BFF refusing an employed Doula the join (5c); Lena refused a real Client not hers and a search she posts (T7); the Erase confirm step (T11); the portal holding none of a note's words (T12); Joanna's two Withdraws and Lucia's refusal as Priya (T6); a keyboard pass by a walker.
