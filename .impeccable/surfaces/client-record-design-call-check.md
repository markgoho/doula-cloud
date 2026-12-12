# Check of the Client record design call (#2754), 2026-12-10

A read-only check of `client-record-design-call.md` against the records and source its author did not open. Opened: GLOSSARY.md (Client, Client Field Template, Engagement, Engagement Request, Activity, Erasure), ADR-0008, 0017 (amendment), 0018 (2026-12-08/09 amendments), 0021 (via `govuk-alignment.md:137,160`), 0022, 0024 (by the call's own widths), 0027, 0036, 0040, 0058, 0063, PRODUCT.md, issues #1829, #2143, #2888 (and the states of #1934, #1930, #1835, #2759), `api/internal/client/{merge,detail,match,search,collision,edit,erase,create,mount}.go`, `portalinvite/lifecycle.go`, the details layout, `details.ts`, `detailsSave.svelte.ts`, `details/+page.ts`, the email, check and duplicate pages, `questions/JourneyQuestion.svelte`, `QuestionPage.svelte`, `engagement-requests/new/+page.svelte`, `clients/search/+page.svelte`, `intakeDraft.svelte.ts`, `Icon/manifest.ts`, `scripts/sync-icons.ts`, `dates.ts`, `zonedTime.ts`, `engagementDetail.ts`. Not opened: the Engagement design calls r2/r3 and baseline reading 1 (no claim below rests on them).

The findings come first, starting with the ones that would break a build or that the code would refuse.

## Findings

1. **E7, the merge's role gate, cannot be built as written.** The call says: "`POST …/merge` refuses anyone but an Owner or Admin when the edit path's collision did not open it". `MergeHandler` holds no state, and nothing tells it which path opened it. It reads only `otherClientId` and a full `Record` body (`merge.go:28-31`). It is mounted with no role gate (`mount.go`: `ir.Exempt("POST …/merge", …, MergeHandler())`, and `staffauth.Client()`), so today any employee Doula can merge any two records she can read. **Corrected decision:** inside the handler, re-run `FindCollisions(typed record, excluding self)`. If `otherClientId` is among the hits, any reader may merge, because that is gate two, which ADR-0017 leaves to whoever may edit. Otherwise, Owner or Admin only (`c.Reader` roles), with a 403. A test covers both branches.

2. **C, `details/email`: both hints are wrong, so the build's "confirm, then word it" is already answered.** GLOSSARY, Client: "The address the Practice reaches her at is the Practice's own contact detail, not her login: she chooses what she signs into her Portal Account with, and the two are separate fields that need never match." In the code, `edit.go:165-171` calls `portalinvite.Revoke` on an email change. `TransitionRevoke` runs only from the `open` states (`lifecycle.go:71`), so an accepted sign-in is untouched, and only a pending invite is withdrawn. **Corrected decision:**
   - No portal access yet: the hint "We send the portal invite to this address."
   - Invited, not accepted: "Changing this address cancels the invite sent to the old one. Send a new invite from Millie's record." After the save, the Portal invite row reads "Not invited" with "Send an invite".
   - Accepted (Camille): "Millie signs in to the portal with her own login. Changing this address does not change it."

   None of these is a defect to file.

3. **C, the caption: "Today the caption is '{name}'s details'" is wrong.** `detailsQuestions.label` is passed as `journey`, which names the step rail's landmark (`QuestionPage.svelte:48`, "Names the rail's landmark"). `JourneyQuestion` passes no `caption` at all. **Corrected decision:** `QuestionPage` and `CheckAnswers` already take a `caption` prop, so the change needs no template edit. `QuestionJourney` gains an optional `caption`, `JourneyQuestion` and the check page pass it, and `label` keeps naming the rail. B3's file list must say that `clients/questions/JourneyQuestion.svelte` is shared with intake: intake passes no caption and stays unchanged.

4. **C, Back from a Change "with focus on that row's Change … `goto(..., { state: { focusChange } })`" cannot be built on the template as it stands.** The question page's Back is `<BackLink href={backHref}>`, a plain link (`QuestionPage.svelte:152`, `JourneyQuestion.svelte:120`). A plain link carries no history state, and changing it means editing the template, which is #2759's. **Corrected decision:** before it navigates, the Change link writes a one-shot slug into module memory, `#lib/changeFocus.ts`, the `intakeHandoff` precedent. The record reads that slug on mount and focuses the matching `changeAction`. `backHref` becomes `record#details` (or `#practice-questions`). A slug is a question's name, not a Client field, so it could also ride in the address if a reload must keep it. #1829 forbids field values in the address, not step names.

5. **C, where Save and Back land: the Engagement origin is dropped.** `returnHref` (`details.ts:41-45`) sends the save, and the first Back, to the Engagement record when the journey was opened there (`?engagement=`, #1610). The Engagement record's "Add Dana's details" uses that path. **Corrected decision:** only an opening from the Client record lands on `#details` or `#practice-questions`. An opening from the Engagement keeps landing on the Engagement, at its Details section.

6. **C, the run: "the name is never in the run" changes the door.** The door redirects to `${base}/name` when no `step` is given (`details/+page.ts:27`). The steps are `intakeStepList(intakeFlow.sections, DETAILS_STEPS)` (`details.ts:71`), and the check page lists every row of `detailsToSave(record, answers)`, not only the typed answers. **Corrected decision:** the build changes three things:
   - the redirect, to the first step with no answer on file;
   - the step filter;
   - `answerSections`' input on the check page, so that only the steps visited are listed.

   All three are route and lib code, no template. Two things are also needed. A run with nothing missing must not open: the link is not drawn, and the door sends a stale link to the record. Continue on a blank answer must not count as a change: today a cleared answer clears the value on file (#2048, check page comment), which is harmless only because the value is already blank.

7. **C, `details/duplicate`: the proposed page drops what today's page does that ADR-0017 requires.** ADR-0017's amendment: "every change is listed before it is applied". Gate two can name several matches: today each one is a radio, plus "No, a different person" (`duplicate/+page.svelte:135-141`). There is also a second step, "Save these changes to {survivor}?", which lists every change. `fold` (`merge.go:519-541`) lets **the absorbed record's non-blank value win** on every field, Practice answers included. **Corrected decision:**
   - Keep one option per match.
   - Show, for each field, the value the joined record will hold, and the record it comes from, before the press.
   - Say which record is kept (`wouldSurvive`, which is decided by history and age, not by which record is open).
   - Say that the open record's pending portal invite is withdrawn if the email changes (`merge.go:190-196`).

   The yes/no pair is right only when exactly one match was found.

8. **B and D7, "Same person as another record?": what the door must show before the merge.** These are the things a merge does that cannot be undone (`merge.go`, ADR-0040):
   - the tombstone, after which the row is never written again;
   - Engagements, Engagement Requests and accepted portal logins move;
   - a pending invite is revoked;
   - the field values are overwritten by the fold rule;
   - two sealed Activity trails stay apart for good;
   - both Credits stay spent;
   - the absorbed record's Stripe Customers stay behind.

   The proposed one line, "Joining cannot be undone", plus a search does not show enough. **Corrected decision:** the `?match=` page reads E7's preview and lists:
   - which record is kept;
   - the folded value of each field (finding 7);
   - how many pieces of care, requests and portal logins move;
   - that each record's Activity stays apart, labeled.

   Its body for `POST …/merge` is the open record's values on file. There is no typed draft on this path, and today's page reads `editMergeDraft`, which will be empty here. The page needs its own load branch. The 409 for two pending requests of one kind ("decide one of them before merging") is shown in words, linked to the waiting card.

9. **D6 and A, the per-tab search store: "encrypted under ADR-0059's guard, #1934" is false today.** `intakeDraft.svelte.ts` mirrors the typed search in plain `sessionStorage` (`readStoredSearch`: `JSON.parse(sessionStorage.getItem(key))`), and #1934, which encrypts it and deletes it at sign-out, is OPEN. ADR-0059: "a typed Client field kept for a reload … is encrypted and deleted at sign-out like the rest". **Corrected decision:** the back link's origin, `{ clientId }`, holds no Client field and may go in `sessionStorage` now. Restoring the typed boxes after a reload of the record extends a plaintext mirror of Client fields, so it either waits on #1934 (a `blocked_by` link) or keeps today's narrower restore. Today's restore is module memory, plus the mirror only from the name question. The address stays clean either way, so #1829 holds: `?for=<uuid>` and `?match=<uuid>` are ids, not typed values.

10. **E2 and B, an erased record's Contract row.** ADR-0027, amendment of 2026-11-15 (#2990): erasure voids every unsigned Contract, and "The Contracts list and an earlier-Contract line read 'Voided by erasure'". **Corrected decision:** E2 serves `voidedByErasure`, and the card's Contract row reads "Voided by erasure" (not "Voided") on such a Contract.

11. **B5, Erase data: the state line and the dialog under-state what goes.** ADR-0027 nulls more than the call lists:
    - name, email, phone, the five address columns and date of birth;
    - `field_values` (**the Practice's questions' answers**) go to `{}`;
    - every Contract's `merge_field_values` goes to `{}`;
    - unsigned Contracts are voided;
    - the Offers' initial, area and due date are nulled;
    - Feedback is destroyed;
    - the portal link is removed.

    GLOSSARY, Erasure: claim-carried fields may be *held* where a Medicaid claim was submitted. **Corrected decision:**
    - The state line is "Erasing removes Millie's name, contact details, date of birth and answers to your Practice's questions for good. It cannot be undone."
    - The dialog adds "Contracts not yet signed are voided".
    - When the BFF serves a hold, the dialog names the held fields and the hold's date.
    - The eligibility line names every unsettled Invoice, not "the $400.00 Invoice": `UnsettledInvoices` is a list, and draft Invoices block too (`erase.go:241-244`).
    - After erasure, the Practice questions pane reads "Erased", the same word as Details, not "Not given".

12. **B4, Activity: the zone line is lost.** ADR-0036 (#2872): "A screen that shows a clock time says the zone once where the reader's own zone differs … 'Times are in this Practice's time zone, Eastern Time.'" Today's record draws it (`+page.svelte:252,680`, `zoneNote`), and `ActivityLog` does not draw it itself. **Corrected decision:** Activity's state line is `zoneNote(...)` when the zones differ, then the joined-record sentence when there is one. "State line: none" is wrong.

13. **A, "Client since Sep 2024": the formatter does not exist.** `formatCalendarMonth` takes a `YYYY-MM` string and builds it in the browser's zone (`dates.ts:107-109`). `createdAt` is an instant, and ADR-0036 (#2872) reads every absolute time in the Practice's zone. **Corrected decision:** add `formatInstantMonth(value, timeZone)` in `dates.ts`, built on `partsIn`. The month is the Practice's, so a record added at 11pm Eastern on Aug 31 reads "Aug", not "Sep".

14. **D5, the search result line loses #2143's count.** #2143's AC: "one line that says when the record was added, **how many Engagements it has** and when the most recent one ended (or that one is open)". `matchHistory` serves it today. The proposed line 2 ("Client since … · Birth under way with Priya Raman") drops the count. **Corrected decision:** keep the count where it is more than one: "Client since Mar 2025 · 2 pieces of care, last: postpartum with Bethany Kroll, ended Aug 2025". Otherwise, record on #2754 that the count was dropped and why. B1b's spec covers zero, one and two or more.

15. **D1, the name fold needs a migration or Go-side folding.** The call says "accents removed". `FindMatches` is `ILIKE '%' || $2 || '%'` over three columns (`match.go:79-80`), and no migration installs `unaccent`. **Corrected decision:** E6 names the mechanism. It is either a goose migration `CREATE EXTENSION IF NOT EXISTS unaccent` (Cloud SQL allows it) with `unaccent(lower(...))` on both sides, or folding in Go over the Practice's live and erased rows. The word-by-word rule cannot use an index either way. At a 14-doula agency's few thousand rows that is acceptable, and the perf spec states the number.

16. **E8, phone in one shape: a migration is unnecessary, and the audit runs against it.** `clients.phone` is plain text, compared with `phone = $n` in `FindCollisions` and `FindMatches` (`collision.go:66`, `match.go:83`). It is not encrypted, so no blind index is needed. Old values live only in sealed `activity` diffs, which are never rewritten (ADR-0022), so that is fine. A data migration that rewrites `clients.phone` writes no Activity row, though, which breaks CLAUDE.md's audit rule. Pre-launch there are no rows to rewrite. **Corrected decision:**
    - Normalize in `normalizeAndValidate` and `create.go` (today only `TrimSpace`, `create.go:124`).
    - Normalize the typed side in `FindMatches`, `FindCollisions` and `MergeHandler`.
    - Fix the seeds (`app/scripts/demo-practice.ts`, `seedThroughBff.ts`), since they write through the BFF.
    - **No goose migration.**

    Also check `contracts.merge_field_values` for a captured phone key, and `formatPhoneNumber` for `+1…` input.

17. **E4, Activity's before and after values.** Today `DetailResponse.history` sends every decrypted diff to anyone `staffauth.Client()` admits, the contractor on an attached Client included, and the record draws none of it ("Record updated", `+page.svelte:287`). Dropping the values from the wire loses no capability any record requires. The audit's who and when (CLAUDE.md, GLOSSARY Activity: "says what happened and names what it happened to") survive, and the diff stays stored. **But** the Engagement ledger does show both sides ("Kind changed: Birth to Postpartum", ADR-0022's #1423 amendment). **Corrected decision:** keep E4 as written, and record on #2754 that a Client fact's earlier value is readable on no screen, as a deliberate asymmetry. On the contractor: ADR-0022 filters by role only for money, and Engagement Requests are not money. Her request entries are shaped to the Engagements she is attached to, by ADR-0008's reach, not removed outright.

18. **B, Care card after a loss: the "How it ended" label conflates two endings.** The card's strip says the care ended, and the row would say how the *pregnancy* ended. Mira's care is still Active after the loss. The Engagement record calls the section "Birth outcome" (`sectionOrder.spec.ts`). `birthOutcomeLabel('loss')` is "The pregnancy ended without a living baby" (`engagementDetail.ts:617-618`). **Corrected decision (the loss label):** row label "Birth outcome", value `birthOutcomeLabel(outcome)` followed by the day, `pregnancyEndedOn` through `formatCalendarDay`. Shown only where an outcome is recorded.

19. **H, `StatusCard.href` has one consumer.** ADR-0058, restated in ADR-0018: "Two consumers that should change together earn a variant", and "The bar covers a new molecule, organism, Template or variant". Offers and Doula fees take no link. **Corrected decision:** the option enters as a recorded exception in B4's ADR-0018 note, naming its one consumer and the reason (a title linking to a record is a structural part only the card can hold). The alternative is a link in the card's `foot`, which needs no new option. `pendingFacts` (two consumers, a Template prop) and the extracted `recordSectionAddress.ts` (two consumers) clear the bar. The three `#lib` modules are not components, so they make no tier.

20. **H, icons: "not checked upstream" is now checked.** `hand-heart`, `list-checks`, `eraser` and `plus` are absent from `Icon/manifest.ts`, and each returns 200 at `phosphor-icons/core/main/assets/light/<name>-light.svg`, the root `sync-icons.ts` fetches from. Add the four and run `bun run sync-icons`; no substitute is needed. `identification-card`, `clock-counter-clockwise`, `check`, `x`, `bookmark-simple` and `arrow-square-out` are in the manifest.

21. **Undecided: the map link on iOS.** No record names a map provider, and the code links to no map today. `https://www.google.com/maps/search/?api=1&query=` is Google's documented cross-platform URL. On iOS it opens the Google Maps app if installed and Safari otherwise. A `maps.apple.com` link would hand Android users to Google anyway. **Proposed:** keep the Google URL, with the words "Open in Google Maps (opens in new tab)", which name where it goes (brief row 34: the address leaves only when pressed). Drop the `arrow-square-out` icon unless DESIGN.md's link rule asks for it, since the words already say it. A device check is reported, not decided, by the build.

22. **C, `engagement-requests/new`: the words exist already.** Today it reads "Start work with {full name}" and "Ask to start work with {full name}" (`+page.svelte:153`), and the outcomes are "Work with {name} started." and "Your request to start work with {name} is sent.". The call's "Start new work with" and "Birth work with Millie started." are a change of copy, not new work. The page is `FormPage`, not `QuestionPage`, so #2759's template limit does not bind it. The Credit sentence for an approver stays: ADR-0017, "its confirm step names the Credit cost and the balance after". The call's table leaves it out, and it must not be cut.

## Checked and found sound

- **ADR-0008 money.** The header's Owed and the card's Owes rows go to Owner, Admin and employee Doula, and are absent for the confined contractor (the #282 table, the #2094 amendment). A contractor *may* read each Invoice's status (overdue) without money, so the red "overdue" mark on her Care line is allowed but not required. Her Engagements are only those she is attached to, which E2 narrows to; today's `ListEngagementsForClient` does not narrow, and E2 fixes that.
- **ADR-0027, the erased header.** "Client since" and the work stay. Erasure is Owner only (the eligibility and erase mounts are `OwnerOnly`). "Details changed (erased since)" matches `unreadableDiff` (`detail.go:491`). The `erased` and merge rows read in plain text after shredding (`merged_at` and `merged_by_staff_id` are columns).
- **ADR-0022 and ADR-0036 days.** Month-first absolute days, the year dropped within the current year (`formatCalendarDayThisYear` and `formatInstantThisYear` exist), and the exact instant kept in `<time datetime>`.
- **ADR-0024.** Every width in the call is a container floor or a `min(…, 100%)` track: 34rem strip, 13rem list, 50rem floor, 21rem cards. No viewport query, no fixed width. The 375 and 1280 figures are measurement sizes, not breakpoints.
- **#2888.** D's four boxes are typed, so they wait for Search. That is the rule #2888 recorded ("typed fields … keep Apply"). Nothing in D applies as it is typed.
- **#1829.** The search stays a `POST` body. `?for=` and `?match=` carry UUIDs only, and the no-match hand-off must keep using `handOffToIntake` (module memory), not a query string.
- **GLOSSARY nouns.** "care" is the Engagement's own Client word ("Your care"). "Practice questions" avoids "custom fields" and "intake form" on the Client Field Template's avoid list. "Erase data" stays inside Erasure and avoids Deletion. "joined" is not on any avoid list; today's page says "combines", and G's table should pick one word for both pages. "work" is ADR-0017's own ("Start work"). "Engagement" is kept off the screen.
- **ADR-0018 `sectionList` (#3022, #3042).** The state is a mark only, with the words in the pane's first line. Every section stays mounted. The hash is each section's address. The Client is named as the second consumer.
- **Contractor.** No search (`search.go:40`), no "Start new work" (ADR-0017, "a contractor originates nothing"), and she edits what she reads.
- **The back link departure (J1).** `govuk-alignment.md:160` does keep it on the Client record, and #3022 removed only the Engagement's. It is a contradiction for the founder, correctly put.
