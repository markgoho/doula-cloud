# Walk log: dee (Dee Whitlock, Admin), http://dee.localhost:5273, 1280x800 iframe at desk

Walked SHA `e0dd0be3`. The walker's final report, as returned.

**Conditions.** Same-origin iframe, 1280x800 (`contentWindow.innerWidth` = 1280, innerHeight = 800). Not applied: network or CPU throttling, reduced motion, forced colors (none were asked for).

**How it was measured**
- **Timing:** `in-page` ms is the time from my last pointerdown or keydown to the last DOM change in the frame. It is read 0.5–2.5 s after the act. Clicks went to the frame's on-screen coordinates; the screenshot scale is 0.8167 of CSS px.
- **HTTP:** not captured on any act. I did not call `read_network_requests`.
- **Console:** not captured on any act.
- **Screenshots:** ids are listed per act. Only the final one was saved to disk (outside the repo; not kept). Earlier save_to_disk tries were refused by the tool.
- **Tool noise:** many tool calls first came back "repeat the identical call" from the auto-mode classifier, because other walkers' tabs were interleaving. Each was retried, and no act was doubled.
- **Concurrent walkers:** other walkers (lena, priya) were changing the same Practice data at the same time. Activity on Millie shows Priya's entries from 5:46–5:49am, and Tamsin's Offers list shows Dec 12 offers.

## Sign-in (before the goals)
- Typed the email and password and pressed Return. Saw: Overview. Timing: in-page 168 ms. Focus: BODY. Shot: ss_5298ycq7c.

## Goal 1: what Millie owes and when (2 actions)
- **A1:** Clicked "Clients" in the top nav (/clients).
  - Saw a list with the row "Millie Boyd | Birth Active · Contract signed | $750.00 owed 1 Invoice | Due Jan 1, 2027 | Bethany Kroll +1 more".
  - Timing: in-page 205 ms. Focus: BODY. Shot: ss_6080mv47e.
- **A2:** Clicked "Millie Boyd" (/clients/b9a0e7f0…).
  - Header strip: "Owed $750.00".
  - Care card: "Due Jan 1, 2027 (37 weeks)", "Contract Signed Oct 17, 2026", "Owed $750.00, due Dec 26".
  - Timing: in-page 138 ms. Focus: BODY. Shot: ss_3571d85tg.
- **Answer:** $750.00, due Dec 26. I read it on the Client page's Care card, "Owed $750.00, due Dec 26". The header only says "Owed $750.00" with no date.
- **Her:** "Due Jan 1, 2027" sits on the same card and in the list's Date column. That is the baby's due date, not the bill's, and I had to work that out.

## Goal 2: record the check (7 actions)
- **A3:** Clicked the "Birth" link on the Care card (/engagements/40383c75…).
  - The record opens on the "On call" pane: "Nobody on call tonight: Priya Raman cannot be reached until Sat Dec 12, 10:00am."
  - The header strip has no Owed figure.
  - Timing: in-page 226 ms. Shot: ss_46580x7h6.
