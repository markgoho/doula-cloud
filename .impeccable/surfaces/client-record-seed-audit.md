# Client record and Client search: demo seed audit

Read-only audit of `dev:full`'s demo Practice (Rooted Birth Collective, `app/scripts/demo-practice.ts`) against every state the Client record and Client search can draw. Method: read the two screens and every `lib/` file they call, the BFF handlers behind them (`api/internal/client/detail.go`, `search.go`, `match.go`), then the seed and the helpers it calls (`seedThroughBff.ts`, `e2e/simulation/provision.ts`, `e2e/stack.ts`). Nothing was run: "Seeded" is from reading the seed, not from the rendered page. Read the page before trusting a "yes" that rests on an inference (marked "inferred").

Paths below are relative to `app/src/routes/practices/[practiceId]/clients/`: `REC` = `[clientId]/+page.svelte`, `SRCH` = `search/+page.svelte`. `lib` = `app/src/lib`.

## Findings that change the plan

1. **Neither screen has a solo-Practice or `hasOtherOwnerOrAdmin` branch.** grep for `hasOtherOwnerOrAdmin`, `solo`, `hasMultipleDoulas`, `hasOtherDoulas` under `clients/[clientId]/+page.*` and `clients/search/` finds none. The role differences are only: `isContractor` (hides "Start new work", sends search to `ContractorDoor`), `isOwner` (Add a question link, erase section), `hasSecondFactor` (erase section). Admin, employed Doula and Owner without erase draw the same record. The solo collapse lives one click away, on `engagement-requests/new` ("Start new work with {name}" links there; its `asSoloOwner` fixture is the solo draw). Grading these two screens needs no solo Practice; grading the link's destination does.
2. **The record holds almost nothing about money, loss or the Contract.** No Invoice, owed, paid, Contract, loss or portal-accepted-Engagement fact is drawn on the record except (a) Owner-only "unsettled invoices" in the erase section and (b) the portal-invite row. Those Client conditions from the brief are not states of this screen. The Engagement table shows Kind, Status (Intake/Active/Completed) and Started only.
3. **Every seeded Client is nearly blank.** Tail Clients (29) are created with given and family name only (`provision.ts:163`). Named Clients get name + email (`seedThroughBff.ts addClient`), and only Camille Boyd has a phone. **Nobody has a date of birth, preferred name or address, and the Practice has no Client Field Template** (grep for `client-fields` in `app/scripts`, `app/e2e/stack.ts`, `app/e2e/simulation`: no hit). So Who, Where lives and "What else Rooted asks" always draw dashes and the empty state.
4. **No Engagement Request is ever pending, refused or withdrawn.** Every request is made by the Owner, so each collapses into an immediate approval (a "started" History row). `e2e/stack.ts:1129 seedEngagementRequest(clientId, practiceId, requestedBy, kind)` already inserts a pending row by SQL and can be reused.
5. **Renata (Owner) has no second factor**, so on `dev:full` her record shows the "You need two-factor authentication" branch, never the Erase button or its dialog (`REC:721`). Reaching the real control needs a factor enrolled in the emulator (`SEED_SECOND_FACTOR=1` exists only on `seed:staff-session`, which makes its own Practice).

## Screen 1: Client record

Source column is `file:line` in `REC` unless another file is named. "Seeded?" names a Client; "Gap" is blank when the seed shows the state.

