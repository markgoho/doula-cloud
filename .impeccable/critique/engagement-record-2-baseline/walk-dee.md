# Dee Whitlock: blind walk, baseline (364f012b)

Signed in as dee.whitlock@sim.doula.cloud at http://dee.localhost:5273, in a same-origin iframe 1280×800 (`innerWidth` 1280, `innerHeight` 800). No throttling. Timing: from the press to the last DOM change. Most presses were the element's `.click()` in the frame; the backing-out checks used a real click and a real Escape key, so their focus readings are true. The orchestrator copied this log from the walker's final message; its words are the walker's.

## Getting there

- Top nav "Clients": "Showing the first 30 of 59 Clients, soonest due first".
- Typed "Millie" into the "Name" field: the list did not filter as typed. Millie's row: "Millie Boyd Birth, Active, ·Contract signed $750.00, owed, 1 Invoice Due Jan 1, 2027 Bethany Kroll +1 more".
- "Millie Boyd": the Client page (148 ms), which shows "Owed $750.00, due Dec 26" on the "Birth" card.
- The "Birth" link (239 ms): her file, `/engagements/3a323854…`, opening on "On call". The header shows Care phase, Pregnancy, Due and Doulas, **no money**. Actions are counted from here.

## Goal 1: what Millie owes and when (1 action)

- G1-1 side nav "Invoices" (21 ms). Focus on the "Invoices" heading. "Owed $750.00 / Due Dec 26", "Billed $1,500.00 of the $1,500.00 fee", "Not billed yet $0.00". Rows "INV-0036 Dec 26 $750.00 Owed", "INV-0001 Oct 31 $750.00 Paid Oct 18 Bank transfer".

## Goal 2: record the check (5 actions)

- G2-1 the "Details" chevron on INV-0036 (2 ms): "Sent Nov 21" and "Record payment", "Void", "Write off".
- G2-2 "Record payment" (12 ms): a dialog, "Record a payment of $750.00", "Date received" (already 12/12/2026), "Method" (Check / Bank transfer / Cash / Other), "Note (optional)", "Continue", "Cancel". Focus on the date field. The amount cannot be edited.
- G2-3 "Check".
- G2-4 "Continue" (3 ms): the same dialog shows "Amount $750.00, Method Check, Note —, Date received Dec 12, 2026" with "Confirm and record", "Change", "Cancel". **Focus went to BODY**, not into the dialog.
- G2-5 "Confirm and record" (182 ms): the dialog closed. A green box under the heading: "Payment of $750.00 recorded: check, received Dec 12, 2026.", focused. The summary reads "Owed $0.00" ("Billed $1,500.00", "Not billed yet $0.00" unchanged). The row reads "INV-0036 Dec 26 $750.00 Paid Dec 12 Check"; its details now offer "Refund payment" and "Reverse payment". No reload.
- Afterwards, on the Clients list: "Millie Boyd … ·Contract signed $750.00, paid".

## Goal 3: is the Contract signed, who sent it and when (1 action)

- G3-1 side nav "Contract" (6 ms). "Fee $1,500.00", "Draft ✓", "Sent ✓ Oct 10 by Renata Alvarez", "Signed ✓ Oct 17 by Camille Boyd". Buttons "Download signed Contract (PDF)", "Read the Contract text", "Void this Contract". Everywhere else she is "Millie", so "Camille" made me look twice.

## Goal 4: start cancelling the Contract, back out (2 actions)

- G4-1 "Void this Contract" (2 ms): an inline confirm under the buttons, focus on its heading "Void this Contract?". "Voiding ends this Contract for good. Nothing more can be invoiced under it, and an Invoice already raised stays as it is, owed until it is paid or written off. A new Contract starts again from a Draft." Then "Void this Contract" and "Cancel". The page scrolled, so the name and the top of the header went off screen. The confirm's buttons sat at y=819 in the frame, **below the 800px screen**.
- G4-2 "Cancel" (1 ms): closed, nothing voided. **Focus returned to "Void this Contract".**

## Goal 5: Imani Brooks's overdue bill (1 action from her file)

- Clients (her row: "$950.00, 12 days overdue, 1 Invoice"), "Imani Brooks" (the Client page: "Owed $950.00 12 days overdue"), "Postpartum" (142 ms). Her file opens on "Visits". The side nav's order differs from Millie's: Visits, Invoices, Birth outcome, Contract, … "Invoices" has a red ! icon and "Contract" a yellow ⚠. After this click focus was on BODY.
- G5-1 side nav "Invoices" (10 ms): "Owed $950.00" with "$950.00 overdue since Nov 30" in red. Row "INV-0003 Nov 30 $950.00 Overdue", its details already open: "Sent Oct 31". Buttons **"Record payment", "Void", "Write off"**. None pressed.

## Goal 6: the request to cancel Imani's Contract (1 action)

- G6-1 side nav "Contract" (5 ms). At the top, with a yellow ⚠: "Priya Raman asked to void this Contract", "Dec 11", and the reason "Imani moved in with her mother in Ohio after the baby came, so I will not be seeing her." Then the same voiding paragraph as Goal 4, and **"Void this Contract"** (red) and **"Decline"**. Below: "Sent Aug 30 by Renata Alvarez", "Signed Aug 31 by Imani Brooks".

## Goal 7: Tamsin Reyes, who was offered the work (4 actions)

