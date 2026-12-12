Usability 27/40 · Craft 14/20
H1 2 · H2 4 · H3 4 · H4 3 · H5 1 · H6 3 · H7 3 · H8 3 · H9 1 · H10 3 · C1 3 · C2 3 · C3 3 · C4 2 · C5 3

# Grader B, Client record round 4

Tab `innerWidth` 1920×945. That is wider than 1280, so every 1280×800 reading was taken in a same-origin 1280×800 iframe. Narrow widths were read in iframes too (375×740, 320×640). Signed in as Renata. Nothing that changes a Client was written. Running searches and pressing Load more were the only acts.

## 1. Usability

| # | Score | Failed checks | Evidence for passes |
|---|---|---|---|
| 1 Visibility | 2 | **a**: skeletons within 300ms under a 2s hold. The pack has no 2s-hold reading. Priya's plain reload was blank at 150ms. **b**: top of facts and section moving ≤4px under the hold. Not in the pack; Priya measured 443/443 on a plain reload only. | c: Millie's header reads Care "Birth, Active", Doula, Owed "$750.00", Client since "Oct 2026", each a dt/dd. d: Colette's header reads "Record Erased Dec 2, 2026" where Care would be; Dana's reads "Care No care yet". e: header Owed equals the care's Owed (Millie $750.00, Alma $250.00), and the client read carries `owed` (Priya's harness). f: Imelda's row reads "Not delivered This address refused mail from DoulaCloud." plus a "Blocked email addresses" link and no Send again. Brielle unverified (out of time). g: no console errors in the three walks or the pack, including after saves. |
| 2 Real world | 4 | none | a/b: no "Engagement" or "history" in our copy on Millie, Alma, Lucia, Rosalind or the search; the ledger is "Activity". c: title "Millie Boyd — DoulaCloud", h1 "Millie Boyd", call link "Call Millie Boyd, (585) 555-0142", question h1 "What is Millie's phone number?", result "Millie Boyd" (brief.md:206 amendments). d: h3 day headings ("Yesterday", "Dec 2"), 9 `time[datetime]` on Millie's Activity. e: "Date of birth, phone number and address changed · Renata Alvarez · Oct 9". f: Mira's Birth outcome reads "The pregnancy ended without a living baby, Dec 6, 2026". g: no pronoun found in our copy. h: (585) 555-0142 on the header, row, question field and search. i: "Note added · Priya Raman" carries none of the note's words. |
| 3 Control | 4 | none | a: the back link "Find or add a Client" returned to the search with "Nadine Pereira" in Name and 2 matches; browser Back did the same. b: a question page's Back saves nothing and focuses "Change phone number" (measured; Dee also). c: `aria-current` is on Clients on all ten pages loaded at 320. d: `#care`, `#details`, `#notes`, `#activity` hold no name, and loading `…#details` opened Details. |
| 4 Consistency | 3 | **e**: Category baseline. Things missing for a trained reader: due date in the header (Priya and Lena both reached for it; not in the baseline), and a way to reach results past 20. S13 tells the reader to add a detail; Stripe, Linear and GOV.UK search all page. Final pass or fail is decided across the three graders. | a: the record imports `RecordDetail`, `RecordFacts` and `ActivityLog`, and the Care section imports `StatusCard`/`SummaryList`. b: section names sit beside the open section at 1280; at 375 the names are the page (Lena: a pane opens alone with "← Morgan Grier"). No `@media` in either route folder. c: at 375×740 the h1 is at 190px, the call link at 263, the facts at 418, and the last section name ("Erase data") at 707, all under 740. d: red overdue badge; teal Intake/Active header. f: "Phone number" on the row, the question and the search box. g (T8): passes, see T8. h (T9): passes, see T9. |
| 5 Error prevention | 1 | **c**: the BFF refusing a non-admin Doula the join is "Not gathered" (pack). The join page's "Record kept: Odette Fairweather's record" does not say which of two same-named records is kept (Dee). **d** (T6): fails. **e** (T7): fails. **f** (T11): fails. | a: Erase is the last section, not in the header. The join says "Joining cannot be undone" on the record and on the page. b: Dee changed Dana's phone to Alma's, and it stopped at "Is this the same person?" with "Nothing has been saved yet". g: empty search gives "Type a name, a date of birth, an email address or a phone number."; month 13 gives "Month must be between 1 and 12". |
| 6 Recognition | 3 | **g** (T12): fails, because the portal holding no note words is "source only" in the pack. | a: see T2; every fact is ≤ 776px in the 1280×800 iframe. b: Dana reads "Add a date of birth" and "Add an email address", with no Change and no dash. c: "Add Dana's details" stands first in Details. d: "Millie Boyd · Client since Oct 2026" on the question page. e: the phone field holds "(585) 555-0142". f: "Matched the name Camille Boyd" / "Matched the phone number". |
| 7 Efficiency | 3 | **d** (T4): on a miss with two words ("Zebulon Quartermaine"), the line says "You will type the name on the next page", and Dee found all three name boxes empty. What was typed is not carried. | a T1, b T2, c T3: pass (see section 2). |
| 8 Aesthetic | 3 | **d**: the empty Notes pane is the heading, then "Add a note", then the who-reads line on 2 lines, then the box and the button. Priya measured 3 line boxes plus the box, over the 2 allowed. | a: Millie at 1280×800 has the header, six section names, "Care" and the first row (Due) above 800. b: the 375 first screen holds call, Start new work and the section list. c: only the allowed repeats (Doula, Owed, call link). e–h: no drawing exists, so not applicable. i: Alma reads "The birth care before it ended 11 months earlier." Millie, with one piece of care, has no sentence. |
| 9 Recovery | 1 | **a** (T10): fails. **b**: a refused Load more is not in the pack. **e**: the button's "searching" state and a refused (500) search are not in the pack; only Priya's offline search line is. **f**: DEFECT. After an over-limit note is corrected to 4,000 characters, the hidden text still says "You have 1000 characters too many" while the visible line says 0 remaining (Priya; pack). | c: "No Clients match." and the Name box kept "Zebulon Quartermaine". d: "Hargrove" gives 20 results plus "5 more Clients match…" (pack). f, the rest: refused add, foreign 500 and no-signal add keep the text, set aria-invalid and give words; a refused notes read gives "Try again" and the rest stands (pack). |
| 10 Help | 3 | **f**: Dee could not tell what "Care, requests and notes that come across" means (to which record), or which "Odette Fairweather's record" is kept. Priya: "pieces of care" read oddly. | a (T5): pass. b: Dana's Care reads "No care yet. Start new work with Dana when the Practice takes it on."; Notes has its who-reads line. c: "No longer asked / Your Practice no longer asks this. Millie's answer is kept." d: "The portal invite and each Invoice are emailed to this address. Changing it does not change how Millie signs in to the portal." e: "Open in Google Maps (opens in new tab)". |

