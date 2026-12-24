# The Client record and Find a Client: what a 4 means

**Some checks are not to be graded against (2026-12-24, [#4554](https://github.com/markgoho/doula-cloud/issues/4554)).** This rubric is for the Client record as it was before the visual rebuild ([#3499](https://github.com/markgoho/doula-cloud/issues/3499), [ADR-0077](../../docs/adr/0077-the-look-is-a-soft-mulberry-world-with-a-left-nav-and-facts-without-labels.md)): a strip of header facts above a list of sections, with one open beside it. Today's record ([#3615](https://github.com/markgoho/doula-cloud/issues/3615)) is one open page (Care, About, Latest), with the details, the History and Erase data in a drawer that Edit opens. These checks grade what is gone:

- **1c, and 1d's Care fact:** the header facts Care, Doula, Owed and Client since. The header now holds the phone, the email and the address, and still says when a record was erased.
- **3d, 4b, 4c, 8a and the section names in 1a:** the list of sections' names and the open section beside it.
- **4a:** `RecordFacts` as the strip for those header facts, and the ledger as a section of the page.

This list comes from reading each check against today's controls, not from a graded round, so a check it does not name is not confirmed either. The text below is kept as the record of the rounds that used it; no check has been rewritten for today's screen.

Eleven pages. The record, `clients/[clientId]/`, and its panes; the nine pages under it (`details/name`, `details/date-of-birth`, `details/email`, `details/phone`, `details/address`, `details/sections/[n]`, `details/check`, `details/duplicate`, `engagement-requests/new`); and `clients/search/`. A lettered check reads every page it names, and a failure on any one costs it.

**Scoring.** Each heuristic's checks are lettered, one claim to a letter. A heuristic scores 4 only when every lettered check passes, each with evidence a grader can point to: a screenshot, a measured value, the accessible text, a network response, a walk's act log, or the round's evidence pack. 3 = one lettered check fails, 2 = two, 1 = three or more, 0 = the heuristic's core job is absent. A job (T1–T12) is one lettered check under the heuristic that names it. The sections "Each pane" and "Each page" add no checks and cost nothing of their own: they say where each lettered check is read, and a grader writes one line of findings for each pane and page. A defect found there is scored under the lettered check it breaks; one that breaks none is a note.

**What a grader cannot do is still graded.** Graders do not save, sign in as another person, or turn the network off. For each check that needs one, the round's evidence pack (`.impeccable/critique/<round>/evidence/`) holds a walk's act log or the orchestrator's own walk with screenshots, named for the check. A check with no evidence in the pack **fails**. "Unverified, not counted" is only for a tool that failed in the grader's own session.

**An action** is one press, one key that activates a control, or one field typed and submitted. A scroll is not an action, and anything a check says is "on the first screen" or "with no scroll" is read before any scroll. "Whole" means the value's full text is in the viewport, untruncated and with no ellipsis, at the page's body size.

Graders are three independent agents per round. None sees an earlier score, this branch's commits, or another grader's output. The score per heuristic is the median of the three.

In this rubric the **header** is the name and what sits beside and under it, above the sections; **the care** is the list of the Client's Engagements; a **screen** is the viewport's height at the stated size; a **drawing** is any SVG that shows data or a state; **our copy** is every word the app writes, as against a Practice's own question labels and a person's typed answers.

**Seed.** The demo Practice under `dev:full` (Rooted Birth Collective, 14 Doulas). The person is named as `docs/design/brief.md:206` rules: Camille Boyd's preferred name is Millie, and a grader reads that line to say what her title must be.

- **Camille Boyd:** every person field, the Practice's questions answered (planned setting, care provider, who will be at the birth, partner's name, allergies, pets, how she found the Practice, and an archived "Preferred pharmacy"), one birth under way, portal accepted. Her Activity: added 70 days ago; 63 days ago Renata set the address, the date of birth and a phone in one save; 41 days ago Priya set the preferred name; 30 days ago Priya saved the answers; 9 days ago Renata added "Apt 2"; yesterday Dee corrected the phone.
- **Alma Sutherland:** came back. A finished birth about 14 months ago (a Doula, a signed Contract, a live birth recorded, one Invoice paid and one still owed and overdue) and postpartum care under way with another Doula, its Contract sent and not signed.
- **Mira Castellanos:** a birth that ended in a loss.
- **Dana Pruitt:** a name and a phone, no care. **The second Client with no care** (named in the seed build's report): a name and an email.
- **Joanna Ferreira:** a birth request and a postpartum request both waiting, asked by Priya. **Lucia Montague:** a request refused by Renata with a reason, one withdrawn by Priya, one approved by Dee.
- **Rosalind Quigley:** two records joined into one; at least 34 Activity entries over three years.
- **Brielle Tran:** invite bounced. **Imelda Vance:** address blocked. **Ruthanne Kowalczyk:** invited, not accepted.
- **Nadine Pereira, twice:** one added in 2025 with two finished pieces of care, each with its own Doula; one added three weeks ago with postpartum care under way and a third Doula. **Evangeline Rutherford:** found only as "Zuri".
- **Colette Brandvold:** erased.
- Phones are stored in more than one shape where the BFF allows it (the seed build's report says which).

Widths: 1440×900, 1280×800, 768px, 375×740, 320×640; 200% zoom at 1280px. The seed build's report is the list of record: any later change to the seed is written under "Changes to this rubric".

## The jobs

Each is a hypothesis from the persona records (`docs/personas`, `docs/journeys`, `docs/test-plans`), not research (ADR-0045). The records name the jobs; the budgets are ours, and where a job is the founder's or the orchestrator's inference it says so. Priya, Dee and Lena are walked signed in as themselves by `persona-walker`.

- **T1 The 3 a.m. call, on a phone (375×740), walked as Priya on Camille's record.** Maya's line, "a 3 a.m. call does not start with hunting for a folder" (`personas/solo-birth-doula.md:17`), and Priya's corridor (`personas/employed-doula.md:13`); the demo Practice has no solo Doula, so Priya walks it. From arriving: the number is on the first screen as a link that starts a call (1 action; that the record offers a call link is our inference from `journeys/solo-birth-doula.md:155`); the Care section, showing the care under way with its phase and Doula, opens in 1 action, and that care's own record in 2; "Planned setting", "Care provider" and "Partner's name" are each read whole in ≤ 2 actions from arriving.
- **T2 Renata, desk (1280×800), a Client who came back, on Alma's record.** With no action and no scroll, for each of the two pieces of care: birth or postpartum, its phase, its date (due, born, or ended), how the birth ended, its Doula, its Contract's state, and what it owes; and the person's total owed, which equals the BFF's figure. Then, with no action: which care came first, and about how long lay between the birth and the care now. (A Practice sees a Client's care over time on the record: CB-G6, `journeys/returning-postpartum-client.md:118`. The facts per piece are what Renata reads from the Clients list, `journeys/practice-owner.md:143`, carried here by the brief's row 10; money on finished work, `simulation/worlds/rooted-birth-collective.md:113`. "Which came first and how long between" is the founder's ask of 2026-12-10, not a persona's.)
- **T3 Dee, desk (1280×800), after the intake call, on Dana Pruitt's record.** One link on the record starts a run that asks each unanswered question once and no answered one; Dee answers the date of birth, the email and the address and passes over the rest; the run ends at one page showing what will be saved, one Save, and the record, which says in one line what was saved and shows each new value in its row. Then the phone alone: Change, the question showing the number as it stands, Save, and the record again with that row in view (3 actions). (`journeys/non-doula-admin.md:84`)
- **T4 Dee, desk, find before adding.** Each of these, typed into Name and searched once, finds Millie (Camille) Boyd as the first result: "Camille Boyd", "boyd camille", "Boyd, Camille", "camille  boyd" (two spaces), "Millie Boyd". A phone typed in a shape other than the stored one finds its Client, and the request the browser sends carries what was typed (the BFF does the matching). "Nadine Pereira" finds both, and from the two lines alone a walker says which Nadine had Doula X. Opening one and going back (the page's back link, then separately the browser's Back) returns to the results as they were with the boxes filled. After a reload the search may start empty: what was typed is kept on the device only once #1934 encrypts that store. A miss offers "Add a new Client": a one-word name is carried into Given name, a name of two or more words is carried into no box (it is never split, #1716), and the miss says which will happen before the reader presses it. Nothing typed is ever in an address. (CB-G1, `journeys/returning-postpartum-client.md:113`; #2143; #1829; `test-plans/non-doula-admin.md:274`; the Doula on a result's line is the brief's S12)
- **T5 Renata (1280×800), how it came to be.** On Camille's record, each in ≤ 2 actions from arriving and each answered with a name and a day: who last changed her phone number; who set her address and who changed it after; who set her preferred name. On Lucia's: who asked to start each piece of work, who refused one and the reason given. On Rosalind's: which entries came from the other record, who joined the two and when; and an entry older than the first 30 is reached by "Load more", served by the BFF. (CLAUDE.md, Audit trail; `GLOSSARY.md:81`; ADR-0040)
- **T6 Priya (375×740), asking to start work.** Signed in as Priya on the second Client with no care: "Start new work" is 1 action from arriving; the request sent, she is back on the record, which says the work is waiting, who asked and when. On Joanna's record each of her two waiting requests has its own Withdraw, named for its kind; withdrawing one removes that line in place and leaves the other. On Lucia's record Priya reads that her request was refused, by whom and why. Priya is drawn every fact and act the BFF serves her (a grader compares the page against her network responses) and none it refuses. (#496; ADR-0017)
- **T7 Lena (375×740), a contractor.** On the Client of her Engagement (Morgan Grier) she reads the person; she is drawn no "Start new work", no link to Find a Client, and no money figure, bar or proportion the BFF does not serve her; a Client she holds no attachment for (Camille) tells her nothing at its address; `clients/search/` draws her the door, and a search posted in her session is refused. (ADR-0008; #539; #501; `search.go:40`)
- **T8 Screen reader (accessibility snapshot only, 1280px and 375px).** The `<h1>` is the Client's name as the naming rule gives it; the header's facts follow in reading order, each a label and a value; the call link's name holds the person's name and the number; each Change and each link on a blank value names its row; each piece of care is a group whose facts are separate labeled text in reading order (not one long accessible name); a drawing is hidden from assistive technology, or named once, and every fact it shows is in that text; on the search the results heading takes focus and each result reads its name, what it matched, and its line.
- **T9 Keyboard only.** Every control is reachable in drawn order with a visible focus ring never hidden under anything, and nothing drawn as a control is out of the tab order; on Camille's record the call link is the first or second stop after the skip link and the page's back link, if one is drawn; a question page's Save moves focus to the record's saved line, and its Back to the row's Change; on the search, Enter in any box searches.
- **T10 Failure and no signal.** (Evidence pack: the orchestrator makes each read fail in turn and screenshots it.) With the record's read refused, the page says what happened and offers the way back. With one side read refused (the care's standing; the Activity; erase eligibility; the Practice's name), that part says it could not be read, with "Try again", the rest stands, and no figure reads as zero or "Nothing owed". A refused save on `details/phone` keeps what was typed and says on the field what to do. As Priya with the network off: the record, Change, the search and "Start new work" each say they need a connection, before anything is typed, and none shows a raw error. Reading her own Client from the device (ADR-0059) is #1930 and #1931's, both open, and is graded on this record when #1931 lands, not in this climb.
- **T11 Erase, the Owner's (1280×800).** (Evidence pack for the confirm step.) Erase is the record's last part and not in the header. On a Client with an unsettled Invoice it names the Invoice and draws no button. As Renata, who has no second factor, it says one is needed and links to setting it up. With both met, the confirm step says what is removed, what is kept (payment records at Stripe, with their date where one is served) and that it is not undone, before the destructive button. Colette's record says in the header that it was erased and when, and draws no act the BFF refuses. (ADR-0027; #1532; #691)
- **T12 Notes on the person, walked as Priya (375×740) on Alma's record, then as Lena on Morgan Grier's.** (The founder's decision of 2026-12-11, on #2754.) Notes is a section of the record, 1 action from arriving. Priya reads what the Doula of Alma's first birth wrote, with that Doula's name and the day, newest note first, and a changed note says it was changed and when. She adds a note of two lines and it stands first with her name, today, and both lines; she changes it and removes it, and removing asks once before it does. She is offered Change on her own notes alone, and no Remove on another person's. The section says, before anything is typed, that only Staff at the Practice see notes. Lena reads and adds a note on her own Client. As Renata, Remove is offered on every note. Nothing of a note is on the portal (evidence pack: Camille's portal pages hold none of her note's words).

## Heuristic checks

1. **Visibility of system status**
   - a. With every `/api/` answer held two seconds (evidence pack), the record shows its header and section names as skeletons within 300ms of navigation.
   - b. Under the same, the top of the header's facts and the top of the first section move at most 4px when each read lands (measured before and after).
   - c. On a record with care under way, the header reads Care, Doula, Owed (for a reader the BFF serves money) and Client since, each a label and a value.
   - d. On Colette's record the header says "Erased" and the day in place of Care, and on Dana's "No care under way".
   - e. Each figure in the header and on the care equals the BFF's response field for it (a grader names the field); none is summed in the browser.
   - f. On Brielle's and Imelda's records the failed invite is said on the portal row in words, with what to do beside it; on Imelda's that is the link to Blocked email addresses and no "Send again".
   - g. No uncaught error in the console on any of the eleven pages, on load and after one Change saved and one search run (evidence pack for the saves).
2. **Match with the real world**
   - a. No page's own copy holds "Engagement" (a case-insensitive find over our copy and accessible names; a Practice's labels and a person's answers are not our copy).
   - b. No page's own copy holds "history", and the ledger is named Activity (`GLOSSARY.md:81`).
   - c. The person is named by `docs/design/brief.md:206`'s rule in the title, the back link, the call link, each question page and each search result.
   - d. Activity is a log by day in the Practice's zone (ADR-0036): a day heading, then each entry with its sentence, who, and a clock time in a `<time datetime>` (#3038).
   - e. A save that changed several facts names every one of them (Renata's save of 63 days ago reads address, date of birth and phone number).
   - f. On Mira's record the care that ended in a loss says so in the words her Engagement record uses, and no word, icon or drawing on it says a baby was born (`personas/loss-client.md:25`).
   - g. The capitals on Client, Doula, Practice, Contract, Owner and Admin follow the domain-noun rule, and no third-person pronoun is used for anyone (the Voice rules).
   - h. A phone number is drawn in one format on every page whatever shape it is stored in.
   - i. Activity says a note was added, changed or removed, by whom and when, and holds none of a note's words (read on Alma's Activity and in its network response).
3. **User control and freedom**
   - a. The page's back link on the record returns to where the reader came from, as it was left: the Clients list with its filter, or the search with its results and boxes (T4 holds the browser's Back and the reload).
   - b. Every page under the record has a Back that saves nothing, and Back from the first question of a run returns to the record.
   - c. The top bar marks Clients as the current place on all eleven pages (`aria-current`).
   - d. Each section of the record has an address that holds no part of the Client's name, and opening that address opens that section.
4. **Consistency and standards** (T8 and T9 are checks here)
   - a. The record's header facts, its sections and its Activity are drawn by the components the Engagement record uses for them (`RecordDetail`, `RecordFacts`, the shared ledger), with no grid, facts strip or ledger of the screen's own (`PRODUCT.md:36`; a grader reads the imports and the `<style>`).
   - b. At 1280×800 and 1440×900 the sections' names sit beside the open section; below the container width the Engagement record uses, the names are the page and a section opens alone with a way back.
   - c. At 375×740 on Camille's record, as Priya, the first screen holds the name, the call link, the header's facts (the Care fact naming the care under way) and the sections' names.
   - d. Badge hues follow `DESIGN.md`'s One Meaning Per Hue: amber where someone must act, red for overdue or failed, neutral for owed and not yet due.
   - e. A convention the surface brief's Category baseline lists is on the screen, or its decline holds for a reader those products have trained; two of three graders naming a missing one, or finding a decline unsound, fails this.
   - f. One thing has one word on the record, the nine pages and the search (the row, the question and the search box all say "Phone number"; likewise each other fact).
   - g. T8 passes.
   - h. T9 passes.
5. **Error prevention** (T6, T7 and T11 are checks here)
   - a. Each act that is not undone (Erase; joining two records) is outside the header and asks first, saying what it does.
   - b. A save that matches another record on a key stops at `details/duplicate` before anything is saved (evidence pack: Dana's phone changed to Camille's).
   - c. An Owner or an Admin can say from a record that it and another record are the same person, and before anything is joined the page lists what will move (care, requests, portal sign-ins), the value each fact will hold, and which record is kept (ADR-0017: "every change is listed before it is applied"); a Doula who is neither is offered no such link and the BFF refuses her the join unless the two records collide on a key (ADR-0040; evidence pack).
   - d. T6 passes.
   - e. T7 passes.
   - f. T11 passes.
   - g. A search with every box empty says on the page that one is needed, and a date of birth that is not a date says which part is wrong.
6. **Recognition rather than recall**
   - a. T2's facts for both pieces of care are on Alma's first screen at 1280×800, each with its label and whole, in text at least the page's body size, one fact to a labeled cell or line.
   - b. On a live record, for a reader the BFF lets edit, a blank value is one link that says what to add ("Add a date of birth"), with no separate Change on that row and no dash.
   - c. On Dana's record the many blanks do not become a column of links alone: the one link that starts the run (T3) stands first in the section.
   - d. Each page under the record shows whose record it is, with the same second fact the header uses to tell namesakes apart (Client since), read on the second Nadine's `details/phone`.
   - e. A Change shows the value as it stands in its field.
   - f. A search result says which box it matched, in words.
   - g. T12 passes.
7. **Flexibility and efficiency:** T1, T2, T3 and T4 each pass within their budgets (one lettered check each, a–d).
8. **Aesthetic and minimalist design**
   - a. At 1280×800 on Camille's record the header, every section's name and the open section's heading and first row are on the first screen (bottom ≤ 800px).
   - b. At 375×740 on Camille's record, as Priya, the first screen holds ≤ 3 decisions counted as PR-G10 counts them (`journeys/employed-doula.md:169`); the header's call link and "Start new work" are two of them.
   - c. No fact is drawn twice in one view except a header fact that sums what the care lists (Care, Doula, Owed) and the header's call link beside the Details pane's Phone number row, as on the Engagement record (#3040).
   - d. An empty section is its heading and at most two line boxes, the way to fill it among them.
   - e. Each drawing answers one question the design call names in the brief (which care came first and how far apart; how much of what was billed is owed), and a walker asked that question at 1280×800 and at 375×740 answers it correctly with no action.
   - f. A drawing is true to its data: spans and segments are in proportion to the dates and amounts they show, within 2% of the drawing's length (a grader measures two).
   - g. A drawing is absent where its question has one term: no time axis on a record with one piece of care or none (Camille, Dana), and no money bar where nothing was billed.
   - h. A drawing takes no fact T1 or T2 reads off the first screen at 375×740 or 1280×800, and uses Secondary Ink and surface tints with at most the one hue its state already has.
   - i. Care that overlaps or follows on within a month says nothing of a gap; a gap is said in words only where a month or more lay between.
9. **Error recovery**
   - a. T10 passes.
   - b. A refused "Load more" on Rosalind's Activity keeps the entries shown and says so beside the button (evidence pack).
   - c. A search that finds nothing says so and keeps what was typed in the boxes.
   - d. A search with more matches than the page holds shows the first 20 and says how many more there are.
   - e. While a search is running the button says so, and a refused search says so and keeps what was typed (evidence pack).
   - f. A note that cannot be saved (nothing typed; over 4,000 characters; the save refused; no connection) keeps what was typed and says on the field what to do, and a refused read of the notes says so with "Try again" while the rest of the record stands (evidence pack for the refused save, the refused read and no connection).
10. **Help and documentation** (T5 is a check here)
    - a. T5 passes.
    - b. Each empty section says what it waits for and who can start it.
    - c. Camille's archived "Preferred pharmacy" answer says in one line that the Practice no longer asks it.
    - d. `details/email` says what the address is used for, and on Camille, who has signed in to the portal, what changing it does to that sign-in.
    - e. The address's map link says it opens a map outside DoulaCloud.
    - f. Any term on any of the eleven pages a walker asks the meaning of fails this check.

## Each pane of the record

The design call names the panes. These say where the lettered checks are read; they add none. A grader writes one line of findings for each.

- **The care:** 1c–1e, 2f, 6a, 8e–8i, 10b, T2. Care under way stands before care ended, newest first within each.
- **The details** (who the person is, how to reach the person, where the person lives): 1f, 2h, 6b, 6c, 8c, 10e, T1, T3.
- **The Practice's questions:** 10c, T1. The Practice's own section names are its subheadings; with no questions, an Owner or an Admin is offered "Add a question" (ADR-0017:50) and nobody else is.
- **Notes:** 2i, 9f, 10b, T12. A note of 4,000 characters with no space in it does not scroll the page sideways at 320px.
- **Activity:** 2d, 2e, 2i, 9b, T5.
- **Erase:** 5a, T11.

## Each page under the record

A grader opens each from the record's own link and writes one line for each. Read on every one: 2c, 3b, 3c, 4f, 6d, 6e, T9, and 320px and 200% zoom.

- **`details/name`:** given, family and preferred name; a one-word name is taken (#1716).
- **`details/date-of-birth`:** 5g.
- **`details/email`:** 10d.
- **`details/phone`:** 2h; T10's refused save.
- **`details/address`:** 10e on return.
- **`details/sections/[n]`:** the Practice's section name is the heading; each of the five answer types (short text, long text, single-select, multi-select, checkbox; ADR-0017:50) is drawn as the Practice set it; an archived question is not asked.
- **`details/check`:** T3's last page: every answer of the run with its Change, and one Save.
- **`details/duplicate`:** 5b, 5c. Both records with when each was added and last cared for, stacked below the width where two columns fit; each choice is worded as what will happen; nothing is saved until one is chosen.
- **`engagement-requests/new`:** T6. An Owner or an Admin who starts work lands on the new care's record; a Doula who asks lands on the Client's record with the waiting line.

A finding about the question-page template itself (its layout, its error summary, its button row) is written on #2759 and is not scored here.

## Find a Client

Read here: T4, T7, T8, T9, T10, 2c, 5g, 6f, 9c–9e. Results stand in the brief's S10 order: a result that matches every word and box typed first. A search for "Erased" says "No Clients match." (#4177).

## Cross-cutting (a failure is scored under the lettered check named)

- 320px and 200% zoom on all eleven pages: no horizontal page scroll and every control usable (4h for a control that cannot be reached; otherwise 4c).
- WCAG 2.2 AA: contrast, focus not obscured, target size 24px; a drawing holds in forced colors and tells nothing by color alone (4g, 8h).
- ADR-0024: no viewport query in any of these pages' styles (4b).
- Every seeded record above renders with no missing part, no overlapping text and no raw BFF message at 1280×800 and 375×740 (the lettered check that reads that record; otherwise a note).

## Jobs on these pages no check holds, and why

- A Client found by a former name or a former number: the brief's S5 and S10 leave this to the date of birth, which still finds her. Not checked.
- A Practice of one: the demo Practice is not one, and neither page has a branch for it; the first build's finish review reads the record in a solo Practice's seed scenario.
- The next of 58 intakes after a Save: a note for the design call (what the saved line offers next).

## Changes to this rubric

- 2026-12-11, after round 4 and before round 5: T4's miss read "carrying what was typed", and all three round-4 graders failed it on a two-word name that reaches no box. #1716 is the founder's decision that a searched name is never split, so T4 now asks what that decision gives: one word carried, two or more carried nowhere, and the miss saying which. Round 4's T4 verdicts stand as scored.
- 2026-12-11, after the baseline and before round 1: the founder decided the record gets Staff-only Notes on the person (#2754's comment of that day; all three baseline graders had listed notes among what they expected and did not find). Added T12, 2i, 6g and 9f, and the Notes pane. The baseline's scores stand: Notes was absent then, so each of the three would have failed, and heuristics 2, 6 and 9 already scored 1 at the baseline with three or more failed checks each. From round 1 on, heuristics 2, 6 and 9 each carry one more check than the baseline did.

- 2026-12-10, before the baseline: drafted from the orchestrator's jobs, the category baseline and its two readings.
- 2026-12-10, after the design call and its check against the records, before the baseline: T1 and 4c read the Care section in one action and the care's record in two, because a link in the header's Care fact would be a fourth decision on a phone's first screen (8b); 8c lets the call link stand beside the Phone number row (#3040's precedent); T4 no longer asks that results survive a reload, since the store that would hold what was typed is not encrypted until #1934; T10's read from the device waits on #1930 and #1931 and is not this climb's; 5c records that joining two records with no key collision is allowed for an Owner or an Admin (ADR-0040 is silent on how a duplicate is found) and holds what ADR-0017 asks be listed first. The merge route has no role gate today, so any employed Doula can join two records; the first BFF build closes it.
- 2026-12-10, before any score, on the founder's rule that the only browser is Claude in Chrome (no chrome-devtools, so no emulation). Each check that leaned on emulation has one method, the same for every grader and every round:
  - **Widths** (375×740, 320×640, 768px, and 640px standing in for 200% zoom at 1280px): a same-origin iframe of that size in the grader's own tab, which gives the document a true viewport of that width (`grader-brief.md`). 1440 and 1280 are read in the tab as it is, with the tab's `innerWidth` written beside the evidence.
  - **Forced colors and the other theme** (4g, 8h, the floor's contrast line): judged from source, the `forced-colors` and `prefers-color-scheme` rules and the tokens, and written "from source". For these checks alone a cited source line is evidence; everywhere else the rule stands that a check with no evidence from the rendered page fails.
  - **A slow connection** (1a): evidence pack. The orchestrator wraps the tab's `window.fetch` so each `/api/` answer is held two seconds (SvelteKit's dev fetch calls `window.fetch`, `fetcher.js:151`), opens the record by a link, and screenshots at 300ms.
  - **A refused read** (T10, 9b, 9e): evidence pack, the same wrap answering 500 for one address at a time.
  - **No signal** (T10): evidence pack, the wrap rejecting every request as a dropped connection does, with `navigator.onLine` set false and an `offline` event sent. Today's app reads neither (no use of `navigator.onLine` or the `offline` event under `app/src/lib`), so on today's screens "says it needs a connection before anything is typed" is read from what the page does when the first request fails.
  - **Touch** has no check of its own; target size is measured (24px).
  - **A walk as another person** (T1, T6, T7 and Dee's): the browser holds one sign-in, so the walks run one after another, each signing in as its person, and the graders read those jobs from the walk logs and the evidence pack. A walker is a general-purpose agent told to use the browser alone; its blindness is by instruction, not by its tools, and the round record says so.
- 2026-12-10, after the two readings of the draft (reading 1, 57 findings; reading 2, 34): eleven pages, not twelve; the pane and page sections point at lettered checks and cost nothing of their own (they double-counted); an action and "whole" are defined, and a scroll is not an action; a check a grader cannot reach is graded from the evidence pack and fails without it; the person is named by `brief.md:206` and no check spells a name of ours; T2 cites CB-G6 and says which part is the founder's ask; T3 is a run that skips answered questions and ends at one Save, with no action count; T4 names the forms a whole name must be found in and that the BFF does the matching; T5 asks each fact of a save that changed three; T6 and T3 use different Clients, two waiting requests each keep their own Withdraw, and Priya is drawn everything the BFF serves her; T7 names Lena's own Client and forbids a money bar as well as a figure; T10's offline part is walked as Priya on her own Client and shows no money (ADR-0059); 5a names the join as not undone (ADR-0040); the Practice's questions are an Owner's or an Admin's (ADR-0017:50) and have no date type; the error summary is the template's (#2759); "works with scripting off" is dropped (not checkable in this app, and it fought "nothing in the address"); the drawing checks are a named question a walker answers, truth to the data, and absence where the question has one term; a gap is said only where a month or more lay between; Mira's record is named for the loss check.
