# Grader A, round 4, Engagement record

**Usability 37/40. Craft 20/20.**

Live readings were taken in a same-origin iframe in my own tab (Renata, Chrome in dark scheme). Each reading gives the frame's `innerWidth × innerHeight`. Everything else comes from `evidence/reads.json`, `evidence/acts.json` (I read them as JSON, not the rendered .md) and the three walk logs. Light-theme and forced-colors readings come from `tokens.css` and the walk shots, and each says so. I hit the 45-minute budget, so a few checks rest on the pack alone; I say which. No tool failed in my session.

## 1. Usability

| # | 0–4 | Failed checks | Evidence for passes |
| --- | --- | --- | --- |
| 1 Visibility | 4 | none | 1a: reads §14, warm navigation from the Client record. h1 "Millie Boyd" at 300ms, the strip drawn, 11 lines, 9 pane bars, list top, pane heading top and last line moved 0 at 1280×800, 768, 375×740 and 320×640. Record read held: 11 line placeholders and the strip pending. Marks held 1 and landed 2, moving nothing. 1b: reads §3. Camille "Care Active / Pregnancy 37 weeks, On call since Dec 11, Due Jan 1, 2027 / Doulas"; Tamsin "No Doula yet / Put a Doula on"; Imogen "Due: No due date, Give the due date" and no Pregnancy cell; Imani "Born … 3 weeks postpartum". At 375 the on-call words are not drawn (reads §5 header). 1c/1c': live 1280×800, On call is the first line and the pane's first line reads "Nobody on call from 6:00pm: Priya Raman cannot be reached until Sun Dec 13, 10:00am." with the amber mark. The strip has no copy of it. 1d: reads §6 pairs, the next Visit from the Visits read (Camille and Morgan Calloway) and Owed from the invoice items. 1e: reads §7, 0 errors on 16 states × 4 widths. |
| 2 Real world | 4 | none | 2a: live find on Camille, all panes mounted plus every aria-label: 0 "engagement". 2b: 37 / 36 / 28 weeks, none for Imani, Mira and Imogen (reads §3). 2c: acts §9, "Today / Nov 21 / Oct 10" headings with 5 of 5 times in `<time datetime>` and a -05:00 offset. 2e: live, Grace "Draft, done Dec 12 by Renata Alvarez / Sent, done … / Not opened yet / Signed, not yet / Waiting for Grace"; lines "Contract, Draft, not sent" (Odalys, Talia) and "Contract, Void requested" (Imani). |
| 3 Control | 3 | **3b**: "Create Invoice" (Imani, Dee) opens no form and has no Cancel. One press POSTs `/contract/invoices` with body `{}` (acts §1, "Create Invoice (Imani, Dee)": `sentOnOpen` POST, `hasCancel: false`). The rubric lists it among the Invoices forms that must have a Cancel. | 3a: acts §8. The Clients list with "Who owe money" in the address and "Boyd" applied, then the Client record, Care, 3 sections, then 5 Backs = k+2, landing on `?owes=true` with "Name: Boyd" kept. On call and Contracts: k+1. 3b, every other form: open, Cancel and Escape return focus to the opener and leave the page unchanged (acts §1, §1b). 3c: the Birth Plan page's "Millie" link goes to `#birth-plan`, which opens. 3e: `aria-current="page"` on Clients (live), and no back link above the name. |
| 4 Consistency | 4 | none | 4a: Invoices table 650 = max-content 622 + 28 at 1440×900. Other blocks at 650 (measure), Visits and Care Plan at 900 (exempt). The Activity stack is 899 but its rows end at the 650 measure (walk shot). 4b: reads §8, split 1359 and 1207 (two columns), 720, 598 (640, standing in for 200% zoom), 333 and 278 (list alone), against 50rem = 800px. 4c: `EngagementScreen.svelte`'s grids are `.details-split`, `.who-card` and so on, none on the list. 4d/4d': warning triangle amber, overdue red circle, "Owed" neutral Badge (walk shot invoices-dark-1280); Offers and fees are cards. 4e: see §5. 4f: T8 passes. 4g: T9 passes. 4h: reads §9, 0 overflow at 375×740 and 320×640. Clipped text is only `clip: rect(0)` visually-hidden labels (checked live 375×740: the Care Plan pencil labels are 44×44 buttons). The smallest target is "Read the terms" at 299×25, 24px or more. |
| 5 Error prevention | 4 | none | 5a: End care asks in a dialog (Camille: "End care for Millie Boyd?" gated on recording the outcome first; live on Imani 1280×800: "End care for Imani Brooks?" with "End care" and "Cancel", and Cancel closed it with nothing changed). Take off, Void this Contract, Withdraw, gap Clear, and Invoice Void and Write off (Imani and Camille) each disclose a heading that asks, with no request sent before the confirm (acts §1 summary). The top row holds only "Message the Client" and the phone. 5b: Priya's drawn strip acts (End care, due date Change) are hers in source (`transition.go:79-85`, `due_date.go:76`). She has no Offers line. 5c: T7 passes. |
| 6 Recognition | 4 | none | 6a: reads §1. Camille: On call and Messages amber only. Imani: Contract amber and Invoices red. Tamsin: On call amber. Odalys: Contract amber only. Grace: none. 6b: the top row is Message and phone; strip acts open dialogs; "Add a Visit" sits beside "Coming up". 6c: live 1280×800, every pane's first line as the table asks (On call ×2, Jamie's statement and "Recorded Dec 12 by Renata Alvarez", Camille's question, Grace's steps, Visits "Coming up / Add a Visit", Care Plan "Only Staff see this; Millie never does. Last changed …", Birth Plan's three facts, Imani "Owed / Billed / Left to bill / Create Invoice", Tamsin "1 Offer open, sent Dec 12. / Offer this work", Reese "Owed to Lena Vasquez since Dec 12", Messages "Unanswered since Sat Dec 12, 1:50pm.", Activity filter then "Today", Details card). 6d: reads §2. Tamsin's marked On call is second, above every empty line. After an outcome On call sits just before Activity, and Details is last. |
| 7 Efficiency | 4 | none | T1 to T5 pass (§2). 7f: acts §1 summary, each ≤ 2 presses with focus on the h3 heading (gap form, Change the Draft Contract), in the field (Care Plan Add textarea, birth-outcome radio) or on the dialog's first field (Offer this work, Mark fee paid). The email link takes 2. 320/200%: no overflow (reads §7, §8 split). |
| 8 Minimalism | 3 | **8e**: Ingrid's empty Contract at 375×740 is heading + a 2-line sentence + two stacked 44px Buttons ("Invite Ingrid to sign in", "Create a Draft Contract"). Heading top 436 to last Button bottom 650, so more than heading plus 2 line boxes (live 375×740; shot `owner-empty-contract-light-375.png`). It passes at 1280 (one line and one row of Buttons). | 8a: reads §8/§17, every pane's heading, first line and first row bottom ≤ 630 at 1280×800, and after each line in turn scrollY 0 with the h1 on screen. 8b: reads §10a, Priya 375×740, On call line bottom 471 and Birth Plan 515. 8c: Care Plan 1708 at 1440×900, under 1800. 8d: live 375×740, the "Comfort and pain relief" part runs 66–479 (413px, one screen) and the other parts are closed. 8f: Void link at the end; Imani's Void sits beside Decline. 8g: no fact repeated, list 208px. 8h: Priya 375, three decisions: top-row moves (Message and Call, one list), strip rows with their acts (End care and due Change, one group), section list (one). 8i: Priya's 10 lines, bottom 746 at 1280×800. |
| 9 Recovery | 4 | none | 9a: T10 passes. 9b: acts §6, all nine forms keep what was typed (`typedKept: true`), ErrorSummary focused (`focusIsTheBox`) with a link to the field and the field described. The 403 Notice takes focus. 9c: acts §7, rows kept (68, 48 and 30), and "Something went wrong on our side." or "We could not reach the service…" with "Try again" in place of the button. |
| 10 Help | 3 | **10d**: walkers asked the meaning of terms on this page. Dee: "Void" vs "Write off", "Reverse payment" vs "Refund payment", "General area" (Offer dialog), "Start care"/"End care … I don't know when I'm meant to press them" (walk-dee.md:186-190). Priya: "Care … 'End care'", "Left to bill", "Not yet scheduled" (walk-priya.md:277-283). Lena: "Care Plan" vs "Birth Plan", "Void", "written off", "Owner or Admin" (walk-lena.md:233-239). | 10a: T6 passes. 10b: live 1280×800, Grace On call "On call starts Tue Feb 9, 2027, at 37 weeks."; Imogen "No due date yet… Give the due date"; Ingrid "No Contract yet…", "No Visits yet. / Add a Visit", "No Messages yet. Ingrid has not set up Client sign-in yet. / Invite Ingrid to sign in"; Grace "The Care Plan is not started yet. / Start the Care Plan", "The Birth Plan is not started yet. / Start the Birth Plan", "Invoices start once Grace signs the Contract.", "Nobody has been offered this work yet. / Offer this work"; Imani "No Birth Plan. This is postpartum care."; Mira "No Birth Plan. The birth outcome is recorded."; Erased Client "the Client was erased, so nobody can be invited". 10c: the void text "Voiding ends this Contract for good. Nothing more can be invoiced …" (walk-dee.md:64). |