| # | State | Source | Seeded? which Client | Gap |
|---|---|---|---|---|
| R01 | Loading skeleton ("Loading the Client") | REC:778, `RecordDetail` read loading | Transient on any Client | none (needs throttling, not data) |
| R02 | Read failed: unknown id, another Practice's Client, a contractor's unattached Client (BFF refuses) | REC:425-428, `RecordDetail` failed | Reachable by typing a bad id or Lena opening a Client she is not attached to | none (a URL, not data) |
| R03 | Outcome Notice from a save that led here (details Change, check page, duplicate page, request that waits) | REC:116, `lib/outcome.ts` | Made by walking a save | none (act, not data) |
| R04 | Tombstone: `mergedInto` set, page redirects to survivor | REC:433-437 | No | **No merged Client.** README says a merge is not seeded (it moves the Contract). Needs a merge through the duplicate flow |
| R05 | Header link "Start new work with {name}" | REC:460-462 | Everyone, as Renata/Dee/Priya | none |
| R06 | Header link absent for a contractor | REC:460, `data.isContractor` | Lena Vasquez signed in on a Client she is attached to | Needs a Client attached to Lena: Morgan Grier (Lena by Narrowing, Offer accepted). Inferred; confirm Lena can open her record |
| R07 | Back link: plain Clients vs from the list's own address (filters kept) | REC:86-98 | Either, by how it is reached | none |
| R08 | "This Client's data was erased on request on {date}" Notice; record is placeholder "Erased Client" | REC:475-479 | Esperanza Cole (`losePortalAccess how:'erased'`, `demo-practice.ts:1107`) | none |
| R09 | Second Notice: Stripe payment records redactable from {date} | REC:480-487 | No | **Esperanza has no Invoice**, so `stripeRedactionEligibleAt` is absent. Needs an erased Client who had a Stripe-rail Invoice inside 90 days (the seed writes Stripe-rail rows by SQL, `seedStripeRail`) |
| R10 | Pending request block, viewer is not the requester (no Withdraw) | REC:490-518 | No | **No pending request** (finding 4) |
| R11 | Pending request, viewer is the requester: "Withdraw {kind} request" button | REC:508-516 | No | Needs a pending row by Priya or Dee, viewed as that person (`seedEngagementRequest`) |
| R12 | Two pending at once (birth and postpartum): two blocks, two Withdraw buttons told apart by kind | REC:490, 510 | No | Same; needs one Client with both kinds pending |
| R13 | Withdraw success status Notice ("{Kind} work request withdrawn") | REC:520-522 | No | Act on R11 |
| R14 | Withdraw error Notice | REC:523-525 | No | Act; forced by a 4xx, not data |
| R15 | Who: given, family, preferred name, date of birth all filled, each with Change | REC:536-551 | No | **Nobody has a preferred name or a date of birth** |
| R16 | Who: family name / preferred name / DOB blank, drawn "—" | REC:540-545 | Every Client (blank preferred name and DOB). Family name always set | A Client with only a given name (no family name) is not seeded |
| R17 | Every row without a Change (record not live: erased or merged) | REC:165, `canAddDetails` | Esperanza Cole | Merged variant not seeded (R04) |
| R18 | Contact: email and phone both set; phone formatted "(585) 555-0142" | REC:556-557 | Camille Boyd (email + phone) | none |
| R19 | Contact: email set, phone blank "—" | REC:556-557 | All named Clients (Tessa, Imani, Grace, Mira, Noelle, etc.) | none |
| R20 | Contact: email blank and phone blank | REC:556-557 | All 29 tail Clients (no email, no phone) | none |
| R21 | Portal invite: "Never invited" | `lib/portalInvite.ts:107` | Tail Clients without a Contract; Hollis Teague (`not_invited`); Talia Brandt | none |
| R22 | Portal invite: "Invite sent" (invited, delivery sent) | `portalInvite.ts` | Grace Whitfield (`invitePortal`, never accepts); Ines Valdez; Sent-Contract Clients | none (outbox drained to `sent`; inferred) |
| R23 | Portal invite: "Invite pending" / "Not sent, already accepted" / "Marked as spam" | `portalInvite.ts:46-52` | No | **Only `sent` is seeded.** `pending` is transient; `skipped` and `complained` need delivery rows by SQL |
| R24 | Portal invite: "Bounced, needs re-invite" / "Dead-lettered, needs re-invite" (address not suppressed) | `portalInvite.ts:46-52` | No | **Not seeded** |
| R25 | Portal invite: "Accepted" | `portalInvite.ts:56` | Camille Boyd, Tessa Moreau, Imani Brooks, Mira Castellanos (`portalSessionFor`) | none |
| R26 | Portal invite: "Invite refused: signs in through another record" | `portalInvite.ts:58` | Greta Novak (`no_access`) | none |
| R27 | Portal invite: "Invite expired, needs re-invite" | `portalInvite.ts:59` | Aubrey Lindqvist (`invite_lost`) | none |
| R28 | Portal invite: "Invite withdrawn, needs re-invite" (revoked) | `portalInvite.ts:60` | Esperanza Cole (erased revokes the invite) | none |
| R29 | Portal invite: "Portal access removed" (unlinked) | `portalInvite.ts:61` | No | **Not seeded** |
| R30 | Portal invite blocked: suppressed address + bounced/dead-lettered, with the "Blocked email addresses" link | REC:571-578, `isBlockedInvite` | No | **Not seeded.** Needs an `email_suppressions` row for a bounced invite (ADR-0029) |
| R31 | Address set (line 1, 2, locality, region, postal drawn as one string) | REC:586 | No | **Nobody has an address** |
| R32 | Address blank "—" | REC:586 | Everyone | none |
| R33 | Practice questions: none asked, viewer is Owner ("Add a question" link) | REC:604-617 | Every Client viewed as Renata (Practice has no template) | none |
| R34 | Practice questions: none asked, viewer not Owner (no link) | REC:608-616 | Every Client viewed as Dee/Priya/Lena | none |
| R35 | Practice questions populated: one list per section, headed and un-headed groups, blank value "—", checkbox Yes/No, multi-select joined | REC:618-653, `lib/clientDetail.ts` | No | **No Client Field Template and no field values.** The largest block of the screen is never drawn |
| R36 | A question the Practice no longer asks: "Kept, not collected", no Change, singular and plural sentences | REC:184-199, 647-649 | No | Needs a template, a value, then the field archived |
| R37 | Work: empty "No work started yet." | REC:675 | No | **Every seeded Client has an Engagement** (all created through an Engagement Request). Needs a Client created with no request |
| R38 | Work: one Engagement, a row that links to the Engagement page | REC:662-676 | Every Client (e.g. Camille Boyd: Birth, Active) | none |
| R39 | Work: Status Intake | `engagementStatusText` | Grace Whitfield, every fourth tail Client | none |
| R40 | Work: Status Active | same | Camille, Tessa, Imani, Mira, most tail | none |
| R41 | Work: Status Completed | same | Finished tail Clients (`isCareFinished`, completed with `care_complete`) | none |
| R42 | Work: Kind Birth and Kind Postpartum | REC:664 | Camille (Birth), Imani Brooks (Postpartum) | none |
| R43 | Work: several Engagements on one Client, in different phases | REC:668 | No | **Every Client has exactly one Engagement.** `seed:scenario returning-postpartum-client` makes a second Camille Boyd as a separate Client (R57), not a second Engagement on one record |
| R44 | History: "Record created" row, actor named | REC:277, `historyWho` | Every Client | none |
| R45 | History: "Record updated" row | REC:286 | No | **No seeded Client is edited**, so none has an updated row |
| R46 | History: "Data erased on request" row, actor "DoulaCloud" | REC:283 | Not by reading | **Esperanza's erasure is `redact_client_record(...)` by SQL**, which sets `erased_at` but writes no `client_events` row (`00171_client_standing.sql:134`). Her History probably lacks this row. Confirm on the page. Needs an erase through `EraseHandler` (second factor) |
| R47 | History: "{Kind} work started" (request approved by its requester in one act) | REC:293, `historyRows` | Every Client | none |
| R48 | History: "{Kind} work requested" + "approved" by a different person (two rows) | REC:294-297 | No | **No request approved by someone else** (needs Priya request, Renata approve) |
| R49 | History: "work refused: {reason}" | REC:299-301 | No | Not seeded |
| R50 | History: "work request withdrawn" | REC:302-304 | No | Not seeded |
| R51 | History: still-pending request row ("work requested" with no decision) | REC:295, 305 | No | Same as R10 |
| R52 | History: merged-record summary line ("combined with another record / N other records, most recently ... by ...") | REC:261-267, 683-699 | No | **No merged Client** (R04) |
| R53 | History: entries labeled "(from another record, before the two were combined)" | REC:248, 270 | No | Same |
| R54 | History: time-zone note (shown when any row is a day or more old) | REC:252-256, 680 | Probably not | **Seed backdates Engagement ledgers, Contracts, Invoices, Visits and Messages, not `client_events` or `engagement_requests`** (`stack.ts` grep: no UPDATE on either). Every History row reads "N minutes/hours ago". The "Yesterday", weekday and clock-time formats are never drawn. Needs `UPDATE client_events/engagement_requests SET created_at` (and `requested_at`) on a few Clients |
| R55 | History: long ledger | REC:700-709, `hasMore={false}` | No | **Not a state of this screen**: the table is unpaged. A Client's History is `created` plus its requests, so even a long one is a handful of rows. Camille's 34 Activity entries are the Engagement ledger, not this table |
| R56 | History: empty "No history yet." | REC:708 | Unreachable | A Client always has "Record created". Not seedable |
| R57 | Duplicate-name Client (two Clients, one name) | n/a on this screen; shows in search (S24) | Only by `seed:scenario returning-postpartum-client` (second "Camille Boyd", `override: true`), run once per `dev:full` | Not in the default seed |
| R58 | Erase section absent: viewer is not Owner (Dee, Priya, Lena), record not live, or eligibility read not back | REC:152-154, 441-443 | Dee, Priya, Lena on any Client; Renata on Esperanza | none |
| R59 | Erase section: Owner, unsettled Invoices Notice ("Settle or void $X (status) from {date} first") | REC:719-720, 381-386 | Renata on a Client with an open Invoice: Camille Boyd (balance owed), Imani Brooks (overdue) | none (two-factor not needed on this branch, it is checked first) |
| R60 | Erase section: Owner, no unsettled Invoice, no second factor: "You need two-factor authentication" | REC:721-727 | Renata on a Client with no open Invoice (tail, Tessa Moreau paid) | none. Renata has no second factor, so this is her draw on every settled Client |
| R61 | Erase section: control + ConfirmDialog (open, consequence text, confirm) | REC:728-745 | No | **Not reachable on a demo login.** Needs an Owner with a second factor enrolled in the emulator |
| R62 | Erase confirm error (409 raced) | REC:415-420 | No | Same as R61, plus a forced 409 |

