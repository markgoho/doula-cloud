# Grader C: Client record, round 1

Signed in as Renata at `http://localhost:5773`. My tab's `innerWidth` is 1920 and its `innerHeight` is 889, which is wider than 1280×800 and 1440×900. I read 1280×800, 640, 375 and 320 in a same-origin iframe, confirming `contentWindow.innerWidth` each time. 640 stands in for 200% zoom at 1280. Forced colors and the other theme are judged from source only where I say so. Priya's, Dee's and Lena's jobs come from their walk logs and the evidence pack. Budget: about 35 minutes.

## 1. Usability

| # | Score | Failed checks | Evidence for passes |
|---|---|---|---|
| 1 Visibility | 1 | **1a**: the pack's 300ms read has only "Start new work" and one `aria-busy` element, with no header or section-name skeletons shown. **1b**: no shift measurement in the pack, so it fails. **1g**: console readings exist only for the record, after a reload (pack and three walks); there is none for the nine sub-pages, after a save, or after a search. | **1c**: Camille's header reads Care "Birth, Active", Doula, Owed "$750.00", Client since "Oct 2026", as `dt`/`dd` pairs. **1d**: Dana reads "No care under way"; Colette is unverified (pack: not gathered). **1e**: the header's owed figure comes from `detail.owed.cents` (`clientSections.ts:84-87`) and the care's from `piece.owedCents`, with nothing summed in the browser. **1f**: Brielle reads "Not delivered / The email to this address bounced. Check the address, then send again." with "Change the email address" and "Send again". Imelda reads "This address refused mail from DoulaCloud." with the link "Blocked email addresses" and no "Send again". |
| 2 Real world | 4 | none | **2a/2b**: no "Engagement" or "history" in the page text of the record, the questions or the search. **2c**: title, call link ("Call Millie Boyd, (585) 555-0142"), back link, question pages ("Millie Boyd · Client since Oct 2026") and search result all say "Millie Boyd". **2d**: `H3` day headings; each entry has `<time datetime="2026-12-10T17:20:00-05:00">5:20pm</time>`. **2e**: Oct 9 reads "Date of birth, phone number and address changed". **2f**: Mira reads "The pregnancy ended without a living baby, Dec 5, 2026". **2g**: domain nouns are capitalized correctly and our copy uses no pronoun. **2h**: "(585) 555-0142" on the record and the phone page. **2i**: pack, Alma's Activity reads "Note added/changed/removed" with no note's words. |
| 3 Control | 4 | none | **3a**: Dee, "← Find a Client" returned to the results with the boxes filled. **3b**: every question page has "Back" and saves nothing (Dee, goal 3). **3c**: `aria-current="page"` is on "Clients" on the record and on all seven question pages I opened. **3d**: sections are at `#care`, `#details`, `#practice-questions`, `#notes`, `#activity`, `#erase-data`. |
| 4 Consistency | 3 | **4h (T9)** fails: (i) after Back from email Change, focus sits on the row's Change with no ring visible (Dee); (ii) after Save, focus goes to the saved line at top −206px, off-screen (Dee); (iii) there is an unnamed 0×0 DIV tab stop after the last card link, with no ring (Dee stop 22, and I reproduced it: `DIV`, rect 0×0, outline none); (iv) "Load more" on Rosa's Activity drops focus to `BODY`. | **4a**: imports `RecordDetail`, `RecordFacts` and the shared `ActivityLog`; `ActivitySection` has no `<style>`. **4b**: side list beside the open section at 1280 and 1920; at 640 and 375 the names are the page. **4c**: 375 iframe on Camille has the name at 153–190, call at 219–263, facts at 280–418, and section names at 443–707, all ≤740. **4d**: overdue is a red badge; "Intake" uses the info hue. **4e**: see section 5. **4f**: "Phone number" is the same on the row, the question and the box. **4g (T8)**: passes. |
| 5 Error prevention | 1 | **5a**: the join's ask-first step is not evidenced (Erase passes). **5b**: no duplicate stop in the pack. **5c**: no join plan evidenced; the rubric's changelog says the merge route has no role gate. **5d**: T6 fails. **5g**: month 13, day 40 says "Date of birth must be a real date", which does not say which part is wrong. | **5e (T7)**: passes. **5f (T11)**: the verified parts pass. Empty search says "Type a name, a date of birth, an email address or a phone number." on the page and the field. |
| 6 Recognition | 3 | **6a**: at 1280×800 the cards stack in one narrow column; Alma's birth card is at y 1068–1249, below 800. | **6b**: Dana: "Add a preferred name", with no dash and no Change. **6c**: "Add Dana's details" first in Details. **6d**: "Millie Boyd · Client since Oct 2026" on every question page. **6e**: every question page opens with its values filled (address 418 Meigs Street/Apt 2/Rochester/NY/14607; DOB 06/18/1992; radios checked). **6f**: "Matched the name Camille Boyd" and "Matched the phone number". **6g (T12)**: passes. |
| 7 Efficiency | 1 | **7b (T2)**, **7c (T3)** and **7d (T4)** fail. | **7a (T1)**: passes. |
| 8 Aesthetic | 3 | **8e**: no drawing exists, and "how much of what was billed is owed" cannot be read; nothing billed is shown. | **8a**: at 1280×800 Camille's first row "Due" bottoms at 663 and the section list at 681. **8b**: 3 decisions (call, Start new work, section list) per PR-G10's counting. **8c**: only the allowed repeats. **8d**: Dana's Care is one EmptyState line plus its link. **8f/8g/8h**: no drawing to measure, so they pass vacuously. **8i**: Alma reads "11 months earlier"; Nadine reads "following the birth care", with no gap. |
| 9 Recovery | 1 | **9a**: T10 fails. **9b**: no refused "Load more" in the pack. **9e**: no refused search in the pack. **9f**: a 500 with a foreign body on note save says "Adding a note needs a connection" while the network was up (a wrong fact). True no-connection was not gathered. | **9c**: "Zelda Fairweather" gives "No Clients match." with the box kept (Dee). **9d**: unverified, as I ran out of time. |
| 10 Help | 1 | **10a**: T5 fails. **10d**: Camille's `details/email` says only "Changing this address does not change how Millie signs in to the portal." and not what the address is used for. **10f**: walkers asked what "1 of 11 details given" (Dee, Lena), "(37 weeks)" (Dee), "Intake" (Priya) and "Staff" (does it include a contractor? Lena) mean. | **10b**: Dana reads "No care yet. Start new work with Dana when the Practice takes it on." **10c**: "No longer asked / Your Practice no longer asks this. Millie's answer is kept." **10e**: "Open in Google Maps (opens in new tab)". |