**Total: 4+4+3+4+4+4+4+3+4+3 = 37/40.**

## 2. Tasks

| Task | Result | Actions | Evidence |
| --- | --- | --- | --- |
| T1 | pass | 2 | Live 375×740: "Comfort and pain relief" pressed, the answer "No epidural unless I ask twice. Nitrous if it is offered." at 370–420 (whole on screen). "Print or save as a PDF" and "Change the Birth Plan" are in the pane. In Priya's session the Birth Plan line's bottom is 515 at 375×740 and 586 at 320×640 (reads §10a). Priya's walk also found it (her 7 acts include reaching the record through the Client page). |
| T2 | pass | 0 | reads §1 marks exactly as listed for five Clients; the strip's three facts at 1280×800 untruncated. Also read live on Camille. |
| T3 | pass | 2 | acts §5: Visits line, then the Nov 28 entry at 685 with its Change one scroll away; Change puts focus in the "Notes" textarea. Add a Visit is 2, with focus on h4 "Add a Visit". Priya's walk: saved in place, "Visit saved" took focus, and a new Thu Dec 17 Visit appeared under "Coming up" with no reload (walk-priya.md:122-153). |
| T4 | pass | 1 | acts §5: "Message the Client" puts focus in "Message Millie" (684–728) with the newest Message at 527–670, both inside 740. Line before: "Messages, Unanswered since today" plus the mark. acts §14 (real 201) and Priya's walk: after sending, the line is "Messages" with no mark, the bubble is at the bottom, and the field emptied and kept focus. |
| T5 | pass | 1 / 2 | Dee's walk: the Invoices line shows "Owed $750.00 Due Dec 26" first. Details caret, then "Record payment" in the dialog. After the save the dialog is gone; Owed shows $0.00, the row "Paid Dec 12 Check", and a focused banner (walk-dee.md:27-52). Void this Contract asks first (goal 4). |
| T6 | pass | 2 each | acts §9: "Contract and money" gives "Oct 10 Contract sent, Renata Alvarez 10:30am"; "Doulas and on call" gives "Doula added: Bethany Kroll, Renata Alvarez 1:03pm" and "Time a Doula cannot be reached recorded, Renata Alvarez 1:03pm". The requests are `?kind=money` and `?kind=doulas` (BFF). Load more works in place. |
| T7 | pass | n/a | acts §12: every act drawn for Lena answers 400 (granted); every act not drawn answers 403. reads §10c: Camille's address gives Lena 404 "Page not found", and her responses hold no money. Her fee, terms and "Paid $450.00 on Dec 12, 2026, by check" are on the Contract pane (walk-lena.md:51-63). |
| T8 | pass | n/a | reads §1: h1 "Millie Boyd", nav named "Millie Boyd", one h2. Lines "On call, Nobody tonight", "Messages, Unanswered since today", "Invoices, $600.00 overdue since Nov 30", "Contract, Void requested", "On call, no Doula on this work"; unmarked lines carry their bare names. Tel link: "Call Millie Boyd, (585) 555-0142". Changes are named "Change the due date" and "Change the Doulas". |
| T9 | pass | 7 | reads §10b, Renata: Message the Client, Call…, End care, Change the due date, Change the Doulas, On call line, Birth Plan line = 7, each with a 2px ring and `focus-visible`. Priya: 6. acts §13: nothing under the docked row at 375 or 1280. |
| T10 | pass | n/a | reads §5: each of 11 pane reads refused shows "We could not load the …" with "Try again", and the line reads "{Section}, could not be read" with the red circle (On call keeps "Nobody tonight"; its pane says "We could not load who is on call."). Other lines and panes stand, with no "Nothing owed" or zero. The record's own read refused shows "You cannot view this … Go to your Practice overview". |

