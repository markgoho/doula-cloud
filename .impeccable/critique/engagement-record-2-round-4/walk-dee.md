# Walk log: dee (Dee Whitlock, Admin). Origin http://dee.localhost:5273, frame 1280x800

## Results
- All 10 goals were reached and I left no goal early. The longest took 7 actions (goal 8). Goal 10 took 6, one of them wasted.
- The only thing saved to the database was the payment in goal 2. Everything else was opened and then cancelled.
- The worst finding is in goal 4. When I look for "cancel the agreement", the app only says "Void".

## Conditions and caveats
- **No network or CPU throttling, reduced motion or forced colors.** None were named in this brief, so none were applied.
- **The browser window is only 538x558.** The 1280x800 same-origin iframe was added. Inside it `innerWidth` read 1280 and `innerHeight` read 800. But every screenshot shows only the top-left 538x558 of the frame.
- **How I pressed things.** On-screen coordinates past 538px are outside the window, so I could not click there. Each press was done this way:
  - move focus to the control in the frame with `.focus()`, then press a real key (Enter or Space) with `computer`;
  - goal 2's Details button and goal 1's Invoices tab were exceptions: I pressed them with `.click()`.
- **Focus readings are reliable**, because every back-out (goals 4, 6, 8, 9) was a real Enter key press.
- **Timing.** Each reading is the frame's own Arm/Read timer, from the last input to the last DOM change. I read it in the same `javascript_tool` call as the wait, about 0.1 to 3 s after the key.
- **What I did not capture.** No HTTP or console capture for any act: I did not call `read_network_requests` or `read_console_messages`. I took one saved screenshot at the end of each goal, not one per act.
- **Shared data.** Other walkers were changing the same data while I walked. For example, Offers dated Dec 12 on Tamsin, and Priya's Care Plan and Visit edits on Millie.
- **Tool friction.** The auto-mode checker refused about half of my tool calls with "repeat the identical call" and passed them on a retry. Every act in this log ran exactly once.

## Act log

**Setup.** Signed in on /login: typed the email and password, then pressed Enter. The app went to /practices/61f9220f…/ (Overview). in-page 428 ms.

### Goal 1: what Millie owes and when it is due (2 actions)
1. On Overview I clicked the link "Millie Boyd". There were 2 Millie links: one under "Needs cover" or "Clients waiting on a reply". It opened /engagements/5d1d8175…, the record with the On call tab showing. in-page 2243 ms.
   - The header strip shows "Care Active / End care", "Pregnancy 37 weeks / On call since Dec 11", "Due Jan 1, 2027 Change" and "Doulas Priya Raman, Bethany Kroll Change". It shows no money.