**Total: 22/40** (1+4+4+3+1+3+1+3+1+1).

## 2. Tasks

- **T1: pass.** From Priya's walk at 375×740, from arriving:
  - The call is a `tel:` link on the first screen (1 action).
  - Care opens in 1 action and the care's record in 2.
  - Planned setting, provider and partner's name are read whole in 1 action (Practice questions).
- **T2: fail.**
  - At 1280×800 (iframe) the Birth card's Born, Doula, Contract and Owes sit at y 1068–1249, so they need a scroll.
  - How the birth ended is said only by "Born"; there is no outcome row.
  - Order and gap are said in text: "The birth care before it ended Dec 6, 2025, 11 months earlier." The total of $250.00 is from `owed.cents`.
- **T3: fail.**
  - The run skipped preferred name, which was unanswered, so it does not ask "each unanswered question once".
  - The rest passes: one check page, one Save, "Date of birth, email address and address saved.", the rows updated, and the phone in 4 acts, prefilled.
  - Focus lands on the saved line, which is off-screen.
- **T4: fail.**
  - All five name forms and "585.555.0142" find Millie first (Dee; I repeated "Boyd, Camille").
  - The back link and the browser's Back both keep the results. The address carries nothing typed.
  - Fails:
    - The ended Nadine's line ("2 pieces of care, last: postpartum, ended Sep 2025") names no Doula.
    - "Add a new Client" quotes the typed name but does not carry it into the fields.
    - "Millie Boyd" gives the bare line "Matched the name".
    - The request body was not evidenced.