- Clients, "Tamsin Reyes", "Birth". Her file opens on "Contract": "Sent Dec 7 by Dee Whitlock, Not opened yet", "Signed, not yet, Waiting for Tamsin"; "The Client was emailed a reminder today. You can send it again on Dec 13."
- G7-1 side nav "Offers" (10 ms): "1 Offer open, sent Dec 12." with "Offer this work". The open card: "Awaiting a decision until Dec 19, Yolanda Prieto $450.00 offered Dec 12, Terms, [Withdraw]". Earlier, each with "Terms": "Withdrawn Dec 12 Lena Vasquez $450.00 offered Dec 12"; "Declined Dec 12 Yolanda Prieto $450.00 offered Dec 12"; "Declined Dec 12 Fern Okada $450.00 offered Dec 12"; "Expired Nov 19 Fern Okada $450.00 offered Nov 12"; "Expired Nov 19 Trish Halvorsen $450.00 offered Nov 12". **No decline reason is shown.** "Terms" did not respond as a control.
- G7-2 "Offer this work" (10 ms): a dialog: "Offer this work to: Someone already at this Practice / Someone new, by email"; "Client's first initial" (already "T"), "General area" (empty), "Due date" (01/06/2027), "Terms" (textarea); "Send Offer", "Cancel". **No fee or amount field.**
- G7-3 "Someone already at this Practice" (1 ms): a "Doula" select ("Choose a Doula" plus 14 names). The dialog scrolls inside itself, and Send and Cancel are cut off at the bottom.
- G7-4 Escape (real key): closed, nothing sent. **Focus returned to "Offer this work".**

## Goal 8: Reese Bishop's Doula fee (3 actions)

- Clients, "Reese Bishop", "Birth". The side nav includes "Doula fees".
- G8-1 "Doula fees" (8 ms): "Nothing paid yet.", then a card: "Not paid yet, Lena Vasquez $450.00 on this work since Dec 12, [Mark fee paid to Lena Vasquez]". Only Lena is listed, though the header's Doulas are "Joss Adeyemi, Lena Vasquez".
- G8-2 "Mark fee paid to Lena Vasquez" (real click): a dialog, "Record paying Lena Vasquez $450.00", "Date paid" (2026-12-12), "Method" (Check / Bank transfer / Cash / Other), "Note (optional)", "Continue", "Cancel". Focus on the date field.
- G8-3 Escape: closed, still unpaid. **Focus returned to "Mark fee paid to Lena Vasquez".**

## Goal 9: Millie's on-call history (2 actions)

- The On call pane shows the gap ("Priya Raman Sat Dec 12, 12:50am to 10:00am Nobody covering, At a wedding four hours away") and not who made any change.
- G9-1 side nav "Activity" (12 ms): "Show: All | Care and Visits | Contract and money | Doulas and on call", then "Today": "Care Plan changed, Priya Raman 1:43am"; "Visit added…, Priya Raman 1:41am"; "Payment recorded, Dee Whitlock 1:41am"; "Visit notes updated, Priya Raman 1:40am"; "Gap in on-call cover added, Renata Alvarez 12:50am"; "Load more".
- G9-2 "Doulas and on call" (55 ms): the URL gained `?activity=doulas`. "Gap in on-call cover added, Renata Alvarez 12:50am"; "Doulas on call changed: Bethany Kroll, from Jan 1, 2027, Renata Alvarez 12:50am"; "Doulas on call changed: Priya Raman, through Dec 31, 2026, Renata Alvarez 12:50am"; "Put on this work as the Doula: Bethany Kroll, Renata Alvarez 12:50am"; "Oct 3: Put on this work as the Doula: Priya Raman, Priya Raman 11:20am". The chosen filter is hard to tell from the others; all four look like the same underlined links.

## Counts (from her file)

| Goal | Actions |
| --- | --- |
| 1 | 1 |
| 2 | 5 |
| 3 | 1 |
| 4 | 2 |
| 5 | 1 |
| 6 | 1 |
| 7 | 4 |
| 8 | 3 |
| 9 | 2 |

Opening each Client's file took three presses each time: Clients, the name, then the "Birth" or "Postpartum" link.

## In Dee's voice

Reached for and did not find:
- On her file, the balance up top next to her name. The Client page shows "Owed $750.00", but the file's header doesn't, so I had to open Invoices to see it.
- On Imani's overdue bill, "send a reminder" or "email the bill again". All I got was Record payment, Void and Write off.
- On Tamsin's offers, why Yolanda and Fern said no. It only says "Declined".
- When I offered the work, there was nowhere to put the fee.
- On Reese, a line for Joss's fee as well as Lena's.
- When I voided the contract, the Cancel button was below my screen.
- After pressing Continue on the payment, I wasn't sure where I was, because the cursor seemed to drop out of the box.

Words I would have to ask about:
- "Void" next to "Write off": which one means the family doesn't have to pay?
- "Reverse payment" against "Refund payment".
- "Terms" on an offer: I can't open it.
- "Care phase", and "Mark care as active" against "Intake".
- "Gap in on-call cover".
- "Camille Boyd" on the signature when everything else says Millie.

Changes the walk left on the stack: a $750.00 check payment on Millie Boyd's INV-0036, dated Dec 12, 2026. Nothing else was saved.