## 3. Craft

Grid (1280 and 375, dark and light from the walk shots; live dark readings at 1280×800 and 375×740):

| Pane (Client) | C1 | C2 | C3 | C4 | C5 |
| --- | --- | --- | --- | --- | --- |
| Header and list (Camille) | pass | pass | pass | pass | pass |
| On call (Camille) | pass | pass | pass | pass | pass |
| Birth outcome (Camille) | pass | pass | pass | pass | pass |
| Contract (Imani; Grace live) | pass | pass | pass | pass | pass |
| Visits (Camille) | pass | pass | pass | pass | pass |
| Care Plan (Camille) | pass | pass | pass | pass | pass |
| Birth Plan (Camille) | pass | pass | pass | pass | pass |
| Invoices (Camille, Imani) | pass | pass | pass | pass | pass |
| Offers (Tamsin) | pass | pass | pass | pass | pass |
| Doula fees (Morgan Grier shots; Reese live) | pass | pass | pass | pass | pass |
| Messages (Camille) | pass | pass | pass | pass | pass |
| Activity (Camille) | pass | pass | pass | pass | pass |
| Details (Camille) | pass | pass | pass | pass | pass |

| Dim | 0–4 | Failed | Evidence |
| --- | --- | --- | --- |
| C1 | 4 | none | Domain-only elements: the Pregnancy cell's 42-week rule, tonight's on-call answer with a cover Button, the Birth Plan folded into its parts, Client and Staff Message bubbles. The current line's 2px inline-start bar is earned by DESIGN.md:316 (the Refuse list's border-left is a default, not a ban). No eyebrows, gradient text or hero metrics; the Invoices figures are `RecordFacts` ruled facts. |
| C2 | 4 | none | Hanken Grotesk is self-hosted (`document.fonts`: Hanken Grotesk 400 and 600 loaded; h1 at 34.96px, 600, -0.63px tracking). Invoices cells and figures use `tabular-nums` (live), and money is right-aligned in the table. Prose is at 650px (65ch). reads §12: the same roles match on the Client record. The Invoices list runs 17.773 vs 17.9px, a fluid-step difference, noted but not failed. |
| C3 | 4 | none | Contrast from `tokens.css` (computed): light secondary text 8.99:1, light warning 7.27:1, dark secondary text 9.40:1, dark warning 6.95:1. Focus ring 9.07 light and 9.13 dark (reads §13). Caret, thin themed scrollbar, selection fill and 3.58px underline offset are all themed in both modes. The Offers status strip tints its text from its hue. |
| C4 | 4 | none | One left edge at 281 for heading icon, strip and table (reads §8 `strip.left` = `firstLabelTextLeft` = 281). Related < group < section in the shots (On call: row 8, group rules, section headings). Each pane's first rows sit inside the 800 first screen. Notes: two `firstRowInPane` readings start at 262 (Birth Plan, Invoices), an unseen wrapper, nothing drawn off the edge in the shots. Invoices and Contract leave about 300px empty to the right at 1280, which is the committed measure. |
| C5 | 4 | none | DESIGN.md:171 and :288 name the activity ledger as the one signature, drawn on Activity only. One motion moment: the Birth Plan part scrolling to the top, immediate under reduced motion (DESIGN.md:320). Nothing ornamental. |