Count: 62 rows (R01-R62). Of these, 17 are about acts or transient states that need no seed row (R01, R02, R03, R07, R13, R14, R56 unreachable, R55 not a state, R57 outside the default seed, and role views). Rows the seed cannot show are listed in "Gaps" at the end.

### What links to the sub-routes (for the surface brief, not audited further)

- `details/` (the one way to change a record): each row's "Change" link, built by `detailsChangeHref` (`REC:168-170`) for slugs `name`, `date-of-birth`, `email`, `phone`, `address`, and `sections/[sectionIndex]` for a Practice question. Also its own `check` and `duplicate` pages (a save that matches another Client stops at "Is this the same person?"). Absent on an erased or merged record (R17) and for the portal-invite row.
- `engagement-requests/new`: only the header link "Start new work with {name}" (`REC:201-203, 461`), hidden for a contractor. The role and solo collapse live there (`engagement-requests/new/page.fixture.ts`: `asApprover`, `asTeamOwner`, `asSoloOwner`).

## Screen 2: Client search

Source is `file:line` in `SRCH` unless named. Server matching is `api/internal/client/match.go FindMatches`: name is a case-insensitive substring over given, family and preferred name; date of birth, email (case-insensitive) and phone match exactly; a record matches on any one field (OR). Live and erased Clients are searched, merged tombstones are not. There is no paging or cap: every match comes back, ordered by given name.

