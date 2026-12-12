# Client record: the orchestrator's rulings on the design call

2026-12-10. A build reads three files in this order: `client-record-design-call.md` (the call), `client-record-design-call-check.md` (22 corrections from the records and the source the call did not open), and this file. **Where they differ, the check wins over the call, and this file wins over both.**

## The check's corrections, all accepted

Every numbered finding in the check stands as its "corrected decision". The ones that change a build's shape:

1. **Joining two records (E7).** The merge handler re-runs `FindCollisions`. If the other record is a collision hit, any Staff reader the BFF lets edit may join them, as today. If it is not, only an Owner or an Admin may. Today the route has no role gate at all; this closes that.
2. **`details/email`** uses the check's three hints; an accepted portal sign-in is not touched by a change of contact email.
3. **The caption** is passed through `JourneyQuestion` to the templates' existing `caption` prop. No template file is edited.
4. **Back and focus** on a question page: a one-shot value in module memory, with `backHref` the record at `#details`. No template file is edited.
5. **The Engagement's origin is kept:** a details journey opened from an Engagement record still saves and goes back there.
6. **The run** needs the door's redirect, a step filter and a check page of visited steps; it does not open when nothing is missing.
7. **`details/duplicate` and the "Same person?" page** list every change before it is applied: the value each fact will hold, which record is kept, what moves, and that a waiting invite is revoked.
8. **The per-tab store** holds the opened Client's id; what was typed is restored through the page's back link and the browser's Back within the tab, not after a reload (#1934).
9. **Erased:** an unsigned Contract's row reads "Voided by erasure"; the Erase copy names the Practice's question answers, the unsigned Contracts, any Medicaid hold, and every unsettled Invoice, drafts included.
10. **Activity keeps its zone line** (ADR-0036, #2872).
11. **"Client since"** is formatted in the Practice's zone by a new formatter.
12. **A search result keeps #2143's count of care** where it is two or more.
13. **The name match folds case, accents and punctuation in Go**, not with a database extension.
14. **Phones:** normalized on write and on match; no data migration (pre-launch, CLAUDE.md); the seeds are fixed to match.
15. **Activity sends which facts changed, not their values**; the stored diff is untouched. A contractor's request entries are shaped to her attached Engagements.
16. **A loss:** the card's row is "Birth outcome", its value the Engagement record's own words for a loss, with the day. No row is named "How it ended".
17. **`StatusCard`'s link:** the title's link goes in as an `href` option and ADR-0018's dated note records it as this record's, with the reason one consumer is accepted (the care card is the only card that is a record of its own). If the build finds the `foot` reads as well, it uses the `foot` and adds no option.
18. **The four icons** are added to the manifest and synced.
19. **The map link** is Google's cross-platform address, worded to say it opens Google Maps in a new tab.
20. **`engagement-requests/new`** keeps the approver's Credit sentence.

## The call's open questions

- **J1, the back link: kept.** `govuk-alignment.md:160` records that the Client's record keeps "Clients" (#2142); #3022 removed the Engagement record's only. There is no contradiction to put to the founder. It reads "Clients" or "Find a Client" by where the reader came from.
- **J2, Staff notes on the person:** the founder's, asked 2026-12-10. Answered yes; see "The founder's decisions during the climb" below.
- **J3, owed on finished care:** the record's Owed counts every Engagement. The Clients list counts open ones only; that is a cross-screen change, filed under #2760, not built here.
- **J4, reading from the device:** not this climb's (#1930, #1931). The rubric's T10 was amended.
- **J5, the timeline:** the founder picks among A, B and C in the browser, on Alma's and the elder Nadine's records. No drawing is built before that. Picked, built and then removed; see below.
- **J7:** the Care fact stays plain text; the rubric's T1 and 4c were amended.

## The founder's decisions during the climb

Each stands over the call, the check and the rulings above.

1. **Staff-only notes on the record: yes** (J2). The founder answered the 2026-12-10 question with yes, and the Notes section was built on 2026-12-11 (`09058a32`, `891c6661`): dated notes on the person, each naming who wrote it, read by every Staff member who reads the record and never by the Client. The Details pane still reads whole without them. ADR-0017's 2026-12-11 amendment records who may add, change and remove one.
2. **Care across time: drawn, then removed, 2026-12-11** (J5). The founder picked variant A of the three prototypes, and it was built as one track for a Client with two pieces of care (`0cb1383a`). Round 2's graders marked it down: its labels were wrong at 375px, it had none at desk width, and it had no forced-colors treatment. The records of three doula personas (Renata, Priya, Maya) give it no support: each wants to know what happened in earlier care, not when. It was removed the same day (`e16067e4`); the care cards and the one care sentence above them stay. A revisit is #3202.
3. **A join keeps the kept record's values, 2026-12-11.** Where both records hold a fact and they differ, the kept record's value stays and the other record only fills a blank, for the Practice's answers too. This is ADR-0040's amendment of that date, built in `782e7956`.
4. **A searched name is never split into boxes.** Decided on #1716 and #1758 before this climb (`govuk-alignment.md`, "A name carried from the search is never split"). A walker's finding that the name question should split a searched name stands as by design; no build answers it.

## The builds

As the call's section I, with these changes: B0 carries ruling 1; B0 writes no migration for phones; B1 edits no template under #2759 (`QuestionPage`, `CheckAnswers`). B0 runs in its own worktree while the baseline round is graded on the screens as they stand.