**Total: 20/20.**

## 4. Findings, ranked by harm to a person's job

1. **10d, terms walkers asked about** (every pane; all widths; Dee on Camille and Imani, Priya on Camille, Lena on Morgan Grier). Dee hesitates on Void vs Write off and Refund vs Reverse. Two walkers did not know when "Start care"/"End care" applies. "Left to bill", "Not yet scheduled" and "General area" stopped readers. Fixes:
   - Put one hint line under each of Refund and Reverse in the dialog that opens them.
   - In the strip's End care dialog and as the Care cell's hint, say "End care: when your last postpartum Visit is done".
   - Rename the unscheduled Visit row "No date yet".
   - Give "General area" the hint "Shown to the Doula instead of the address".
   - Rename "Left to bill" "Not invoiced yet", or add "of the fee not yet on an Invoice".
   - Put Lena's "Care Plan vs Birth Plan" in each pane's first line ("Staff notes" vs "the Client's wishes"). The Care Plan's line already says "Only Staff see this".
2. **3b, Create Invoice** (Invoices; Imani; 1280, Dee). One press creates the Invoice (`POST …/contract/invoices`) with no form and no Cancel. A mis-press creates a bill that then needs a Void. Fix: make "Create Invoice" open the billing form (amount and due day, already built as the "Change" form) with "Create Invoice" and "Cancel" inside it. Or, if the founder decided a one-press create, record that against 3b's list.
3. **8e, empty Contract at 375** (Contract; Ingrid Larsen; 375×740). Heading, a 2-line sentence and two stacked Buttons take 214px. Fix: drop "Invite the Client to sign in first." where "Invite Ingrid to sign in" already says it, and let the two Buttons share a cluster row that wraps only below their combined width. The sentence also contradicts the "Create a Draft Contract" Button beside it, which suggests inviting is not required first.

