---
version: 1
slug: "practices-practiceid-clients-clientid-page-svelte"
primary_target: "app/src/routes/practices/[practiceId]/clients/[clientId]/+page.svelte"
related_targets: ["app/src/routes/practices/[practiceId]/clients/[clientId]/+page.ts","app/src/routes/practices/[practiceId]/clients/search/+page.svelte","app/src/routes/practices/[practiceId]/clients/search/+page.ts","app/src/lib/components/templates/RecordDetail.svelte","app/src/lib/clientDetail.ts","app/src/lib/activityLedger.ts","api/internal/client/match.go","app/scripts/demo-practice.ts"]
---

Scope: the Staff app, seventh surface and the second record, the Client (#2754), with the search that finds one before one is added. Mode: Operate. Audience and jobs: `.impeccable/rubrics/client-record.md` (Maya, Dee, Renata, Priya, Lena, keyboard, screen reader, phone). Grading: that rubric (40) and `.impeccable/rubrics/craft.md` (20, target 18), three blind graders, median.

In: `clients/[clientId]/` and `clients/search/`. The ledger drawn on this record is in. Out: `clients/new/` (#2759), the Engagement requests list (#2751), the Practice-wide Activity screen (#2756).

Each page on its own, and the whole (the founder, 2026-12-10: "treat each one individually but also consider them holistically"). The Client has twelve pages and, once the record takes the section list, a pane per section. Each is designed and graded as its own page, and the jobs are walked across them:

- **Each pane of the record** (the care, the details, the Practice's questions, Activity, Erase, as the design call names them) gets its own design call, its own block of checks in the rubric, and its own line in every round's findings, as the Engagement record's panes did (#3028 to #3039).
- **Each page under the record** gets its own block too: `details/name`, `details/date-of-birth`, `details/email`, `details/phone`, `details/address`, `details/sections/[n]`, `details/check`, `details/duplicate`, and `engagement-requests/new`. A block holds what is this Client's about the page: what it asks and in which words, what it shows of the record it is changing, where Save and Cancel land, where focus goes, and what the record says afterward.
- **The whole** is the jobs, which cross pages (find the Client, open the record, change the phone on its question page, land back on the row changed), and one set of checks read on every page: the name the person is called by, the words for the same thing, the way back, and the header a reader keeps or loses.
- **The line with #2759.** Those nine pages are built on the QuestionPage and CheckAnswers templates, which #2759 climbs once for every flow, last. This climb changes what a page asks, says and returns to; a finding about the template itself (its layout, its error summary, its button row) is written on #2759 and not built here, so the template is not redesigned on one flow ahead of the others.

Second reader: the procedure's second reading is `agy` with Gemini. On 2026-12-10 the founder's Gemini quota was spent, so a second Opus agent takes that slot for this climb with Gemini's brief, and Gemini 4 Neon (`gemini-4-neon-high`) reads the rubric once if the quota returns before the climb closes.

## Direction contract

THESIS: The category standard for a person's record, at the craft of Linear, Stripe Dashboard and GOV.UK services (ADR-0063). The Client is the person across time; an Engagement is one piece of care. This page says who the person is and how to reach the person, shows each piece of care with where it stands, and is the way into each. It does not hold a second copy of what an Engagement record holds. It reads as the Engagement record's sibling: the same header, facts strip, section list and pane, `SummaryList`, Badge hues and ledger.

STORY: Maya, woken at 3 a.m., opens Camille's page and calls the number in the header without looking for it; the hospital and the partner's name are one action away (`personas/solo-birth-doula.md:17`, `journeys/solo-birth-doula.md:67`). Dee, after an intake call, fills in the date of birth, the phone, the address and the Practice's own questions a row at a time (`journeys/non-doula-admin.md:84`). Renata opens a Client who has come back and reads, without opening either, the birth and the postpartum care with each one's Contract, what is owed and which Doula has it (`journeys/practice-owner.md:143`, `simulation/worlds/rooted-birth-collective.md:125`). Anyone asked who changed the phone number answers from the Activity.

FORM: Canon, on `RecordDetail`. The arrangement (which sections, their order, what the header holds, whether the section list is taken) is the design call's, run beside the baseline round; ADR-0018's 2026-12-08 amendment names this record as `sectionList`'s second consumer. The signature is the activity ledger (ADR-0063:28); no other.

## Drawn, where words and numbers fall short (the founder, 2026-12-10)

The founder asked that this climb consider SVG where it shows data or a state that text and numbers convey poorly or not at all, and named the timeline as the example. The design call proposes candidates for each pane and page, and the founder picks among drawn variants in the browser, on the real record (never a static swatch). Candidates the call starts from:

- **The person across time.** Each piece of care as a span on one time axis, with today marked: when it started, the due date or the birth, when it ended, and the gap between a birth two years ago and the postpartum care now. A table of Kind, Status and Started cannot show length, order, overlap or the gap. This is the record's thesis as a picture.
- **The Activity by day.** The ledger's rail: which days hold entries and how many, so a reader sees the busy week before reading a line.
- **Money on a piece of care.** Billed, paid and owed as one segmented bar beside the figures.
- **The portal sign-in's steps.** Invited, delivered, signed in, with the step that failed marked.

What a drawing must meet to stay, each a rubric check:

1. It shows something the words beside it do not (length, order, proportion, a gap). A drawing that only restates a label is removed (the rubric's 8, "no box carries no information").
2. Every fact it shows is also in text a screen reader reads, and the drawing is hidden from assistive technology or named once; nothing is told by color alone, and it holds in forced colors.
3. It fits from 320px, sized by its container (ADR-0024), and costs the first screen no fact a job reads.
4. It is graded by the job: a blind walker answers the question it is for (which care came first, how long ago, is anything owed) at least as fast as from the text.

Precedents in the records: the Engagement record's 42-week line in its Pregnancy cell stayed (#3040), in Secondary Ink and surface tints, with the words carrying every fact. The Clients list's due strip was built and reverted after all three graders judged it to hurt the list (60e08e41, ADR-0063:28). ADR-0063 allows one signature component, the activity ledger: a time axis for the person is read as that ledger drawn, and whether it is a second signature is the founder's to say when the variants are shown. Build agents read the `dataviz` skill before drawing.

## Where this screen differs from the Engagement record, and why

- **A person, not a piece of care.** Visits, Messages, Invoices, the Contract, the Birth Plan and the Care Plan belong to an Engagement (`GLOSSARY.md`), and the Engagement record holds them. This record shows each Engagement's standing and links to it.
- **Search fronts intake.** "Find a Client" exists so a returning Client is found before a second record is made (CB-G1, #1236, ADR-0017). Looking a Client up by name is also the Clients list's Name filter. What is typed is never in the address (#1829).
- **One act is not undone.** Erase (ADR-0027) is the Owner's, last, behind a second factor and a confirm step.

## Category baseline

Read 2026-12-10 by an Opus agent from each product's own page: `client-record-category-baseline-research.md` holds the quotes and addresses. Four rows stayed unread (23, 30, 31, S17) and none of them is declined. Three personas were asked where the records were silent (Maya, Dee, Renata, 2026-12-10); what each said is cited in the row. Verdicts by the orchestrator, 2026-12-10. Owed before the baseline round: the two readings of the declines.

### The record

| # | Convention | Verdict | Reason |
| --- | --- | --- | --- |
| 1 | Header: the name and a few identifying facts | Build | MOJ identity bar, Stripe's customer page. Today the `<h1>` stands alone. Four facts, each with its label: Care (the kind and phase of each piece under way, or "No care under way"), Doula (each Doula on care under way, or "No Doula yet"), Owed (the person's total, only for a reader the BFF serves money), Client since (the month and year the record was added, which tells two namesakes apart once a record is open) |
| 2 | Status at a glance | Build | With row 1. An erased record says "Erased" and the day in the Care fact's place |
| 3 | Primary actions in the header | Build | Stripe: "the most commonly used actions in the page header". "Start new work with {name}" stays (#496); the Client's number joins it as an outline `tel:` link, as on the Engagement record (its row 27, #3040). A header budget of three decisions on a phone holds here too (PR-G10) |
| 4 | An Actions menu | Declined | The same decision as the Engagement record's row 28: every other act sits in its section beside the fact it changes (`govuk-alignment.md:137`, "one row action opens the change"), GOV.UK has no overflow-menu pattern, and a menu puts each act behind a disclosure |
| 5 | Change a fact from the fact | Have it | each row's Change with the row's name in hidden text (#2048) |
| 6 | A missing value is a link to enter it | Build | GOV.UK summary list: "Show a link to the appropriate question page in the value column". Today a dash with "Change" beside it. Dee's job after intake is filling exactly these (`journeys/non-doula-admin.md:84`) |
| 7 | After a change, back on the record | Have it, checked | The details journey returns with an outcome line; the rubric walks one Change from each group and reads where it lands and where focus is |
| 8 | One Edit for the whole profile | Declined (an edit form); Build (one link that asks every unanswered question in turn) | #2048 (closed): the founder chose a Change per row over an edit form. Reading 2: after intake Dee fills eight to twelve blanks for each Client (`journeys/non-doula-admin.md:84`), a round trip each. The Engagement record draws that link when details are missing (`EngagementScreen.svelte:2891`, #1610); the record draws it under the same rule. The design call reads #2048 before placing it, because #2048 took a link to the whole journey out of this header |
| 9 | Call, email or copy from the contact | Build (call, email, and the value still copied as text) | Call: HubSpot's record and the Engagement record's `tel:` link; Maya calls in labor (`journeys/solo-birth-doula.md:155`). Email is a `mailto:` link. Reading 2: a link's words are hard to select, and Dee at a desk with mail in the browser can then neither send nor copy; so the value stays plain text and the link stands beside it |
| 10 | Related records listed on the person, each linked | Build (each Engagement with its standing); Declined (Invoices, Visits and Messages listed here) | Renata reads "each open Engagement's Contract state, Invoice state and Doula from the list, with no Engagement opened" (`journeys/practice-owner.md:143`), and a returning Client has two. Each piece of care shows: birth or postpartum, its phase, its due date or the day of the birth or the day it ended, how it ended where that is recorded (a loss is never drawn as a birth, `personas/loss-client.md:25`), its Doula(s), its Contract's state, and what it owes. Today the row is Kind, Status, Started. The lists themselves belong to the Engagement and are one action away on its record; Dee reaches a bill from Invoices (`journeys/non-doula-admin.md:149`); no persona asks for a second copy here (Maya, Dee, Renata: nothing on record). 2026-12-12, the founder kept this row (#3209): no link to write a Message on the care under way, because the care card already opens the care record, where Messages is one more action |
| 11 | Money for the person | Build | What each Engagement owes on its row, and one owed figure for the person where more than one owes. Renata: Clients "owing money on work already finished" (`simulation/worlds/rooted-birth-collective.md:113`). Served by the BFF, shown to no reader the BFF refuses money (ADR-0008) |
| 12 | An empty section says why and what to do next | Build | "No work started yet." gains the way to start it for a reader who may; the rubric holds each empty section to one line |
| 13 | Loading, error and empty kept apart | Build | The page frame has it. The side reads that fail silently today (erase eligibility, the Practice name) say so in place |
| 14 | A timeline, newest first, who and when | Build | The shared ledger by day, as the Engagement record draws it (#3038), named Activity: `GLOSSARY.md:81` says to avoid "history", and `PRODUCT.md:36` asks that the ledger be "treated consistently wherever a record is shown". Today a `DataTable` named History. Each change says which fact changed ("Phone number changed"), so "who changed the phone number, and when" is answered from the entry; today every edit reads "Record updated" (reading 2) |
| 15 | Recent activity here, the full log a step away | Build (paged by the BFF, "Load more"); Declined (narrowing by kind) | Paging: an unpaged read grows without limit. Kinds: a Client's own Activity is changes to details, requests to start work, merges and an erasure, tens of entries; the Engagement record needed kinds because T6's entries fell past the first 30, and no job here does |
| 16 | Staff notes on the person | The founder's decision (question 1) | First verdict: Declined, the Practice's own questions hold them (Maya added "Intake notes" as a question, `test-plans/solo-birth-doula.md:199`, ADR-0017), and notes on one piece of care are the Care Plan (`GLOSSARY.md:51`). Reading 2 does not accept it: that question exists only where an Owner added one, it is one undated block, and what Priya should know about Camille's first birth does not reach her on the new postpartum care. Whether the person has notes of the person's own is new data and the founder's to say; until then the row is neither built nor declined |
| 17 | Two columns at wide widths | Build, as the design call arranges it | Stripe's two columns; ADR-0018's 2026-12-08 amendment; arranged by container width (ADR-0024) |
| 18 | Tabs | Declined | GOV.UK tabs: "do not use the tabs component as a form of page navigation"; the Engagement record's row 6 |
| 19 | Section navigation | Build, with row 17 | MOJ side navigation; the Engagement record's section list |
| 20 | Back returns to where the reader was, as it was left | Build | GOV.UK back link: "in the state they last saw it". From the Clients list it does. From "Find a Client" it goes to the list, and the browser's Back finds the search empty. See S15 |
| 21 | Breadcrumbs | Declined | GOV.UK: "Never use the back link component together with the Breadcrumbs component", and this record keeps its back link, "Clients" (`govuk-alignment.md:160`, #2142). The Engagement record dropped its own on 2026-12-08 (#3022, same line); whether this record follows is the design call's, and a change is written on that line |
| 22 | Next or previous record | Declined | no job on record; the Engagement record's row 17 |
| 23 | A deep link to a section | Build | unread, so not declined. Today a section's `id` is made from a heading that carries the Client's name, so the hash differs for each Client; each section takes a fixed id |
| 24 | Keyboard shortcuts | Declined (#2956) | the founder's decision of 2026-11-15: none in v1 |
| 25 | Copy an identifier or the link | Declined | no job on record; the address bar holds the link; the Engagement record's row 15 |
| 26 | Merge duplicates | Have it (the merged record); Build (a way to say two records are one person) | A merged record redirects to its survivor and its Activity says so (ADR-0040, #813). Reading 2: a merge is offered only when two records collide on a key, so "Cami Boyd" with a new number and the old "Camille Boyd" stay two records with no way to join them. An Owner or Admin gets a link on the record to the existing duplicate page. The design call reads ADR-0040 first; if it forbids a merge without a collision, this becomes the founder's decision |
| 27 | Delete or archive, guarded | Have it | Erase (ADR-0027): the Owner's, last, blocked by an unsettled Invoice, behind a second factor and a confirm step. `personas/loss-client.md:30`: "Deletion is not the answer" |
| 28 | Export one person's data | Declined | no job on record for one person; the Clients list exports what it shows (#2891) and the Practice's whole export is under Settings (TB-G12) |
| 29 | Print the record | Declined | no job on record; Jane prints a chart, and the document a doula prints here is the Birth Plan, which has its own print; a signed Contract downloads as a PDF |
| 30 | What a role without access sees | Have it, checked | unread, so not declined. ADR-0008 grants a contractor the Engagements she holds an attachment on, and she reaches a Client only through one; she is drawn no control the BFF refuses; the rubric walks Lena and Priya signed in as themselves |
| 31 | Offline | Build | unread, so not declined. ADR-0059: a doula reads her Clients with no signal. The rubric checks the record reads from the device's copy with the network off and says it may be out of date; writes say they need a connection |
| 32 | Times in a stated zone | Have it | the Practice's zone, said where the reader's differs (ADR-0036) |
| 33 | The phone's arrangement | Build | With rows 17 and 19: below the two-column floor the list is the page; the first screen at 375×740 holds the name, the call link and the care under way |
| 34 | The address opens a map | Build | Reading 2: a postpartum Doula drives to the Client's home. A link beside the address, which sends the address to a map only when pressed |
| 35 | The portal invite's act beside its state | Build | Reading 2, and row 4's own rule: the row says "Expired" or "Bounced" with no way to send again beside it. The act, or the link to where it is done, stands on the row |
| 36 | A text-message link | Build (in Details, beside the phone number; not in the header) | The founder's decision of 2026-12-12 (#3209): where a phone number is on file, Details shows "Send a text", an `sms:` link to the number, beside it, named "Send a text to {full name}"; none with no number or on an erased record. It is not in the header, which keeps three decisions on a phone (row 3, PR-G10). First verdict, Declined: the written channel is the Engagement's Messages (`GLOSSARY.md`, Message), which the Practice can read later, and Maya calls in labor (`journeys/solo-birth-doula.md:155`); round 3's graders said that did not hold for a Client who answers texts and not calls (Alma Sutherland's note) |
| 37 | A second contact (a partner's number) | Declined | no job on record; a Practice that wants it asks it as one of its own questions (ADR-0017) |

### The search

| # | Convention | Verdict | Reason |
| --- | --- | --- | --- |
| S1 | A global search, or one above the list | Declined (global) | Above the list: the Clients list's Name filter. This page is the find-before-add step, reached by "Find or add a Client". A search across every kind of record is not this surface's, and no persona asks for one; MOJ: "Do not add the search component to the" header |
| S2 | Opened by a key | Declined (#2956) | no shortcuts in v1 |
| S3 | Results as you type | Declined | The recorded rule for a typed field on every climbed list: a typed control waits for its button, and only selects, boxes and radios apply when changed (#2888). The page then works before its script loads, on the slow connection ADR-0059 names. Stripe and Linear show results as typed; the first reason written here, #1829, did not hold (reading 1: a request body is not logged) |
| S4 | One box matched against the likely fields | Declined | #2143 (closed) records the four fields. A date of birth needs its three boxes (GOV.UK date input), and a miss hands each typed field to intake by name (#1611), which one box cannot do |
| S5 | Partial terms | Build (phone matched whatever its punctuation); Declined (part of an email or a phone) | A phone typed "585-555-0142" must find one stored another way; today the match is exact on the stored string. Part of an email or number: no job on record; the records have a Staff member holding a whole phone number (#1611) |
| S6 | The matched text highlighted | Declined | Algolia: highlighting shows "why a result matched". Here a result says which field matched in words instead, because the date of birth, email and phone are deliberately not printed on a result row. Build: each result names what it matched on |
| S7 | A count of results | Have it | the heading "N matches", focused on arrival |
| S8 | An empty result says so and what to do next | Have it | "Add a new Client", carrying what was typed |
| S9 | Recent searches and recent records | Declined | A stored search is a stored name, date of birth, email or phone on the device, which #1829 keeps out of history; no job on record |
| S10 | Filters and order within results | Declined (filters, a chosen order); Build (a stated order) | The fields widen a search, since each is matched on its own so a returning Client with a new family name is still found by a date of birth (ADR-0017). So the order does the narrowing: a result that matches every field typed comes first, then by how many it matches, then by name, and each says what it matched (S6). A reader narrows by typing another field, which is the filter. Today the order is by given name alone, and "Ann" finds Joanna, Hannah and Deanna (ADR-0017:458) |
| S11 | Keyboard through results | Have it | results are a list of links in order; the heading takes focus on arrival |
| S12 | What a result row shows | Build | Today the name and one line of when added and last cared for (#2143). Reading 2: a caller cannot say when her record was added, but can say who her doula was; the line gains the Doula of the most recent care |
| S13 | Paging | Build | Today the BFF returns every match with no limit. The BFF returns the first 20 in S10's order and says how many more match, and the screen says to add a detail |
| S14 | The query in the address | Declined (#1829) | a Client's details in a query string land in request logs, the browser's history and any shared link |
| S15 | From a result to the record and back to the results | Build | GOV.UK back link: "in the state they last saw it". Opening a result and pressing Back returns to the results as they were, the boxes filled, with nothing in the address (the per-tab store #1835 already uses for the name question) |
| S16 | Visible labels | Have it | |
| S17 | Search scope for a role | Have it, checked | unread, so not declined. A contractor is drawn `ContractorDoor` and no search (#539); the BFF refuses the search, checked signed in as Lena |
| S18 | A whole name finds the person | Build | A defect both readings and the research missed until reading 2: "Camille Boyd" typed in Name finds nobody, because the whole string is matched against each name column on its own (`search.go:49`, `match.go:74`). The Clients list's Name filter finds her. Each word typed must be found in one of the name columns |
| S19 | Searching, refused and offline are said | Build | Missing from the first table (reading 1). The button shows it is searching; a refused search says so and keeps what was typed; with no connection the page says a search needs one (ADR-0059) |
| S20 | Clear the search | Declined | no job on record; a new search replaces the last one, and the boxes are four |
| S21 | Erased and merged records in results | Have it, checked | A merged record is never a result and an erased one is (`match.go:71`, `standing IN ('live', 'erased')`); the rubric checks an erased result says it is erased |

The nine pages under the record sit on the question-page pattern, whose own baseline is #2759's; this climb's blocks for them are in the rubric.

The three personas' answers of 2026-12-10 are in `client-record-persona-answers.md`. The two readings are `client-record-baseline-reading-1.md` (every cite opened) and `client-record-baseline-reading-2.md` (a category-trained reader; a second Opus agent in Gemini's slot). Reading 1 found four rows that did not hold (21, S3, S5, S10) and five wrong cites (4, 28, 29, 30, S4); reading 2 did not accept four declines (8, 9's copy, 16, 26's merge act) and named S18. Each is answered in its row above.

## What the current screens contradict

- "History" for Activity (`GLOSSARY.md:81`); row 14 renames it.
- The record draws its own table where `PRODUCT.md:36` asks for the shared ledger; row 14.
- `+page.ts:10-12` describes an "Edit" link that #2048 removed; the first build corrects the comment.

## Seed

`client-record-seed-audit.md` lists 90 states and the ones the demo Practice could not show. The seed build of 2026-12-10 adds: Camille's person fields and ten weeks of changes by three Staff; a Client Field Template with one archived question; a returning Client with two pieces of care; a Client with no work; requests pending, refused, withdrawn and approved by another; a merged pair; three portal invite states; two namesakes and a preferred-name match. Not seeded: a second factor for Renata (it would put a code step in every grader's sign-in), so the Erase button and its dialog are read by the orchestrator on a record no job grades: since round 4 a second Practice, Willowbrook Doula Circle, has an Owner with a second factor, Marguerite Ellison, and two Clients nothing is owed on, reached with the session the seed prints (`docs/testing/walk-a-screen-locally.md`, step 6, #3217); an erased Client with a Stripe redaction date (it needs an Invoice, which moves the Invoices list's count).
