# Grader A, round 3 (second climb), Engagement record

**Usability 34/40. Craft 17/20.**

Grader notes: Claude in Chrome, own tab, signed in as Renata, never resized. Tab viewport 1568×726. Every width reading is from a same-origin iframe; its `innerWidth × innerHeight` is given with the reading. Dark/light and forced colors are judged from the walk shots and source, never set live. No tool failed in my session (one `javascript_tool` result came back "[BLOCKED: Cookie/query string data]"; I re-read the same value as numbers only). Nothing was saved. I opened the Imani billing question's "Change" and closed it again with the same button.

## 5. Expected and missing (written first, before the surface brief)

Written from this grader brief, the rubric's jobs and a look at Camille (Millie Boyd)'s record in the full tab. Each item is something I expected and could not find, with the product that taught the expectation. The verdict after each comes from the brief's Category baseline, read afterwards.

1. **Previous / next record without going back to the list.** Taught by Linear's issue view (`j`/`k`), Gmail's older/newer and HubSpot's record arrows. **Declined** (row 17, "no job on record"). The decline holds: a reader moves between the record's sections, not between Clients, and Back returns to the list with its filter kept (3a passed). A Linear-trained Owner will still reach for it.
2. **Keyboard shortcuts or a command menu.** Taught by Linear's `Cmd-K` and Stripe's `/` search. **Declined** (row 16, #2956). The founder's reason: "no keyboard shortcuts in v1… WCAG 2.1.4 would need a setting." The decline holds.
3. **A breadcrumb or back link.** Taught by Stripe's "Customers > name" breadcrumb and GOV.UK's Back link. **Declined** (row 21b). The decline is conditional on 3a, and 3a passes (k+2 and k+1 Backs, acts §8), so it holds.
4. **The name in the header as a link to the Client record.** Taught by Stripe's payment page, which links the customer, and HubSpot's deal header. **Not in the baseline.** The only way to the Client record is "View Client" inside Details.
5. **The Client's email beside the phone in the header.** Taught by the Stripe customer header and the HubSpot contact header. **Not in the baseline.** Row 27 builds the phone link in the header and puts the email in Details only.
6. **Search or find across the record's history.** Taught by HubSpot's timeline search. **Not in the baseline.** Row 9b builds the kind filter, not text search.
7. **One timeline with Messages and Visits among the audit entries.** Taught by the HubSpot and Salesforce activity timelines. **Not in the baseline** as a merged view. Row 20 puts money on the timeline; Visit events appear, but Messages do not.
8. **A Files section.** Taught by HubSpot Attachments and Practice Better / Dubsado client Files. **Declined** (row 30, #3006, personas asked). The decline holds.
9. **Tasks or reminders on the record.** Taught by HubSpot Tasks and Practice Better to-dos. **Declined** (row 31). The decline holds: the marks carry the derived states.
10. **Marking a thread handled without replying.** Taught by Front and Help Scout "Mark done" and Intercom "Close". **Not in the baseline.** Row 8 builds "unanswered" only. Priya's walk wanted the opposite as well: her one reply cleared the flag although her reply did not answer the newer "tightenings" question (walk-priya.md:95).
11. **On an Invoice: "Send reminder" and "Download PDF".** Taught by Stripe Invoices. **Not in the baseline.** Dee reached for the reminder on her own: "there's no 'send a reminder' button, only pay, void or write off" (walk-dee.md:163). **I name this as a missing convention under 4e.**
12. **Structured birth place and support person** (hospital or birth center, partner, emergency contact) as facts. Taught by the intake templates in doula CRMs (Practice Better, Dubsado). **Not in the baseline.** Row 29 makes the Care Plan prose the place, and partner and hospital live there as prose.
13. **A record-level overflow ("…") menu.** Taught by Stripe's customer "Actions" and Linear's "…". **Declined** (row 28, D9). The decline holds: every act sits beside its fact.

## 1. Usability

| # | Score | Failed checks | Evidence for passes |
| --- | --- | --- | --- |
| 1 Visibility | 3 | **1a**: "nothing moves more than 4px as each read lands." At 375×740, with the record's own read held, the list's top and the last line's bottom move **−52px** when the read lands (reads §14, `movedByLanding: {listTop: -52, lastLineBottom: -52}`). | 1a otherwise: h1 at 300ms, pane bars, 0px moves at 1280×800, and marks land without moving anything (§14). 1b: strips on six Clients (reads §3): Tamsin "No Doula yet"; Imogen "Due: No due date, Give the due date"; Imani "Born Nov 21, 2026, 3 weeks postpartum". 1c: On call's first line on arrival at 1280×800, h2 bottom 388, the answer at 492 (my iframe, 1280×800). 1c': amber mark on the On call line, none in the strip. 1d: reads §6, drawn values match the responses (Owed 60000 → $600.00). 1e: 32 states, `errors: []` (§7). |
| 2 Match | 3 | **2a**: "every label is a GLOSSARY term…". The founder's F1 renamed "Portal invite" to "Client sign-in", but the same record still names it the old way: Grace's Messages pane says "The thread opens once Grace has accepted the portal invite." (live, Grace, 1280 iframe; `EngagementScreen.svelte:741`), the Contract block says the same (`:769`), and a Button is labeled "Send portal invite" (`:2170`). | No "Engagement" in Grace's text or accessible names (live find: false). 2b: 37 / 36 / 28 weeks; nothing for Imani, Mira or Imogen (§3). 2c: day headings Today / Monday / Nov 28 / Oct 18, and 5 of 5 times in `<time datetime>` (acts §9). 2e: Contract steps with day and who; Grace "Waiting for"; "Contract, Draft, not sent" and "Contract, Void requested" (§1). |
| 3 Control | 3 | **3b**: "every in-place form… has a Cancel… and its Cancel returns focus." Imani's billing question ("due Jan 11, 2027 · Change") opens an Amount and a due-date form under the figures with **no Cancel**, and **focus stays on the opener "Change"** (acts.md:2727-2804 `hasCancel: false`; confirmed live on Imani: activeElement BUTTON "Change"; the visible buttons are only Change, Create Invoice and Change). Pressing "Change" again is the only way to close it. The pack's note that "it has Cancel" (evidence-pack.md:51) is wrong. | 3a: Clients list with Apply → k=3 → 5 Backs, filter and name kept; On call and Contracts k+1 (acts §8). 3b: every other listed form has Cancel and focus back on its opener (acts §1). 3c: "← Millie" returns to `#birth-plan`. 3e: top bar `aria-current` (acts §8). |
| 4 Consistency | 3 | **4e**: a missing convention. An overdue Invoice has no "Send a reminder" and no Invoice PDF (Stripe). Dee reached for the reminder herself (walk-dee.md:74, :163). The baseline does not list it, and nothing declines it. | 4a: blocks at a 650px measure at 1440 (§8). 4b: two columns at 1440 and 1280; split 720px < 800px at 768, list alone (§8 split). 4c: `sectionList` prop; the screen's grids are inner content (`EngagementScreen.svelte:3157`, `:3194`). 4d': Offers and Doula fees are cards. 4f: T8 passes. 4g: T9 passes. 4h: 0 of 1,806 overflowing (`overflow.json`); visible targets ≥ 24px (Offers "Read the terms" 25px, radios 40px; §9). |
| 5 Error prevention | 4 | none | 5a: End care and Take off are dialogs; Void, Withdraw, gap Clear, Invoice Void and Write off each ask first in place, with nothing sent before the confirm (acts §1 summaries). 5b: Priya's strip acts are granted by `refuseFactWrite` (Owner, Admin or Doula; `transition.go:79-89`). 5c: T7 passes. |
| 6 Recognition | 4 | none | 6a: exact marks on Camille, Imani, Tamsin, Odalys and Grace (§1). 6b: header moves and strip acts (§1, acts §5). 6c: every pane's first line, read live on Grace, Jamie, Mira, Imani and Camille, plus Reese's "Owed to Lena Vasquez since Dec 12" (walk-dee.md:117). 6d: orders checked against each pane's empty or filled state, live, on Camille, Grace, Imani, Mira, Jamie and Tamsin (no empty section above a filled one; On call just before Activity after an outcome). |
| 7 Flexibility | 3 | **T4** (7d): "the line's mark clears without a reload (proven by Priya's walk log)". Priya's log records the reply added, focus kept and the pane's line changing to "You answered…" (walk-priya.md:89-93). **It says nothing about the Messages line's mark.** By the rubric's rule a save clause with no walk evidence fails. | T1, T2, T3 and T5 pass (section 2). 7f: each act in ≤ 2 presses with focus where the rule puts it (acts §1 7f list). |
| 8 Aesthetic | 4 | none | 8a: in my 1280×800 iframe, every pane picked in turn keeps scrollY 0 and the h1 bottom at 201; state line and first row below 800 (On call 492, Birth Plan 513, Visits 449/630, Messages 436, Care Plan 463, Contract 500, Invoices 527, Offers 447, Birth outcome 562/759, Activity 516, Details 462/517). 8b and 8i: Priya's 375 header ends at 410, the Birth Plan line at 515, her 10-line list bottom at 746 at 1280 (§10). 8c: tallest 1708px (Care Plan, 1440×900). 8d: folds, with the answer whole at 370–420 in a 375×740 frame. 8f: Dee G4, Imani's destructive Button beside Decline. 8h: 3 decisions (top-row moves; strip acts End care and Change; section list). |
| 9 Error recovery | 4 | none | 9a: T10 passes. 9b: nine forms keep the typed values and focus the summary or Notice, which names the field (acts §6). 9c: rows kept and an alert beside the button for Visits, Messages and Activity (acts §7). |
| 10 Help | 3 | **10d**: "Any term on the page a walker asks the meaning of fails." Dee: "'Void' versus 'Write off'… I still had to stop and think", plus "Reverse payment" vs "Refund payment" (walk-dee.md:166). Priya: "Care" (status and section), "End care", "Billed / Not billed yet", "Bank transfer" (walk-priya.md:149-152). Lena: "Care", "Void" (walk-lena.md:120-122). | 10a: T6 passes. 10b: empty panes read live on Grace, Jamie, Mira and Imani ("Invoices start once Grace signs the Contract.", "Start the Care Plan", "No Birth Plan. This is postpartum care.", "No Birth Plan. The birth outcome is recorded.", "Nobody has been offered this work yet."). 10c: the void warning text (walk-dee.md:53). |

**Total: 34/40.**

## 2. Tasks

| Task | Result | Actions | Evidence |
| --- | --- | --- | --- |
| T1 | pass | 2 | Priya: "Birth Plan", then "Comfort and pain relief" (walk-priya.md:35-39). My 375×740 frame: the answer `<dd>` is at 370–420 after the second press. Print and Change sit under the plan. The Birth Plan line is on the first screen at 375×740 (bottom 515) and at 320×640 (bottom 586) (§10). |
| T2 | pass | 0 | The marks are exact on all five Clients (reads §1). The three facts are in the strip at 1280×800. |
| T3 | pass | 2 | Visits line, then the most recent past entry one scroll away; "Change" puts focus in the Notes field (acts §5). "Add a Visit" focuses its h4. Priya's save edited the entry in place, and the new Dec 17 Visit appeared under Coming up with no reload (walk-priya.md:63-77). |
| T4 | **fail** | 1 | The reach passes: one press focuses the field at 684–728, with the newest Message at 527–670 (acts §5). The save clause about the Messages line's mark clearing has no evidence in Priya's log. |
| T5 | pass | 1 / 2 | The Owed figure after the line; the Details caret then shows Record payment. The save closed the dialog and updated Owed $0.00 and the row in place (walk-dee.md:20-37). Void this Contract asks first (walk-dee.md:53). |
| T6 | pass | 2 each | Contract sent by Renata on Oct 10 (money filter). Bethany put on by Renata (doulas filter). The gap was last changed by Renata (doulas filter, and also first under All). The filters are served by the BFF (`?kind=money`, acts §9). Seed note: every entry made today reads 11:11am, so their order cannot be read from the times (walk-dee.md:142). |
| T7 | pass | n/a | Lena: her fee, terms and "Paid $450.00 on Dec 12, 2026, by check" (reads.md:8773). Camille's address gives a 404, "Page not found" (reads.md:8890-8906). Doula fees and Offers are 403. Each act drawn for her answers 400 and each act not drawn answers 403 (acts §12). |
| T8 | pass | n/a | h1 "Millie Boyd" and the nav named "Millie Boyd". One h2 plus h3s. "On call, Nobody tonight" (tonight is the uncovered time). "Invoices, $600.00 overdue since Nov 30". "Contract, Void requested". "Call Millie Boyd, (585) 555-0142" on both `tel:` links. "Change the due date" and "Change the Doulas" (reads §1). |
| T9 | pass | 7 stops | Message the Client, Call Millie Boyd…, End care, Change the due date, Change the Doulas, On call (Nobody tonight), Birth Plan (reads §10b). The 2px focus ring has 9.07 / 9.13 contrast (§13). Nothing hides under the docked row (acts §13). |
| T10 | pass | n/a | Twelve refusals: each pane says "We could not load the …" with "Try again", and its line carries "{Section}, could not be read". On call keeps "Nobody tonight" while its pane says it could not load. The record's own refusal says "You cannot view this… Go to your Practice overview" (reads §5). |

## 3. Craft

Read at 1280 and 375, dark and light, from the walk shots, plus live readings.

| Pane | C1 | C2 | C3 | C4 | C5 |
| --- | --- | --- | --- | --- | --- |
| Header and list | pass | pass | pass | pass | pass |
| On call | pass | pass | pass | pass | pass |
| Birth outcome | pass | pass | pass | pass | pass |
| Contract | pass | pass | pass | **fail**: three right edges in one pane. The step and Fee rules end at about 761px, the Download / Read Buttons run to about 868px, and the other panes' rules end at 931px (owner-full-record-contract-light-1280.png). | pass |
| Visits | pass | pass | pass | pass | pass |
| Care Plan | pass | pass | pass | pass (rows to 1179px from the 44rem container, which 4a allows) | pass |
| Birth Plan | pass | pass | pass | pass | pass |
| Invoices | pass | pass | pass | **fail**: opening the billing question reflows the three ruled figures, and "Not billed yet" drops to its own row (live, Imani, 1568 tab) | **fail**: two filled primaries in one section, "Create Invoice" and the open row's "Record payment" (owner-postpartum-live-birth-invoices-dark-375.png), against one primary per section (`govuk-alignment.md:160`) |
| Offers | pass | pass | pass | pass | pass |
| Doula fees | pass | pass | pass | pass | pass |
| Messages | pass | pass | pass | pass | pass |
| Activity | pass | pass | pass | pass | pass |
| Details | pass | pass | **fail**: the email link's underline is `text-decoration-thickness: auto` where every other link is 1px (reads.md:9691 vs :9681 and :9686) | pass | pass |

| Dim | Score | Failed checks | Evidence |
| --- | --- | --- | --- |
| C1 Specificity | 4 | none | The pregnancy cell's 42-week line; Birth outcome's loss-aware question; the On call answer with "Put Bethany on call tonight"; "Only Staff see this; Millie never does." No refuse-list scaffolds. |
| C2 Typography | 4 | none | A committed face that is not a platform sans; same roles across three screens (reads §12); money right-aligned in Offers and Invoices; prose at a 650px measure. |
| C3 Color and surface | 3 | Surfaces the page did not draw: the email link's underline thickness differs from every other link (Details). | Focus ring 9.07 / 9.13 in both themes (§13); amber means act, red means late or failed, green means paid. |
| C4 Rhythm and composition | 3 | Alignment holds to one edge: Contract's ragged right edges, and the Invoices figures reflowing when the billing question opens. | Hairline rules shared across panes; list top level with the pane heading (§8: 358/358). |
| C5 Signature and restraint | 3 | Quiet outside the signature: two primary fills compete in the Invoices pane. | DESIGN.md names the activity ledger as the signature; one motion at most. |

**Total: 17/20.**

## 4. Findings, ranked by harm to a real person's job

1. **The billing question has no Cancel, and focus stays on its opener** (3b, Invoices, Imani, 1280; acts.md:2727). Dee opens "Change" to see the amount, finds no way out but the same link, and a keyboard user is not moved into the form. **Fix:** give the form "Cancel", which closes it and returns focus to "Change", and move focus to the form's heading or its Amount field on open. Correct evidence-pack.md:51.
2. **Words walkers had to ask about** (10d, all panes; Dee on Imani's Invoice, Priya and Lena on Camille and Morgan Grier). "Void" vs "Write off", "Refund" vs "Reverse", "Care" used as both a status and a section, "Not billed yet". **Fix:** put the existing one-line explanations on the opener's own row before the press (they already exist for Void and Write off). Dee's own word "left to bill" can replace "Not billed yet". Name the Details toggle something other than "Care", for example "Birth | Postpartum work".
3. **T4's save is not proven** (7, Messages, Camille, 375). Nothing shows the Messages line's amber mark clearing after Priya's reply. **Fix:** have the next walk record the line's state after Send, or the evidence pack read `aria-label` on the line after a send. Priya also wants the newer question kept in view after a partial reply (walk-priya.md:95).
4. **The list jumps 52px when the record's read lands on a phone** (1a, header and list, Camille, 375×740, reads §14). **Fix:** reserve the strip's real height in its placeholder at narrow widths (the 1280 placeholder already matches).
5. **The retired word "portal invite" is still on the record** (2a, Messages, Grace, any width; Contract block; "Send portal invite" Button). **Fix:** use "Client sign-in" everywhere: "The thread opens once Grace has set up her sign-in." and "Invite Grace to sign in".
6. **No reminder and no PDF on an overdue Invoice** (4e, Invoices, Imani, 1280). **Fix:** add "Send a reminder" (with the last-sent day) to an open or overdue row's details, beside the Invoice's PDF, or record a decline with its reason in the baseline.
7. **Two primaries in Invoices** (craft C5, Imani, 375 and 1280). **Fix:** draw "Create Invoice" secondary while any row is open or overdue, or the row's "Record payment" secondary.
8. **The Contract pane's ragged right edges** (craft C4, Camille, 1280). **Fix:** let the steps and Fee rules run to the pane's measure (931px), as Birth Plan and On call do.
9. **The billing form reflows the figures** (craft C4, Imani, wide). **Fix:** open the form below the full three-figure strip so the strip keeps its three cells.
10. **The email link's underline thickness** (craft C3, Details, Camille). **Fix:** give the contact card's links the 1px underline token.

Below the scoring line:
- The reply field has only a placeholder as its visible label (Messages, all widths; walk-priya.md:87). The founder's M5 decision chose this, so it is not scored.
- The Birth Plan page's back link reads "← Millie" while the record says "Millie Boyd". This is consistent with the preferred name, but the record's own Back link reads "← Millie Boyd".

## 5. Expected and missing

See the top of this file. Summary: 13 items. Declined with a reason that holds: 1, 2, 3, 8, 9 and 13. Not in the baseline: 4, 5, 6, 7, 10, 11 and 12. Item 11 (Invoice reminder and PDF) is the one I count under 4e, because a walker reached for it unprompted.
