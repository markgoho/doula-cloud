# Client record and Find a Client (#2754): design call, 2026-12-10

The arrangement the climb builds, decided before the first build (`grading-round.md`, "Before the baseline" step 6) by one Opus agent, read-only, in 45 minutes. **Not opened, cited second-hand where cited:** `PRODUCT.md`, `GLOSSARY.md`, ADR-0008, 0021, 0022, 0024, 0027, 0036, 0058, 0063, issues #2143, #1829, #2888, the Engagement design calls r2 and r3, reading 1 of the baseline and of the rubric, and the nine pages' and the search page's full source (their labels were read by search). Opened in full or in part: the rubric (`rubrics/client-record.md`) and its reading 2, the surface brief with its category baseline and its reading 2, the persona answers, the Engagement record's design calls r1 and r4, `EngagementScreen.svelte`, `RecordDetail.svelte`, `RecordFacts`, `StatusCard`, `SwapEntry`, `ActivityLog`, `activityLedger.ts`, the record's `+page.svelte` and its nine pages, `clients/search/+page.svelte`, `api/internal/client/` (`detail.go`, `match.go`, `search.go`, `merge.go`, `events.go`, `list.go`, `list_owed.go`, `list_order.go`), `api/internal/portalinvite/mount.go`, `DESIGN.md` (Record sections, Status-headed card, One Meaning Per Hue), `docs/design/brief.md:200-212`, `govuk-alignment.md:137,160`, ADR-0017 (amendment), ADR-0040, ADR-0059, issues #2048, #1610, #2142, #1835, #3022, #3040.

Heights are **estimates**; every build reports the real figure. Nothing here is a rubric amendment; §12 lists the ones this call forces, for the orchestrator to write, dated.

The reasons in one line: the record is the Engagement record's sibling (same `RecordDetail` `sectionList`, same `RecordFacts` strip, same `ActivityLog`, same header moves), and differs only where a person differs from a piece of care: the care is a list of status-headed cards, not a set of sections.

---

## A. The header

### Title

`fullName(detail)`: the preferred name, else the given name, then the family name (`brief.md:206`, the #2111 amendment; `personName.ts`). Camille Boyd with preferred name Millie is **"Millie Boyd"**. Every line under the heading names the person by `firstName`: "Millie". Nothing in our copy says "Camille" except the Details pane's Given name row and a search result's "matched" line (D).

### The facts: `RecordFacts` in `statusLine`

Drawn through the Engagement record's `statusLine` snippet and `RecordFacts` (#3040), so 4a reads the same component. Four cells, in this order. Below a 34rem strip each is a ruled row, label beside value (RecordFacts' own rule).