- **T5: fail.**
  - Camille passes in 1 action (Activity): phone changed by Dee Whitlock yesterday at 5:20pm; address set by Renata on Oct 9 and changed by Renata on Dec 2; preferred name set by Priya on Oct 31.
  - Lucia passes: each "asked for" is Priya's, refused by Renata with the reason, withdrawn by Priya and approved by Dee.
  - Rosa: "Load more" goes from 30 to 40, served by the BFF. Entries from the other record are marked "(from the joined record)".
  - **DEFECT**: the intro says joined "most recently on Dec 11, 2026 by Renata Alvarez", but the "Joined with another record" entry is under "Wednesday" with `datetime="2026-12-09T10:05"`. The two dates for the join disagree.
- **T6: fail, narrowly.**
  - Passes:
    - Priscilla's "Start new work" is 1 action.
    - She comes back to "Waiting for approval / Asked by Priya Raman / Asked Dec 11".
    - Joanna's two requests each have their own "Withdraw the … request". Withdrawing one leaves the other in place.
    - Lucia's refusal shows by whom and why.
  - Fails: a refused request's `requestedAt` is served (`EngagementRequestSummary`) and not drawn (`requestRows` skips "Asked" when refused). No network comparison is in the log.
- **T7: pass.** From Lena's walk:
  - There is no "Start new work", no search link and no money on Morgan's record.
  - Camille's address gives "Page not found" with no facts.
  - `clients/search` draws the explanation.
  - The search POST gets a 403 FORBIDDEN.
- **T8: pass.**
  - The `h1` is "Millie Boyd" and the header is `dt`/`dd` pairs.
  - The call link is named "Call Millie Boyd, (585) 555-0142".
  - Each Change names its row ("Change given name", "Change Planned birth setting").
  - Each care piece is an `li` with a `dl` of Due/Doula/Contract/Owes.
  - Activity icons are `aria-hidden`.
  - On the search, focus goes to the H2 "1 match".
- **T9: fail.**
  - Passes: the call link comes right after the back link (Dee stops 13→14), and Enter searches.
  - Fails, as under 4h: no ring after Back, the saved line off-screen, an unnamed 0×0 tab stop, and focus lost after "Load more".
- **T10: fail.**
  - Passes:
    - A refused record read says "We could not load this Client's record." or "This record needs a connection…", with "Try again".
    - Notes, Activity and erase-eligibility refusals each say so with "Try again".
    - Phone and Start new work offline both say they need a connection.
  - Fails:
    - With no signal, the search draws as usual and says nothing before anything is typed.
    - The record's error state titles the tab " — DoulaCloud".
  - Unverified (pack: not gathered): the refused phone save and the Practice-name read.
- **T11: pass on the verified parts.**
  - Erase data is the last section and not in the header.
  - Camille: "Settle or void this Invoice first" with a link to the "$750.00 Invoice from Nov 20, 2026", and no button.
  - Dana: "You need two-factor authentication…" with "Set up two-factor authentication".
  - Unverified (pack: not gathered): the confirm step and Colette.
- **T12: pass.**
  - Notes is 1 action from arriving.
  - Aditi's note, Renata's "Changed Nov 30, 2026", newest first.
  - Priya's two-line note goes first with her name and "Dec 11, 2026, 1:46pm". Change and Remove work, and Remove asks once.
  - No Change or Remove is offered on others' notes.
  - The hint is shown before anything is typed.
  - Lena adds a note on Morgan.
  - Renata sees Remove on all three notes (pack). I saw Remove on Priya's note on Camille.
  - The portal check is unverified (pack: not gathered; from source, no portal file names a note).

## 3. Craft