**Total 27/40.**

## 2. Tasks

- **T1, pass** (Priya walk, 375). The call link is on the first screen at 219px, 44×141, 1 action. Care opens in 1 action and the Birth link in 2. Practice questions is 1 action, so "Planned birth setting", "Care provider" and "Partner's name" are reached in 1 (whole at 320 by scrollWidth; at 375 not measured row by row).
- **T2, pass** (1280×800 iframe, Alma). Both cards carry kind, phase+date ("Intake since Nov 29, 2026" / "Ended Dec 6, 2025"), "Born Nov 27, 2025", Doula, Contract ("Sent Nov 30, not signed" / "Signed Oct 17, 2025") and Owed ("Nothing owed" / "$250.00 339 days overdue"). The lowest fact is at 776px. The header Owed is $250.00. Order and gap: "The birth care before it ended 11 months earlier." 0 actions.
- **T3, pass** (Dee walk). Walked on Kaveri Hargrove, not Dana, so 6c was read on Dana live. The run asked only unanswered questions over 7 steps, then a check page, one Save, and the saved line focused: "Name, date of birth, email address, phone number and address saved." The phone alone took 3 actions, focused "Phone number saved." with the row in view. Note: "Name" for what was a preferred name.
- **T4, fail.** "Camille Boyd", "boyd camille", "Boyd, Camille", "camille  boyd" and "Millie Boyd" each gave 1 match, Millie Boyd, the first result. "585.555.0142" found her ("Matched the phone number"); the source posts `phone` as typed. "Nadine Pereira" gave 2, telling apart "Doulas: Kimiko Nakashima, Delia Marchetti" from "with Rowan Petrosyan". Back link and browser Back both kept the boxes and results. `location.search` was empty throughout. Fails only on carrying a two-word typed name onto Add a new Client.
- **T5, pass** (1280, live). Millie, 1 action on Activity:
  - phone: Dee Whitlock, Yesterday;
  - address set: Renata, Oct 9; changed: Renata, Dec 2;
  - preferred name: Priya, Oct 31.

  Lucia: the birth was asked by Priya on Nov 21, refused by Renata on Nov 22 with the reason; a postpartum request was withdrawn by Priya; postpartum was approved by Dee. Rosalind: "joined… most recently on Dec 9, 2026 by Renata Alvarez", entries marked "(from the joined record)". Load more went from 30 to 40 entries, back to Dec 2023.