Not failed, noted:
- Priya reads money she never acts on (Owed, the fee, both Invoices) and asks whether she should (walk-priya.md:255-264). The BFF serves it, so 5b holds. This belongs to ADR-0008, not this rubric.
- Lena reads another Doula's private unreachable reason. This is ADR-0008's call.
- "On call, Nobody tonight" has a capital N mid-name.
- At 1280, "Offer this work" shows a visible gap between "ff" and "er" in the light shot (`owner-no-doula-six-offers-long-note-offers-light-1280.png`). Check the Button's letter-spacing and ligature settings.

## 5. Expected and missing (written before reading the surface brief)

Written after reading only the grader brief and the rubric's jobs, and after looking at Camille (Millie Boyd)'s record live at 1280×800 (frame) and at the walk shot `owner-full-record-list-light-1280.png`.

1. **A way up to the Client's own record from the header**, as a breadcrumb or the name as a link. The h1 "Millie Boyd" is plain text. Source: Stripe Dashboard (Customer > Payment breadcrumb), Linear (Team > Issue), GOV.UK "Back link".
   - **Declined** (baseline 21b, breadcrumbs: "the decline holds only if 3a passes"). 3a passes. Also **built** in another place: Details carries "View Client". The decline holds for a Stripe-trained reader, though the link is one pane away rather than in the header.
2. **Copy the phone or email in one press.** Source: Stripe Dashboard copy buttons.
   - **Not in the baseline** (row 15 covers only the record's link and ID). Minor; a `tel:` and a `mailto:` exist.
3. **One overflow "More actions" menu.** Source: Stripe customer "Actions", Linear "…".
   - **Declined** (row 28: "a menu puts each act behind a disclosure, two actions where there is one"). The decline holds; each act sits beside its fact.
4. **Next and previous record.** Source: Linear j/k, Gmail.
   - **Declined** (row 17: "no job on record; Back returns to the list"). It holds; 3a passes.
5. **Keyboard shortcuts or a command menu.** Source: Linear Cmd-K, GitHub.
   - **Declined** (row 16, #2956: "no persona asks for one on record … WCAG 2.1.4"). It holds.
6. **A free internal Staff note.** Source: HubSpot or Stripe "Notes", SimplePractice.
   - **Built** (row 29: the Care Plan, "Only Staff see this; Millie never does.").
7. **Files on the record.** Source: SimplePractice and Jane client files.
   - **Declined** (row 30: "no persona names a file a Staff member uploads to the record"; files arrive as Message attachments). It holds.
8. **The Client's email in the header beside the phone.** Source: Stripe customer header.
   - **Built in Details only** (row 27: the header holds the phone; email in the Details card). It holds: the phone is the corridor job, and the email is 2 actions away (7f).
9. **Tasks or reminders on the record.** Source: HubSpot tasks, Jane.
   - **Declined** (row 31: "the list's marks and the Overview already do the job"). It holds, but Dee asked for "Send a reminder" beside an overdue Invoice. Row 34 has ticketed that, so it is not counted here.
10. **Search inside a long thread or Activity.** Source: Intercom and Slack conversation search, Linear.
    - **Not in the baseline.** The kind filter covers T6; there is no text search. Minor for tens of rows.

From me for 4e: no missing convention and no unsound decline. Items 2 and 10 are absent from the baseline, but neither is a convention whose absence would trip a reader of this category.