| C | Score | Failed checks | Evidence |
|---|---|---|---|
| C1 Specificity | 4 | none | Domain-only parts: care cards with phase and "Born Nov 26, 2025 (54 weeks postpartum)", the portal-invite row, "The pregnancy ended without a living baby", Staff-only notes. No card grid, hero metric, eyebrow or gradient. |
| C2 Typography | 3 | The display voice is Hanken Grotesk at 600 for every heading (h1 37.5px, h2 29.7px): a neutral grotesk with little character. | Tabular figures: `dd` is `font-variant-numeric: tabular-nums`. Steps are few (16 / 19 / 29.7 / 37.5). The care state line wraps inside about 550px. Nothing overflows at 320 (`scrollWidth` 310 against `innerWidth` 320 on the record, address, sections and search). Same-role-across-3-screens is unverified. |
| C3 Color & surface | 3 | Focus ring missing on the focused Change after Back (Dee's zoomed screenshot); the caret is flat text color `oklch(0.9 0.012 255)`, not tinted. | Selection `oklch(0.376 0.042 255.76)` is tinted. Scrollbar `oklch(0.61 0.03 255)`. One meaning per hue (red overdue, info intake). Contrast and the other theme are unverified from tokens (out of time). |
| C4 Rhythm | 3 | Density at 1280: the care cards stack in one column about 280px wide, leaving the right half empty and pushing Alma's second piece of care below 800. | The side list is at L32 and the content at L302–311. dt/dd align at L302/L505 on every row. |
| C5 Signature | 4 | none | The surface brief names the Activity ledger as the only signature (ADR-0063:28), drawn by the shared `ActivityLog`. No motion or ornament seen. |

**Total: 17/20.**

## 4. Findings (most harm first)

1. **T2/6a: at 1280×800 Alma's second piece of care is entirely below the fold.** Fix: lay the StatusCards in an auto-fill grid (`repeat(auto-fill, minmax(16rem, 1fr))`) so two pieces sit side by side at 1280, as they already do at 1920.
2. **DEFECT: "1 of 11 details given" counts wrong.** Brielle and Morgan show 3 filled, and Dana's "4 of 11" shows 6. Fix: count the same facts the rows draw, or drop the count.
3. **DEFECT (T5): Rosa's join date disagrees with itself** ("most recently on Dec 11" against the entry dated Dec 9 10:05). Fix: derive the intro line from the join entry's own `at`.
4. **DEFECT (9f): a 500 on note save is reported as "needs a connection"** while the network is up. Fix: classify only a `TypeError` or offline as a connection problem; any other refusal says "We could not add the note. Try again."
5. **T3: the "Add Dana's details" run skips a blank preferred name.** Fix: include `preferredName` in the run's unanswered set, or say why it is skipped.
6. **T4: the ended Nadine's result names no Doula, and "Add a new Client" does not carry the typed name into the fields.** Fix: add "with Kimiko Nakashima and Delia Marchetti" to ended lines, and prefill the given and family names from the search.
7. **DEFECT (6f/T4): "Millie Boyd" gives the bare line "Matched the name".** Fix: when the match is the preferred name, write "Matched the name Millie Boyd".
8. **T9: four focus failures** (no ring after Back, focus on an off-screen saved line, an unnamed 0×0 DIV tab stop, focus dropped to BODY after "Load more"). Fix:
   - Scroll the saved line into view when it takes focus.
   - Make sure the `:focus-visible` ring shows on programmatic focus.
   - Find and remove the stray focusable DIV.
   - After "Load more", move focus to the first new entry.
9. **T10: Find a Client with no signal says nothing until a search fails.** Fix: read `navigator.onLine` and the `offline` event and say "Searching needs a connection" before anything is typed. Also give the record's error state a real tab title.
10. **5b/5c/5a: duplicate stop, join plan and join confirm are not evidenced, and the merge route has no role gate.** Fix: gather the evidence, and gate the merge route on Owner or Admin in the BFF unless the two records collide on a key.
11. **10d: Camille's email page does not say what the address is used for.** Fix: keep "We send the portal invite to this address." (Dana's line) beside the sign-in line.
12. **10f: terms the walkers asked about** ("1 of 11 details given", "(37 weeks)", "Intake", "Staff" for a contractor). Fix:
    - "37 weeks pregnant".
    - Say a contractor is included in "Staff".
    - Fix or drop the count.