- **T6, fail.** Passing part: Priya on Thalia, "Start new work" in 1 action, then back on the record with "Waiting for approval / Asked by Priya Raman / Asked Dec 11". Failing parts:
  - Joanna's two Withdraws and Lucia read as Priya are not in the pack or the walk.
  - Change links and "Start new work" are drawn with no `can…` field in her client read.
- **T7, fail.** Passing part (Lena walk): no Start new work, Find, Erase or money; search draws the door. Not gathered: a real non-attached Client (Camille) refused at its address, and a search posted in her session refused.
- **T8, pass.** h1 "Millie Boyd". Header dt/dd in order. Call link named "Call Millie Boyd, (585) 555-0142". Change links are named "Change phone number" etc.; blank links read "Add a date of birth". Each care is a listitem with separate dt/dd facts. The search heading "1 match" takes focus, and results read name, "Matched the …", then the line. No drawing.
- **T9, pass.** Tab order: skip link, then "Clients", then the call link (2nd stop after skip and back), then Start new work, the sections, and Birth; every stop has a 2px solid outline. Back focuses "Change phone number" (measured); Save focuses the saved line (Dee); Enter in the Month box searched.
- **T10, fail.** Pack has: the record refused; Notes, Activity and Erase refused singly; the phone save refused and no-signal; no signal on Start new work, record, Change and search. Not gathered: the care's standing refused, the Practice's name refused.
- **T11, fail.** Erase is last. On Millie: "cannot be erased yet. Settle or void this Invoice first." plus the "$750.00 Invoice from Nov 20, 2026" link, and no button. On Dana: "You need two-factor authentication… / Set up two-factor authentication". Colette's header says "Record Erased Dec 2, 2026", with no Change and no Erase. Confirm step not reached (pack).
- **T12, fail.** Passing parts (Priya): the who-reads line; add, change ("Changed Dec 11, 2026") and remove with a confirm; Change and Remove only on her own notes. Lena: added a note on Morgan. Renata live: "Remove the note Priya Raman wrote on Nov 11, 2026" offered, with no Change. Failing parts: the portal-holds-no-words check is source only; the note was one line, not two.

## 3. Craft

| C | Score | Failed check | Evidence |
|---|---|---|---|
| C1 Specificity | 3 | Care cards as a tinted-header card pair read as a generic status-card scaffold. | "Due Jan 1, 2027 (37 weeks)", "Born", "Birth outcome", Practice questions and "Who will be at the birth" belong to this domain. No gradients, eyebrows or emoji. |
| C2 Typography | 3 | Tabular figures for money and dates unverified (not measured). Fails as unevidenced. | Few steps: h1, h2 section, h3 group, body. The same label style in the header and the cards. |
| C3 Color | 3 | Secondary labels ("Care", "Doula", "Due") are flat gray on tinted card surfaces, not tinted from the surface. | Committed dark navy. Red means overdue, teal means a live phase. 2px focus rings visible. Light theme from source not checked. |
| C4 Rhythm | 2 | 1. At wide width the header's Doula cell stretches (x164–1305 in the 1568 frame), stranding Owed and Client since at the far right. Care cards stay 300px in a column with more than half the width empty. 2. Alma's header badge and "on the birth care that ended" touch at 0px (Dee measured). | Related < group < section spacing holds in Details rows and Activity days. |
| C5 Signature/restraint | 3 | An icon on every section-nav item, repeated beside every section h2, is ornament that does no work. | No motion seen. Quiet otherwise; no competing ornament. |

**Total 14/20.**

## 4. Findings (ranked by harm to a real job)

