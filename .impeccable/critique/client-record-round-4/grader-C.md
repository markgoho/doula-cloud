# Grader C, Client record, round 4

**Usability 29/40. Craft 17/20.**
Per heuristic: H1 1, H2 4, H3 4, H4 3, H5 3, H6 4, H7 3, H8 3, H9 1, H10 3. Craft: C1 4, C2 4, C3 4, C4 2, C5 3.

Method: Claude in Chrome, my own tab, signed in as Renata. Tab `innerWidth` 1920 × 945, which is wider than 1280 and 1440. I read 1280×800, 640, 375×740 and 320×640 in a same-origin iframe, checking `contentWindow.innerWidth` each time. 640 stands in for 200% zoom at 1280. Other people's jobs come from walk-priya/dee/lena and evidence-pack.md. A check the pack marks "not gathered" or "not reached" is unverified and not counted, as the brief says. A check the pack does not mention at all fails, as the rubric says. I made no writes. My only presses were searches, a back link, the browser Back, and one "Load more" on Rosalind's Activity.

## 1. Usability

| # | Score | Failed checks | Evidence for passes |
|---|---|---|---|
| 1 Visibility | 1 | **a** No evidence of skeletons within 300ms under a 2s hold. The pack has no reading, and Priya's reload sampled at 150ms shows a blank frame document. **b** No evidence of header/first-section movement under the 2s hold. Priya's 443→443 is a warm reload, not the stated condition. **d** Dana's header reads "No care yet", not "No care under way". This is a deliberate copy choice ("one word per state", pack), but it breaks the check as written. | c: Millie's header reads Care "Birth, Active", Doula, Owed $750.00, Client since Oct 2026, each a dt/dd. d (Colette): "Record / Erased Dec 2, 2026" stands in place of Care. e: Alma's header $250.00 = `owed.cents` 25000; the care row matches `owedCents` 25000 and `oldestOverdueDays` 339. f: Brielle's row reads "Not delivered… Check the address, then send again" with "Change the email address" and "Send again". Imelda's reads "This address refused mail" with "Blocked email addresses" and no Send again. g: no console errors in any walk (only the `link_option_replaced` warning). |
| 2 Real world | 4 | none | a/b: no "engagement" or "history" in the text or aria-labels of Millie's main, all panes included. The ledger is "Activity". c: the h1, tab title, call link "Call Millie Boyd, (585) 555-0142", question pages "What is Millie's…" and the search result "Millie Boyd" all follow the name rule. d: day headings, then entries with `<time datetime="2026-12-10T17:20:00-05:00">5:20pm`. e: "Date of birth, phone number and address changed · Renata Alvarez · Oct 9". f: Mira's care reads "The pregnancy ended without a living baby, Dec 6, 2026" and no "Born". h: phones are "(585) 555-0142" on the header, search and question page, and a dotted search shape still found it. i: "Note added · Priya Raman" carries no words of the note. |
| 3 Control | 4 | none | a: the record's back link returned to the Clients list with focus on the "Millie Boyd" row. "Find or add a Client" back link and browser Back both returned "2 matches" with Name "Nadine Pereira" filled, and the address held no query. b: Back saves nothing and returns focus to "Change phone number" (Dee goal 3). c: `aria-current` is "Clients" on the search and on every question page read. d: `#details`, `#activity`, `#notes`, `#practice-questions` open their panes and hold no name. |
| 4 Consistency | 3 | **e** The search shows 20 of 25 Hargroves with no way to see the rest: S13 declines paging (only "narrow it" is offered). A reader trained by any results page (GOV.UK search, Stripe, Linear) reaches for page 2. Both Dee and Priya did. The heading "20 matches" also misstates 25. | a: +page.svelte imports RecordDetail and RecordFacts; Activity uses `ActivityLog`; care uses StatusCard/SummaryList. No viewport `@media` in the record or search routes. b: side section list at 1280. At 375 the list is the page and a pane opens alone with "← name" (Lena). c: at 375 the name, call link (219–263), facts and all six section links (bottom 707) are on the first screen, with scrollWidth 365. d: overdue is red; active is a teal band. f: "Phone number" on the row, question and search box. g (T8) and h (T9): see tasks. |
| 5 Error prevention | 3 | **c** The join page's "Record kept: Odette Fairweather's record" does not say which of two same-named records is kept. Dee could only infer it from the phone row, and the page header names the record that will be closed. (The BFF refusing an employed Doula the join is not gathered and not counted.) | a: Erase is last in the section list and not in the header. The join asks first and shows "This cannot be undone." b: Dana's phone set to Alma's stopped at "Is this the same person?" with "Nothing has been saved yet" (Dee goal 6). d/e: T6 and T7 pass on what was verified. f: T11 is unverified (confirm step not reached). g: an empty search gives "There is a problem / Type a name, a date of birth, an email address or a phone number." and the title takes "Error:". A 13/32 date gives "Month must be between 1 and 12, and day between 1 and 31", with Month and Day marked invalid and Year not. |
| 6 Recognition | 4 | none | a: Alma at 1280×800 shows both cards (516–765 and 516–800), each fact a labeled dt/dd at body size. b: Dana's row reads "Add a date of birth", with no Change and no dash. c: "Add Dana's details" stands first in Details. d: "Nadine Pereira · Client since Nov 2026" sits on the second Nadine's details/phone. e: the phone field holds "(585) 555-0158" and the DOB fields hold 08\|02\|1994. f: "Matched the name Camille Boyd" and "Matched the phone number". g: T12 passes (see 9f for its defect). |
| 7 Efficiency | 3 | **d (T4)** A two-word miss ("Zephyrine Quillfeather") does not carry what was typed into Add a new Client (Dee). | a T1, b T2, c T3: see tasks. |
| 8 Minimalism | 3 | **d** The empty Notes section is 3 line boxes between its heading and box: the label plus a who-reads line that wraps to 2 lines (Priya, Thalia, 99px). | a: at 1280×800 on Millie, the section list ends at 706, the Care h2 at 447 and the first row at 627. b: at 375 there are 3 decisions (call, Start new work, section list as one), counted as PR-G10 counts them. c: the care pane repeats only header sums (Doula, Owed). e–h: no drawing exists, so these do not apply. i: Alma's care says "ended 11 months earlier". Nadine's overlapping care says "following the birth care", with no gap. |
| 9 Recovery | 1 | **b** A refused "Load more" on Rosalind is not in the pack. (Load more itself works: 30→40 entries, back to Dec 2023.) **e** A running search showing its state on the button, and a refused (500) search, are not in the pack. Only the offline search ("We could not reach the service") was gathered. **f** DEFECT: after an over-limit note is cut back to 4,000 characters, the visually hidden "You have 1000 characters too many" stays while the visible count says 0 remaining (pack and Priya). A screen-reader user is told the wrong thing on the field. | a (T10): record refused gives "We could not load this Client's record." + Try again. Notes, Activity and erase-eligibility side reads each say so with Try again while the header stands at $750.00. The refused phone save keeps the value with the message on the field and in the summary. Offline Start new work, Change and search each say they need a connection. (The Practice's-name side read is not in the pack and not counted.) c: "No Clients match." with "Zzqxv" kept. d: 20 shown, then "5 more Clients match." |
| 10 Help | 3 | **f** Terms the walkers asked about: "pieces of care" on a result line (Priya); "Care, requests and notes that come across" (Dee could not tell which way); "Details changed (from the joined record)" read as a change on the other record (Dee). | a: T5 passes. b: empty Care reads "No care yet. Start new work with Priscilla when the Practice takes it on." c: "Preferred pharmacy / No longer asked / Your Practice no longer asks this. Millie's answer is kept." d: "The portal invite and each Invoice are emailed to this address. Changing it does not change how Millie signs in to the portal." e: "Open in Google Maps (opens in new tab)". |

**Total 29/40.**

## 2. Tasks

- **T1, pass** (from Priya's walk). Call link "(585) 555-0142" is a `tel:` link at y219, 44px tall: 1 action. Care pane: 1 tap. The Birth link opens the care's record: 2. Planned setting, Care provider and Partner's name sit in Practice questions, 2 actions. The walk did not quote them, so I read those values at 1280 rather than 375. Priya reached for the due date on the first screen; the check does not ask for it.
- **T2, pass.** Alma at 1280×800 (iframe), no scroll and no action:
  - Postpartum: Intake since Nov 29, 2026, Charlene Boateng, "Sent Nov 30, not signed", Nothing owed.
  - Birth: Ended Dec 6, 2025, Born Nov 27, 2025, Aditi Sundaram, Signed Oct 17, 2025, $250.00, 339 days overdue.
  - Header: $250.00 = BFF `owed.cents`.
  - "Postpartum care is in intake. The birth care before it ended 11 months earlier." gives the order and the gap. The second card ends at exactly 800px.
- **T3, pass** (Dee walked Kaveri, Dana's equivalent). The run asked 7 questions once each, then the check page, one Save, then the saved line focused with the new values in their rows. The phone alone took 3 actions with the row in view. Notes: "Add Kav's details" stays after all 7 are given, and the saved line says "Name" where Preferred name changed.
- **T4, fail.** Every listed form found Millie as the only result: "boyd camille", "Boyd, Camille", "camille  boyd", "Millie Boyd", and the phone typed as "585.555.0142". "Nadine Pereira" gave 2 results, told apart by "Doulas: Kimiko Nakashima, Delia Marchetti" against "with Rowan Petrosyan". The back link and browser Back restored the results and the boxes, with nothing in the address. The failure: a two-word miss drops the typed name on Add (Dee). That the request carries what was typed was not inspected; the BFF matched a dotted phone, which implies it.
- **T5, pass.** Millie: Activity is 1 action.
  - Phone: Dee Whitlock, Yesterday 5:20pm.
  - Address: set by Renata Oct 9, changed by Renata Dec 2.
  - Preferred name: Priya Raman, Oct 31.
  - Lucia: Care reads "Asked by Priya Raman / Refused by Renata Alvarez / Reason …". Activity holds the asks, the withdrawal and Dee's approval.
  - Rosalind: "Joined with another record · Renata Alvarez", plus "(from the joined record)" entries. Load more: 30→40 entries, back to "Record added · Dec 12, 2023".
- **T6, pass on what was verified.** Priya on Thalia: "Start new work" is 1 action. The request came back to the record as "Waiting for approval / Asked by Priya Raman / Asked Dec 11". Joanna's two Withdraws and Lucia's refusal as Priya were not walked this round, so they are unverified. The Client read carries no `can…` field while Change links are drawn; there is no refusal the page ignores.
- **T7, pass on what was verified.** Lena on Morgan: no Start new work, no Find, and no "$" in the whole frame. `clients/search` shows the door ("Add a Client… set up a Practice"). Not gathered: the search POST refused, and Camille at her address.
- **T8, pass.**
  - The h1 reads "Millie Boyd" and the call link "Call Millie Boyd, (585) 555-0142".
  - Change links say what they change: "Change given name", "Change phone number", and so on. The blank links say "Add a date of birth".
  - Each piece of care is an `li` with dt/dd facts.
  - The search heading "1 match" (H2) takes focus.
  - There is no drawing.
- **T9, pass.** After the skip link: back link "Clients", then the call link (2nd stop), "Start new work", Care, Details…. Every stop shows a solid 2px oklch(0.79 0.095 250) outline. Save focuses the saved line and Back focuses the row's Change (Dee). Enter in Name searches. Not done: a full tab-through of every pane.
- **T10, pass on what was verified** (pack). The Practice's-name side read is not in the pack.
- **T11, unverified** (confirm step not reached). What was verified: Erase is last and not in the header. Millie reads "cannot be erased yet. Settle or void this Invoice first." with "$750.00 Invoice from Nov 20, 2026" and no button. Colette's header reads "Erased Dec 2, 2026" with no Change links. Renata's second-factor message was not read, because every Client I opened had another block.
- **T12, pass** (Priya, Lena, and me as Renata). Notes is 1 action. Newest first, each with name and day, and "Changed Nov 30, 2026". Add, change and remove work, and Remove asks once. As Priya, Change and Remove appear on her own note only. The who-reads line shows before typing. As Renata at 375 on Alma: "Remove the note …" on all four notes, Change only on her own. The portal not holding note words is "source only" in the pack and not counted. The hidden-count defect is scored at 9f.

## 3. Craft

| C | Score | Failed checks | Evidence |
|---|---|---|---|
| C1 Specificity | 4 | none | The care cards say "Due Jan 1, 2027 (37 weeks)", "Born", and "The pregnancy ended without a living baby". The `tel:` call link sits beside the name. A doula-practice tool is evident with the name removed. No card grid, hero metric or gradient. |
| C2 Typography | 4 | none verified | Few steps: h1, pane h2, dt label, body. The same roles look the same on the record, the search and the question pages. 320px: question pages scrollWidth 310 at 320, record 365 at 375. Unverified: tabular figures and face self-hosting (no computed check taken). |
| C3 Color & surface | 4 | none verified | Teal band with teal-tinted "since Oct 2, 2026"; red only for overdue; focus ring 2px solid oklch(0.79 0.095 250) everywhere I tabbed. Contrast and light theme not computed from tokens: unverified. |
| C4 Rhythm | 2 | (1) At tab width and at 1280 the header strip's Doula cell stretches across the row (Millie: Doula ends near x1300 of 1568 in the screenshot), so Owed and Client since sit far right, cut off from Care and Doula. Grouping follows the leftover space, not meaning. (2) Alma's header: the overdue badge and "on the birth care that ended" touch at 0px, and the figure-to-badge gap is 11px (Dee's measurement). Related items are not spaced as one group. | Section list rows are 44px each; card rows have even rhythm; density fills the first screen at 1280 and 375. |
| C5 Restraint | 3 | The same care icon appears three times at once: in the section list, beside the "Care" h2, and in each card's status band. Every section link and heading also carries an icon. That is ornament repeating the label beside it. | No motion seen. The ledger is the only candidate signature. |

**Total 17/20.**

## 4. Findings, ranked

1. **T4 / 7d.** A two-word miss sends Dee to Add with the name dropped ("You will type the name on the next page"). Fix: carry the first word to Given name and the rest to Family name, matching what was typed, or put both in Given name for the person to split.
2. **4e / 9d.** 20 of 25 shown and no way to reach the other five. The heading "20 matches" contradicts "5 more". Fix: make the heading "25 matches, showing the first 20" and add a "Show the next 20" button (POST cursor, nothing in the address).
3. **5c.** "Record kept: Odette Fairweather's record" cannot tell two namesakes apart. Fix: name it by Client since and care ("the record added Jul 2026, with Birth care") and say why it is kept. Head the page from the kept record's side, or state "This record will be closed."
4. **9f, DEFECT.** The hidden "You have 1000 characters too many" persists after the note is corrected. Fix: drive the hidden live text from the same derived count as the visible line, or remove the duplicate node.
5. **10f.** "pieces of care", "come across" and "(from the joined record)" confuse. Fix: "2 times in care"; "Care, requests and notes moving to the kept record: none"; "Details filled from the joined record".
6. **1a / 1b.** No evidence of skeletons, and a blank frame at 150ms. Fix: give RecordDetail a header and section-name skeleton keyed to the page read. The orchestrator should gather the 2s-hold reading.
7. **9b / 9e.** Refused Load more, search busy state and refused search have no pack evidence. Fix: gather them; if missing, add "Searching…" on the button and an inline refusal that keeps the boxes.
8. **8d.** The empty Notes section is 3 line boxes. Fix: shorten to "Staff who open this record read these notes; Clients never do." on one line, or move it into the label's hint.
9. **1d.** "No care yet" against the check's "No care under way". Fix: change the copy to the check's words, or record the one-word-per-state decision as a rubric change.
10. **C4.** The header strip's Doula cell absorbs the free width. Fix: size cells to content (`grid-auto-columns: max-content` with a gap) so the four facts read as one group. Give the badge and its note a related-gap token.
11. **C5.** The care icon is drawn three times per view. Fix: keep it in the section list only.
12. Notes (no check broken):
    - Lucia's refused request is drawn above care under way. The pane rule puts care under way first.
    - "Add Kav's details" stays after all 7 details are given.
    - The saved line says "Name" for a preferred-name change.
    - "Start new work" remains while a request waits.
    - The due date typed into a request is not shown.
    - Lena's "Note added." straddles the 375 fold.

## 5. Expected and missing

Written after the brief and the rubric's jobs and my first look at the record, before reading the surface brief:

1. Due date in the header (Linear issue header shows due; Stripe shows key dates). **Not in baseline.** Row 1 picks four facts, and the due date is in the care pane only. Priya and Lena both reached for it.
2. Edit a field in place (Stripe Dashboard, HubSpot). **Declined** (row 5/8, Change per row, #2048). The reason ("one row action opens the change", GOV.UK) holds for a GOV.UK-trained reader.
3. Copy phone/email (Stripe). **Built.** The value is plain text beside the link (row 9).
4. Email from the record (HubSpot). **Built** ("Write an email to Millie Boyd").
5. An Actions/overflow menu (Stripe customer). **Declined** (row 4): "GOV.UK has no overflow-menu pattern". Holds.
6. Tags on a person (HubSpot, Linear). **Not in baseline.**
7. Upcoming visits on the person (Jane App, SimplePractice). **Declined** (row 10): "The lists themselves belong to the Engagement and are one action away". Holds.
8. Files and documents (SimplePractice, HubSpot). **Not in baseline.**
9. Communication timeline (HubSpot). **Declined** (row 10). Holds, for the same reason.
10. Invoices listed on the person (Stripe customer). **Declined** (row 10). Partly holds: owed figures are shown, and the Erase block names its Invoice.
11. Previous/next record (Linear j/k). **Declined** (row 22), "no job on record". Holds.
12. Keyboard shortcuts (Linear). **Declined** (row 24, v1). Holds.
13. Filter Activity by kind (HubSpot, Engagement record). **Declined** (row 15), "tens of entries". Weak: Rosalind has 40+ over three years. It holds for now.
14. See every search result (GOV.UK search, Stripe). **Declined in effect** (S13, "says how many more"). Does not hold for a trained reader: two walkers reached for it. Scored at 4e.
15. Results as you type (Stripe, Linear). **Declined** (S3, #2888). Holds as a recorded rule.

## 6. The eleven pages

- **Record:** Header, care, details, questions, notes, Activity and erase all render. The header strip spacing is the craft fault. Load more works.
- **details/name:** Three boxes. "Add a preferred name" focuses the h1, not the third box (Lena). Back works.
- **details/date-of-birth:** Shows "08\|02\|1994". scrollWidth 310 at 320. "Nadine Pereira · Client since Nov 2026".
- **details/email:** Says what the address is for and that changing it does not change the portal sign-in. 630 at 640.
- **details/phone:** Shows the number as it stands. Refused save and offline are handled (pack). 310 at 320.
- **details/address:** 320 fits. The map link says it opens in a new tab. "Where a Practice sends anything on paper" should name this Practice.
- **details/sections/[n]:** The Practice's section names are headings ("Birth setting", "Good to know") with selects, checkboxes and text drawn (Dee). The archived pharmacy is not asked.
- **details/check:** "Check Kaveri's details before saving", a Change on each row, one Save (Dee).
- **details/duplicate:** Both stop page and join page say "Nothing has been saved yet". The join page does not say which namesake is kept (5c). The stop page lacks the after-join values.
- **engagement-requests/new:** Priya's form is clear and lands back on the record with the waiting line. The typed due date is not shown afterward.
- **Find a Client:** Name order, punctuation, spacing and preferred name all match, and the phone matches across shapes. Results say what they matched. Back and Back restore. Failures: the missed paging and the dropped two-word name on a miss.