| # | State | Source | Seeded? which Client | Gap |
|---|---|---|---|---|
| S01 | Contractor door (explains, links to Set up a Practice) | SRCH:369-374, `ContractorDoor.svelte` | Lena Vasquez signed in | none |
| S02 | Form at rest: four fields, no results | SRCH:376-380, 235-291 | Any Staff member | none |
| S03 | Refusal: nothing typed ("Enter a name, date of birth, email or phone to search") | SRCH:183-187 | Act | none |
| S04 | Refusal: half-typed or invalid date of birth, named as a date | SRCH:173-179, `lib/intakeDate.ts` | Act | none |
| S05 | Search submitting (Button loading) | SRCH:289 | Act | none |
| S06 | Search error: BFF refusal or network failure in the ErrorSummary | SRCH:193, `orThrownMessage` | Act (force a 403/500) | none |
| S07 | No matches, a one-word name typed: copy says the name carries onto intake | SRCH:353-357, `carriedGivenName` | Any unmatched name | none |
| S08 | No matches, no carried given name (email, phone, DOB only, or a two-word name) | SRCH:357 | Any unmatched email | none |
| S09 | Exactly one match: "1 match", "Not the right Client?" | SRCH:225-227, 342-346 | Search "Camille" (one Camille by default), or email `camille.boyd@sim.doula.cloud` | none |
| S10 | Many matches: "N matches", "None of these is the right Client?" | SRCH:226, 344 | Search "a", or a surname "Grier" (Morgan and Avery Grier: 2) | none. No paging exists to show |
| S11 | Match on given name | match.go:79 | Any Client | none |
| S12 | Match on family name | match.go:79 | "Boyd", "Grier", "Estrada" (Casey and Quinn), "Reyes" (Tamsin and Odalys) | none |
| S13 | Match on preferred name | match.go:79 | No | **Nobody has a preferred name** |
| S14 | Match on date of birth | match.go:81 | No | **Nobody has a date of birth** |
| S15 | Match on email, case-insensitive | match.go:82 | Camille Boyd and every named Client; typing `CAMILLE.BOYD@SIM.DOULA.CLOUD` | none. Tail Clients have no email to find |
| S16 | Match on phone (exact string) | match.go:83 | Camille Boyd `(585) 555-0142` (inferred: the BFF may normalize before storing; type the exact stored form) | Only one Client has a phone, so a phone search never returns more than one |
| S17 | Row line: "Added {date} · No work started yet" | `lib/clientMatch.ts:25` | No | **Every Client has an Engagement** (as R37) |
| S18 | Row line: one open Engagement, "{Kind} · open now" | `clientMatch.ts:31-34` | Every seeded Client except the completed ones | none |
| S19 | Row line: several Engagements, "N open now" | `clientMatch.ts:32` | No | **No Client has several Engagements** |
| S20 | Row line: one Engagement ended, "{Kind} · ended {date}" | `clientMatch.ts:48` | A completed tail Client (`isCareFinished`) | none (inferred: the status change records a completion) |
| S21 | Row line: all ended, "most recent ended {date}" | `clientMatch.ts:48` | No | Needs 2+ Engagements |
| S22 | Row line: ended with no date ("ended" / "all ended") | `clientMatch.ts:45` | No | Comment says "only a seeded row". Unreachable through the product; not worth seeding |
| S23 | Erased Client appears (name "Erased Client") | match.go:76 `standing IN ('live','erased')` | Esperanza Cole: found by "Erased" (her name is now "Erased Client"), not by "Esperanza" | none |
| S24 | Two rows with one exact name, told apart by the "Added" date | `clientMatch.ts` | No (default seed). `seed:scenario returning-postpartum-client` makes a second Camille Boyd, once per start | Not in the default seed. Closest: two Griers, two Estradas, two Reyes, two Morgans |
| S25 | Opened from the name question's Back: boxes prefilled, search re-run, results heading focused | SRCH:212-222 | Act from `clients/new/name` | none |
| S26 | Repeat search with the same count re-focuses the heading | SRCH:301-309 | Act | none |
| S27 | Role: Owner, Admin, employed Doula draw one form | SRCH:376 | Renata, Dee, Priya | none (no solo branch, finding 1) |
| S28 | Tombstone excluded from results | match.go:76 | Not testable | Needs a merged Client (R04) |

