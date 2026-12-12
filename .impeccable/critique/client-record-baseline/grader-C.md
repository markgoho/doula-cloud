# Grader C: Client record baseline (2026-12-11)

Signed in as Renata (Owner, Admin, Doula). My tab: `innerWidth` 1920 × `innerHeight` 945. That is wider than 1280 and 1440, so each 1280/1440 check below was read at 1920 and is marked that way. I read 320, 375 and 640 (standing in for 200% zoom at 1280) in a same-origin iframe, with `contentWindow.innerWidth` confirmed at 320, 375 and 640. I judged forced colors and the light theme from source. Reached by the nav: Overview → Clients → Millie Boyd. Other records were opened by their address. The console tool was not in this session's tool set, so 1g is unverified.

## 1. Usability

| # | Score | Failed checks | Evidence for passes |
| --- | --- | --- | --- |
| 1 Visibility | 1 | a: no skeleton (pack: at 300ms the Clients list is still drawn, with no `aria-busy`). b: no skeleton to measure; the record replaces the list wholesale (pack). c: no header facts; the `<h1>` stands alone beside "Start new work with Millie". d: Dana's record has no "No care under way" (Colette: not gathered, unverified). e: no header or care figure exists to equal a BFF field (the Client read carries no money; `engagements[]` = id, kind, status, createdAt, endedAt). f: Brielle reads "Bounced — needs re-invite" with nothing beside it. g: unverified (no console tool). | f, Imelda half: "Bounced — unblock the address to invite again" plus the link "Blocked email addresses", and no "Send again". |
| 2 Real world | 1 | b: the section is "History" (an `h2`). d: a table of When/What/Who, "6 hours ago" and "Dec 2, 2026, 1:05pm", with no day headings. e: every edit reads "Record updated", including Renata's three-fact save. f: Mira's care reads "Birth · Active · Dec 11, 2026", and nothing says the birth ended in a loss. h: Dana's phone box is `5855550163` while the row reads "(585) 555-0163" (pack and Dee's walk, act 15). c: no call link exists to carry the name; the back link reads "Clients". | a: no "Engagement" in our copy on the 11 pages. g: no third-person pronoun in our copy ("Her due date…" is Renata's typed reason, not ours); the capitals are right ("this Practice", "Client", "Doula"). |
| 3 Control | 2 | a: the back link on a record opened from Find a Client is "← Clients" → the Clients list; the search and its boxes are lost (my walk, the second Nadine). d: sections have no fixed address (no section list; ids come from headings that carry the name). | b: each question page has "Back" to the record, saving nothing (name, date of birth, email, phone, address, sections/0 and sections/1 read). `engagement-requests/new` has "Go to Millie's record without starting work". c: `aria-current` = "Clients" on the record, all nine sub-pages and the search (iframe read). |
| 4 Consistency | 1 | a: imports `RecordDetail` but draws History with `DataTable` and its own `SummaryList` blocks; no `RecordFacts`, no shared ledger. b: no section list at 1920 (one ~570px column; `h2` tops at 346/780/1119/1334/2331/2522). c: the 375 first screen holds "Clients, Millie Boyd, Start new work with Millie, Who Millie is, Given name, Family name, Preferred name": no call link, no facts, no section names. e: Category baseline rows 1, 3, 9, 14, 19, 23, 26, 34, S5, S12, S13, S15 and S18 are all "Build" and none is on screen. f: "Start new work with Millie" (record) vs "Start work with Millie Boyd" (the page `h1`) vs "Ask to start work" (Priya's view). g: T8 fails. h: T9 fails. | d: no badges are drawn, so no hue is misused. |
| 5 Error prevention | 1 | b: no pack evidence for Dana's phone → Camille's (no row in the pack; fails per the rubric). c: no link to say two records are one person. d: T6 fails. f: T11 fails. g: month "13" gives "Date of birth must be a real date", which does not name the month. | a: Erase is the last part, outside the header (Dana, Lucia, Mira); its confirm step was not gathered. e: T7 passes. g, first half: an empty search gives "There is a problem / Enter a name, date of birth, email or phone to search" in the summary and on the field. |
| 6 Recognition | 1 | a: Alma's care rows are "Birth · Completed · Oct 12, 2025" and "Postpartum · Intake · Nov 29, 2026", at about y 2300 of 2953 at 1920: no Doula, no Contract, no owed figure, not on the first screen. b: blanks are "—" with a separate Change. c: Dana's record has no link that starts a run; it is 13 dashes, each with its own Change. d: the second Nadine's `details/phone` shows only "Back / What is Nadine's phone number?", with no Client since. e: Camille's `details/date-of-birth` opens with Month, Day and Year EMPTY while the record says Jun 18, 1992 (DEFECT); Dana's phone is shown as bare digits. f: results say "Added May 20, 2025 · Birth, Postpartum · most recent ended…", not what they matched. | e, partial: the name, email, address and sections pages are prefilled with the values as they stand. |
| 7 Efficiency | 1 | a T1, b T2, c T3, d T4: all four fail. | none |
| 8 Aesthetic | 1 | a: at 1920×945, only the header and the first section are on the first screen; the other five section names fall between 780 and 2522px. b: 375 first screen: the back link, Start new work and three Change links already make 5 decisions, and there is no call link. d: "No work started yet." has no way to fill it, although the reader can start work. e: no drawing exists to answer which care came first or how much is owed. f: no drawing to measure. | c: no fact drawn twice. g: no time axis on Camille or Dana (none anywhere). h: none drawn. i: no gap is said anywhere (Alma's 11-month gap is not said either; the check only forbids a false one). |
| 9 Recovery | 1 | a: T10 fails. b: Rosalind's record draws all 40 rows with no "Load more", and the pack has no refused-page case. d: no cap and no "N more" (S13 not built). e: the pack has no refused or running search. | c: "No matches / Nothing at this Practice matches what was typed", and the boxes keep "Boyd, Camille" (read `input.value`). |
| 10 Help | 1 | a: T5 fails. b: "No work started yet." does not say who can start it. d: `details/email` says "An email address is what a Client uses to reach the portal. It can be added later.", but nothing about changing Camille's accepted sign-in. e: no map link. f: Priya's walk flags "Care phase", "Intake", "Kept, not collected" and "Work". | c: "Kept, not collected … Your Practice stopped asking this question. Millie's answer is kept and can be read. It cannot be changed, and it is not asked of a new Client." (more than one line, but it says it) |

**Total: 11/40**

## 2. Tasks

- **T1: fail.** From Priya's walk at 375: the phone is plain text, not `tel:`. Care is reached in 1 press but only after 5 scrolls, and the record names no Doula. Planned setting, care provider and partner's name are read whole with 0 presses but 3 scrolls; that part passes. Calling needs Birth, then the phone button on the Engagement (2 presses).
- **T2: fail.** 0 of 7 facts per piece of care. Alma's rows show only kind, status and created date, and sit around y 2300 at 1920. The BFF Client read has no doula, contract or money fields. No total owed. Nothing says which came first or the gap.
- **T3: fail.** From Dee's walk: no single link starts a run. 14 presses across 3 separate pages, each Save returning to the page top under "Dana's details saved.", not at the row. The phone Change shows "5855550163". The phone itself takes 3 presses, but it lands at the top, not at the row.
- **T4: fail.** My walk and Dee's: "Camille Boyd", "boyd camille", "Boyd, Camille" and "Millie Boyd" each give "No matches … Add a new Client instead" (DEFECT, S18). Only the single word "Boyd" finds Millie. "585.555.0142" finds nothing (DEFECT, S5). "Nadine Pereira" finds nothing; "Pereira" finds two with no Doula on either line. The back link goes to the list, and the browser's Back left all boxes empty with no results. The miss offers "Add a new Client"; Dee's walk shows the phone carried over but not the name. Good: the search is a `POST …/clients/search` with nothing in the address.
- **T5: fail.** Camille: History says "Record updated" × 5, so who changed the phone (Dee, "6 hours ago"), the address or the preferred name cannot be answered from an entry. Lucia passes: "Birth work refused: Her due date is past the four months… — Renata Alvarez, Nov 22", and every request is attributed. Rosalind: entries say "(from another record, before the two were combined)"; the joiner and the when read "Most recently on 4 minutes ago, by Renata Alvarez" (garbled, DEFECT); 40 entries are drawn with no "Load more".
- **T6: fail.** From Priya's walk: Start new work is 1 action. After the request: "Birth work requested by Priya Raman on Dec 10, 2026" plus "Withdraw Birth request". Joanna has two named Withdraws, and one is removed in place; the remaining button moves under the finger, a note. Lucia's refusal, its author and reason are read only in History, 4 screens down. No comparison of the page with Priya's network responses is on record, so the "drawn everything the BFF serves her" clause has no evidence.
- **T7: pass.** From Lena's walk: Morgan's record has no Start new work, no search link and no money. Camille's address reads "client not found" and tells nothing (lowercase system text, a note). Search draws `ContractorDoor`. A `POST` search returned 403. Note: she is drawn 15 Change links on the Practice's record (ADR-0008 question, no check).
- **T8: fail.** `h1` = "Millie Boyd" ✓. No header facts. No call link. Each Change's accessible name is "Change", with the row only in `aria-describedby` ("phone number"), not in the name. Blank values have no link. Care is a `table` row, not a group of labeled facts. Search: the results heading takes focus ✓ ("No matches" and "2 matches" focused), but results do not say what matched.
- **T9: fail.** Tab order: Skip link, account menu, 10 nav items, "Clients" back link, "Start new work with Millie", then the Changes. The focus ring is a solid 2px `oklch(0.79 0.095 250)`, visible. No call link, so the first-or-second-stop clause fails. Back from `details/phone` leaves focus on `BODY`, not the phone row's Change. Enter in Name searches ✓.
- **T10: fail.** Pack: a refused Client read gives `main` = `{"error":"internal"}` with no heading and no way back. A refused erase-eligibility read is silent, and live the real BFF 500s erase eligibility for Camille and Alma (see Findings, DEFECT). A refused phone save keeps "(585) 555-0199" but puts the raw body in the summary and nothing on the field. Offline: "Failed to fetch" on the record, the question page and Start new work; the search says nothing.
- **T11: fail.** Camille, who has an unsettled Invoice, has no Erase part at all. `GET …/erasure` returns 500 `{"code":"INTERNAL_ERROR"}` (also for Alma), and the page omits the part silently instead of naming the Invoice. Dana, Lucia and Mira: "You need two-factor authentication…" plus "Set up two-factor authentication" ✓. The confirm step and Colette were not gathered (unverified).

## 3. Craft

| C | Score | Failed checks | Evidence |
| --- | --- | --- | --- |
| C1 Specificity | 3 | Check 2: nothing in the composition exists for this domain. It is a generic summary list plus a generic table; the domain lives only in words ("Who Millie is", "Portal invite", "Kept, not collected"). The signature ledger and the person's timeline are not built. | Check 1: the language makes it a client record of a care practice. Check 3: no Refuse-list scaffold (no cards as structure, hero metric, eyebrow, gradient or side borders). |
| C2 Typography | 3 | Check 2: the `h1` is 37.5px/600 and the `h2` is 30.0px/600, the same weight at 1.25×, so the name barely outranks section headings. Role consistency on 3 screens not measured. | Hanken Grotesk loaded as a webfont (`document.fonts`). `dd` and `td` use `font-variant-numeric: tabular-nums`. 320/375/640: `scrollWidth` < `innerWidth` on the record, search and phone page, with 0 elements past the right edge. |
| C3 Color and surface | 4 | none | `tokens.css:34-79`: `color-scheme: light dark` with every token `light-dark()` (from source). Selection `oklch(0.376 0.042 255.8)`, caret = ink, `scrollbar-color oklch(0.61 0.03 255)`, underline offset 3.8px, focus ring 2px primary. Contrast from tokens: dark ink 90% L on 21.5% L, muted 73% L on 21.5% L, light muted 49.5% L on 99% L, all ≥ 4.5:1. |
| C4 Rhythm | 3 | Check 3: density. At 1920 the record is one ~570px column with the right two-thirds empty and is 2953px tall. At 375 it is about 5047px (Priya), and the job does not fill the first screen. | Labels and the `h1` share the 48px left edge (measured). Rows are ruled and evenly spaced. Sections are separated by heading space. |
| C5 Signature and restraint | 3 | Check 1: the named signature (the Activity ledger, ADR-0063) is not here; History is a `DataTable`. | No motion seen. Nothing ornamental competes. |

**Total: 16/20**

## 4. Findings (ranked by harm to a real job)

1. **DEFECT. A whole name finds nobody on Find a Client** (S18). "Camille Boyd", "Millie Boyd", "Boyd, Camille" and "Nadine Pereira" each say "No matches … Add a new Client instead" for people on file. The screen pushes intake toward a duplicate. Fix: match each typed word against any name column, preferred name included (`search.go`/`match.go`), and order results by S10.
2. **DEFECT. Erase eligibility 500s for any Client with an Invoice, and the page hides Erase silently** (Camille, Alma: `GET …/erasure` → 500 `INTERNAL_ERROR`; Dana → 200). Fix: the BFF bug in the erasure-eligibility read. The record says "could not be read · Try again" in the Erase part, never nothing.
3. **DEFECT. The date-of-birth Change opens empty** for Camille, whose date of birth is Jun 18, 1992; a Save would blank it or overwrite it blind. Fix: prefill Month, Day and Year from `dateOfBirth`.
4. **DEFECT. A phone typed in another shape finds nothing** ("585.555.0142" for "(585) 555-0142"). Fix: normalize to digits on both sides in the BFF (S5).
5. **No header**: no Care, Doula, Owed or Client since, no call link, no status (1c, 1d, 1e, 2c, 4c, T1, T2, T8, T9). Fix: build baseline rows 1–3 on `RecordFacts`, with a `tel:` outline link whose name holds the person's name and number.
6. **The care rows say almost nothing** (kind, status, created): no phase date, outcome, Doula, Contract or owed. Mira's loss reads "Active" (2f, 6a, T2). Fix: serve and draw row 10's facts per Engagement, with the loss in the Engagement record's words.
7. **Activity is "History" and every edit is "Record updated"** (2b, 2d, 2e, T5). Fix: the shared ledger by day, named Activity, each entry naming the facts changed.
8. **Back loses the search** both ways (3a, T4). Fix: back link to the search when opened from it, and a per-tab store restoring the boxes and results (S15).
9. **Search results carry no Doula and no "matched on"** (6f, T4, T8). Fix: S6 and S12 on the result line.
10. **Read and offline failures draw raw text**: `{"error":"internal"}`, "Failed to fetch", and nothing offline on the search (T10). Fix: a page-level error with a heading and a way back; "needs a connection" before typing; a field-level message on a refused save.
11. **No run for blanks, and dashes with a Change** (6b, 6c, T3). Fix: blank = "Add a date of birth" link; one "Add the missing details" link first in Dana's details that runs the unanswered questions to `details/check`.
12. **Save and Back land at the top with focus on body** (T3, T9). Fix: return to `#row`, with focus on the saved line or the row's Change.
13. **The phone box shows bare digits** (2h, 6e). Fix: prefill with `formatPhoneNumber`.
14. **No Client since on the question pages** (6d). Fix: a caption "Nadine Pereira · Client since Nov 2026" above each question.
15. **No Load more on Activity** (9b, T5): 40 entries drawn unpaged. Fix: BFF paging of 30 and a "Load more" button with a refused state.
16. **No search cap or count** (9d) and **no running or refused search state** (9e). Fix: S13 and S19.
17. **DEFECT. Rosalind's join line reads "Most recently on 4 minutes ago"** (T5). Fix: format the join date as a day ("on Dec 11, 2026"), not a relative phrase after "on".
18. **No layout of sections beside the pane, and no section addresses** (3d, 4b, 8a). Fix: the section list with fixed ids (rows 17, 19, 23).
19. **No join act** (5c), and no duplicate-stop evidence (5b). Fix: an Owner/Admin link to `details/duplicate` listing what moves.
20. **Brielle's bounced invite has no act beside it** (1f). Fix: "Send the invite again" on the row.
21. **`details/email` is silent on what changing a signed-in Client's email does** (10d). Fix: one line that names the effect on the portal sign-in.
22. **No map link** (10e). Fix: "Open in a map (opens outside DoulaCloud)".
23. **Empty Work says nothing of who starts it** (8d, 10b). Fix: "No care yet. Start new work with Dana" in one line.
24. **The date-of-birth error does not name the part** (5g). Fix: "Month must be between 1 and 12".
25. **Start new work vs Start work vs Ask to start work** (4f). Fix: one verb.
26. **Terms a walker queried**: Care phase, Intake, Kept, not collected (10f). Fix: plain words or a short line.
27. Craft, **density**: one narrow column with two-thirds of 1920 empty; the page is 5 screens on a phone (C4). Fix: two-column arrangement by container.
28. Craft, **`h1` vs `h2` scale** too close (C2). Fix: lower the `h2` step or weight.
29. Craft, **no domain-specific element / signature** (C1, C5). Fix: the ledger drawn as Activity; the time axis if the founder picks it.
30. Note: a contractor (Lena) gets 15 Change links on the Practice's Client; Lena's "client not found" is a lowercase raw message with no way back; Alma's and Joanna's histories list "work requested" before "Record created".

## 5. Expected and missing (written before reading the brief), then marked against the Category baseline

| Expected | Source of the expectation | Status |
| --- | --- | --- |
| A header summary: status, owner, balance | Stripe customer page, HubSpot contact | Row 1–2 Build; not built |
| Click to call or email from the contact | HubSpot record, iOS Contacts | Row 9 Build; not built |
| Field-level change history ("phone changed by X") | Stripe events, Salesforce field history, Linear issue history | Row 14 Build; not built |
| Section nav or two columns at desk width | Stripe customer page, MOJ side nav | Rows 17/19 Build; not built |
| Notes on the person | HubSpot, Practice Better, Jane | Row 16, the founder's decision, neither built nor declined |
| Upcoming visits on the person | Jane App, Practice Better profiles | Row 10 Declined: "The lists themselves belong to the Engagement and are one action away on its record". It holds for a Jane-trained reader only once the care row carries its standing; today the row carries almost nothing, so it does not yet hold |
| Invoices and balance on the person | Stripe customer page | Rows 10/11: the owed figure is Build, not built; the Invoice list is Declined, which holds |
| Documents and files | Practice Better | Not in the baseline |
| Whole-name and fuzzy search, results as typed | Linear ⌘K, Stripe search | S18 Build, not built (DEFECT). S3 (as typed) Declined: "a typed control waits for its button"; holds for a reader trained by Stripe, because Enter still searches |
| Merge duplicates from the record | HubSpot, Salesforce | Row 26 Build (the link), not built |
| Address opens a map | Google Contacts | Row 34 Build, not built |
| Archive (inactive) a person | Jane, HubSpot | Row 27 "Have it" (Erase). Unsound for a Jane-trained reader: archive and erase are different acts, and on Camille Erase does not even render |
| Copy value or copy link | Stripe | Row 25 Declined: "no job on record; the address bar holds the link". Holds |
| Identifying detail on a search result | Salesforce lookups | S12 Build (the Doula), not built |

## 6. The eleven pages

- **Record:** sound rows and Change links, and the archived answer is explained well. It is missing a header, a call link, care facts, a ledger, section nav, a run link and blank links. History is "Record updated" ×N. Erase vanishes on Clients with Invoices (DEFECT). No horizontal scroll at 320 or 640.
- **`details/name`:** given, family and preferred prefilled; Back to the record; no Client since. "What the Client is called day to day" is fine on a Staff screen. A one-word name was not tested (no saves).
- **`details/date-of-birth`:** opens EMPTY over a stored date (DEFECT, 6e). The error does not name the part (5g, read on the search's same date input). No Client since.
- **`details/email`:** prefilled; says it is how a Client reaches the portal, but not what changing it does to Camille's accepted sign-in (10d).
- **`details/phone`:** Nadine's is prefilled formatted but Dana's shows bare digits (2h, 6e). Focus lands on body. A refused save shows the raw body and nothing on the field (pack). Opened at its address it becomes "Step 4 of 7" with "Continue" (pack).
- **`details/address`:** five fields prefilled; the help line is good. There is no map link on the record to return to (10e).
- **`details/sections/[n]`:** the section name is the heading ("Birth setting", "Good to know"). Select, checkboxes and text are drawn as the Practice set them. The archived pharmacy question is not asked ✓.
- **`details/check`:** lists every answer with a Change and one Save, but opened from a full record it reads "0 of 7 steps completed" (note).
- **`details/duplicate`:** with no pending match it redirects to the record. 5b and 5c have no evidence in the pack, and there is no join link.
- **`engagement-requests/new`:** "Start work with Millie Boyd", with the Credit cost stated and "Go to Millie's record without starting work" as the way back. The verb differs from the record's link (4f). Priya lands back on the record with the waiting line ✓ (walk).
- **Find a Client:** an empty search and a bad date are caught. Nothing typed goes in the address, and the results heading takes focus. But whole names and reformatted phones find nobody (DEFECT). Results lack the Doula and what they matched. There is no cap or count, and both kinds of Back lose the search. No running, refused or offline state.
