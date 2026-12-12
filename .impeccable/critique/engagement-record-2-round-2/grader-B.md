# Grader B, round 2: Engagement record

## 5. Expected and missing (written first, before the surface brief)

Written after reading only the grader brief, the rubric's jobs and the live screen (Camille / Millie Boyd, 1920-wide tab, On call pane open). Each: what I expected, and the product or system that taught it.

1. **Previous / next record** (step to the next Client's care without going back to the list). Linear issue view (J/K, up/down arrows in the header), Gmail, Stripe Dashboard's payment detail.
2. **A link back to the list the record came from (breadcrumb)**. Stripe Dashboard ("Customers > name"), GOV.UK "Back" link pattern, Linear's team/project breadcrumb.
3. **Copy the record's link / ID**. Linear (Cmd+L copy link, ID chip), Stripe (click-to-copy object ID).
4. **An overflow "More actions" menu for rarer acts**. Stripe Dashboard's "..." / "Actions" button on a customer, Linear's "..." menu.
5. **Keyboard shortcuts / command menu on the record**. Linear (Cmd+K, single-key acts), Stripe (Cmd+K search).
6. **Free-text internal note or comment on the record at the top level, with @mention of a colleague**. Linear comments, HubSpot/Salesforce record notes, SimplePractice chart notes.
7. **Tasks / reminders attached to the record** ("call her back Thursday"). HubSpot record tasks, Salesforce activities.
8. **Files / attachments** (a scanned intake form, a hospital birth preferences sheet). SimplePractice client documents, HubSpot attachments.
9. **Search or filter within the Activity log by text**. Stripe's event log filter, Linear's activity.
10. **Follow / subscribe to the record's changes**. Linear "Subscribe", GitHub "Subscribe".
11. **Edit the Client's contact details from this screen**. Stripe customer "Edit" on the details card.
12. **Text (SMS) the Client** beside calling. Jane App, SimplePractice client portal messaging and SMS reminders.

(Marking each built / declined / not in the baseline follows at the end of this report, after the surface brief was read.)

---

# Report

**Usability 33/40. Craft 18/20.**

Live session notes: tab 735199124 (mine, now closed), signed in as Renata, never landed on /login. The widths were read in a same-origin iframe; `innerWidth × innerHeight` is given with each reading. No tool failed. Forced colors and the other theme were judged from source and the walk shots.

## 1. Usability

| # | 0–4 | Failed checks | Evidence for passes |
| --- | --- | --- | --- |
| 1 Visibility | 4 | none | 1a: reads §14, three holds at 1280×800 and 375×740. The name shows at 300ms, there are 11 line placeholders while the record read is held, and `movedByLanding` is 0/0/0 for every hold. The mark count is 1 while held and 2 once landed, so no mark shows on a line still being read. 1b: reads §3 (Camille, Tamsin "No Doula yet / Put a Doula on", Imogen "Due No due date / Give the due date", Lena's Morgan Grier with no acts). 1c/1c': On call is the first section, with "Nobody on call now: Priya Raman cannot be reached until 10:00am." first in the pane (my 1280×800 frame, h2 bottom 388, answer bottom 492). The amber mark is on the line, and the strip shows only "On call since Dec 11". 1d: reads §6 (Morgan Calloway's next Visit comes from the read's `upcoming`). 1e: reads §7, `errors: []` on all sixteen states. |
| 2 Match | 3 | **2a**: labels that are not GLOSSARY terms. "time out of reach" / "Record a time out of reach" (the GLOSSARY term is **Coverage gap**, GLOSSARY.md:47) and "Care phase" (no entry of its own). Priya asked if "time out of reach" and "cannot be reached" are the same thing (walk-priya.md:142), and Dee called "Time out of reach" "doula language" (walk-dee.md:265). | 2a: no "Engagement" anywhere. I checked live (visible text plus every aria-label, false), and Lena says so (walk-lena.md:136). 2b: 37/36/28 weeks, and none for Imani, Mira and Imogen (reads §3). 2c: acts §9 shows day headings ("Today", "Monday", "Nov 28") and 5/5 `<time datetime>` with the offset. 2e: Camille "Draft, done Oct 8 by Renata Alvarez / Sent … / Signed … as Camille Boyd" (acts §3), Tamsin "Waiting for Tamsin" (Dee walk act 26). Line names "Contract, Draft, not sent" and "Contract, Void requested" (reads §1). |
| 3 Control | 3 | **3b**: there is no evidence for the Invoices "Create Invoice" form or the billing question's Change, on Camille or Imani. acts §1 times out on both, 2247–2269 and 2642–2664, because neither is drawn (`isNothingLeftToBill`, InvoiceSection.svelte:216). Under the rubric's no-evidence rule this fails. It may be a mismatch between the seed and the rubric (both Clients are fully billed). | 3a: acts §8. On the Clients list with "Who owe money" in the address and "Boyd" applied, k=3 took 5 Backs back to `?owes=true` with "Name: Boyd" kept and focus on the "Millie Boyd" row. On call took k+1=4 and Contracts took 4. 3b: every other form has `pageUnchangedAfterCancel: true` and focus returns to its named opener (acts §1, 40 forms at 1280 plus §1b at 375). 3c: the plan page's "Millie" link opens `#birth-plan`. 3e: `aria-current=page` on the top-bar item, and no back link above the name at 1280. |
| 4 Consistency | 3 | **4f (T8)**: the On call line's accessible name is "On call, Nobody on call today" (reads §1). That is false: Priya is on call again from 10:00am today. The pane says "Nobody on call now", and the Practice's On call list says "Tonight: nobody". A screen reader user hears a wrong fact, and Priya flagged the contradiction (walk-priya.md:114-116, :137). | 4a: at 1440×900 the table is 662.8px against `max-content` 630.3 (+32 = 662.3). That is over by 0.6px, a rounding difference with the table held at the 65ch measure. I pass it and flag it. Every visible Invoices block is 663, and nothing crosses the pane (my frame, 1440×900). 4b: `sideBySide` at 1440/1280, and the split is 720/598/333/278 at 768/640 (200%)/375/320, below 50rem=800 (reads §8 split). 4c: the grid sits in RecordDetail.svelte:820, and EngagementScreen has no grid for the list. 4d'/4d: Offers are cards, Owed is a grey Badge, Paid green, overdue red. 4g (T9): reads §10b. After the skip link, Renata's stops are 7, Priya's 6, every one with `focusVisible: true`, and acts §13 has nothing hidden under the docked row. The unnamed `input` in acts §13 is the file input, labeled by `<label for>` "Attach a file" with a `:has(input:focus-visible)` ring (MessageThread.svelte:380, :545). 4h: scrollWidth 365/310 on every pane at 375/320. The textOverflow hits are `visually-hidden` spans, lines are 44px apart, and the small targets are 40×40 radios and the 1×1 hidden file input. |
| 5 Error prevention | 4 | none | 5a: acts §1 summaries. Mark care complete and Take off are dialogs. Void this Contract, Withdraw, gap Clear, and Invoice Void and Write off are in-place confirms that move focus to a heading. Remove payment is a dialog. Nothing is sent on any opener press. 5b: Priya is shown nothing the BFF refuses her. She is served money (contract/invoices 200 with amounts, reads §10d), and the due-date Change is granted (acts §10, 400 on validation; due_date.go:76 refuses only contractors). 5c: T7 passes. |
| 6 Recognition | 3 | **6c**: Imani's Invoices first line has no "Create Invoice" in the third figure. It is not drawn when nothing is left to bill, and acts 2259 times out. | 6a: reads §1 gives the exact marks. Camille: On call and Messages amber. Imani: Contract amber and Invoices red. Tamsin: On call amber "no Doula on this work". Odalys: Contract amber. Grace: none. The strip sits above 330px at 1280. 6b: acts §5 T4 (one press, focus in "Message Millie"), the outline phone link, and "Add a Visit" beside "Coming up". 6c, the other panes: my 1280×800 frame read every pane's first text after picking it: Care Plan "Only Staff see this; Millie never does.", Birth Plan "Answered / 13 of 15…", Visits "Coming up / Add a Visit", Messages "Unanswered since Sat Dec 12, 8:22am.", Invoices "Owed $750.00 Due Dec 26", Offers state line beside "Offer this work", Activity "Show:" then the day, Details card. 6d: reads §2 orders. Tamsin's marked On call line is 2nd, above every empty line, and after an outcome On call sits just before Activity (Imani, Mira, Jamie). |
| 7 Flexibility | 4 | none | T1–T5 pass (section 2). 7f: acts §1 "7f" lists every act at 2 presses, with focus where the focus rule puts it: the gap form's h3, the outcome radio, Draft h3, the Care Plan textarea, Offer dialog radio, Mark fee paid "Date paid", the email link. |
| 8 Aesthetic | 2 | **8a**: at 1280×800 on Camille, picking Birth Plan, then Visits, then Messages leaves the page at scrollY 312 and the h1 at top −153: **the name is scrolled off**. I reproduced it twice after a fresh load in my 1280×800 frame. Picking Messages straight after load, or after On call, leaves scrollY 0. **8c**: Care Plan's page is **1803px** at 1440×900, over the 1800 cap. I measured it live in a 1440×900 frame, and reads §8 has the same figure. | 8a: every other pane at 1280×800 has scrollY 0, h1 at 159, h2 bottom 388, and its first line and row under 800 (my frame). 8b: Priya at 375×740 has On call bottom 523 and Birth Plan 567, and at 320×640 Birth Plan 612 (reads §10a). 8d: at 375×740, "Comfort and pain relief" opened spans 66–479px (≤ one screen), with parts closed on arrival (Priya act 6). 8e: Ingrid's "No Visits yet." with "Add a Visit" (walk shot owner-empty-visits-light-1280), and Lena's Birth and Care Plan empties. 8f: acts §3. On Camille, "Void this Contract" is a link last in the pane. On Imani the red Button sits beside Decline first, and no other red fill is on the pane. 8g: the list is 208px. 8h: three groups, the top row (2 links), the strip's acts and the list. 8i: Priya's list bottom 746. |
| 9 Recovery | 4 | none | 9a: T10 passes. 9b: acts §6, nine forms. `typedKept: true` throughout, and the ErrorSummary takes focus (`focusIsTheBox`) naming the field, with the 403 Notice focused. 9c: acts §7, `rowsKept: true` for all six. "Something went wrong on our side." with Try again in place. |
| 10 Help | 3 | **10d**: walkers asked what these terms mean: Priya, "Care phase", "Mark care complete", "time out of reach" against "cannot be reached", and the Birth outcome's "neonatal death"; Dee, "Void" against "Write off" and the "Both mean…" line that comes before the buttons, "Contractor", "Not paid since Dec 12"; Lena, "Care phase Active", "Portal invite: Accepted". | 10a: T6 passes. 10b, sampled: Ingrid Visits; Lena's Birth Plan, Care Plan and Birth outcome ("Nothing recorded yet"); the Grace states in the shots. 10c: the void text says what voiding does before the confirm (Dee act 11; acts §3). |

**Total: 33/40.**

## 2. Tasks

| Task | Result | Actions | Evidence |
| --- | --- | --- | --- |
| T1 | pass | 2 | My 375×740 frame: "Birth Plan", then "Comfort and pain relief". The answer is at 370–420px, wholly on screen. The part is 413px tall. "Print or save as a PDF" and "Change the Birth Plan" are in the pane. The line is on the first screen at 375 and 320 (reads §10a). Priya did it in 2 from the record (walk acts 6–7). |
| T2 | pass | 0 | reads §1 marks are exact for all five Clients, and the three facts are labeled in the strip at 1280×800. |
| T3 | pass | 2 | acts §5: the Visits line, then the most recent past entry at 685–1027 (one scroll), then Change with focus in the Notes textarea. Add a Visit opens with focus on h4 "Add a Visit". Priya's save changed the entry in place, and the new Visit showed under "Coming up" without a reload (walk acts 15, 21). |
| T4 | pass | 1 | acts §5 T4: "Message the Client", with the newest Message at 527–670, the field at 684–728 and focus in "Message Millie", all within 740. Priya's send stayed in place, focus stayed in the field and the line's mark cleared (walk act 25). |
| T5 | pass | 1 (Owed); 2 to reach Record payment | Dee: the Invoices line shows Owed $750.00, Due Dec 26. The Details caret opens the row with Record payment. Its dialog focuses Date received, and the save updated the row and figures in place (walk-dee acts 4–9). Void on the signed Contract asks first (acts 11–12). |
| T6 | pass | 2 each | acts §9: "Contract and money" gives Contract sent, Oct 10, Renata Alvarez, 10:30am. "Doulas and on call" gives "Doula added: Bethany Kroll — Renata Alvarez 8:22am" and "Time out of reach recorded — Renata Alvarez". The filters are BFF requests (`?kind=money`, `?kind=doulas`). Load more loads in place. |
| T7 | pass | — | acts §12: every drawn act answers 400 and every undrawn act 403. "Start the Birth Plan" was not probed, but plans/instance.go has no contractor gate on writes, so it is granted. Camille's address gives Lena "Page not found" from a 404 read (reads §10c). Doula fees and Offers answer 403, and her invoices read carries no amounts. |
| T8 | **fail** | — | The h1 is "Millie Boyd", the nav is named, there is one h2, both call links read "Call Millie Boyd, (585) 555-0142", and the Changes name their rows. **But** the On call line's name says "Nobody on call today", which is not true: the gap ends at 10:00am today. |
| T9 | pass | — | Renata after skip: "Message the Client", "Call Millie Boyd, (585) 555-0142", "Mark care complete", "Change the due date", "Change the Doulas", "On call, Nobody on call today", "Birth Plan" = 7, each with a visible 2px ring (reads §10b). Priya's count is 6. |
| T10 | pass | — | reads §5: each of the twelve reads shows "We could not load the …" with "Try again" in place, and its line is "{Section}, could not be read" with the red mark. On call keeps its line, as allowed. The record's own 403 gives "You cannot view this … Go to your Practice overview". No pane shows "Nothing owed" or a zero. |

## 3. Craft

Grid (pass/fail). The shots I looked at are owner-full-record list/invoices light 1280 and owner-empty-visits light 1280, plus my own 375 frame on Reese's Doula fees (dark). The per-pane type and spacing comes from reads §12–§13 and my live frames.

| Row | C1 | C2 | C3 | C4 | C5 |
| --- | --- | --- | --- | --- | --- |
| Header and list | pass | pass | pass | pass | pass |
| On call | pass | pass | pass | **fail**: in owner-full-record-list-light-1280, "Doulas on this birth" sits 65px above its first row (696 to 761) but 38px below the rule before it (658 to 696). "When a Doula cannot be reached" is the same (1098 to 1163 against 1047 to 1098). Each heading sits nearer the group above than its own, and "Change days" takes a row of its own at the far right. | pass |
| Birth outcome | pass | pass | pass | pass | pass |
| Contract | pass | pass | pass | pass | pass |
| Visits | pass | **fail**: a body link in a pane ("Last Visit: …") is weight 600 here, against 400 on the Client record and 500 on the Invoices list (reads §12 "differences") | pass | pass | pass |
| Care Plan | pass | pass | pass | pass | pass |
| Birth Plan | pass | pass | pass | pass | pass |
| Invoices | pass | pass | pass | pass | pass |
| Offers | pass | pass | pass | pass | pass |
| Doula fees | pass | pass | pass | pass | pass |
| Messages | pass | pass | pass | pass | pass |
| Activity | pass | pass | pass | pass | pass |
| Details | pass | **fail**: the email link has the same 600-weight body link (reads §12) | pass | pass | pass |

| Dimension | 0–4 | Failed checks | Evidence |
| --- | --- | --- | --- |
| C1 Specificity | 4 | none | Domain-born elements: the Pregnancy cell with its 42-week line, "Nobody on call now… Bethany covers until 10:00am", a Birth Plan folded into its parts. Nothing from the Refuse list (the 2px current-line rule is a nav indicator, not a colored card stripe). |
| C2 Typography | 3 | "Same role, same style on every Staff screen": the body link in a pane is 600 / 400 / 500 across the Engagement record, the Client record and the Invoices list (reads §12, light and dark). | Hanken Grotesk is self-hosted. Few steps. The measure is 65ch (`--measure`). Nothing overflows at 320 (reads §9). |
| C3 Color and surface | 4 | none | reads §13: caret and selection are tinted, the scrollbar is thin with a stable gutter, the underline offset is 3.58px, and the focus ring contrast is 9.07 (light) and 9.13 (dark). From tokens.css: warning text is oklch(45% .15 85) on the near-white surface (about 5.6:1) and oklch(72% .15 85) on rgb(19 26 36) (about 8:1). Secondary text is 40% and 80% L. |
| C4 Rhythm | 3 | Spacing groups what belongs together: the On call pane's h3s sit farther from their own rows than from the group above (shot measured above). | 1280 alignment: the list top and pane heading share y=351. Pane blocks share left 286 and the 663 right edge (my 1440 frame). Each job fills the first screen at 1280 and 375 (8a/8b, apart from the Messages scroll in usability 8a). |
| C5 Signature | 4 | none | The activity ledger is the one signature (surface brief FORM). No ornament, and status is shown by marks only on the lines. |

**Total: 18/20.**

## 4. Findings (ranked by harm to a person's job)

1. **The On call line says something untrue** (T8, 4f, and Priya's walk). On call, Camille, at every width: the name is "On call, Nobody on call today", the pane says "Nobody on call now: … until 10:00am", and the Practice's On call list says "Tonight: nobody". Priya, in a corridor, cannot tell which is true. Fix: derive the line's name from the same sentence as the pane's first line ("On call, nobody on call until 10:00am"), and use one word (now or tonight) everywhere for the same fact.
2. **The name scrolls off when Messages is picked after another line** (8a). Messages, Camille, 1280×800: after Birth Plan then Visits, picking Messages leaves scrollY 312 and the h1 at −153. The reply row's focus or scroll-to-newest runs before the pane's own scroll reset. Fix: when Messages is the picked line, scroll the newest Message into view inside the pane's bounds with `preventScroll`, or reset to the pane top first and only scroll if the newest Message is below the fold. Then assert in the walk that the h1 top stays ≥ 0 after every line in sequence.
3. **Terms the walkers had to ask about** (10d). All panes, all Clients. "time out of reach" against "cannot be reached" (On call, and the On call list's "Record a time you cannot be reached"); "Care phase" and "Mark care complete"; "Void" against "Write off" with "Both mean…" placed before the buttons it explains (Invoices, Dee 1280); "Contractor" in the Offer dialog; "Not paid since Dec 12" (Doula fees); "Portal invite: Accepted" (Details). Fix: one term for a Coverage gap everywhere, recorded in GLOSSARY.md as its Staff wording. Put the Void and Write off line after the two buttons ("Void if… Write off if…"). Say "Doula outside the Practice" for contractor. Write "Not paid yet, owed since Dec 12". Write "Client portal: invite accepted".
4. **Labels outside GLOSSARY** (2a). On call pane, Camille: "time out of reach" is not GLOSSARY's "Coverage gap", and "Care phase" has no entry. Fix: add the Staff-facing words to GLOSSARY.md (a "Staff says" line), or rename to the recorded term.
5. **Create Invoice and the billing question can't be checked on the named Clients** (3b, 6c). Invoices, Camille and Imani, 1280: both are fully billed, so "Create Invoice" and the billing Change are not drawn, and the third figure reads "$0.00 left to bill". Fix: either seed a Client with unbilled money for the rubric's Invoices checks, or say why in the third cell ("Everything on the $950.00 fee is billed") and amend 6c. As it stands no grader can pass these.
6. **Care Plan page is 1803px at 1440×900** (8c). Care Plan, Camille: 3px over the cap. Fix: tighten the part-heading top margin or the gap between question rows by one spacing step; the page then fits 1800.
7. **Add a Visit: Priya's typed date was silently lost** (not a rubric letter; T3 adjacent). Visits, Camille, 375: the `datetime-local` year segment took 6 digits and the value stayed empty, with no error until Save. Fix: separate Day/Month/Year fields as the due-date dialog already uses (GOV.UK date input).
8. **Craft C4: the On call pane's h3 spacing** (On call, Camille, 1280/375). Each h3 is 65px above its rows and 38px below the previous rule. Fix: put the h3 inside its group's stack with the group's (smaller) gap, and the section gap above it. Put "Change days" at the end of the row it acts on rather than on its own line.
9. **Craft C2: body link weight differs by screen** (Visits "Last Visit" link, Details email link, all widths). It is 600 here, 400 on the Client record and 500 on the Invoices list. Fix: one link token weight across the three screens.
10. Minor, no letter: the Invoices row carets are all named "Details", and "Void" and "Write off" don't name their Invoice (Invoices, Camille and Imani). Fix: "Details for INV-0036" and "Void INV-0003". Ingrid, Odalys and Talia show no Due cell and no "Give the due date" while Imogen does (strip, 1280). Check whether that is a deliberate rule for their kind of work, and if not, draw it.

## 5. Expected and missing: marked against the Category baseline

| # | Expected (source) | Verdict | Note |
| --- | --- | --- | --- |
| 1 | Previous / next record (Linear, Gmail, Stripe) | Declined, row 17: "no job on record; Back returns to the list" | Holds for now. Renata works Client by Client from the Overview's marks and Back keeps the filter (3a passes). A Linear-trained owner will reach for J/K, but nothing in the persona records shows her triaging by walking through records one after another. |
| 2 | Breadcrumb back to the list (Stripe, GOV.UK Back, Linear) | Declined, row 21b, "the decline holds only if 3a passes" | 3a passes (acts §8), so the decline holds. At 375 the "← Millie Boyd" back link does the local job. |
| 3 | Copy link / ID (Linear, Stripe) | Declined, rows 14 and 15: "no job on record; the address bar holds it" | Holds: each section is a hash address. |
| 4 | Overflow "More actions" menu (Stripe, Linear) | Declined, row 28 | Holds. Every act sits beside its fact, and a menu would add a press. |
| 5 | Keyboard shortcuts / command menu (Linear, Stripe) | Declined, row 16 (#2956, the founder: WCAG 2.1.4 and no persona asks) | Holds for v1. |
| 6 | Internal note or comment with @mention (Linear, HubSpot, SimplePractice) | Partly built, row 29 (Care Plan as Staff-only notes, Visit notes). @mention is **not in the baseline**. | A colleague handoff ("Bethany, read this before tonight") has no addressed channel on the record. Worth a row. |
| 7 | Tasks / reminders on the record (HubSpot, Salesforce) | Declined, row 31 (asked of three personas 2026-12-12; the marks carry derived state) | Holds. Dee did ask for "send her a reminder" on an overdue bill (walk-dee.md:252). That is a chase act for the Invoice, not a task list, and it is not in the baseline. |
| 8 | Files / attachments (SimplePractice, HubSpot) | Declined, row 30 (no persona names one; files come as Message attachments) | Holds. |
| 9 | Text search in Activity (Stripe, Linear) | Not in the baseline. Row 9b built filter by kind. | The kind filter met T6 in 2 presses, so there is no gap on the jobs. |
| 10 | Follow / subscribe (Linear, GitHub) | Not in the baseline | Notifications come through the Overview. No job on record that I saw. |
| 11 | Edit the Client's contact details from the screen (Stripe) | Built: Details "Add Morgan's details" goes to the Client's details flow (Lena walk G7-22) | The flow has only "← Back", with no Cancel (Lena). It is off this route. |
| 12 | Text (SMS) the Client (Jane, SimplePractice) | Not in the baseline. Row 27 built the `tel:` link and the Messages thread. | A doula in a corridor calls or messages. SMS is a channel decision, not a screen gap. |

None of these is a missing convention I would fail 4e on; every decline I read holds for a reader those products trained.