Count: 28 rows (S01-S28). Search has no loading skeleton of its own, no paging, and no empty-Practice state (the Clients list owns the zero-Client case; SRCH header comment).

## C. Sign-ins `dev:full` offers

Source: `docs/testing/walk-a-screen-locally.md` step 6, `DEMO_ACCOUNTS` (`demo-practice.ts:160`). Password for every account: `demo-password-local-only`. Staff sign in at `<dev origin>/login`.

| Role | Name | Email |
|---|---|---|
| Owner (also Admin and Doula), no second factor | Renata Alvarez | `renata.alvarez@sim.doula.cloud` |
| Admin, not a Doula | Dee Whitlock | `dee.whitlock@sim.doula.cloud` |
| Employed Doula | Priya Raman | `priya.raman@sim.doula.cloud` |
| Contractor Doula | Lena Vasquez | `lena.vasquez@sim.doula.cloud` |
| The other eleven Rooted Staff, employed or contracted | e.g. Joss Adeyemi | `given.family@sim.doula.cloud` |
| Client (portal, magic link, no password) | Camille Boyd | `camille.boyd@sim.doula.cloud` |
| Client (portal, after a loss) | Mira Castellanos | `mira.castellanos@sim.doula.cloud` |

Is a solo Practice seeded? **No.** `dev:full` seeds one Practice with fifteen Staff and fourteen Doulas. Maya Okonkwo's solo Practice (Owner, Admin and Doula, the only Doula) exists only through `bun run --cwd app seed:scenario <name>` (`app/scripts/scenarios.ts`): `connect-ready`, `fresh-practice` (empty), `first-time-client` (Hannah Sorensen: birth work, invited, not accepted), `loss-client` (Nadia Haddad signed and booked; Rana Saleh with a loss). Each builds its own Practice; Maya signs in as `maya.okonkwo.<suffix>@sim.doula.cloud` with the same password, the address printed by the command. None of the three screens audited here differs for Maya (finding 1). `SEED_SECOND_FACTOR=1 seed:staff-session` is the one path that makes an Owner with a second factor (R61).