| State | Care | Doula | Owed (a reader served money) | Client since |
|---|---|---|---|---|
| One piece under way | "Birth, Active" | "Priya Raman" | "$750.00 owed" / "Nothing owed" | "Sep 2024" |
| Two under way (Alma: postpartum under way; Joanna-like two open) | `rich`: one line per piece, "Postpartum, Active" over "Birth, Intake" | one line per piece with its kind when two: "Postpartum: Bethany Kroll" | the person's one total | "Mar 2025" |
| Care ended, none under way (Alma's birth alone, Mira) | "No care under way" | cell absent | total across every piece, ended included ("$400.00" + red Badge "12 days overdue") | month year |
| No care ever (Dana) | "No care under way" | absent | absent when the BFF serves no Invoice at all, so nothing reads "Nothing owed" for a person never billed | month year |
| Work asked for, waiting (Joanna) | "Birth and postpartum asked for" | absent | absent | month year |
| Under way, nobody on it | "Birth, Intake" | "No Doula yet" (the Engagement record's words) | as above | month year |
| Erased (Colette) | cell label **"Record"**, value "Erased Dec 2, 2026" (1d) | absent | absent | month year |
| A loss (Mira, care still Active after the loss) | "Birth, Active" (never "postpartum", never "born") | names | as above | month year |
| Owed read refused | | | "Could not be read" (T10: never "Nothing owed" or $0) | |
| Contractor (Lena) | only the pieces she is attached to | her Engagement's Doulas | **cell absent** (ADR-0008) | month year |
| A Practice of one (Maya) | as above | **cell absent** (#3126's rule: no Doula column on a Practice of one) | as above | as above |

- **Care** is kind and phase only: no date. The date lives on the care's card, so the header sums and the card tells (8c; the Doula and Owed exemption extended to Care, §12).
- **Owed** words are the Clients list's (`clients/+page.svelte:836`, `owedTotal`): "$750.00 owed"; overdue "$400.00" with the red `Badge` "12 days overdue" (DESIGN.md:215, red = late). Never summed in the browser: it is the BFF's `owed` (E2).
- **Client since** is the month and year the record was added (brief row 1; tells two namesakes apart once open, reading 2 (a)5). Served as `createdAt` (E1).
- **Loading.** `RecordDetail`'s pending strip is hardcoded to the Engagement's three cells (`isStatusLinePending`, `RecordDetail.svelte:358-366`: Care phase, Pregnancy, Doulas), so a four-cell Client strip would jump when it lands (1b). B1 replaces the boolean with `pendingFacts: readonly { label: string; words: string; isWide?: boolean; isGrowing?: boolean }[]`, consumers the Engagement (its three, unchanged) and the Client (Care "Birth, Active", Doula "Priya Raman", Owed "$750.00 owed", Client since "Sep 2024"; the loading frame cannot know the role, so Owed is held by session role, as r4 held `pendingLines` by session). `sectionList.pendingLines`: 4, or 5 for an Owner by session.
- **The whole read refused (T10, first clause).** Today the failed branch draws only a `Notice` (`RecordDetail.svelte:546-547`). The Client record's failed frame: the back link (A) still drawn, then error `Notice` "We could not load this Client's record." and a secondary "Try again" that re-reads; a 404 is the `ErrorPage` notFound state; a contractor's refusal on a Client she holds no attachment for is the BFF's 404, so the address tells her nothing (T7). The back link in the failed frame is a `RecordDetail` change (it draws `backHref` in every state), Engagement unaffected (it passes none).

### The moves (`actions`), in this order

1. **The call link.** `Link variant="outline"`, visible words the number in the one display format (`formatPhoneNumber`, 2h), `ariaLabel` "Call Millie Boyd, (585) 555-0142" (T8), `href` `tel:+15855550142` (E.164 from the BFF, E8; reading 2 G10). No icon (the Engagement's precedent, #3040 item 2). Absent with no number, on an erased record, and for nobody else.
2. **"Start new work".** `Link variant="outline"`, icon `plus` (a link that starts something carries its icon, #3022's header-button rule; add `plus` to the manifest). Visible words "Start new work" for every role that may (Owner, Admin, employed Doula): the h1 names the person, so the link's purpose is clear in context (WCAG 2.4.4) and it fits beside the number at 375. Absent for a contractor (T7) and on an erased record. The page it opens splits the words by role (C9).

No third move. Message the Client is not here: Messages belong to an Engagement (`GLOSSARY.md`), and the card links to it.

### The back link: kept, and it names where it goes

**Decision: the Client record keeps its back link**, with words that name the page it returns to:
- from the Clients list: **"Clients"**, to the list as it was left (today's `listAddress` and `backToList`, unchanged);
- from Find a Client: **"Find a Client"**, to the search with its boxes and results (D5);
- from anywhere else, or a new tab: "Clients", to the list's entry address (`listEntryHref`).

Reason: `govuk-alignment.md:160` keeps it on this record ("A Client's record keeps GOV.UK's rule that the link takes the reader to the previous page in the state they last saw it"), and #3022's reason for removing the Engagement's ("the top bar marks the list the reader came from, and the link repeated it directly beneath", the same line) does not hold here: this record is reached from two places, and the top bar can mark only Clients. From the search, the link says something the top bar cannot. T4 and 3a grade "the page's back link". This is a departure from the sibling, written here and in the surface brief's "Where this screen differs" (step 2 of `grading-round.md`); J1 asks the founder to confirm it, because #3040 item 3 is his decision of 2026-12-08.

How the origin survives a reload: opening a result writes `{ clientId }` into the per-tab search store (#1835's `sessionStorage`, under ADR-0059's guard, #1934); the record reads it on mount and, when it names this Client, draws "Find a Client". `afterNavigate`'s `from` alone is lost on a reload.

### First screen, 375×740, as Priya on Camille

Estimate, top down: top bar 56, the pilot strip 47 where drawn, back link 40, h1 "Millie Boyd" 44, moves on one row (the number ≈ 150px and "Start new work" ≈ 160px fit in 343) 44, gap 16, facts as four ruled rows ≈ 41 each.
- **The first care line is the Care fact's row: bottom ≈ 241 (≈ 288 with the pilot strip). The build reports it; ceiling 740.**
- The facts end ≈ 364 (≈ 411); the section list starts ≈ 380 (≈ 427); its fourth line (Activity, Priya has no Erase) ends ≈ 556 (≈ 603). The build reports the last line's bottom; ceiling 740.
- 8b's decisions on that screen: the call link, "Start new work", the list (3), counted as PR-G10 counts them (`journeys/employed-doula.md:169`: "Message the Client, Jump to, the summary card" = 3) and as r4 did. The facts carry no control, so they are not a decision. **The Care fact is therefore not a link**, and at 375 opening the care under way's record is two actions (the Care line, then the card's title). T1's "the care under way opens in 1 action" is met only if it reads as the Care line showing that piece's card; 4c's "first piece of care's first line" only if it reads as the Care fact. Both readings are amendments, not this call's to make: **J7** puts T1/4c against 8b to the founder.
- With two pieces under way the Care and Doula cells each take two lines (+≈50); the build reports Alma at 375 as well.

### First screen, 1280×800

Header ends ≈ 330 (the Engagement r4 arithmetic: the top bar's two rows and the pilot strip). The split starts ≈ 346. Care is open on arrival (B): the state line ≈ 30, then two cards side by side in the pane (≈ 960px wide holds two 21rem cards), each ≈ 300 tall. **Alma's cards' bottom ≈ 700; the build reports it; ceiling 800 (T2, 6a, 8a).**

---

## B. The panes

`RecordDetail` with `sectionList` (ADR-0018's 2026-12-08 amendment names this record as the second consumer). Lines: 20px Phosphor `light` icon and the name; a toned state draws the mark only, with the words in the line's accessible name (`RecordDetail.svelte:478-492`, DESIGN.md:316). 13rem list, 50rem container floor, 2rem lines beside the pane, 44px where the list is the page, a Back link named "Millie Boyd" over a pane opened alone. Every section stays mounted (`hidden="until-found"`).

| Order | Line and h2 | Icon | Fixed id (hash) | Red mark | Amber mark | Who sees it |
|---|---|---|---|---|---|---|
| 1 | **Care** | `hand-heart` (add) | `#care` | an Invoice on any piece overdue ("Care, an Invoice overdue"); a read refused ("could not be read") | a Contract drafted and not sent; for an Owner or Admin, work asked for and waiting on a decision | everyone with the record |
| 2 | **Details** | `identification-card` (has it) | `#details` | the portal invite bounced or blocked ("invite not delivered") | — | everyone |
| 3 | **Practice questions** | `list-checks` (add) | `#practice-questions` | read refused | — | everyone (a contractor reads them: edit follows read, ADR-0017) |
| 4 | **Activity** | `clock-counter-clockwise` (has it) | `#activity` | read refused | — | everyone the BFF serves it (E4) |
| 5 | **Erase data** | `eraser` (add) | `#erase-data` | eligibility read refused | — | the Owner, on a live record, once the eligibility read answers |

- The headings hold no name, so each id is fixed (`anchorId` of a fixed heading; 3d). Today's ids carry "Who Millie is" and change per Client.
- "Practice questions", not "What else Rooted Birth Collective asks": a 13rem line holds two short words and a Practice's name runs long; the pane's state line names the Practice (below). #2142's objection was to the system words "Practice-defined fields", which this is not; "Practice" is the domain noun with its capital (brief rule 8).
- **Open on arrival** (bare address, wide): **Care** when the Client has any piece of care or any request; otherwise **Details** (Dana, and the second Client with no care: Dee's intake job, T3). An erased record opens Care (the work stays; ADR-0027). At narrow widths the list is the page and nothing is open (the sibling's rule).
- An Admin sees four lines, a Doula four, a contractor four, the Owner five. Every reader's whole list fits the 1280 first screen (≈ 346 + 5 × 32).
- Address resolver: `sectionAddress.ts`'s pattern, in a Client twin, `clientSectionAddress.ts`, mapping `care`, `details`, `practice-questions`, `activity`, `erase-data`; an old hash (`#who-millie-is`, `#work`, `#history`) maps to its new section so an old link still opens something (`details`, `care`, `activity`).

### Each pane: its own block

Every pane is: h2 (with its icon, `pane-heading`), a **state line** (`Text`, body, at `--measure`; the Engagement r1 rule), then content. An empty pane is the h2, one line and its act (8d). A refused read: `Notice` "We could not load {what}." and a secondary "Try again" that re-reads that part only (`loadFailure`, `EngagementScreen.svelte:3226`), the rest of the record standing (T10).

#### 1. Care

- **State line.** One sentence that answers "which came first and how long between" (T2): 
  - one piece: "Birth care under way since Sep 12, 2026." / "Birth care ended Oct 30, 2025."
  - two or more, a gap of a month or more: "Postpartum care under way since Dec 1, 2026. The birth care before it ended Oct 30, 2025, 13 months earlier." (8i: the gap is said only at ≥ 1 month, in whole months, "about 2 years" past 23 months).
  - overlapping or following within a month: "Postpartum care under way since Dec 1, 2026, following the birth care." No gap words.
  - Nadine (two ended, one new): the newest first, then "Two pieces of care before it: postpartum ended Aug 3, 2025, birth ended Jul 28, 2025."
  - none: (empty, below).
- **Content: one `StatusCard` per piece of care**, in a `StatusCardList` (DESIGN.md:342: each is read on its own; two cards are not compared down a column; "a table compares"). Order: under way before ended, newest first within each (rubric "Each pane"). Waiting requests first of all, then refused ones (below).
  - **strip** (`status` + `day`; hue and icon):
    - Intake / Active: hue `info`, icon `hand-heart`, "Active" + "since Sep 12, 2026".
    - Ended: hue `neutral`, icon `check`, "Ended" + "Oct 30, 2025". After a loss: hue `neutral`, icon `bookmark-simple` (the Engagement's Birth outcome icon, which draws no baby), "Ended" + the day. Never `success` green for care that ended: green is success, and a loss is not one (`personas/loss-client.md:25`).
  - **title**: the kind, "Birth" or "Postpartum", **as a link to the Engagement record** (new StatusCard option `href`, H). This is the card's one target.
  - **figure**: none. Money is a fact row, so a contractor's card has the same shape with one row fewer (C9 of reading 2: no proportion leaks).
  - **facts** (children, a `SummaryList` of quiet rows, label beside value, one fact to a row, 6a):
    - "Due" "Jan 14, 2027 (37 weeks)" while pregnant; "Born" "Nov 30, 2026 (3 weeks postpartum)" after a live birth (the Clients list's words, #3040's decided line); after a loss or an unknown outcome **no Born row** and the next row instead.
    - "How it ended" the Engagement record's own words, `birthOutcomeLabel(outcome)` and its day, only where recorded (2f: the same words as the Engagement record).
    - "Doula" "Priya Raman" / "No Doula yet" (absent on a Practice of one).
    - "Contract" "Signed Oct 2, 2026" / "Sent Nov 3, not signed" / "Drafted, not sent" (amber `Badge`, someone must act) / "Voided" / "No Contract yet".
    - "Owes" (a reader served money): "$750.00, due Dec 21" (neutral) / "$400.00" + red Badge "12 days overdue" / "Nothing owed". A contractor: no row.
  - **foot**: none on care (no act on a piece of care belongs here; its acts are on its record).
- **Waiting request** (Joanna): a card, hue `info`, icon `hand-heart`, strip "Waiting for approval" + "asked Dec 3", title "Birth" (no link: there is no record yet), row "Asked by" "Priya Raman". **foot** (acts in the opened row): for the person who asked, secondary `Button` "Withdraw" with accessible name "Withdraw the birth request" (T6, T8: two Withdraws named by kind); for an Owner or Admin, a link "Approve or refuse" to the request's page. Withdrawn: the card leaves in place, a status `Notice` "Birth request withdrawn." takes focus where the card was, and the other card stays (T6).
- **Refused request** (Lucia): a card, hue `neutral`, icon `x`, strip "Refused" + "Dec 1, 2026", title "Birth", rows "Asked by" "Priya Raman", "Refused by" "Renata Alvarez", "Reason" the reason as typed. Shown until a newer request or piece of care of that kind exists; always in Activity (T6's "Priya reads that her request was refused, by whom and why" on the record; reading 2 G4).
- **The way to start new work**: the header's "Start new work" only; the pane draws no second copy (8c), except when empty.
- **Empty**: "No care yet. Start new work with Dana when the Practice takes it on." with the link "Start new work" (10b: what it waits for and who starts it; a contractor reads "No care yet." alone).
- **Loading**: the card grid's placeholder: one card's frame with bars (the `summaryRows` placeholder pattern), so the state line does not jump.
- **Refused** (the care's standing, E2): "We could not load the care." + "Try again"; the header's Care and Owed cells say "Could not be read".
- **By role**: Owner/Admin all of it; employed Doula (Priya) all of it including Owes (ADR-0008 as amended by #282); contractor (Lena) only the pieces she is attached to, no Owes rows, no Withdraw, no requests; the Owner of a Practice of one: no Doula rows.
- **1280**: cards side by side, `auto-fill, minmax(min(21rem, 100%), 1fr)`, the drawing (F) above them where drawn. **375**: one column; the state line wraps; the drawing at full width.

#### 2. Details

- **State line**: "4 of 9 details given." where any is missing (the details plus the Practice's questions, counted the way the run counts them); none missing, no state line.
- **The run's link first** (6c): with one or more blanks and a reader who may edit, `Link variant="outline"` **"Add Dana's details"**, the words `detailsLinkLabel` already gives and the Engagement record's Details pane already draws (#1610), so one act has one name on both records. It opens the run (C).
- Three groups, each an h3 and a `SummaryList` (one list per group; #2051's zig-zag reason), each row's Change in `changeAction` (`govuk-alignment.md:137`):
  - **"Who Millie is"**: Given name, Family name, Preferred name, Date of birth.
  - **"How to reach Millie"**: Email address, Phone number, Portal invite.
  - **"Where Millie lives"**: Address.
- **Blank values** (6b): the value cell is one link that names what to add, and the row has no Change and no dash: "Add a family name", "Add a preferred name", "Add a date of birth", "Add an email address", "Add a phone number", "Add an address". Each opens that one question (`detailsChangeHref`). For a reader who may not edit (an erased record): "Not given".
- **Phone number** row: the value as plain text, copyable (brief row 9, reading 2), no second call link: the header's is the call link, drawn once (8c).
- **Email address** row: the value as plain text, and under it, in the value cell, a link "Write an email" (`mailto:`, accessible name "Write an email to Millie Boyd"). The value stays selectable beside it.
- **Address** row: the address on its lines, and under it a link "Open in Google Maps (opens in new tab)" with the `arrow-square-out` icon, `target="_blank"`, `rel="noopener noreferrer"`, href `https://www.google.com/maps/search/?api=1&query=` + the encoded one-line address. The address leaves the app only when pressed (brief row 34); the words say it leaves (10e).
- **Portal invite** row (label "Portal invite"), the state in words with the act or its link beside it (brief row 35, reading 2 C10); acts for an Owner or Admin only:
  - accepted: "Signed in to the portal Oct 3, 2026";
  - invited, not accepted (Ruthanne): "Invited Nov 30, not accepted yet" + link-variant Button "Send again";
  - expired: "Invite expired Nov 14" + "Send again";
  - bounced (Brielle): red Badge "Not delivered" + "The email to this address bounced. Check the address, then send again." + "Change the email address" (the row's question) and "Send again";
  - blocked (Imelda): red Badge "Not delivered" + "This address refused mail from DoulaCloud." + link "Blocked email addresses"; **no Send** (1f);
  - not invited, with an email and a piece of care: "Not invited" + "Send an invite"; with no email: "Not invited. Add an email address first." (the link is the Email row's); with no care: "Not invited. An invite is sent once work starts." (the invite endpoint is an Engagement's, `portalinvite/mount.go:31`).
  - "Send again" and "Send an invite" post to the newest open Engagement's `portal-invite`; the row says "Sent Dec 10." in place, focus on that line.
- **Same person as another record** (Owner or Admin, live record): the pane's last block, an h3 **"Same person as another record?"**, one line "If Millie is already in DoulaCloud under another record, the two can be joined into one. Joining cannot be undone.", and a link "Find the other record" to `clients/search?for={clientId}` (D7). See "Merging without a collision" below.
- **Staff notes** (J2, open): the pane is designed to read whole without them. If the founder says yes, they are a fourth group after Address, h3 "Notes about Millie", each note a dated `ActivityLog`-family entry with who wrote it, and "Write a note"; the Details state line does not count them.
- **Empty**: never empty (a given name is required).
- **Loading**: `summaryRows` placeholders for the three groups. **Refused**: the record's own read; the page's failure (T10).
- **By role**: Owner/Admin/employed Doula: Change on every row; contractor: Change on the rows the BFF lets her edit (`edit.go` refuses unattached), portal acts not drawn; nobody sees "Same person" but Owner and Admin.
- **1280**: the three lists at `--measure`. **375**: SummaryList's own stacking; at 320 a row's value, its link under it and Change hold without a one-word line (reading 2 F2), which the link-under-value placement gives.

**Merging without a collision (rubric 5c; ADR-0040).** Read: ADR-0040 decides that "two Client records at one Practice [that] turn out to be the same woman" merge, which record survives, and that everything that follows her moves. It says nothing about how the two are found. ADR-0017's amendment puts the question "at the point a duplicate is found" (gate two), and `merge.go`'s handler takes any `otherClientId` with no collision check (`merge.go:45-66`). A Staff member saying "these are one person" is a duplicate found. **A merge without a key collision is allowed by the records**, and the call builds the door to it. Who: Owner and Admin (the rubric's 5c; an act not undone is not every Doula's). The BFF gains the gate it lacks (E7).

#### 3. Practice questions

- **State line**: "The questions Rooted Birth Collective asks about every Client." (names the Practice, #2142's wording, on the pane; `practiceName` from the session).
- **The run's link first** (6c), the same "Add Dana's details" as Details, drawn here too while any question is unanswered: on Dana's record this pane would otherwise be a column of "Add an answer" links.
- **Content**: one h3 per Practice section (the Practice's own section name, verbatim), one `SummaryList` each, rows in template order; each row's Change opens that section's page (`details/sections/[n]`). A blank answer: "Add an answer" link, accessible name "Add an answer: Planned setting" (6b, T8: names its row).
- **Archived answer** (Camille's "Preferred pharmacy"): last in its section, the row's tag "No longer asked", no Change, and one line under that list: "Your Practice no longer asks this. Millie's answer is kept." (10c: one line; today's three sentences, `+page.svelte:195-199`, become one).
- **Empty** (no questions): "Your Practice asks no questions of its own yet." + "Add a question" (to `settings/client-fields`) for an **Owner or Admin** (ADR-0017:50, the rubric's pane line; today Owner only, `+page.svelte:609`), nothing for anyone else.
- **Loading** bars; **refused**: the template read (`intakeFlow.sections`) refused: "We could not load the questions." + "Try again".
- **By role**: as Details.
- **1280 / 375**: lists at `--measure`; long text answers wrap with `white-space: pre-wrap` in SummaryList's own value style (no screen CSS).

#### 4. Activity

- The shared `ActivityLog` (#3038; `PRODUCT.md:36`; 4a), by day in the Practice's zone with each clock time in a `<time datetime>` (2d), icons from `activityIcon`. No kind filter (brief row 15, declined).
- **State line**: none, except on a joined record: "Millie's record was joined with another on Mar 3, 2026 by Renata Alvarez. Entries from the other record say so." (replaces `mergeSummary`'s four sentences).
- **Entry words** (from E4's `changed` list, never "Record updated"; 2e, T5):
  - created: "Record added"
  - one fact: "Phone number changed"; two: "Address and date of birth changed"; three or more: "Address, date of birth and phone number changed" (each named, in the order Given name, Family name, Preferred name, Date of birth, Email address, Phone number, Address); the five address columns are one fact, "Address".
  - the Practice's questions: "Answers changed: Planned setting, Care provider"; with more than three, "Answers changed: Planned setting, Care provider, Allergies and 2 more".
  - requests: "Birth work asked for", "Birth work approved", "Birth work refused: {reason}", "Birth request withdrawn", "Birth work started" (`historyAction`'s words, unchanged but "requested" becomes "asked for", the header's and card's word, G).
  - joined: "Joined with another record" (who and when on the line), from the plaintext columns (ADR-0040).
  - erased: "Data erased on request".
  - an entry written before an erasure, whose diff can no longer be opened (`unreadableDiff`, `detail.go:491`; E4's `changed` is empty): "Details changed (erased since)", with who and when, which are plaintext. Never "Record updated".
  - an entry from the joined record: its sentence + " (from the joined record)".
  - who: `actorName` as the BFF names it, a departed Staff member included (reading 2 C7).
- **Paging**: the first 30 from the BFF (E4), "Load more" (secondary `Button`) under the log, in place, the next 30; a refused "Load more" keeps the entries and says beside the button "We could not load more Activity." with the button now "Try again" (9b; the Engagement's words).
- **Empty**: "Nothing has happened yet." (unreachable for a live record: "Record added" is always there; it holds for a refused page 1 retried empty).
- **Loading**: `Skeleton label="Loading the Activity"`. **Refused**: "We could not load the Activity." + "Try again".
- **By role**: E4.
- **1280 / 375**: ActivityLog's own wrap (who and time under the sentence where narrow).

#### 5. Erase data

- **State line**: "Erasing removes Millie's name, contact details and date of birth for good. It cannot be undone."
- With an unsettled Invoice: "Millie's data cannot be erased yet. Settle or void the $400.00 Invoice from Oct 2, 2026 first." with the Invoice as a link to `engagements/{id}#invoice-{id}` (E10); **no button** (T11).
- Without a second factor (Renata): `SecondFactorNeeded` as today (T11).
- Both met: a `Button variant="secondary"` "Erase Millie's data" (a destructive act alone in its last section), and the `ConfirmDialog` (a one-off act is a dialog) holds the only red fill on its confirm (the Contract void precedent, DESIGN.md destructive rule). The dialog says, one sentence each: what is removed; what stays (work, Contracts, Invoices and Visits in the Practice's record); Stripe's payment records and the day they can first be erased where the BFF serves it; that it is not undone. Confirm "Erase Millie's data".
- After: the record reads as erased: header "Record: Erased Dec 2, 2026", no moves, no Change, no Erase line; Details' rows read "Erased"; the Stripe day as a line in the Care pane's state: "Payment records at Stripe can be erased from Mar 2, 2027."
- **Refused eligibility read**: the line keeps its place with the red mark; the pane says "We could not check whether Millie's data can be erased." + "Try again". Today it silently draws nothing (brief row 13).

---

## C. The nine pages under the record

Common to all (`QuestionPage`, `CheckAnswers`): the layout, the error summary and the button row are the template's, **for #2759, not built here**. What is this climb's: the words, the caption, where Save and Back land, and focus.

- **Caption** above each h1 (6d): "Millie Boyd · Client since Sep 2024" (the full name, then the header's namesake fact). Today the caption is "{name}'s details".
- **Opened by a row's Change** (one question): "Save" saves that question; **lands on the record at `#details`** (or `#practice-questions` for a section) with the outcome `Notice` "Phone number saved." focused (T9; GOV.UK's notification banner position). The row shows its new value. **Back** saves nothing and lands on the record at the same hash with focus on that row's Change (T9): the opener's slug rides in history state (`goto(..., { state: { focusChange: 'phone' } })`), never the address.
- **In the run**: "Continue" (blank continues = skip), Back to the previous question, Back from the first to the record (3b).
- **Each page shows the value as it stands in its field** (6e).

| Page | h1 / legend (our words) | Shows of the record | Save lands, says |
|---|---|---|---|
| `details/name` | "What is Millie's name?" Given name; "Family name (optional)"; "Preferred name (optional)" with hint "What Millie is called day to day, if different" (today's hint says "the Client") | the three names as on file | `#details`, "Name saved." A one-word name saves (#1716). A changed name that equals another Client's stops at gate one (ADR-0017) |
| `details/date-of-birth` | "What is Millie's date of birth? (optional)" Day / Month / Year, hint "For example, 3 12 1988." | the date as on file | "Date of birth saved." Errors say which part: "Date of birth must include a month", "Date of birth must be a real date", "Date of birth must be in the past" (5g; GOV.UK date input's own messages) |
| `details/email` | "What is Millie's email address? (optional)" | the address | "Email address saved." Hint, no portal: "Millie uses this address to sign in to the portal, once invited." With the portal accepted (Camille): "Millie signs in to the portal with this address. After a change, Millie signs in with the new one." (10d; **the build confirms against `portal_access_lifecycle_test.go` what a change does to an accepted sign-in, and words it exactly; if the BFF does not carry the change to the sign-in, that is a defect filed, not worded around**) |
| `details/phone` | "What is Millie's phone number? (optional)" hint "For a number outside the United States, include the country code." | the number in the display format | "Phone number saved." Refused save: the typed number stays, the field's error reads "We could not save the phone number. Check your connection, then press Save again." (T10) |
| `details/address` | "What is Millie's address? (optional)" lines as today | the address | "Address saved." The row shows the map link (10e) |
| `details/sections/[n]` | the Practice's section name, verbatim; each question as the Practice set it (short text, long text, single-select, multi-select, checkbox; ADR-0017:50); no archived question | the answers as they stand | `#practice-questions`, "Answers saved." |
| `details/check` | "Check Millie's details before saving" | every answer typed in the run, each with its Change (back to that page, then back to check); skipped questions are not listed | one primary "Save"; lands at `#details` with "Date of birth, email address and address saved." (T3: one line naming each), the rows showing each value |
| `details/duplicate` | "Is this the same person as Millie Boyd?" | both records, each: full name, Client since, last or current care with its Doula (`matchHistory` + Doula, D), and the values that would fold in; two columns where `auto-fit minmax(min(21rem, 100%), 1fr)` holds both, else stacked (the rubric's page line) | radios "Yes, join the two records into one. This cannot be undone." / "No, these are different people. Keep both." (each worded as what will happen); "Continue". Join lands on the surviving record with "The two records are joined." Nothing saves until a choice is made (5b) |
| `engagement-requests/new` | Owner/Admin: "Start new work with Millie Boyd"; employed Doula: "Ask to start new work with Millie Boyd"; a Practice of one: "Start new work with Millie Boyd" (#3127's one-answer rule) | the caption | Owner/Admin: lands on the new Engagement record ("Birth work with Millie started."). Doula: lands on the record at `#care`, the waiting card in place, "Your request to start birth work is waiting for approval." focused (T6) |

**The run** (T3; #1610; reconciled with #2048). "Add Dana's details" opens the details journey with no `step`, and **the journey asks only the questions with no answer on file**, in this order: date of birth, email address, phone number, address, then each Practice section with at least one unanswered question (a section page shows only its unanswered questions; the archived are never asked). A question left blank costs one Continue. The run ends at `details/check`, one Save. The name is never in the run (the given name is always on file). **#2048** retired the edit *form* and the header's link to the whole journey because they were a second way to change values already given; this link changes nothing that has a value, sits in the Details pane (not the header), and is drawn only while something is missing, so #2048's "one way to change a fact" holds. `intakeStepList(…, DETAILS_STEPS)` gains a filter on `answersOnFile` (`clientDetailsJourney.ts:62`).

**After Save on check, the next intake** (rubric's "Jobs no check holds", Dee's 58): the outcome line on the record is the whole answer; the back link "Clients" returns to the list as it was left, one action. No "next Client" act: no record holds an order of intakes.

---

## D. Find a Client

1. **Name match (BFF, E6).** The Name box is split into words on spaces and commas; each word and each of `given_name`, `family_name`, `preferred_name` is compared folded: lowercased, accents removed, and apostrophes, hyphens, periods and spaces dropped. A Client matches Name when **every word** is found (as a substring) in at least one of the three columns, in any order. "Camille Boyd", "boyd camille", "Boyd, Camille", "camille  boyd", "Millie Boyd" each find her; "mary kate oneil" finds Mary-Kate O'Neil. A Client matching only some words is a result too, ranked below (S10).
2. **Phone match (BFF).** Digits only, both sides; a US number compared on its 10 digits (a leading 1 dropped). Stored numbers are E.164 from E8, so the stored side is exact; the typed side is normalized in Go. The request body carries what was typed (T4).
3. **Order.** (a) matches every box typed and, in Name, every word; (b) then by how many boxes match; (c) then family name, given name. The order is the BFF's.
4. **Cap.** The first **20**; the BFF says how many more match (`moreCount`). Under the list: "12 more Clients match. Add a date of birth or a phone number to narrow it." (9d).
5. **A result** (`<li>`, a link on the name, then two lines; 6f, T8):
   - the link: the full name, "Millie Boyd";
   - line 1, what it matched, in words: "Matched the name Camille Boyd" (when the legal name matched and the title is the preferred name), "Matched the name", "Matched the phone number", "Matched the name and date of birth";
   - line 2: "Client since Sep 2024 · Birth under way with Priya Raman" / "Client since Mar 2025 · Last care: postpartum with Bethany Kroll, ended Aug 2025" / "Client since Dec 2026 · No care yet"; erased: "Erased Dec 2, 2026" in place of line 2. So Dee can ask a caller "was Priya your Doula?" (reading 2, S12).
   - `matchHistory` (`clientMatch.ts`) gains the Doula and "Client since"; the `details/duplicate` page and `clients/new/duplicate` use the same line, so the namesake fact has one wording on three pages.
6. **Back restores, with nothing in the address.** The boxes and the last search's typed values live in #1835's per-tab store (encrypted under ADR-0059's guard, #1934); on return the page re-runs the search with them and focuses the results heading. Opening a result also writes the opened `clientId` (A's back link). The browser's Back, the record's "Find a Client" link and a reload of the record each come back to the boxes filled and the results drawn.
7. **The "same person" door.** `clients/search?for={clientId}` (an id, never typed values) draws the same search under the caption "Find the record that is the same person as Millie Boyd", omits that Client from results, and each result's link goes to `clients/{for}/details/duplicate?match={id}`, whose two-record page then reads E7's preview. Owner and Admin only.
8. **States.** Searching: the button reads "Searching…" (`loading`) and is disabled (9e). Refused: error `Notice` "We could not search. What you typed is kept. Try again." (9e). Offline before typing: an info `Notice` above the boxes "Searching needs a connection." (T10). All boxes empty on Search: the error summary "Type a name, a date of birth, an email address or a phone number." linked to Name (5g). No match: "No Clients match." with the link "Add a new Client", carrying what was typed (S8). Enter in any box searches (it is one form, T9). A contractor: `ContractorDoor`, the BFF refusing (T7).

---

## E. What the BFF must serve

| # | Field or endpoint | Shape | Who may read (ADR-0008) | Extends |
|---|---|---|---|---|
| E1 | `createdAt` on the Client detail read | RFC 3339 instant | anyone who reads the record | `DetailResponse` (`detail.go:109`); the column `FindMatches` already reads |
| E2 | Per-Engagement standing on `engagements[]` | add to `EngagementSummary`: `dueDate`, `birthOutcome`, `pregnancyEndedOn`, `endedAt`, `doulaNames`, `contractStatus`, `contractSentAt`, `contractSignedAt`, and money: `owedCents`, `owedDueAt`, `daysOverdue` | standing: anyone; money: Owner, Admin, employed Doula, shaped away for a contractor (`shapeOpenEngagement`'s rule); a contractor's list holds only Engagements she is attached to | `list.go`'s `OpenEngagement` query and `shapeOpenEngagement`, widened from open Engagements to every Engagement of one Client |
| E3 | The person's owed total | `owed: { cents, invoiceCount, oldestOverdueDays }` across **every** Engagement, completed ones included | as E2's money | `owedTotalsQueryTemplate` without `ge.status <> 'completed'` (`list_order.go:56`), for one Client. J3 asks whether the list follows |
| E4 | Activity, paged | `GET /api/practices/{p}/clients/{c}/activity?cursor=` → `{ items: ActivityEntry[], nextCursor, hasMore }`, 30 a page, newest first. Each: `action` (`created`, `updated`, `request_asked`, `request_approved`, `request_refused`, `request_withdrawn`, `work_started`, `joined`, `erased`), `changed` (fact keys: `givenName`, `familyName`, `preferredName`, `dateOfBirth`, `email`, `phone`, `address`), `changedQuestions` (labels as the template names them), `reason`, `requestKind`, `actorName`, `createdAt`, `fromJoinedRecord` | anyone who reads the record; a contractor gets the person-fact entries only, no request entries (**ADR-0008 was not opened for this call**: the build reads it and the role shaping follows what it says) | `listClientEvents` + the request rows + `MergedFrom` (`detail.go:280-377`); `diffRecords`' keys (`events.go:51`) give `changed`. **The decrypted before/after values stop going to the browser**: no screen draws them, and a smaller copy of a person's data on the wire is the security default |
| E5 | Requests apart from the Activity | `requests: { waiting: RequestSummary[], refused: RequestSummary[] }` (refused only while no newer request or Engagement of its kind exists) | anyone who reads the record | `RequestSummary` (`detail.go:53`); `history` leaves the detail read |
| E6 | Search order, cap, what matched | `POST …/clients/search` → `{ matches: Match[], moreCount }`; each `Match` gains `matched: ("name"\|"dateOfBirth"\|"email"\|"phone")[]`, `matchedLegalName: bool`, `latestCare: { kind, status, doulaNames, endedAt }`; folded word match (D1), digits match (D2), order (D3), 20 | not a contractor (`search.go:40`) | `FindMatches` (`match.go:62`); SearchHandler stops passing the Name box twice |
| E7 | Merge preview, and the merge's role gate | `GET …/clients/{c}/merge-preview?other={id}` → the `CollisionMatch` shape `edit.go`'s 409 already serves (`wouldSurvive`, the values that fold in); `POST …/merge` refuses anyone but an Owner or Admin when the edit path's collision did not open it | Owner, Admin | `CollisionMatch`, `resolveMergeDirection`, `MergeHandler` |
| E8 | Phone stored in one shape | normalize on create and edit to E.164 (`+1` and ten digits for a US number; `+` and the digits for one typed with a country code); a goose migration rewrites existing rows; `FindCollisions` and `FindMatches` compare normalized | — | `create.go`, `edit.go`, `collision.go`. Pre-launch, so the write-time rule is cheap now (the project's own rule). The rubric's seed line "phones stored in more than one shape" then reads "typed in more than one shape" (§12) |
| E9 | Last-read time for the device copy | — | — | **not this climb's**: #1930 / #1931 (J4) |
| E10 | The unsettled Invoice's Engagement | `UnsettledInvoice.engagementId` | Owner | `EraseEligibilityHandler` |

---

## F. Drawings

| Candidate | Verdict | The one question (8e) | What and from what | Text equivalent | Absent (8g) | Size |
|---|---|---|---|---|---|---|
| **The person across time** (the care pane) | **Draw, for the founder to choose among variants; build none until chosen** | "Which care came first, and how long between?" | each piece of care as a span on one time axis from the first piece's start to today, from E2's `createdAt`, `endedAt`, `pregnancyEndedOn`, `dueDate`; today a tick; no due mark after a loss or an ended birth | the Care pane's state line (the sentence names both pieces, their days and the months between); the SVG is `aria-hidden` | one piece of care or none (Camille, Dana, Mira's single piece): most Clients, so most records draw nothing | 1280: the pane's width (≈ 960), 40px tall; 320: the container's width (≈ 288), 40px, year labels only at its ends |
| Activity by day (a rail of busy days) | **Do not draw** | "Which days were busy?" No job asks it; T5 asks who and when, which the ledger's day headings and lines answer | — | — | — | — |
| Money on a piece of care (billed, paid, owed) | **Do not draw** | "How much of what was billed is owed?" T2 asks what is owed, a number. The bar restates the Owes row, the billing belongs to the Engagement record's Invoices, and a proportion is money a contractor must not be shown (reading 2 C9) | — | — | — | — |
| The portal sign-in's steps | **Do not draw** | Three states, each one phrase with its act; a stepper restates the label (the brief's criterion 1) | — | — | — | — |
| The 42-week line on a care card | **Do not draw** | It answers "how far along", which the Engagement header's line already answers one action away; on the card "Jan 14, 2027 (37 weeks)" carries it | — | — | — | — |

Be critical of the one Draw: the state line already answers T2's question in one sentence, and the Clients list's due strip was reverted after three graders judged it to hurt (60e08e41). It earns its place only where it shows what the sentence makes a reader compute: proportion (a 13-month gap against a 4-month piece of care), overlap, and three or more pieces (Nadine, Rosalind). That is a minority of records. It uses Secondary Ink and surface tints, no hue (8h), sits under the state line and above the cards (so no T1 or T2 fact moves below the 1280 first screen: the build reports Alma's cards' bottom with it drawn, ceiling 800), and is a member of the ledger's named family (#3040 item 4: hairline, tabular figures), not a second signature; whether it reads as one is the founder's when shown.

**Variants for the founder, on Alma's and Nadine's records in the browser** (a prototype route per `docs/agents/prototype.md`):
- **A. One track.** One hairline axis; each piece a filled span (surface-container tint), the piece under way open-ended to today's tick; a gap is empty track. Smallest.
- **B. Two lanes.** Birth on one lane, postpartum on the other, one shared axis; overlap and follow-on read at a glance (Nadine's birth and postpartum days apart).
- **C. Dots and a line.** Each piece a dot at its start, a short span to its end, joined by a dotted line across a gap with the months written beside it in the SVG (also in the sentence). The most legible gap, the most ink.

Recommendation: A, or none. A walker test (8e) on Alma at 1280 and 375 decides it after the founder's pick.

---

## G. The whole: one word for one thing

| Thing | Header | Pane | Question page | Search | Elsewhere it must match |
|---|---|---|---|---|---|
| the person's name | "Millie Boyd" (h1) | "Millie" in lines | caption "Millie Boyd · Client since Sep 2024"; h1 "What is Millie's …" | "Millie Boyd"; "Matched the name Camille Boyd" | Engagement record title `clientDisplayName` |
| a piece of care | Care | "Birth" / "Postpartum" card; "care" in the state line | — | "Birth under way with …" | never "Engagement" (2a) |
| phase | "Active", "Intake" | strip "Active" | — | "under way" | `engagementStatusText` |
| ended | "No care under way" | "Ended" | — | "ended Aug 2025" | Clients list "Care ended" (J5: the list says "Care ended", the record "No care under way" for the same state; the list's word is a list's summary; keep both, see J5) |
| the Doula | Doula | "Doula" row | — | "with Priya Raman" | "No Doula yet" everywhere |
| money | Owed | "Owes" row | — | — | the list's "owed", "N days overdue" |
| when added | Client since | — | caption "Client since" | "Client since" | `matchHistory`'s "Added" becomes "Client since" |
| asking to start | "Start new work" | "Start new work" (empty) | "Start new work with" / "Ask to start new work with" | — | the request's Activity "Birth work asked for"; card "Waiting for approval" |
| Phone number | call link (the number) | "Phone number" | "Phone number" | box "Phone number" | 4f |
| Email address | — | "Email address" | "Email address" | box "Email address" | |
| Date of birth | — | "Date of birth" | "Date of birth" | "Date of birth" | |
| Address | — | "Address" | "Address" | — | |
| the ledger | — | "Activity" | — | — | never "history" (2b) |
| joining | — | "Same person as another record?", "Joined with another record" | "join the two records" | "Find the other record" | ADR-0040's "merge" stays internal |
| the run | — | "Add Dana's details" | "Check Dana's details before saving" | — | the Engagement record's "Add Dana's details" |

**The way back from each page:** record → "Clients" or "Find a Client" (A). Each question page opened by a Change → Back to the record at its pane, focus on the row's Change. Run → Back walks the run; from its first page, the record. `details/check` → Back to the last question. `details/duplicate` → Back to the question that opened it. `engagement-requests/new` → Back to the record at `#care`. Search → the top bar's Clients; from `?for=`, Back "Millie Boyd" to the record at `#details`.

---

## H. Shared components

- **Taken as is:** `RecordDetail` with `sectionList` (second consumer, as ADR-0018's 2026-12-08 amendment names); `RecordFacts` (second consumer after the Engagement header, #3040's "so the Client record can take it"); `ActivityLog` (third consumer: Engagement, Practice Activity; this one); `StatusCardList`; `SummaryList`; `BackLink`; `ConfirmDialog`; `SecondFactorNeeded`; `Notice`; `EmptyState`; `Link` `outline`; `Badge`.
- **`StatusCard`, new option `href`:** the title becomes the card's link. Consumers: the Client record's care cards (first). Owner: the B1 build, merged before any screen adopts it (`grading-round.md`, "Shared component first"). Offers and Doula fees unchanged (the option is opt-in, and the spec holds them byte-for-byte).
- **`matchHistory`** (`clientMatch.ts`) gains the Doula and "Client since": consumers search, `clients/new/duplicate`, `details/duplicate` (three, changed together, ADR-0058).
- **Section address resolver:** extract `sectionAddress.ts`'s prefix-table resolver to `#lib/recordSectionAddress.ts` taking a table, used by the Engagement and the Client (two identical consumers: the duplication rule).
- **Icons:** `identification-card`, `clock-counter-clockwise`, `check`, `x`, `bookmark-simple`, `arrow-square-out`, `warning`, `warning-circle` are in the manifest and used elsewhere. **Four are new to the app and not checked upstream here**: `hand-heart` (Care), `list-checks` (Practice questions), `eraser` (Erase data), `plus` (Start new work). B1 checks each against `phosphor-icons/core/main/assets/light/` (r4's method), adds them to `atoms/Icon/manifest.ts` and runs `bun run sync-icons`; a name that 404s is replaced by the nearest existing one and reported. The founder's taste is icons as affordances: the four are on a section line, a pane heading and a button that starts something, no icon beside a single fact.
- **Not written as the screen's own CSS (4a):** no grid for the header facts, no card grid, no list-and-pane layout, no ledger, no `.moves` beyond the Engagement's existing pattern (if the Engagement's `.moves` list is needed a second time, it moves into `RecordDetail`'s `actions` slot as a list it draws: the second consumer extracts it). The Client `+page.svelte` ends with no `<style>` block, or one whose every rule names a reason a shared component cannot carry.
- **No `DataTable` on the record** after the build: the care is cards and Activity is the log.

---

## I. Build order

| Build | What | Files (disjoint where parallel) | Depends on | Hold still |
|---|---|---|---|---|
| **B0 BFF** | E1-E8, E10, with tests; the API message gate | `api/internal/client/*`, a goose migration for E8 | — | the Clients list's every response (E2/E3 widen only the detail read; `list.go`'s own query is not changed until J3), `engagement` reads, the Engagement record |
| **B1 shared** (parallel with B0) | `StatusCard.href`; `RecordDetail.pendingFacts` (Engagement moved onto it) and the back link in the failed frame; `recordSectionAddress.ts` extracted and the Engagement moved onto it; four icons; **the three contracts B2 and B3 share, each one module with its spec**: the search store's origin entry (`#lib/clientSearchStore.ts`, on #1835's store), the `focusChange` history state (`#lib/changeFocus.ts`), and the outcome messages ("Phone number saved.", the run's list, the request's) in `#lib/clientOutcomes.ts` | `molecules/StatusCard*`, `templates/RecordDetail.svelte`, `#lib/recordSectionAddress.ts`, Engagement `sectionAddress.ts`, `Icon/manifest.ts`, the three modules | — | the Engagement record (every hash in r4 §4 opens its section; its loading header measures the same), Offers and Doula fees cards byte-for-byte, every other `RecordDetail` consumer |
| **B1b match line** (after B0) | `matchHistory` with the Doula and "Client since" from E6's `latestCare` | `clientMatch.ts`, its spec | B0 | the two duplicate pages' layout |
| **B2 record** | header (facts, moves, back link origin), `sectionList` with five panes, Care cards and state line, Details (blank links, run link, mailto, map, portal acts, same-person block), Practice questions, Activity on E4 with Load more, Erase words and states, refused side reads | `clients/[clientId]/+page.svelte`, `+page.ts`, `clientDetail.ts`, new `clientSections.ts` (pure: state lines, line marks, header words) | B0, B1 | the Engagement record's header and list at 1280 and 375; the Clients list at 1280/1920 (column positions, row heights) and its back-link return; `aria-current` on Clients |
| **B3 pages and search** (parallel with B2: disjoint files) | caption, words, Save/Back landing and focus, the run's filter, `details/email` portal words, check page outcome, duplicate page's two-record layout and choices, request page words; Find a Client's result lines, cap note, states, store of origin, `?for=` mode | `clients/[clientId]/details/**`, `clients/questions/*`, `engagement-requests/new/*`, `clients/search/*`, `clientDetailsJourney.ts`, `intakeJourney.ts` | B0, B1, B1b | `clients/new/**` (intake, #2759's), the template files `QuestionPage`/`CheckAnswers`, every e2e selector on these pages grepped before landing |
| **B4 documents** | DESIGN.md (care cards on a person's record; the back link's origin words), `govuk-alignment.md:160` (the back link names its origin), ADR-0018 dated note (second `sectionList` and `RecordFacts` consumer, `StatusCard.href`), the surface brief (rows 1, 10, 14, 20, 21, 23, 26, 33; S5, S10, S12, S13, S15, S18), the rubric amendments in §12 | docs only | B2, B3 | — |
| **Drawing** | only after the founder picks a variant | a molecule in the ledger family | founder | the cards' bottom at 1280 |

Every build ends by stopping its own stack, runs in the foreground, reads `impeccable context`, `craft-floor.md` and the Voice section, and reports the measures below before and after.

**Measures each build reports:** 375×740 Priya on Camille: the Care fact's bottom (≈ 330, ceiling 740) and the list's last line (ceiling 740); 1280×800 Renata on Alma: the second card's bottom (≈ 700, ceiling 800); 1280 Camille: the open pane's first row; 320: horizontal scroll 0 on all eleven pages; console errors 0; the Engagement record's list bottom at 1280 and Birth Plan line at 375 unchanged.

---

## J. Open questions for the founder

**Audit.** Each below is one of: a preference, a business fact only the founder knows, or a contradiction between recorded decisions. Settled here and not asked: the merge without a collision (ADR-0040 is silent on how a duplicate is found, `merge.go` checks none; B, "Merging without a collision"); whether the run contradicts #2048 (it does not; C); the call link's place (#3040 item 2 is the sibling's decision and applies); the Practice of one (#3126, #3127).

1. **The back link (contradiction: #3040 item 3, 2026-12-08, against `govuk-alignment.md:160`).** The Engagement record dropped its "Clients" link because the top bar repeats it. The alignment line keeps the Client record's, and the rubric's T4 and 3a grade it. **Recommendation:** keep it here, worded for where it returns ("Clients" or "Find a Client"), because from Find a Client it says what the top bar cannot. "No" drops it, and Back to the search is the browser's alone; T4 and 3a are then amended.
2. **Staff notes on the person (brief row 16; new data; business fact).** Whether a Client has dated notes of the person's own, written by Staff and read on every later piece of care. **Recommendation:** yes, as dated entries with who wrote them, in the Details pane's fourth group, because the "Intake notes" question is undated, one blob, and only where an Owner added it (reading 2, row 16). The pane reads whole either way.
3. **Owed on finished care (contradiction: #2874's list total counts open Engagements only, `list_order.go:56`, against `rooted-birth-collective.md:113`, "owing money on work already finished", and T2).** The record's Owed counts every Engagement. **Recommendation:** the Clients list's total and its "Who owe money" filter count completed Engagements too, in a ticket of its own after this climb, so the list and the record never disagree on one person's figure. Until it lands, Alma's list row and record differ.
4. **Offline reading in this climb (scope).** T10's "a record opened before reads from the device" needs the device store (#1930, #1931, open). **Recommendation:** do not build a device store inside a screen climb; make #1931 block T10's offline clause with a native dependency, build the "needs a connection" words here, and accept that clause failing until #1931 lands.
5. **The timeline (preference).** Variant A, B, C, or none (F). **Recommendation:** A on records with two or more pieces of care, or none if the walker test on A is not faster than the sentence.
6. *(removed: "Care ended" against "No care under way" is settled by the rubric's 1d, which fixes the record's words; the list keeps its own.)*
7. **One action to the care under way at 375, against three decisions (contradiction inside the rubric: T1 and 4c against 8b).** With the list as the page (4b), the first screen holds the call link, "Start new work" and the list, which is 8b's three (`journeys/employed-doula.md:169`). Making the header's Care fact a link to the care under way gives T1 one action and makes 4c's "first line" true, and adds a fourth decision. **Recommendation:** keep the Care fact plain and amend T1 to "the Care line shows the care under way in 1 action" and 4c to "the Care fact", because the care's record is one more press from its card and the header stays a read-only summary like the Engagement's. "Link" accepts the fourth decision and amends 8b instead.

---

## 12. Rubric amendments this call forces (the orchestrator writes them, dated)

- **4c and T1:** per J7's answer.
- **8c:** the Care fact joins Doula and Owed as a header fact that sums the care; with Details open at 1280 the phone number is drawn twice (the header's call link and the Phone number row), the Engagement's own precedent (#3040 item 2: "Details keeps its Phone row"), so the call link joins the exemption.
- **T5:** Activity's "Load more" draws on Rosalind (34 entries > 30); Camille's are fewer.
- **Seed:** phones are "typed in more than one shape" once E8 stores one.
- **5c:** recorded: a merge without a key collision is allowed (ADR-0040 read here), Owner and Admin.
- **10f / 2a:** "Practice questions" is our copy and is checked.

## Undecided at 45 minutes

- The exact Google Maps vs Apple Maps choice on iOS was not tested on a device; the build checks the link opens a map on iOS Safari and Android Chrome and reports.
- What an email change does to an accepted portal sign-in was not read in the BFF (C, `details/email`); the build reads it before wording it.
- The loss label's exact words are `birthOutcomeLabel('loss')`'s; not read here.
