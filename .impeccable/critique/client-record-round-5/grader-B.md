# Grader B, Client record, round 5

**Usability 33/40. Craft 19/20.**
Heuristics: H1 3, H2 3, H3 4, H4 3, H5 3, H6 3, H7 4, H8 4, H9 3, H10 3.
Jobs: T1 pass, T2 pass, T3 pass, T4 pass, T5 pass, T6 pass, T7 pass, T8 pass, T9 pass, T10 FAIL, T11 FAIL, T12 FAIL.
Craft: C1 4, C2 4, C3 4, C4 3, C5 4.

Live session: my own tab, Renata at `http://localhost:5773`, tab `innerWidth` 1920 × 945 (wider than 1280 and 1440). For 1280×800, 375×740 and 320×640 I used a same-origin iframe (`contentWindow.innerWidth` read as 1280, 375 and 320). Forced colors and the light theme are judged from source.

## 1. Usability

| # | Score | Failed checks | Evidence for passes |
|---|---|---|---|
| 1 Visibility | 3 | **a**: the evidence pack has no reading at 300ms. Its 500ms reading shows `role=status` "Loading the Client" and the back link, with no h1, and it does not say whether the header facts and section names are drawn as skeletons. | **b**: the pack shows main at 832px and the section list at y441 both before and after the read lands, so nothing moved. **c**: Camille's header `<dl>` reads Care "Birth, Active", Doula, Owed "$750.00", Client since "Oct 2026". **d**: the erased record reads "Record: Erased Dec 11, 2026" (pack, and Dee's walk). Dana reads "No care yet", which is a note on the wording, not a fail. **e**: Alma's `GET clients/ID` returns `owed.cents` 25000, `oldestOverdueDays` 339 and `engagements[birth].owedCents` 25000, which match "$250.00 · 339 days overdue". **f**: Brielle reads "Not delivered. The email to this address bounced…", with "Change the email address" and "Send again". Imelda reads "This address refused mail from DoulaCloud." with a link to "Blocked email addresses" and no "Send again". **g**: walks of Priya, Dee and Lena show 0 console errors, including after saves and searches. |
| 2 Real world | 3 | **c**: per Lena's walk, after "Mo" was saved as the preferred name, the section back link and headings read "Mo Grier" / "Who Mo is" while the H1 stayed "Morgan Grier". The title does not follow `brief.md:206`. DEFECT. | **a/b**: a find over main and every `aria-label` on Lucia's record gives `engagement`: false and `history`: false, and the ledger is named Activity. **d**: day headings ("Today", "Dec 2"), then entries with who and `<time datetime="2026-12-11T23:35:30…-05:00">`. **e**: the Oct 9 entry reads "Date of birth, phone number and address changed · Renata Alvarez". **f**: Mira's card reads "The pregnancy ended without a living baby, Dec 6, 2026", the same words as `engagementDetail.ts`. **g**: no third-person pronoun in our copy. The only "her" found is in Renata's typed refusal reason. **h**: phones read "(585) 555-0142" style everywhere. **i**: Alma's Activity JSON has `note_added`/`note_changed`/`note_removed` and contains no fragment of any note body. |
| 3 Control | 4 | none | **a**: search → result → the page's back link "Find or add a Client" returns to "1 match" with the Phone box still holding "585.555.0142". The browser's Back does the same. **b**: every question page has Back. Back from the phone page lands on `#details` with focus on "Change phone number". **c**: `aria-current` is on "Clients" on the record, name, date-of-birth, email, phone, address, sections/0, sections/1, check, engagement-requests/new and search. **d**: section addresses are `#details`, `#notes`, `#activity` and `#practice-questions`, and none contains the name. Loading `#activity` opens that section. |
| 4 Consistency | 3 | **e**: a convention I expected is missing. A health-record-trained reader expects an alert or flag on the person, such as allergies pinned in the header. Here "Penicillin. Latex gloves too." sits under Practice questions → Good to know. Neither built nor declined in the baseline. This is my vote toward the two-of-three rule. | **a**: the record imports `RecordDetail`, `RecordFacts` and `ActivityLog`, the same ones `EngagementScreen.svelte` imports. The page's `<style>` has no grid or ledger of its own. **b**: two columns at 1920 and 1280. At 375, the section names are the page and each section opens alone with a back link (Lena's walk). No `@media` in the clients routes, `RecordDetail` or `RecordFacts`. **c**: at 375 the h1 bottom is 190, the tel link 263 and "Erase data" 707, all under 740. **d**: overdue is red, Active is teal, "$750.00, due Dec 25" is neutral. **f**: "Phone number" is the wording on the row, the search box and the change link name. **g/h**: T8 and T9 pass. |
| 5 Error prevention | 3 | **f**: T11 fails. | **a**: Erase is the last section and not in the header. The join page says "This cannot be undone." before the choice. **b**: Dee's walk: Dana's phone changed to Alma's number stopped at "Is this the same person?" before anything was saved. **c**: the join page shows "Record kept" and "Record closed", the value of each fact, and "Care, requests, notes and portal sign-in move to the kept record". For Priya, `join:false`, no link is drawn, and `merge` returns 403 (pack). **d/e**: T6 and T7 pass. **g**: an empty search gives "There is a problem / Type a name, a date of birth, an email address or a phone number." Month 13 / Day 32 names Month and Day (Dee). |
| 6 Recognition | 3 | **g**: T12 fails. | **a**: Alma at 1280×800 (Dee's frame): both cards fit, the Birth card's bottom at 799.8. Each fact is a `dt`/`dd`. **b**: blank values read "Add a date of birth" or "Add an address", with no dash and no separate Change. **c**: Dana's Details starts with "3 of 7 details given. / Add Dana's details". **d**: question pages carry "Millie Boyd · Client since Oct 2026". **e**: the phone page is prefilled "(585) 555-0142". **f**: results say "Matched the name…" or "Matched the phone number". |
| 7 Efficiency | 4 | none | T1, T2, T3 and T4 pass (see below). |
| 8 Aesthetic | 4 | none | **a**: Camille at 1280×800: "Erase data" bottom 706, Care h2 at 447, first row at 627. **b**: on the first screen at 375, three decisions as PR-G10 counts them: the call link, "Start new work", and the section list as one list. **c**: the repeats are only the allowed header sums and the call link. **d**: Dana's Care reads "No care yet. Start new work with Dana when the Practice takes it on." plus its button. **e–h**: there is no drawing (the founder removed it), so these do not apply. **i**: "The birth care before it ended 11 months earlier." The gap is at least a month, and Camille's single piece of care says nothing about a gap. |
| 9 Recovery | 3 | **a**: T10 fails. | **b**: per the pack, a refused "Load more" keeps the 60 entries and says "We could not load more Activity." with "Try again". **c**: "Quillsworth" gives "No Clients match." and the box keeps its text. **d**: "20 of 25 matches" and "5 more Clients match…". **e**: "Searching…" with `aria-busy`, and a refused search keeps "Boyd" (pack). **f**: an empty note gives "Write something in the note before you save it." with `aria-invalid=true` (live). Over 4,000 shows "You have 100 characters too many". The pack covers the refused add, the refused read and no signal. |
| 10 Help | 3 | **f**: Dee asked what "1 open now" means on `details/duplicate` ("open what?"). "Review the join" also unclear to her. | **a**: T5 passes. **b**: empty Care says what it waits for and who starts it. **c**: "No longer asked / Your Practice no longer asks this. Millie's answer is kept." **d**: the email page says "The portal invite and each Invoice are emailed to this address. Changing it does not change how Millie signs in to the portal." **e**: "Open in Google Maps (opens in new tab)". |

**Total 33/40.**

## 2. Jobs

- **T1, pass.** Priya's walk at 375. The tel link is on the first screen (1 action to call). Care opens in 1 action, and its "Birth" link is the care's record (2). Planned setting, Care provider and Partner's name are 1 tap each under Practice questions. Partner's name sits at y≈701 of 740, whole.
- **T2, pass, 0 actions.** At 1280×800 both cards are fully on screen (Dee: 799.8px).
  - Postpartum: "Intake since Nov 29, 2026", Doula Charlene Boateng, "Contract Sent Nov 30, not signed", "Nothing owed".
  - Birth: "Ended Dec 6, 2025", "Born Nov 27, 2025", Aditi Sundaram, "Signed Oct 17, 2025", "$250.00 / 339 days overdue".
  - The header Owed of $250.00 equals `owed.cents` 25000.
  - Order and gap: "The birth care before it ended 11 months earlier."
- **T3, pass.** Dee walked Zelda Hargrove, not Dana.
  - "Add Zelda's details" asked only the blank questions in 5 steps, then "Check Zelda's details before saving" with Change per group and one Save.
  - The saved line reads "Preferred name, date of birth, address and answers saved."
  - Phone alone took 3 actions: "Phone number saved." with the row in view (828/945).
  - Note: the walk ran on another no-care Client and answered more than the three named questions.
- **T4, pass.** Each typed once:
  - "boyd camille", "Boyd, Camille", "camille  boyd" and "Millie Boyd" all find Millie Boyd first (1 match each).
  - "585.555.0142" gives "Matched the phone number". The search posts `phone.trim()` raw (`search/+page.svelte:126`).
  - "Nadine Pereira" gives 2 lines: "Doulas: Kimiko Nakashima, Delia Marchetti" and "…with Rowan Petrosyan".
  - The back link and the browser's Back both return to the results with the boxes filled. The address stays `/clients/search`.
  - A miss: one word reads "The name goes into Given name on the next page." Two words read "You will type the name on the next page." (Dee).
- **T5, pass, 1 action each (Activity).**
  - Camille: Phone number changed by Dee Whitlock, Yesterday. Address set by Renata on Oct 9, changed by Renata on Dec 2. Preferred name: Priya, Oct 31 (and again today).
  - Lucia: birth and postpartum both asked by Priya, birth refused by Renata Nov 22 with the reason inline, postpartum withdrawn by Priya and approved by Dee.
  - Rosa (Rosalind): "joined with another record, most recently on Dec 9, 2026 by Renata Alvarez", and entries suffixed "(on the record that was closed)". "Load more" went from 30 to 40 entries, and focus moved to the first new one.
- **T6, pass.** Priya on Anneliese Hargrove (no care):
  - "Start new work" is 1 action. Afterward the record reads "Your request to start birth work is waiting for approval.", "Asked by Priya Raman", "Asked Dec 11".
  - Joanna: "Withdraw the postpartum request" removed that block in place, and the birth block kept its own Withdraw.
  - Lucia: refused by Renata, reason shown.
  - The page matches `can` (pack).
- **T7, pass.** Lena's walk and the pack.
  - Morgan: no "Start new work", no Find link, no "$" in main.
  - Camille's address gives "Page not found" (404s).
  - The search page draws the door, and a posted search returns 403.
- **T8, pass.**
  - The h1 is "Millie Boyd". Header facts are a `<dl>` in reading order.
  - The call link is named "Call Millie Boyd, (585) 555-0142". Change links are named per row ("Change phone number"), and blank values are named links.
  - Each piece of care is a list item with its own `<dl>`.
  - On the search, the results heading takes focus (`H2` "1 match"), and each result reads its name, "Matched…" and the care line.
- **T9, pass.**
  - Dee's Tab run: the call link is stop 14, straight after the back link, and every stop shows a 2px ring.
  - Save puts focus on "Phone number saved." with a ring. Back from the phone page focuses "Change phone number" (live: `solid 2px`).
  - Enter in Name searches.
- **T10, FAIL.**
  - Refusing the Practice's session read turns the whole page into "Sorry, there is a problem". The rubric names the Practice's name as one side read that must fail in place (pack).
  - The Erase read with no signal shows the refusal words, with nothing about a connection.
  - The no-signal wording differs from section to section.
  - The rest passes: the record's read refused, the Notes and Activity reads refused, Change, Start new work and search offline.
- **T11, FAIL.**
  - Erase is last and not in the header. On Millie it names "$750.00 Invoice from Nov 20, 2026" and draws no button. The confirm step (Marguerite) shows the Warning, what is kept, the Stripe 90 days and "cannot be undone".
  - **But** Renata's "a second factor is needed" line is "Not gathered" in the pack.
  - **And** the dialog omits the notes, which erasure deletes (`notes_erase.go`), so "what is removed" is incomplete. DEFECT.
- **T12, FAIL.**
  - Done: Notes is 1 action from arriving. Priya read Aditi's note (Nov 30, 2025). Notes are newest first, and "Changed Nov 30, 2026" is shown. Add, Change and Remove work, and Remove asks once. She has Change on her own note only and no Remove on others'. The line "Everyone at this Practice reads these notes, the Owner too. Clients never see them." shows before typing. Lena added on Morgan. Renata has `canRemove` true on all three of Alma's notes.
  - **Not evidenced**: the note "of two lines" (Priya typed "a short note"), and Camille's portal pages. The pack says "Camille's portal was not opened" and offers a source reading in its place, where the check gives the portal reading to the evidence pack.

## 3. Craft

| C | Score | Failed checks | Evidence |
|---|---|---|---|
| C1 Specificity | 4 | none | The screen says what it is for: due date with "(37 weeks)", "Born", the loss sentence, the tel link, "Start new work", Doula and Contract on each piece of care. No hero metric, eyebrow, gradient or glass. The section list's 2px left bar on the current item is MOJ side navigation, which the brief chose (row 19), so not a default. |
| C2 Typography | 4 | none (same role across 3 Staff screens not measured, so unverified and not counted) | Hanken Grotesk, self-hosted (`fonts.css` `@font-face`). The h1 is 37.5px/600 on a 16px body. `font-variant-numeric: tabular-nums` on `dd`. At 320, `scrollWidth` is 310 on all eleven pages. |
| C3 Color and surface | 4 | none | `::selection` is oklch(0.376 0.042 256), the caret is oklch(0.9 …), `scrollbar-color` is themed, focus rings are a 2px primary outline, and the link underline offset is 3.8px. Dark contrast: labels 7.33:1, link 9.13:1, secondary 9.40:1. Light, from source (`tokens.css:44`): on-surface-variant oklch(40%) on oklch(99%) is about 9:1. Error 50.6% L. |
| C4 Rhythm and composition | 3 | **Alignment**: in Alma's header Owed cell, the "339 days overdue" badge starts 4.2px above its line box and touches the line "on the birth care that ended" (0px gap), measured in Dee's walk. The cause is `.line :global(span) { margin-block: calc(-1 * var(--space-1)) }` (`+page.svelte:471-474`). | Grouping by stack gaps. Density: the job fills the first screen at 1280 and at 375 (8a, 4c). |
| C5 Signature and restraint | 4 | none | DESIGN.md:171 names the activity ledger as the signature, and the record draws it. There are reduced-motion rules (`tokens.css`, `reset.css`). No ornament. |

**Total 19/20.**

## 4. Findings, ranked by harm to a real person's job

1. **T10 / 9a, DEFECT (a boundary that does not hold).** A refused Practice-session read blanks the whole Client record ("Sorry, there is a problem"), so a doula loses the number she came to call. Fix: render the record when the layout's session read fails, and show the Practice name's slot as "could not be read" with "Try again". Also give Erase's no-signal case the connection words, and use one no-signal sentence across Notes, Activity, Erase and search.
2. **T11 / 5f, DEFECT (a wrong fact).** The Erase dialog lists what is removed but not the notes, which erasure deletes. Fix: add "notes on the person" to the dialog's removed list. Separately, gather Renata's "a second factor is needed" reading. A seeded Client of hers with no unsettled Invoice is needed for it to show.
3. **2c, DEFECT, as walked by Lena.** After a preferred name is saved from the question page, the H1 keeps the old full name while the back link and section headings use the new one. Fix: derive the H1 from the same reloaded record the sections read, after `invalidate`.
4. **T12 / 6g.** The portal half and the two-line note are unwalked. Fix: open Camille's portal pages after seeding a fresh sign-in link and record that no note words appear. Walk a two-line add and check both lines render.
5. **10f.** "1 open now" on `details/duplicate` drew a "what?" from Dee, and "Review the join" was unclear to her. Fix: "1 piece of care under way", and a button named for what happens next ("See what joining would do").
6. **1a.** There is no 300ms reading of the record's skeletons. Fix: re-take the held-read screenshot at 300ms and confirm the header facts and section names draw as skeletons.
7. **4e (my vote).** There is no flag for safety facts such as allergies on the person. They sit three levels down under "Good to know". Fix: let the Practice mark a question as "show in the header", or show allergies as a header fact when answered. Or record a decline in the baseline.
8. **C4.** The Owed badge rides 4px high and touches the line under it. Fix: drop the negative `margin-block`, and put the badge and the "on the birth care that ended" line in a stack with `--space-1` gap.

Notes, not scored:

- An Activity entry "Details changed" (Priya, today) names no fact, for a save that changed nothing ("Name saved."). The join also writes "Details changed (on the record that was closed)". That is audit noise, a DEFECT against the audit-trail rule. Skip the entry when nothing changed.
- Activity says "changed" for a value that was blank before. "added" would be truer.
- After "Show more", focus goes to the heading in one walk and to the body in another. Move focus to result 21.
- Priya, Lena and Dee are named in the third person on their own screens ("Asked by Priya Raman", "Remove the note Priya Raman wrote").
- On Start new work, the send button is below the fold at 375. The due date is required for birth but only hinted as "Optional for postpartum work".
- One-tap Withdraw has no confirm, while removing a note asks.
- The erased record's group headings read "Who Erased Client is".
- At 375, tapping "Clients" in the menu leaves the menu open over the page (Priya, Lena).

## 5. Expected and missing (written before reading the surface brief)

1. **Email action beside call in the header.** Source: Stripe customer page, HubSpot record header. **Built** ("Write an email" in Details, row 9).
2. **Copy a contact value.** Source: Stripe Dashboard copy buttons. **Declined** (row 25): "no job on record; the address bar holds the link". Row 9 keeps the value as plain text, so it can be selected. Holds for a Stripe-trained reader.
3. **Text/SMS link.** Source: HubSpot mobile, iOS Contacts. **Declined** (row 36): "The written channel is the Engagement's Messages… Maya calls in labor". Holds.
4. **Tags or labels on the person.** Source: HubSpot lifecycle stage, Linear labels. **Not in the baseline.**
5. **One timeline merging notes and activity.** Source: HubSpot and Salesforce activity timeline. **Not in the baseline.** Notes are their own section, and Activity logs "Note added".
6. **A pinned alert or allergy flag on the person.** Source: Epic or Cerner allergy banner, Jane App alerts. **Not in the baseline.** Counted under 4e.
7. **Next or previous record, and keyboard shortcuts.** Source: Linear, Gmail. **Declined** (rows 22, 24, #2956). Holds; the founder's v1 decision.
8. **Attachments or files on the person.** Source: HubSpot, Salesforce. **Not in the baseline.**
9. **Print or export the person.** Source: EHRs, Practice Better. **Declined** (rows 28, 29). Holds; the Birth Plan prints.
10. **Message the Client from the record.** Source: Practice Better, HoneyBook. **Declined** (row 10): Messages belong to the Engagement, one action away. Holds.
11. **Upcoming visits on the person.** Source: Jane App and Practice Better client profiles. **Declined** (row 10). Holds weakly, since Jane trains a reader to see the next appointment on the profile. I do not count it.
12. **Pin a note.** Source: HubSpot pinned note. **Not in the baseline.** Same need as item 6.

## 6. The eleven pages

- **Record:**
  - Strengths: the header facts, the call link and Start new work. Two columns wide, the list is the page at 375. No sideways scroll at 320.
  - Pane lines:
    - The care: ordered under way, then ended. Facts match the BFF.
    - Details: blanks are links, the map link is labeled, and the join sits at the bottom.
    - Practice questions: the Practice's subheadings, with the archived question noted.
    - Notes: the Staff-only line is shown, the empty save is caught, and Remove is on every note for Renata.
    - Activity: by day with `<time>`, but "Details changed" names nothing.
    - Erase: last, and blocks on the Invoice.
  - Problems: the Owed badge misaligns, and the H1 goes stale after a preferred name is saved (Lena).
- **details/name:** Given, Family (optional) and Preferred (optional), with the caption "Millie Boyd · Client since Oct 2026". No overflow at 320, and `aria-current` on Clients. Focus does not go to the preferred box from "Add a preferred name" (Lena).
- **details/date-of-birth:** three GOV.UK boxes. An invalid date names Month and Day. At 320, scrollWidth is 310.
- **details/email:** says what the address is used for and that changing it does not change the portal sign-in.
- **details/phone:** prefilled, "Phone number" wording, Back returns focus to the row's Change. A refused save keeps the value, with `aria-invalid` and the summary (pack).
- **details/address:** line 1 and 2, city, state, ZIP. The map link is labeled "(opens in new tab)" on return.
- **details/sections/[n]:** the Practice's "Birth setting" and "Good to know" are the headings. "Pets at home" draws as a checkbox, which Dee took for a text box.
- **details/check:** "Check Zelda's details before saving", with Change per group and one Save (Dee).
- **details/duplicate:** shows kept and closed with "Client since" and care before the choice, and nothing is saved until a choice. "1 open now" is unclear. "Joining cannot be undone." stays after "No" is chosen.
- **engagement-requests/new:** the H1 reads "Start new work with Millie Boyd" and the button "Start new work with Millie". At 375 the send button is below the fold. The due-date hint only says it is optional for postpartum.
- **Find a Client:**
  - Every name form, the phone shape and namesakes resolve. The results heading takes focus, and each result says what it matched.
  - Paging works, and Back and the back link keep the results. Nothing typed goes in the address, an empty search errors, and a miss says where the name goes. Erased results say "Erased Client · Erased <date>".