2. I clicked the Invoices tab (#invoices). in-page 20 ms. Focus went to H2 "Invoices".
   - The pane read: "Owed $750.00 Due Dec 26 | Billed $1,500.00 of the $1,500.00 fee | Left to bill $0.00 of the $1,500.00 fee".
   - Table rows: "INV-0036 Dec 26 $750.00 Owed" and "INV-0001 Oct 31 $750.00 Paid Oct 18 Bank transfer".
- **Answer:** $750.00, due Dec 26. I read it on the Invoices tab, top-left "Owed" box.
- Screenshot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797100783260-122.jpg

### Goal 2: record the check (5 actions)
3. I pressed "Details" on INV-0036. in-page 3 ms. It opened "Sent Nov 21 | Record payment | Void | Write off". Below them:
   - "Void: it was a mistake. Millie owes nothing on it, and the amount goes back to Left to bill."
   - "Write off: you will not collect it. Millie owes nothing on it, and it stays billed."
4. I pressed "Record payment". in-page 26 ms.
   - A dialog opened: "Record a payment of $750.00 / Date received [2026-12-12 prefilled] / Method Check, Bank transfer, Cash, Other / Note (optional) / Continue / Cancel".
   - Focus went to the date field.
   - There is no amount field: the amount is fixed at the full $750.
   - Tab stayed inside the date field's segments, so I moved focus to Check myself.
5. I pressed Space on "Check". It was selected.
6. I pressed "Continue". in-page 6 ms.
   - A check step appeared: "Check the payment: Amount $750.00 / Method Check / Note — / Date received Dec 12, 2026 / Confirm and record / Change / Cancel".
   - Focus went to H4 "Check the payment".
7. I pressed "Confirm and record". in-page 819 ms. What changed, with no reload:
   - **Banner:** "Payment of $750.00 recorded: check, received Dec 12, 2026." It appeared in a live region and took focus.
   - **Owed:** "$750.00 Due Dec 26" changed to "Owed $0.00", and the due line went away.
   - **The row:** INV-0036 changed to "Paid Dec 12 Check".
   - **The buttons:** Record payment, Void and Write off were replaced by "Refund if you are giving the money back. Reverse if it never arrived, like a check that bounced." with "Refund payment" and "Reverse payment".
   - **Unchanged:** Billed and Left to bill.
   - **Elsewhere, later:** the Client page said "Owed Nothing owed". Overview Recent activity read "Payment from Millie Boyd recorded — Dee Whitlock". The record's Activity read "Payment recorded Dee Whitlock 1:40pm".
- Screenshot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797100862908-126.jpg

### Goal 3: is Millie's contract signed, and who sent it when (1 action)
8. I clicked the Contract tab. in-page 6 ms.
   - Timeline: "Draft, done Oct 8 by Renata Alvarez / Sent, done Oct 10 by Renata Alvarez / Signed, done Oct 17 as Camille Boyd / Fee $1,500.00".
   - Buttons: "Download signed Contract (PDF) / Read the Contract text / Void this Contract".
- **Answer:** Yes, it is signed: Oct 17, as Camille Boyd. Renata Alvarez sent it on Oct 10.
- Screenshot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797100885778-129.jpg

### Goal 4: cancel Millie's contract, then back out (2 actions)
9. I pressed "Void this Contract". in-page 2 ms. It opened inline, not as a modal. Focus went to H3 "Void this Contract?". The text said:
   - "Voiding ends this Contract for good. Nothing more can be invoiced under it. An Invoice already sent stays owed until it is paid, or until an Owner or Admin writes it off. A new Contract starts again from a Draft."
   - Buttons: "Void this Contract" and "Cancel".
10. I pressed "Cancel". in-page 2 ms. The confirmation closed.
- **Focus after backing out:** it went back to the "Void this Contract" button that opened it.
- Screenshot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797100915793-131.jpg

### Goal 5: how much Imani owes, since when, and what I can do about it (4 actions)
11. I opened Clients from the top nav. in-page 201 ms. The list read "Showing the first 30 of 59 Clients".
    - Imani's row: "Postpartum, Active, ·Contract signed | $600.00, 12 days overdue, 1 Invoice | 3 weeks postpartum, born Nov 21, 2026 | Priya Raman".
12. I clicked "Imani Brooks". in-page 158 ms. It opened the **Client** page (/clients/835119b7…), not the booking.
    - It read "Owed $600.00 12 days overdue". There is no date and no invoice, and the Owed figure is not a link.
13. I clicked "Postpartum". in-page 404 ms. It opened /engagements/1e2e6962… with the Visits tab showing. The strip shows no money.
14. I clicked the Invoices tab. in-page 2 ms.
    - It read: "Owed $600.00 / $600.00 overdue since Nov 30 | Billed $600.00 of the $950.00 fee | Left to bill $350.00 of the $950.00 fee | Create Invoice due Jan 11, 2027 Change".
    - Row: "INV-0003 Nov 30 $600.00 Overdue".
    - The Details panel was already open (aria-expanded=true): "Sent Oct 31 | Record payment | Void | Write off", with the same explanations of Void and Write off.
- **Answer:** $600.00, overdue since Nov 30. I read it under Owed on the Invoices tab.
- **What I could do:**
  - "Record payment": no line says what it does.
  - "Void: it was a mistake. Imani owes nothing on it, and the amount goes back to Left to bill."
  - "Write off: you will not collect it. Imani owes nothing on it, and it stays billed."
  - There is no reminder or resend.
- Screenshot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797100975129-136.jpg

### Goal 6: Imani's money not yet billed; change when the next bill is due, then back out (3 actions)
- Left to bill reads "$350.00 of the $950.00 fee".
15. I pressed "Change" beside "Create Invoice due Jan 11, 2027". Its accessible name is "Change when this Invoice is due and how much it bills". in-page 4 ms.
    - It opened "Change the amount and the due day / Amount to bill (USD) [350.00] / Up to $350.00 is left to bill on this Contract. / When is this Invoice due? (•) After this Practice's payment terms. 30 days from today: Jan 11, 2027. ( ) On a date. / Cancel".
    - Focus went to that H3 heading.
    - The "Create Invoice" submit button stays above the form, outside it.
16. I pressed Space on "On a date.". in-page 1 ms. A "Due on" date field appeared and took focus.
17. I pressed "Cancel". in-page 2 ms. The form closed. Nothing was created.
- **Focus after backing out:** the "Change" button.
- No new screenshot was saved for this goal.

### Goal 7: the request to cancel Imani's contract (1 action)
18. I clicked the Contract tab, which had a warning icon. in-page 4 ms. It read:
    - "Priya Raman asked to void this Contract / Dec 11 / Imani moved in with her mother in Ohio after the baby came, so I will not be seeing her."
    - Then the same paragraph about what voiding does.
    - Buttons: "Void this Contract" and "Decline".
    - The timeline below: Draft Aug 30 by Renata Alvarez / Sent Aug 30 by Renata Alvarez / Signed Aug 31 as Imani Brooks / Fee $950.00.
- **Answer:** Priya Raman asked on Dec 11, because Imani moved to Ohio. I can "Void this Contract" or "Decline". I did neither.
- Screenshot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797101028752-140.jpg

### Goal 8: Tamsin's offers; start a new offer, then back out (7 actions)
19. I opened Clients. Tamsin's row: "Birth, Intake, ·Contract sent | Due Jan 6, 2027 | No Doula yet".
20. I clicked "Tamsin Reyes". It opened the Client page. in-page 75 ms.
21. I clicked "Birth". It opened /engagements/1a5dce61… with the Contract tab showing. in-page 230 ms.
    - It read: "Sent, done Dec 7 by Dee Whitlock / Not opened yet / Signed, not yet / Waiting for Tamsin … The Client was emailed a reminder today. You can send it again on Dec 13."
22. I clicked the Offers tab. in-page 5 ms.
    - Open offer: "1 Offer open, sent Dec 12. / Offer this work / Awaiting a decision until Dec 19 / Yolanda Prieto $450.00 offered Dec 12 / Read the terms / Withdraw".
    - "Earlier Offers": "Withdrawn Dec 12 Lena Vasquez $450.00; Declined Dec 12 Yolanda Prieto; Declined Dec 12 Fern Okada; Expired Nov 19 Fern Okada; Expired Nov 19 Trish Halvorsen". Each row has "Read the terms".
    - **No reason is shown for any decline.**
23. I pressed "Offer this work". in-page 9 ms.
    - A modal opened: "Offer this work / Offer this work to / If the Doula is a contractor, you will be asked for the fee. / Someone already at this Practice / Someone new, by email / Client's first initial [T] / General area / Due date [2027-01-06] / Terms / Send Offer / Cancel".
    - Focus went to the first radio.
24. I pressed Space on "Someone already at this Practice".
    - A "Doula" select appeared: "Choose a Doula" followed by all 14 names.
    - Yolanda, who has the open offer and also declined earlier today, is listed with no mark. So are Fern and Trish.
25. I pressed "Cancel". in-page 5 ms. The modal closed.
- **Focus after backing out:** the "Offer this work" button.
- Screenshot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797101107678-145.jpg

### Goal 9: Reese Bishop's unpaid doula fee; start marking it paid, then back out (6 actions)
26. I opened Clients. Reese's row: "Birth, Active, ·Contract sent | Due May 9, 2027 | Joss Adeyemi +1 more".
27. I clicked "Reese Bishop". It opened the Client page. in-page 93 ms.
28. I clicked "Birth". It opened /engagements/797c2085… with the Visits tab showing. in-page 217 ms. The tab list includes "Doula fees".
29. I clicked "Doula fees". in-page 2 ms. It read:
    - "Owed to Lena Vasquez since Dec 12 / Lena Vasquez $450.00 on this work since Dec 12 / Mark fee paid to Lena Vasquez"
    - "Only a fee agreed on an Offer is listed here. Joss Adeyemi has no agreed fee on this work."
30. I pressed "Mark fee paid to Lena Vasquez". in-page 8 ms.
    - A modal opened: "Record paying Lena Vasquez $450.00 / Date paid [2026-12-12] / Method Check, Bank transfer, Cash, Other / Note (optional) / Continue / Cancel".
    - Focus went to the date field.
31. I pressed "Cancel". in-page 5 ms. It closed.
- **Focus after backing out:** the "Mark fee paid to Lena Vasquez" button.
- Screenshot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797101157434-148.jpg

### Goal 10: who last changed Millie's on-call cover, and who put Bethany on her birth (6 actions, 1 wasted)
32. I opened Overview. in-page 161 ms.
    - "Millie Boyd" under "Needs cover" is now plain text, not a link. "Clients waiting on a reply" now says "Nobody is waiting on a reply."
    - No link reaches Millie from here, so this action was wasted.
33. I opened Clients. in-page 152 ms.
34. I clicked "Millie Boyd". It opened the Client page. in-page 112 ms. It read "Owed Nothing owed" and "Contract Signed Oct 17, 2026".
35. I clicked "Birth". It opened the record with the On call tab showing. in-page 500 ms.
    - It read: "Nobody on call from 6:00pm: Priya Raman cannot be reached until Sun Dec 13, 10:00am."
    - It also showed the Doulas on this birth and when a Doula cannot be reached. **It does not say who made any change.**
36. I clicked the Activity tab. in-page 4 ms. It read: "Show: All / Care and Visits / Contract and money / Doulas and on call", then today's entries, then "Load more".
37. I clicked "Doulas and on call". The URL became ?activity=doulas#activity. in-page 59 ms. It read:
    - "Today: Time a Doula cannot be reached recorded — Renata Alvarez 1:36pm"
    - "Doulas on call changed: Bethany Kroll, from Jan 1, 2027 — Renata Alvarez 1:36pm"
    - "Doulas on call changed: Priya Raman, through Dec 31, 2026 — Renata Alvarez 1:36pm"
    - "Doula added: Bethany Kroll — Renata Alvarez 1:36pm"
    - "Oct 3: Doula added: Priya Raman — Priya Raman 11:20am"
- **Answer:** Renata Alvarez changed the on-call cover most recently, today at 1:36pm. Renata also put Bethany on the birth, today at 1:36pm.
- Screenshot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797101210591-149.jpg

## Actions per goal
| Goal | Actions |
|---|---|
| 1 | 2 |
| 2 | 5 |
| 3 | 1 |
| 4 | 2 |
| 5 | 4 |
| 6 | 3 |
| 7 | 1 |
| 8 | 7 |
| 9 | 6 |
| 10 | 6 (1 wasted) |

Total: 37 acts, plus sign-in.

## In Dee's voice

**What did I reach for and not find?**
- When Renata says "cancel the agreement", I look for the word "Cancel". The only control is "Void this Contract", and I had to guess that was it.
- When someone owes money, I want "Send a reminder" right next to the overdue bill. The only choices are Record payment, Void and Write off.
- I want to see why each doula said no to Tamsin. All I get is "Declined", with no reason. And when I go to offer the work again, the doula list doesn't mark who already turned it down.
- When I click a name in the Clients list, I land on a summary page. I have to click "Birth" or "Postpartum" again to get to the file where the bills and the agreement are. On Imani's summary I can see "$600.00 12 days overdue", but I can't click it.
- Back on the Overview, Millie's name under "Needs cover" wasn't a link the second time.
- The On call tab doesn't say who changed anything. I had to go to Activity and filter it.

**Was there a word I'd have to ask someone about?**
- "Void" versus "Write off". The explanations help, but "Void" for a signed agreement still makes me nervous.
- "Reverse payment" versus "Refund payment". The line under them explains it, but I'd still check with Renata.
- "Left to bill" is fine. "Offer this work" and "General area" (on the offer form) I'd ask about the first time.
- "Start care" and "End care" in the header are the doula's side, and I don't know when I'm meant to press them.
- In the Clients list, the "·Contract sent" dot and "+1 more" are fine.

My tab is closed.