13. **5g: an invalid date of birth does not say which part is wrong.** Fix: use GOV.UK's "Date of birth must include a real month" per part.
14. **T6: a refused request does not show when it was asked.** Fix: add "Asked Nov 21" to the refused card.
15. **1a/1b: no skeleton of the name and section names at 300ms, and no shift measurement.** Fix: render `pendingFacts` and section-name skeletons at once, and gather the shift evidence.
16. **9b/9e/1g: no evidence** for a refused "Load more", a refused search, or console readings on the nine sub-pages. Fix: gather them.
17. **8e: no drawing answers "how much of what was billed is owed"**, and billed is not shown. Fix: show billed and paid beside owed, or record that the question is declined.
18. Craft:
    - **C4**: the single-column cards at 1280 (fixed by finding 1).
    - **C3**: tint the caret from the accent.
    - **C2**: consider a display face with more character for the name only.

## 5. Expected and missing

Written before reading the surface brief:

1. An email link beside the phone in the header (HubSpot contact quick actions). **Built** in the Details pane, not the header (row 9). The decline holds: row 3's 3-decision budget on a phone.
2. A text/SMS link on the phone (iOS Contacts, HubSpot). **Not in the baseline.**
3. Upcoming Visits on the person (Jane App, Practice Better client profile). **Declined** (row 10: "the lists themselves belong to the Engagement and are one action away"). This holds for Stripe- and GOV.UK-trained readers, but it is weak for a Jane App-trained doula.
4. Documents and files on the person (Practice Better, HubSpot). **Not in the baseline.**
5. A message thread with the Client (Practice Better). **Declined** (row 10). It holds, since messages live on the care.
6. Staff notes on the person (HubSpot, Salesforce). **Built** (row 16, founder decision).
7. Copying the phone or email (HubSpot copy buttons). **Built** as plain selectable text (row 9).
8. Next and previous Client (Gmail, Linear j/k). **Declined** (row 22: "no job on record"). It holds.
9. An Actions or overflow menu (Stripe customer page). **Declined** (row 4, GOV.UK has no overflow pattern). It holds.
10. A per-section deep link (Linear, GitHub anchors). **Built** (row 23, fixed hashes).
11. An emergency or backup contact field (Jane App). **Not in the baseline.** A note on Alma's record carries "backup contact" today, which suggests the job exists.
12. Export or print of the person's record (Practice Better GDPR export). **Not in the baseline.**

## 6. The eleven pages

- **Record:** facts and sections are right at 1280. At 1280×800 the care cards stack and push the second piece below the fold. There are the "1 of 11" and join-date defects, and the error state titles the tab " — DoulaCloud".
- **details/name:** given, family and preferred are prefilled ("Camille / Boyd / Millie") with "Only the given name is needed."; Back, Save and `aria-current` are present. The one-word name is unverified.
- **details/date-of-birth:** prefilled 06/18/1992. Bad-date wording is checked on the search only (fails 5g there).
- **details/email:** prefilled. Camille's line covers sign-in only, not what the address is used for (fails 10d).
- **details/phone:** prefilled "(585) 555-0142". Refused save unverified (pack). Dee's save of 4 acts lands with the row in view and focus off-screen.
- **details/address:** all five fields prefilled. No overflow at 320 (`scrollWidth` 310). Copy reads "Where a Practice sends anything on paper…" (odd from inside the Practice, per Dee).
- **details/sections/[n]:** "Birth setting (optional)" is the heading. Select, text and checkbox are drawn and prefilled (Partner and Sister checked). The archived pharmacy is not asked. No overflow at 320.
- **details/check:** per Dee, every answer with its Change and one Save.
- **details/duplicate:** not evidenced (fails 5b and 5c).
- **engagement-requests/new:** Priya's lands back on the record with the waiting line. Offline says it needs a connection (pack).
- **Find a Client:** empty and invalid-date errors are shown. Results focus their heading. Back keeps the state. No-signal says nothing early, a bare "Matched the name" appears, and the ended Nadine's line names no Doula.
