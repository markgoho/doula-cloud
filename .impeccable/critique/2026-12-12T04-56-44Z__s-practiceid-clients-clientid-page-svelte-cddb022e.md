---
target_identity: "file:/home/mark/github/doula-cloud/.claude/worktrees/climb-2754-client-record/app/src/routes/practices/[practiceId]/clients/[clientId]/+page.svelte"
target_fingerprint: "sha256:523ce8c635bf0b8711483046b6345a27da0d207c51ae94b9e16f6926fef7aacd"
target_path: /home/mark/github/doula-cloud/.claude/worktrees/climb-2754-client-record/app/src/routes/practices/[practiceId]/clients/[clientId]/+page.svelte
timestamp: 2026-12-12T04-56-44Z
slug: s-practiceid-clients-clientid-page-svelte-cddb022e
---
Method: round 5, the Client record and the pages under it at `9d1af7f7` on a fresh seed. The evidence pack (`client-record-round-5/evidence/evidence-pack.md`) was gathered first, with no walker running, from a checklist made of round 3's pack and every gap the three round-4 graders listed; the role-bound readings (Priya posting a join, Lena fetching a Client not hers and posting a search, the Erase confirm step as an Owner with a second factor) were taken in each person's own session. Then Priya (375×740 frame), Dee (tab width) and Lena (375×740 frame) walked (`walk-*.md`), and three blind Opus graders scored (`grader-A.md`, `-B.md`, `-C.md`); median per item.

## Usability 34/40 at the median (graders 35, 33, 32) · Craft 19/20 (19, 19, 17)

Medians: H1 3, H2 3, H3 4, H4 4, H5 3, H6 3, H7 4, H8 4, H9 3, H10 3. Craft: C1 4, C2 4, C3 4, C4 3, C5 4.

Round 4: 27/40 and 15/20 (not counted: its pack had gaps). Round 3: 31/40 and 18/20. Round 2: 26/40 and 16/20. Round 1: 20/40 and 18/20. Baseline: 11/40 and 16/20.

Tasks: T1 to T9 pass for all three graders. T10, T11 and T12 fail for all three.

## What fails, by task

1. **T10 (9a), defect, all three.** With the Practice's session read refused, the layout replaces the whole record with "Sorry, there is a problem"; the rest does not stand. Also: Erase data shows its refused words with no signal, and the no-signal words differ between Notes, Activity and search.
2. **T11 (5f), defect, all three.** The Erase confirm step's list of what is removed leaves out the Client's notes, which erasure deletes, and gives no Stripe date. The pack did not hold Renata's "a second factor is needed" line (grader C read it live on Dana's record, with its link).
3. **T12 (6g), evidence, all three.** No walk added a two-line note and read both lines back, and Camille's portal was not opened (the pack argued from source).

## Other failed checks

- **2c (A, B):** after a preferred name is saved, the h1 stays "Morgan Grier" while the back link and headings read "Mo" (Lena's walk; Priya's and Dee's walks saw the h1 follow). Grader C also reads the call and email links' names against `brief.md:206` (first name under a one-Client heading).
- **2e (C):** "Answers changed: … and 5 more" names three and nothing expands it (#3212); a save that changed nothing writes "Details changed" naming no fact; the join's entry names no fact and is credited to whoever joined.
- **10f (all three):** "1 open now" on the join page; "Review the join" (B).
- **1a (B, C):** the pack reads a status line at 500ms, not skeletons for the header and section names at 300ms.
- **1d (C):** "No care yet" where the check says "No care under way".
- **4e (B):** no pinned flag for an allergy.
- **Craft C4 (all three):** Alma's overdue badge rides 4px high and touches the line under it (a negative `margin-block` at `+page.svelte:471`); the facts strip stretches at 1920 (#3213).

## From the walks, outside the failed checks

"Note added." lands flush with the top edge at 375 and the add box, which keeps focus, scrolls off (the scroll uses `block: 'start'`); the visible count is below the fold at 4,000 characters; "Show more" sits about 3,400px down and focus leaves the new results afterward; "Add a preferred name" opens on the page's h1, not the preferred-name box; clearing a preferred name says "Preferred name saved."; a save with no change says "Name saved."; Activity says "changed" for a value that was blank; Withdraw takes one tap with no confirm; the join page's button reads "Continue" before a choice; on Start new work the first send failed with "Enter the due date" under a hint that reads as optional, and the send button is below the fold; the seed's Activity dates disagree with Care's (#3215); a question page opened with an unknown Client id shows the BFF's raw "client not found".

## Not a defect in this record

A Doula with no admin rights reads what each Client owes (Priya's walk). No recorded decision says otherwise; it is the founder's to decide.