## D. Seeded facts other climbed screens' rubrics depend on

Rubrics read: `.impeccable/rubrics/{clients-list,contracts-list,engagement-record,invoices-list,on-call,schedule}.md`. A seed extension must not move any of the following; each is read on the rendered page, so read before and after.

- **The Clients list rubric** reads counts off the list (`dev:full`, "30+ Clients", 30 loaded per page, T10's "Downloaded clients-2026-11-14.csv, 16 Clients" is a filtered count). **Adding any Client, or attaching a Client to a Doula, changes the Clients list paging, the money-owed set (17 since #3155: 16 on open care and Alma's ended birth), "no Contract" set, due-month set and each Doula's "Mine".** Priya's Clients are Camille, Tessa, Imani, Grace and Mira (T4's "first Client on the first screen"). Camille is the T-example named in the list ("Camille") and T3's due-in-March group.
- **Engagement record rubric** names: Camille Boyd (birth, due in 20 days, "37 weeks", signed Contract, an open Invoice, Birth Plan "No epidural unless I ask twice. Nitrous if it is offered.", Priya then Bethany by Narrowing, a coverage gap tonight, 34 Activity entries, ten weeks of history); Grace Whitfield (Contract sent, in intake); Tessa Moreau (paid); Imani Brooks (postpartum, overdue Invoice); Mira Castellanos (loss six days ago); Imogen Okafor (a Doula, no due date); Tamsin Reyes (due in 25 days, no Doula, six Offers); Talia Brandt and June Okonkwo (Draft not sent); Willa Sandoval (voided); Odalys Reyes (voided and replaced by a Draft); Morgan Grier (Lena by Narrowing covering Marisol's gap; $450 Doula fee to Lena, paid); Morgan Calloway (36 Visits, past one page of 30); Avery Grier (outcome unknown). **Do not edit, merge, erase or add an Engagement Request or Engagement to any of these.** Extending Camille's Client record (a phone is already set on her) with an address or date of birth is safe for the Engagement record; adding a second Engagement is not.
- **Contracts rubric**: "a book of 31 or more", nine Contracts awaiting signature (six Sent: Grace today, then 2, 5, 9, 24, 41 days; three Draft: today, 1, 6 days), three void requests (Priya 1 day, Joss 4, Rowan 11), one declined with a reason, two voided by Dee; Ines, Hollis, Aubrey, Greta and Esperanza each hold a Sent Contract with Remind withheld for one reason (Sending, Invite, Re-invite, No access, Erased). **Do not change Hollis, Aubrey, Greta or Esperanza's portal state, and do not give Esperanza an Invoice or a Stripe Customer without recounting Contracts' "Erased" row.** Giving Esperanza an Invoice to show R09 changes Invoices, the Clients list's owed set and Contracts' Erased row.
- **Invoices rubric**: 36 Invoices (32 across the tail and named Clients plus Priya's four), six overdue, three on Stripe's rail (INV-0019, INV-0020, INV-0030), INV-0012 in T-text. **Any new Invoice shifts the numbering and the owed total.**
- **On call and Schedule rubrics**: due dates start from the current day; Morgan Grier covered by Marisol then Lena; Casey Estrada narrowed (last week uncovered); Priya away tonight on Camille with nobody covering and Bethany from her due date; Quinn Estrada's own start rule; Tamsin (25 days, no Doula); Imogen (no window); Dee changed the on-call rule twice; 42-43 Visits in the next 30 days across 11 of 14 Doulas; two Visits whose Doula left the Engagement (Joss's on page one, Kimiko's behind "Load more"). **Naming a Doula on a Visit attaches her to the Engagement** (grading-round.md step 1): Schedule's first seed put five Doulas on one Client and scrolled the Clients list sideways.
- **Names used in surface briefs for these two screens**: none yet. Names in the seed that the two screens already lean on: Esperanza Cole (the only erased record), Grace/Hollis/Aubrey/Greta (portal-invite words), Camille Boyd (only phone and portal accepted with a Contract).

Safe seeding for the gaps in this audit, given the above: add the new states on **new Clients** (a new family name not already in the cast; avoid Grier, Estrada, Reyes, Boyd), with no Doula named, no Visit, no Invoice and no Engagement Request approved by an agency approver, so the Clients list's counts and the Schedule's Visits do not move. The Clients list count will still rise (30+, more than one page already), and the Clients rubric's own T10 reads a filtered count. A new Client with no Engagement is the one exception to the "every Client has an Engagement" rule and shows in the Clients list's "no Engagement" set, which the Clients rubric may read.

## Gaps (states the seed cannot show)

Record: R04, R09, R10, R11, R12, R13 (act on R11), R15, R16 (family-name-blank part), R22-partial/R23, R24, R29, R30, R31, R35, R36, R37, R43, R45, R46 (probably), R48, R49, R50, R51, R52, R53, R54, R61, R62.
Search: S13, S14, S17, S19, S21, S24 (exact duplicate name), S28 (and S22 is unreachable, not worth seeding).

Not seed gaps (acts, transient or unreachable): R01, R02, R03, R07, R14, R55, R56; S03-S06, S25, S26.
