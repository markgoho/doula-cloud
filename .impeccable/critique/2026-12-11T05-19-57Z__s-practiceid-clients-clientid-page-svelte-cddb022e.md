---
target_identity: "file:/home/mark/github/doula-cloud/.claude/worktrees/climb-2754-client-record/app/src/routes/practices/[practiceId]/clients/[clientId]/+page.svelte"
target_fingerprint: "sha256:b84a4e817f746365d05452f7236567e3c2f189d755dbb28d1f35822c40b02144"
target_path: /home/mark/github/doula-cloud/.claude/worktrees/climb-2754-client-record/app/src/routes/practices/[practiceId]/clients/[clientId]/+page.svelte
timestamp: 2026-12-11T05-19-57Z
slug: s-practiceid-clients-clientid-page-svelte-cddb022e
---
Method: baseline, the Client record and the pages under it as they stand on trunk, at 7ee75553 with a fresh seed. Three blind Opus graders, median per item (reports: `client-record-baseline/grader-A.md`, `-B.md`, `-C.md`). Priya (375×740 frame), Dee (1920 tab) and Lena (375×740 frame) walked the stack before this one (`client-record-baseline/walk-*.md`); the orchestrator's failure, slow and no-signal evidence is `client-record-baseline/evidence/evidence-pack.md`.

The browser was Claude in Chrome alone (the founder's rule of 2026-12-10). Narrow widths were read in a same-origin frame; every check named for 1280 or 1440 was read at 1920; forced colors and the other theme were judged from source. A walker was a general-purpose agent told to use the browser alone: its blindness is by instruction, not by its tools.

## Usability 11/40 at the median (graders 11, 11, 11) · Craft 16/20 (16, 17, 16)

Medians: H1 1, H2 1, H3 2, H4 1, H5 1, H6 1, H7 1, H8 1, H9 1, H10 1. Craft: C1 3, C2 3, C3 4, C4 3, C5 3.

P0: 3. P1: 9.

Tasks: T7 (Lena) passes for all three. T1–T6 and T8–T11 fail for all three.

## Defects in today's code (all three graders unless said)

1. **Find a Client does not find a whole name.** "Camille Boyd", "boyd camille", "Boyd, Camille", "Millie Boyd", "Nadine Pereira" all answer "No matches … Add a new Client instead". One word finds her. (`search.go` passes the Name box twice as one string.) Closed by the BFF build (E6).
2. **A phone typed in another shape finds nobody.** Closed by the BFF build (E8).
3. **Erase eligibility answers 500 for a Client with an unsettled Invoice recorded off Stripe.** `erase.go:762` scans `stripe_invoice_id` into a string; migration 00095 made it nullable. The record then draws no Erase part and says nothing. Not yet fixed; goes into the BFF build.
4. **The date-of-birth question opens empty** for a Client whose record shows one (grader C).
5. **Rosalind's joined line reads "Most recently on 4 minutes ago"** (graders B, C).

## What fails, by weight

- No header facts, no call link, no Doula, no Contract state, no owed figure on the record; care rows say kind, status and started only; Mira's loss reads "Active".
- History says "Record updated" for every edit, is not the shared ledger, and has no "Load more" (Rosalind's draws every row).
- Leaving a search result loses the search by the page's back link and by the browser's Back.
- Two Clients of one name cannot be told apart from the results.
- Dee's intake details: 14 presses, three question pages, four loads of the record; every save lands at the top.
- A refused read, a refused save and no signal draw the raw message (`{"error":"internal"}`, "Failed to fetch", "client not found") with no way back.
- A slow read leaves the Clients list on screen with no sign of loading.
- Focus: a question page opens with focus on `body`; Back leaves it on `body`.
- Section addresses carry the Client's name (`who-millie-is`).
- The phone question shows bare digits where the record shows the formatted number.
- Withdraw: the other request's button moves to where the finger was, with no confirm (Priya's walk).

## Expected and missing (before reading the brief)

| Expected | Named by | Brief's verdict |
| --- | --- | --- |
| A header with status, Doula, balance | 3 | Build |
| Call and email links | 3 | Build |
| Activity that names the fact changed | 3 | Build |
| Section navigation | 3 | Build |
| Care with its Doula and Contract state | 2 | Build |
| Balance owed on the person | 3 | Build; the Invoice list declined, judged sound by 2 |
| Notes on the person | 3 | The founder's open question, neither built nor declined |
| Whole-name search, any order, preferred name | 3 | Build |
| A result line that tells two people apart | 2 | Build |
| Back to results as they were | 1 | Build |
| Merge from the record | 3 | Build |
| A map link on the address | 3 | Build |
| Load more on Activity | 2 | Build |
| One edit form for all details | 2 | Declined (#2048), judged sound by both if the run link exists |
| Copy a value | 3 | Declined, judged sound by 3 |
| Upcoming Visits on the person | 2 | Declined (on the Engagement), judged sound once the care row carries its standing |
| Archive a person, apart from Erase | 1 | "Have it" as Erase, judged unsound by that grader |
| Documents and files | 1 | Not in the baseline |
| An in-app message link from the record | 1 | Not in the baseline |
| Recently viewed; an Activity filter | 1 | Declined, judged sound |

## Unverified (not counted)

The erase confirm step (no Owner with a second factor in the demo Practice); Colette's erased record (nothing on screen leads to it); a removed Staff member's name (none seeded); console errors (1g: no console evidence gathered; grader A failed it for want of evidence, B and C marked it unverified); the `sections`, `check` and `duplicate` pages were not opened by every grader.