1. **T10, 9b, 9e, 1a, 1b, 5c, T7, T11, T12 portal: unevidenced.** Each fails for want of the pack's reading: refused standing and Practice-name reads, refused Load more, refused (500) search and the running button, the 2s-hold skeleton and shift, the BFF refusing a Doula the join, Lena refused a real foreign Client and a posted search, the Erase confirm step (no session with a second factor works), and the portal holding no note words. Fix: gather each in the pack. For Erase, fix the seed's 401 "invalid session" for Marguerite Ellison.
2. **T6 / 5d.** Priya's client read carries no `can…` field while Change links and Start new work are drawn. Joanna's two Withdraws and Lucia as Priya were not walked. Fix: serve per-act capability fields on the client read and draw from them; walk Joanna and Lucia as Priya.
3. **T4 / 7d.** A two-word miss drops the typed name ("You will type the name on the next page"; Dee saw empty boxes). Fix: show the typed name on the name question as a "You searched for" line with a one-press "use as Given/Family", without splitting silently.
4. **DEFECT, 9f.** The note's hidden "You have 1000 characters too many" goes stale after correction. Fix: drive the hidden and visible counts from one live value, and clear the error text when it is under the limit.
5. **5c / 10f.** "Record kept: Odette Fairweather's record" with two same-named records, and "come across" with no direction. Fix: name the kept record by its second fact ("the record added Jul 2026, with birth care under way"), and write "moves onto the kept record".
6. **4e.** No due date in the header, which the list shows and Priya and Lena reached for. No way to see matches 21–25 ("20 matches" reads as the total). Fix: add Due (or Born/Ended) to the Care fact; title the heading "25 matches, first 20 shown" or add a Show more.
7. **8d.** The empty Notes pane runs 3 line boxes plus the box. Fix: fold the who-reads line into the hint at one line ("Staff only. Clients never see notes.").
8. **DEFECT (note), T3.** "Add Kav's details" stays as a link when all 7 details are given (Dee). Fix: hide it when `canAddDetails` is false. The Morgan Activity entries are dated Today while Care says Oct 25 (Lena); check the seed's timestamps.
9. Craft C4: the header facts strip at wide widths. Pack the facts left (auto columns) or cap the record's width. Badge and note touching: add a gap.
10. Craft C1/C5: drop the duplicated section-heading icons; give care cards a less generic treatment.
11. Craft C2: measure and set `font-variant-numeric: tabular-nums` on money and dates.
12. Craft C3: tint secondary labels on the tinted card heads and surfaces.

## 5. Expected and missing

My list, written after the screen and before the surface brief:

1. Due date in the header (the Clients list line, Jane App's client header). **Not in the baseline.**
2. Upcoming Visits on the person (Jane App, Practice Better). **Declined** (row 10): one action away on the Engagement. It holds for Renata; it is weak for a Doula trained by Jane.
3. Messages with the Client (Practice Better, HubSpot). **Declined** (row 10/36). It holds: Messages belong to the Engagement.
4. Documents and files on the person (Practice Better). **Not in the baseline.**
5. Invoices and payments listed (Stripe customer page). **Declined** (row 10). It holds, since Owed and due are on each care.
6. Tags or labels (HubSpot). **Not in the baseline.**
7. Edit everything at once (Salesforce). **Built** as the "Add … details" run (row 8).
8. Next/previous record and shortcuts (Linear). **Declined** (rows 22, 24, founder's #2956). It holds by decision.
9. Copy a phone or email (Stripe). **Declined** as a button (row 25). The value stays as text (row 9). It holds.
10. See all search results (Stripe, Linear). **Declined in effect** (S13: "says how many more… add a detail"). It does not hold for a trained reader: two walkers reached for it, and the heading misstates the total.
11. Email in the header (Stripe customer). **Built** as a mailto beside the row in Details (row 9). Not in the header. It holds.

## 6. The eleven pages

- **Record**: complete at 1280 and 375. Header facts correct. Notes and Activity work. The wide-width header strip is loose. The due date is absent from the header.
- **details/name**: three boxes (given, family optional, preferred optional); a one-word name is accepted (Lena). No overflow at 320. Clients is current.
- **details/date-of-birth**: Month/Day/Year with a hint. 5g holds on the search (month 13 named). Not saved here.
- **details/email**: says what the address is used for, and that a change does not alter portal sign-in. Opened without `from=record` it shows "Continue", not "Save".
- **details/phone**: value in the field, "Millie Boyd · Client since Oct 2026", Back focuses its Change. Refused save in the pack keeps the typed value.
- **details/address**: five boxes (Dee). The map link says it opens in a new tab. No overflow at 320.
- **details/sections/[n]**: the Practice's section name is the heading ("Birth setting"). Answer types seen: single-select, multi-select, short text. Archived "Preferred pharmacy" is not asked.
- **details/check**: every answer with Change, one Save, the h1 focused (Dee).
- **details/duplicate**: stops before saving, with each choice worded as what happens. "Record kept" is ambiguous between namesakes. The stop page lacks the after-join table the join page has (Dee).
- **engagement-requests/new**: Priya lands back on the record with the waiting line naming herself. No signal gives "This page needs a connection".
- **Find a Client**: all name forms work, the phone matches across punctuation, focus goes to the result heading, nothing is in the address, Back keeps the state. Results past 20 are unreachable, and a two-word miss is not carried.