- **A4:** Clicked "Invoices" in the side list (#invoices).
  - Saw "Owed $750.00 Due Dec 26 | Billed $1,500.00 of the $1,500.00 fee | Not billed yet $0.00".
  - Rows: "INV-0036 Dec 26 $750.00 Owed" and "INV-0001 Oct 31 $750.00 Paid Oct 18 Bank transfer".
  - Timing: in-page 4 ms. Focus: H2 "Invoices". Shot: ss_081643v9k.
- **A5:** Clicked the "Details" chevron on INV-0036.
  - Expanded: "Sent Nov 21", buttons "Record payment / Void / Write off", and the line "Both mean Millie owes nothing on it. Void if it was a mistake; write off if you will not collect it."
  - That line is cut off at the 800px fold.
  - Timing: in-page 4 ms. Focus: BUTTON "Details". Shot: ss_2704lf7lu.
- **A6:** Clicked "Record payment".
  - A dialog opened: "Record a payment of $750.00", "Date received" (prefilled 12/12/2026), "Method" (Check / Bank transfer / Cash / Other), "Note (optional)", "Continue", "Cancel".
  - There is no amount field.
  - The dialog fits wholly on screen.
  - Timing: in-page 14 ms. Focus: INPUT date "2026-12-12". Shot: ss_9907bf2g4.
- **A7:** Clicked "Check". Timing: in-page 0 ms. Focus: INPUT radio "check".
- **A8:** Clicked "Continue".
  - Review step: "Record a payment of $750.00 / Check the payment / Amount $750.00 / Method Check / Note — / Date received Dec 12, 2026", with buttons "Confirm and record / Change / Cancel".
  - Fits on screen.
  - Timing: in-page 3 ms. Focus: H4 "Check the payment". Shot: ss_6696bj3zf.
- **A9:** Clicked "Confirm and record".
  - Timing: in-page 182 ms. Focus: P with the success message. Shot: ss_9320hc0hi.
  - What the screen did, without a reload:
    - Green banner: "Payment of $750.00 recorded: check, received Dec 12, 2026."
    - Owed went from $750.00 to "$0.00", and the "Due Dec 26" line is gone. Billed is still "$1,500.00 of the $1,500.00 fee"; Not billed yet is still "$0.00".
    - The INV-0036 row now reads "Paid | Dec 12 | Check".
    - The expanded row now offers "Refund payment" and "Reverse payment" in place of Record/Void/Write off.
  - Seen later:
    - Clients list row: "Millie Boyd … $750.00 paid". It used to say "$750.00 owed 1 Invoice". Both invoices are now paid, $1,500 in total, but the list says $750.00.
    - Client page: "Owed Nothing owed".
    - Activity: "Payment recorded — Dee Whitlock 5:44am".

## Goal 3: contract signed, sent, drafted (1 action)
- **A10:** Clicked "Contract" in the side list (#contract).
  - Saw "Fee $1,500.00", then a timeline:
    - "Draft — Oct 8 by Renata Alvarez"
    - "Sent — Oct 10 by Renata Alvarez"
    - "Signed — Oct 17 as Camille Boyd"
  - Then "Download signed Contract (PDF)" and "Read the Contract text". "Void this Contract" is below the fold.
  - Timing: in-page 6 ms. Focus: H2 "Contract". Shot: ss_75999lsrq.
- **Answer:**
  - Signed Oct 17, as Camille Boyd.
  - Sent by Renata Alvarez on Oct 10.
  - First drafted by Renata Alvarez on Oct 8.
  - No year is shown on any of the steps.

## Goal 4: cancel the contract, then back out (2 actions, plus a scroll)
- Scrolled the frame to bring "Void this Contract" (a link-styled control) into view.
- **A11:** Clicked "Void this Contract".
  - It opened in place, not as a dialog: heading "Void this Contract?", then "Voiding ends this Contract for good. Nothing more can be invoiced under it, and an Invoice already raised stays as it is, owed until it is paid or written off. A new Contract starts again from a Draft."
  - Buttons: red "Void this Contract" and "Cancel".
  - Wholly on screen: the buttons sit at about y 760 of 800.
  - Timing: in-page 5 ms. Focus: H3 "Void this Contract?". Shot: ss_126151z18.
- **A12:** Clicked "Cancel".
  - The confirm closed, and the plain "Void this Contract" link is back.
  - Timing: in-page 4 ms. Shot: ss_1230u4iso.
  - **Focus went back to BUTTON "Void this Contract"**, the trigger, at frame y 715–759, which is on screen.
- **Her:** the screen never says "cancel"; it says "void". I guessed that void is the same as cancel.

## Goal 5: Imani overdue, and the invoice choices (12 actions)
- **A13:** Clicked "Clients". Timing: in-page 157 ms.
- **A14:** Clicked the Name box and typed "Imani". **A15:** Pressed Return.
  - Saw: "Showing 1 Client named "Imani"…". Row: "Imani Brooks | Postpartum Active · Contract signed | $950.00 12 days overdue | 3 weeks postpartum | Priya Raman".
  - Timing: in-page 89 ms. Focus: P with the results sentence. Shot: ss_86210rjq7.
- **A16:** Clicked "Imani Brooks".
  - Header: "Owed $950.00 12 days overdue". The Care card says the same. There is a red badge on "Care".
  - Timing: in-page 83 ms. Shot: ss_018643rls.
- **A17:** Clicked "Postpartum".
  - The record opens on Visits. Side list: Visits, Invoices (red badge), Birth outcome, Contract (warning icon), …
  - Timing: in-page 134 ms. Shot: ss_11956sadr.
- **A18:** Clicked "Invoices".
  - Saw "Owed $950.00 / $950.00 overdue since Nov 30". Row: "INV-0003 Nov 30 $950.00 Overdue", already expanded with "Sent Oct 31" and "Record payment / Void / Write off".
  - Timing: in-page 4 ms. Focus: H2 "Invoices". Shot: ss_282030vvb.
- **Answer:** $950.00, overdue since Nov 30. Read in the Invoices pane: "$950.00 overdue since Nov 30". The Client page and the list only say "12 days overdue".
- **The three choices:**
  - **A19: Record payment.**
    - Opened the dialog "Record a payment of $950.00" (Date received, Method, Note, Continue/Cancel), wholly on screen (frame y 156–644).
    - Focus: the date INPUT. Timing: in-page 10 ms. Shot: ss_3697vjnd1.
    - **A20:** Pressed Escape. The dialog closed and focus went to BUTTON "Record payment" (y 715–754, on screen). In-page 15 ms.
  - **A21: Void.**
    - In place: "Void INV-0003?" / "Imani no longer owes this. The $950.00 goes back to Not billed yet, so you can bill it again. Use this for a bill sent by mistake or for the wrong amount."
    - Buttons: "Void this Invoice" and "Cancel", at frame y 761–800, flush with the bottom edge of the screen.
    - Focus: H3 "Void INV-0003?". Timing: in-page 5 ms. Shot: ss_01902wle7.
    - **A22:** Pressed Escape. It closed and focus went to BUTTON "Void" (y 632–671). In-page 3 ms. Shot: ss_34135ir9x.
  - **A23: Write off.**
    - In place: "Write off INV-0003?" / "Imani no longer owes this, and you stop asking for it. The $950.00 stays billed: use this when you will not collect it."
    - Buttons: "Write off $950.00" and "Cancel", at the bottom edge.
    - Focus: H3 "Write off INV-0003?". Timing: in-page 5 ms. Shot: ss_4601yf350.
    - **A24:** Clicked "Cancel". Focus went to BUTTON "Write off" (y 632–671). In-page 4 ms.

## Goal 6: Imani's cancellation request (1 action)
- **A25:** Clicked "Contract", the side item with the warning icon (#contract).
  - Top of the pane: "Priya Raman asked to void this Contract", "Dec 11", and the reason "Imani moved in with her mother in Ohio after the baby came, so I will not be seeing her."
  - Then the void explanation paragraph, and buttons "Void this Contract" (red) and "Decline".
  - Below that: the contract timeline, "Draft Aug 30 by Renata Alvarez / Sent Aug 30 by Renata Alvarez / Signed Aug 31 as Imani Brooks".
  - Timing: in-page 5 ms. Focus: H2 "Contract". Shot: ss_9548yf61q.
- I did not answer it.

## Goal 7: Tamsin's offers (6 actions)
- **A26:** Clicked "Clients". In-page 185 ms.
- **A27:** Clicked "Tamsin Reyes". The Client page shows "Doula No Doula yet", "Contract Sent Dec 7, not signed". In-page 90 ms.
- **A28:** Clicked "Birth".
  - Opens on the Contract pane: "Draft Dec 7 by Renata Alvarez / Sent Dec 7 by Dee Whitlock / Not opened yet / Signed — Waiting for Tamsin".
  - Under it: "The Client was emailed a reminder today. You can send it again on Dec 13."
  - Header: "Doula No Doula yet / Put a Doula on".
  - In-page 116 ms. Shot: ss_81418bwvm.
- **A29:** Clicked "Offers".
  - Saw "1 Offer open, sent Dec 12." and the button "Offer this work". The cards:
    - "Awaiting a decision until Dec 19 — Yolanda Prieto $450.00 offered Dec 12 — Read the terms — Withdraw"
    - "Withdrawn Dec 12 — Yolanda Prieto"
    - "Declined Dec 12 — Lena Vasquez $450.00"
    - "Declined Dec 12 — Yolanda Prieto $450.00"
    - "Declined Dec 12 — Fern Okada $450.00"
    - "Expired Nov 19 — Fern Okada $450.00 offered Nov 12"
    - "Expired Nov 19 — Trish Halvorsen $450.00 offered Nov 12"
  - No card shows any words from the doula, such as a reason for declining.
  - In-page 6 ms. Focus: H2 "Offers". Shot: ss_5633wx66k.
- **A30:** Clicked "Offer this work".
  - A dialog: "Offer this work to" / "Choosing a contractor asks for the fee." / radios "Someone already at this Practice" and "Someone new, by email" / "Client's first initial" (prefilled T) / "General area" (empty) / "Due date" (01/06/2027) / "Terms" / "Send Offer" / "Cancel".
  - It sits at frame y 21–779, so it fits, with a small inner scroll (791 vs 758).
  - Focus: INPUT radio "staff". In-page 11 ms. Shot: ss_3989jac64.
- **A31:** Pressed Escape. It closed and focus went to BUTTON "Offer this work" (y 408–458). In-page 9 ms.

## Goal 8: Reese Bishop's doula fee (8 actions)
- **A32:** Clicked "Clients".
- **A33:** Clicked the Name box and typed "Bishop". **A34:** Pressed Return.
  - Saw "Showing 5 Clients named "Bishop"…": Quinn, Reese, Morgan ("$950.00 written off"), Skyler and Jamie Bishop.
  - In-page 84 ms. Shot: ss_0936nlkb3.
- **A35:** Clicked "Reese Bishop". In-page 73 ms.
- **A36:** Clicked "Birth". It opens on Visits. Side list: Visits, Contract, Offers, **Doula fees**, … In-page 115 ms. Shot: ss_69346zp5d.
- **A37:** Clicked "Doula fees".
  - Saw "Nothing paid yet." and the card "Not paid yet — Lena Vasquez $450.00 on this work since Dec 12 — Mark fee paid to Lena Vasquez".
  - Under it: "Only a fee agreed on an Offer is listed here. Joss Adeyemi has no agreed fee on this work."
  - In-page 4 ms. Focus: H2 "Doula fees". Shot: ss_4265lg3u2.
- **A38:** Clicked "Mark fee paid to Lena Vasquez".
  - A dialog: "Record paying Lena Vasquez $450.00 / Date paid (12/12/2026) / Method Check, Bank transfer, Cash, Other / Note (optional) / Continue / Cancel", wholly on screen (frame y 140–660).
  - Focus: the date INPUT. In-page 9 ms. Shot: ss_1887g5t1x.
- **A39:** Clicked "Cancel". It closed and focus went to BUTTON "Mark fee paid to Lena Vasquez" (y 632–676). In-page 6 ms.

## Goal 9: Millie's on-call changes and Bethany (5 actions)
- **A40:** Clicked "Clients". In-page 195 ms.
- **A41:** Clicked "Millie Boyd". Saw "Owed Nothing owed". In-page 94 ms.
- **A42:** Clicked "Birth".
  - The On call pane lists the doulas and their days ("Priya Raman On call Fri Dec 11 to Thu Dec 31", "Bethany Kroll On call Fri Jan 1, 2027 to Fri Jan 15, 2027") but not who set them.
  - In-page 144 ms.
- **A43:** Clicked "Activity".
  - Under All: "Care Plan changed — Priya Raman 5:49am", "Visit added… — Priya Raman 5:47am", "Visit notes updated — Priya Raman 5:46am", "Payment recorded — Dee Whitlock 5:44am", "Time out of reach recorded — Renata Alvarez 5:17am", "Load more".
  - In-page 5 ms. Focus: H2 "Activity". Shot: ss_0326lnbwa.
- **A44:** Clicked the "Doulas and on call" filter.
  - Today:
    - "Time out of reach recorded — Renata Alvarez 5:17am"
    - "Doulas on call changed: Bethany Kroll, from Jan 1, 2027 — Renata Alvarez 5:17am"
    - "Doulas on call changed: Priya Raman, through Dec 31, 2026 — Renata Alvarez 5:17am"
    - "Put on this work as the Doula: Bethany Kroll — Renata Alvarez 5:17am". This entry is below the 800px fold.
  - Oct 3: "Put on this work as the Doula: Priya Raman — Priya Raman 11:20am".
  - In-page 58 ms. Focus: A "Doulas and on call". Shot: ss_816055c3g.
- **Answer:** Renata Alvarez changed the on-call cover most recently, today at 5:17am. Renata Alvarez also put Bethany on the birth, today at 5:17am.

## Action counts per goal
G1: 2, G2: 7, G3: 1, G4: 2, G5: 12, G6: 1, G7: 6, G8: 8, G9: 5. I never gave up on a goal.

## In Dee's voice
**What I reached for and didn't find:**
- A due date for the bill in the file's header strip. It shows on the Client page, but the Engagement record header has no Owed figure at all; I had to open Invoices.
- An amount box on Record payment. It's fine for a full payment, but I couldn't take a partial check.
- On Tamsin's Offers, what each doula said when she declined. The cards only say "Declined Dec 12".
- A year on the Contract timeline ("Oct 8", "Oct 10").
- The word "cancel" for the agreement. The screen only offers "Void".
- On the Clients list, Millie now reads "$750.00 paid" when she has paid $1,500 across two bills. Which figure is that?
- The "Both mean … owes nothing" line and Imani's Void/Write off confirm buttons sat right at the bottom edge of my screen.

**Words I'd have to ask someone about:**
- "Void" against "Write off". The screen explains them, but I'd still check.
- "Not billed yet".
- "Reverse payment" against "Refund payment".
- "Time out of reach".
- "Put on this work as the Doula".
- "Choosing a contractor asks for the fee", where it isn't clear who the contractor is.
- "Due" on the Clients list meaning the baby's due date, not the bill's.
- "The Client was emailed a reminder today", where I wondered who sent it.

## Changes my walk saved
1. A payment of $750.00 by check, dated Dec 12, 2026, recorded on Millie Boyd's INV-0036 (Activity: "Payment recorded — Dee Whitlock 5:44am"). That is the only one.
- Everything else was opened and then backed out with Cancel or Escape: Millie's Contract void, Imani's Record payment, Void and Write off, Tamsin's Offer this work, and Reese's Mark fee paid.
- Imani's void request was read and not answered.
- I typed two Name filters on Clients ("Imani", "Bishop"); these were not saved.
