# Grader A, round 5

**Usability 35/40. Craft 19/20.**
Per heuristic: H1 4, H2 3, H3 4, H4 4, H5 3, H6 3, H7 4, H8 4, H9 3, H10 3. Craft: C1 4, C2 4, C3 4, C4 3, C5 4.
Tasks: T1 pass, T2 pass, T3 pass, T4 pass, T5 pass, T6 pass, T7 pass, T8 pass, T9 pass, T10 FAIL, T11 FAIL, T12 FAIL.

Method: my own tab, signed in as Renata, `innerWidth` 1920×945 (wider than 1280; each 1280×800 reading was taken in a same-origin iframe of 1280×800). I took 375×740, 320×640 and 640×800 (standing in for 200% zoom at 1280) in the iframe. Jobs that belong to Priya, Dee and Lena come from the walk logs, and failure and offline cases come from the evidence pack. I had about 35 minutes. Checks I did not reach are marked "unverified" and are not counted.

## 1. Usability

| # | Score | Failed checks | Evidence for passes |
|---|---|---|---|
| 1 Visibility | 4 | none | a/b: pack, a role="status" line at 500ms, main 832px and the section list at y441 both before and after (no movement). c: Millie's header reads Care "Birth, Active", Doula, Owed "$750.00", Client since "Oct 2026". d: the erased record reads "Record: Erased Dec 11, 2026" (pack). Dana reads "No care yet", which says the same thing more accurately than the rubric's words (note). e: Alma's Owed $250.00 = `owed.cents` 25000; the birth care's $250.00 = `engagements[birth].owedCents` 25000 (read in the 1280 frame). f: Imelda "Not delivered / This address refused mail… / Blocked email addresses", with no Send again. Brielle "bounced… Change the email address / Send again". g: 0 console errors in all three walks, after saves and searches. |
| 2 Real world | 3 | **c** naming: Lena's walk saved preferred name "Mo". The back link, "Who Mo is" and "Add Mo's details" changed, but the H1 stayed "Morgan Grier", so one view uses two names (DEFECT). | a: no "Engagement" in any copy I read. b: the section is "Activity". d: days are h3s ("Today", "Dec 2"…), each entry has a `<time datetime="2026-12-10T17:20:00-05:00">`. e: "Date of birth, phone number and address changed, Renata Alvarez, Oct 9". f: Mira reads "The pregnancy ended without a living baby, Dec 6, 2026", with no "born" (I did not open her Engagement record to compare its words). g: no pronoun in our copy. h: every phone reads (585) 555-xxxx. i: "Note added, Priya Raman" with no words from the note. |
| 3 Control | 4 | none | a: Nadine result, then the back link "Find or add a Client", returns to "2 matches" with Name kept and focus on the heading. b: Dee's Back on the phone page returns to `#details` with focus on "Change phone number". c: `aria-current` is on Clients on the record and on 8 of the pages under it plus the search (320 frame). d: fixed `#details`, `#notes`, `#activity`, with no name in them. |
| 4 Consistency | 4 | none (4a unverified: I did not read the imports and `<style>` in time) | b: section list beside the pane at 1280 and 1920; at 375 the list is the page and a section opens with "← Name" (Lena). c: Priya's 375 first screen holds the name, the call link, Care/Doula/Owed/Client since and the section names. d: overdue badges are red. e: the declines I tested hold (section 5). f: "Phone number" in the row, the search box and the question. g: T8. h: T9. |
| 5 Error prevention | 3 | **f** T11 fails (below). | a: Erase is last and the join is in Details, both outside the header, each saying "cannot be undone". b: Dee's walk: Dana's phone set to Alma's stopped at "Is this the same person?" with "Nothing has been saved yet". c: the join page lists the kept and closed records and each fact's value; Priya's merge gets a 403 (pack). d: T6. e: T7. g: an empty search shows the summary "Type a name, a date of birth, an email address or a phone number." (mine); month 13 gives "Month must be between 1 and 12…" (Dee). |
| 6 Recognition | 3 | **g** T12 fails (below). | a: T2 in the 1280×800 frame. Both cards end at y800/765, values are 17.9px against a 16px body, one fact per dt/dd. b: "Add a date of birth" and "Add a preferred name" have no dash. c: "Add Dana's details" stands first in Details. d: the second Nadine's phone page reads "Nadine Pereira · Client since Nov 2026". e: the field holds "(585) 555-0158"; email holds the address. f: "Matched the name Camille Boyd", "Matched the phone number". |
| 7 Flexibility | 4 | none | T1–T4 pass. |
| 8 Minimalist | 4 | none | a: Millie at 1280×800: the section list ends at y706, the Care h2 at 447 and the first row "Due" at 627. b: three decisions on Priya's first screen (call, Start new work, the section list). c: only header summaries repeat. d: Erased Notes reads "No notes.". e–h: no drawing exists, so these do not apply. i: Alma "The birth care before it ended 11 months earlier." |
| 9 Recovery | 3 | **a** T10 fails (below). | b: Rosalind's refused Load more keeps all 60 with "Try again" (pack). c: the "Wren Quillfeather" miss reads "No Clients match." (Priya). d: "20 of 25 matches", "5 more Clients match…", Show more. e: "Searching…" with aria-busy; a refused search keeps "Boyd" (pack). f: notes refused, no signal and over the limit, all in the pack. |
| 10 Help | 3 | **f** Dee asked what "1 open now" means on the duplicate page ("open what?"). | a: T5. b: empty states read, in part (Dana's Care and erased Notes). c: Preferred pharmacy: "Your Practice no longer asks this. Millie's answer is kept." d: email page: "The portal invite and each Invoice are emailed to this address. Changing it does not change how Millie signs in to the portal." e: "Open in Google Maps (opens in new tab)". |

**Total 35/40.**

## 2. Tasks

- **T1 pass**, from Priya's walk. The call is 1 tap (a `tel:` link, 44px tall, y228). Care is 1 tap, showing Birth, the phase and the Doula; the care's record is 2 taps (the "Birth" link). Planned setting, care provider and partner's name are 1 tap each under Practice questions; Partner's name sits at y701 of 740, whole. She wasted one tap on Details first.
- **T2 pass**, in a 1280×800 frame with no scroll. Postpartum: Intake since Nov 29, 2026, Charlene Boateng, Contract "Sent Nov 30, not signed", Owed "Nothing owed". Birth: Ended Dec 6, 2025, Born Nov 27, 2025, Aditi Sundaram, "Signed Oct 17, 2025", $250.00 "339 days overdue". Header Owed $250.00 = BFF `owed.cents` 25000. Order and gap: "The birth care before it ended 11 months earlier."
- **T3 pass (walked on Zelda, not Dana)**, from Dee's walk. The run "Add Zelda's details" asked only the unanswered questions in 5 steps, then a check page with one Save. The saved line read "Preferred name, date of birth, address and answers saved." Phone alone: Change (prefilled), typed, Save, 3 actions, with focus on "Phone number saved." and the row at y828 of 945. Dana's own run was not walked. I accept Zelda as the same flow on a no-care Client.
- **T4 pass.** These are mine, in Name, one search each. "Camille Boyd", "boyd camille", "Boyd, Camille", "camille  boyd" and "Millie Boyd" each give "1 match", Millie Boyd. Phone "585.555.0142" and "5855550142" find Millie ("Matched the phone number"). "Nadine Pereira" gives 2 lines that name the Doulas ("Doulas: Kimiko Nakashima, Delia Marchetti" / "…with Rowan Petrosyan"). The back link and the browser's Back each return to "2 matches" with Name filled. The address was never touched (`location.search` empty). Misses (Dee): one word goes into Given name and says so beforehand; two words go nowhere ("You will type the name on the next page."). That the request carries what was typed is unverified (I did not read the request body).
- **T5 pass.** Millie, Activity (1 action): phone, "Yesterday, Phone number changed, Dee Whitlock". Address set Oct 9 by Renata (a combined entry), changed Dec 2 by Renata. Preferred name Oct 31 by Priya. Lucia, from the Care pane (pack, Priya): "Asked by Priya Raman / Refused by Renata Alvarez / Reason: …". Rosalind: "Rosa's record was joined with another record, most recently on Dec 9, 2026 by Renata Alvarez. Entries from the other record say so." Load more 60→80 (pack).
- **T6 pass**, from Priya's walk on Anneliese Hargrove (no care). Start new work is 1 tap. Back on the record: "Your request to start birth work is waiting for approval.", "Asked by Priya Raman", "Asked Dec 11". Joanna has two Withdraws, each named for its kind, and one removed in place. Lucia: refused, by whom, why. Her `can` matches the page (pack). Note: the due date she typed is not shown on the waiting request.
- **T7 pass**, from Lena's walk and the pack. Morgan Grier: no Start new work, no Find, no "$". Camille gives Page not found. The search draws the door, and a POST gets 403.
- **T8 pass.** The H1 is "Millie Boyd". The call link's name is "Call Millie Boyd, (585) 555-0142". Change links name their row ("Change phone number"). Results: the heading "2 matches" takes focus, and each result reads its name, "Matched the …" and its line. Whether each care is a group was not verified in the tree. No drawing.
- **T9 pass**, from Dee's walk. Every stop has a ring. The call link is stop 14, the first after the back link. Back focuses the row's Change, Save focuses the saved line, and Enter searches. Note: the H1 focus ring clips the ")" of "(optional)".
- **T10 FAIL**, from the pack. With the Practice's session read refused, the whole page becomes "Sorry, there is a problem". The part does not say it could not be read, and the rest does not stand. The other side reads pass, and the no-signal lines pass (record, Start new work, search, phone save).
- **T11 FAIL**, from the pack. Erase is last and not in the header. Millie's Invoice is named with no button. Colette's header says "Erased" and the day. But Renata's "a second factor is needed" line is "Not gathered", and the confirm step does not say the Client's notes are removed (`notes_erase.go` erases them), so "says what is removed" is incomplete (DEFECT).
- **T12 FAIL**, from Priya's and Lena's walks and my reading as Renata. Notes is 1 action. Aditi Sundaram's Nov 30, 2025 note shows with name and day, newest first. "Changed Nov 30, 2026" shows. Add, change and remove work, and remove asks once. Change appears on her own notes only. The who-reads line comes before the box. Lena adds a note. As Renata, Remove is on Priya's note ("Remove the note Priya Raman wrote on Nov 11, 2026"). The failure: the portal clause names the pack, and the pack says "Camille's portal was not opened". It gives a source argument instead, which leaves the check without the evidence it names.

## 3. Craft

| C | Score | Failed checks | Evidence |
|---|---|---|---|
| C1 Specificity | 4 | none | Care cards carry "Born", "Birth outcome: The pregnancy ended without a living baby", Contract, Due "(37 weeks)", and a notes line about who reads them. None of this is generic admin. No card grids for show, no hero metrics, no gradient text. |
| C2 Typography | 4 | none | Hanken Grotesk (a loaded webfont, not a platform sans). H1 35px/600, h2 27.8px, body 16px, values 17.9px. Owed `tabular-nums`. Nothing overflows at 320 (scrollWidth 310 on 11 pages). |
| C3 Color & surface | 4 | none (contrast in both themes unverified, not computed in time) | `::selection` oklch(0.376 0.042 255.76), caret oklch(0.9 0.012 255) and a tinted scrollbar oklch(0.61 0.03 255), all tinted toward the palette hue. Red is used only for overdue. |
| C4 Rhythm | 3 | **alignment**: Alma's header Owed cell. The "339 days overdue" badge rides 4.2px above its line box and touches "on the birth care that ended" (0px gap) (Dee, measured). | The section list and pane align on one edge. Density: the job fits 1280×800 and 375×740. |
| C5 Signature | 4 | none (motion unverified) | No drawing. The ledger is the named signature (surface brief, ADR-0063). Nothing ornamental competes with the job. |

**Total 19/20.**

## 4. Findings (ranked)

1. **T10, a refused Practice-name read takes the whole record down** (H9a). The layout's session guard replaces every page with "Sorry, there is a problem". Fix: in the layout, read the Practice's name as a side read that falls back ("Your Practice" plus Try again in the top bar) and does not throw. DEFECT (a boundary that does not hold its part).
2. **T11, the erase confirm step does not say notes are erased** (H5f). Fix: add "and the notes Staff wrote about Corinne" to the dialog's removed list. DEFECT. The second-factor line also needs a pack reading: seed an Owner Client with no unsettled Invoice for Renata.
3. **2c, a stale H1 after a preferred-name save** (Lena's walk: H1 "Morgan Grier" beside "Mo Grier" and "Who Mo is"). Fix: derive the H1 and the title from the same reactive record the sections use, and invalidate after the save. DEFECT.
4. **T12, the portal clause is ungathered.** Fix: open Camille's portal in the pack with a fresh sign-in link and record that no note words appear.
5. **10f, "1 open now" on the duplicate page.** Fix: "1 piece of care under way".
6. **C4, the badge in the header Owed cell rides high and touches the line below.** Fix: align the badge to the figure's baseline (`align-items: baseline`) and add the related-gap token above the caption line.
7. Notes, not scored: after "Show more", focus goes to the top (Priya) or to the body (Dee); move it to the first new result. Activity says "changed" for values that were blank (Dee); use "added". Clearing the preferred name says "Preferred name saved." Withdraw has no confirm while note removal does. The reader is named in the third person ("Asked by Priya Raman") on her own screen. Imelda's record still offers "Write an email" to a blocked address. The H1 focus ring clips ")". The due date typed on a request is not shown on the waiting line.

## 5. Expected and missing (written before reading the surface brief)

| Expected | Where from | Verdict |
|---|---|---|
| Upcoming Visits or appointments on the person | Jane App and Practice Better client profiles | Declined (row 10): "Visits… belong to an Engagement"; one action away. This holds: the care cards link to each record. |
| Copy phone or email to the clipboard | Stripe Dashboard customer page | Declined (row 25) / row 9 "the value stays plain text". This holds for a Stripe-trained reader: text can be selected. |
| A text-message link beside the call | HubSpot contact record | Declined (row 36): Messages are the written channel. This holds: the record is auditable. |
| Tags or labels on the person | HubSpot, Salesforce | Not in the baseline. |
| Documents or files on the person | SimplePractice, Practice Better | Not in the baseline (Contracts and the Birth Plan live on the care). |
| Emergency contact or partner number | SimplePractice | Declined (row 37): the Practice can ask it as its own question. This holds. |
| Cmd-K or global search | Linear | Declined (S1, S2, #2956). This holds for v1. |
| Print or export the record | SimplePractice | Declined (rows 28, 29). This holds. |
| Staff notes | HubSpot notes | Built (T12). |

## 6. The eleven pages

- **Record**: sound at 320/375/640/1280/1920; no sideways scroll. Alma's header Owed cell is crowded. The H1 goes stale after a preferred-name save (Lena).
- **details/name**: "What is Millie's name?", given, family and preferred, one-word ok (Lena, Priya). The saved line wording varies ("Name saved." versus "Preferred name saved.").
- **details/date-of-birth**: "What is Millie's date of birth? (optional)". 5g was read on the search (month 13). The page's own invalid date was not walked.
- **details/email**: 10d passes, with the purpose and the portal sign-in effect stated.
- **details/phone**: prefilled "(585) 555-0158", with "Nadine Pereira · Client since Nov 2026" above. A refused save keeps the value with `aria-invalid` (pack). Opened by its address without `?from=record`, it shows "0 of 5 steps completed / Continue" (run mode). Change links carry `from=record`, so this is a note.
- **details/address**: fine at 320. The map link reads "Open in Google Maps (opens in new tab)".
- **details/sections/[n]**: the heading is the Practice's section name "Birth setting (optional)". Dee typed into "Pets at home", a checkbox, as if it were a text box.
- **details/check**: "Check Zelda's details before saving", a Change per group, one Save (Dee).
- **details/duplicate**: lists kept and closed with each value, "Nothing has been saved yet". "1 open now" is unclear. After "No, a different person", the join copy stays on screen.
- **engagement-requests/new**: "Start new work with Millie Boyd". At 375 the send button is below the fold. The due-date hint says only "Optional for postpartum work".
- **Find a Client**: every whole-name form finds Millie, phone shapes match, Nadine's lines name the Doulas, Back restores the results, the empty search is refused on the page, "20 of 25" with Show more. Focus after Show more is lost.
