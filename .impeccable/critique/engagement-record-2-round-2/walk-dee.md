# Walk log: dee (Dee Whitlock, Admin only), Rooted Birth Collective, http://dee.localhost:5273

Walked SHA `fdd8edf5`. The walker's final report, as returned. Screenshots it saved were outside the repo and are not kept.

## Conditions and how I captured
- I signed in at /login as dee.whitlock@sim.doula.cloud, then walked inside a same-origin iframe of 1280×800. `contentWindow.innerWidth` read 1280. I clicked at frame coordinates × 0.8167, which is the screenshot scale.
- **Timing:** `in-page` ms is the time from the pointerdown to the last DOM change. Focus is the frame's `document.activeElement`.
- **HTTP:** acts 1–11 (which include the payment save): NOT CAPTURED. From act 15 on, 115 /api/ requests were caught: every one a GET returning 200. None was a POST, PUT or DELETE, so none of the Cancel or back-out presses sent anything.
- **Console:** NOT CAPTURED.
- **Other people on this Practice:** other walkers were working in it at the same time. Today's Offers on Tamsin, and Priya's 8:12–8:15am entries on Millie, are not mine.

---

## Goal 1: what Millie owes and when (2 actions)

**Act 1.** Pressed "Clients" in the top nav.
- Screen: the Clients table. Millie's row read "Millie Boyd | Birth Active · Contract signed | $750.00 owed 1 Invoice | Due Jan 1, 2027 | Bethany Kroll +1 more".
- Timing: in-page 155 ms. Focus: BODY.

**Act 2.** Pressed "Millie Boyd".
- Screen: the client page. The header read "Owed $750.00". The Care card read "Owed $750.00, due Dec 26" and "Contract Signed Oct 17, 2026".
- Timing: in-page 143 ms. Focus: BODY.

**Answer:** $750.00, due Dec 26. I read it on the client page Care card after 2 actions.

---

## Goal 2: record the check (7 actions; this is the only change I saved)

**Act 3.** Pressed "Birth" on the Care card.
- Screen: the engagement page. It opened on the **On call** pane, not on money: "Nobody on call now: Priya Raman cannot be reached until 10:00am."
- Timing: in-page 224 ms. Focus: BODY.

**Act 4.** Pressed "Invoices" in the side nav.
- Screen: "Owed $750.00 Due Dec 26 | Billed $1,500.00 of the $1,500.00 fee | Not billed yet $0.00". Rows read "INV-0036 Dec 26 $750.00 Owed" and "INV-0001 Oct 31 $750.00 Paid Oct 18 Bank transfer".
- Timing: in-page 4 ms. Focus: H2 "Invoices".

**Act 5.** Pressed the INV-0036 Details chevron.
- Screen: "Sent Nov 21", then "Both mean Millie owes nothing on it. Void if it was a mistake; write off if you will not collect it.", then the buttons [Record payment] [Void] [Write off].
- The buttons sat below the 800px fold, so I had to scroll.
- Timing: in-page 4 ms. Focus: BUTTON "Details".

**Act 6.** Pressed "Record payment".
- Screen: a modal reading "Record a payment of $750.00". Date received was pre-filled 12/12/2026. Method offered Check, Bank transfer, Cash and Other. Note (optional). Buttons [Continue] [Cancel]. There is no amount field. The modal was wholly on screen.
- Timing: in-page 14 ms. Focus: the date INPUT.

**Act 7.** Pressed the "Check" radio. Timing: in-page 0 ms. Focus: INPUT "check".

**Act 8.** Pressed "Continue".
- Screen: "Check the payment" with Amount $750.00, Method Check, Note —, Date received Dec 12, 2026. Buttons [Confirm and record] [Change] [Cancel].
- Timing: in-page 3 ms. Focus: H4 "Check the payment".

**Act 9.** Pressed "Confirm and record".
- Timing: in-page 198 ms.
- What changed in place, without a reload:
  - Focus moved to a green banner: "Payment of $750.00 recorded: check, received Dec 12, 2026."
  - Owed now read **$0.00**, and the "Due Dec 26" line was gone. Billed stayed $1,500.00 and Not billed yet stayed $0.00.
  - The row read "INV-0036 Dec 26 $750.00 Paid Dec 12 Check".
  - The expanded actions changed to "Refund if you are giving the money back. Reverse if it never arrived, like a check that bounced." with [Refund payment] [Reverse payment].
- What I saw later:
  - The Clients list row read "$750.00 , paid". It shows $750 even though both $750 invoices are now paid.
  - The client page read "Owed Nothing owed".
  - The engagement Activity read "Payment recorded — Dee Whitlock 8:11am", with no amount.

---

## Goal 3: is the contract signed, who sent it, who drafted it (1 action from where I was)

**Act 10.** Pressed "Contract" in the side nav.
- Screen: a timeline: "Draft — Oct 8 by Renata Alvarez", "Sent — Oct 10 by Renata Alvarez", "Signed — Oct 17 as Camille Boyd", "Fee $1,500.00". Buttons [Download signed Contract (PDF)] [Read the Contract text], and below the fold a "Void this Contract" link.
- No year is shown on the steps. Only the client page says "Oct 17, 2026".
- Timing: in-page 5 ms. Focus: H2 "Contract".

**Answer:** yes, signed Oct 17 as Camille Boyd. Renata Alvarez sent it on Oct 10 and drafted it on Oct 8.

---

## Goal 4: cancel the contract, then back out (2 actions)

**Act 11.** Pressed "Void this Contract", after scrolling.
- Screen: an inline panel, not a modal, which auto-scrolled the page to 231. It read "Void this Contract?" and "Voiding ends this Contract for good. Nothing more can be invoiced under it. An Invoice already sent stays owed until it is paid, or until an Owner or Admin writes it off. A new Contract starts again from a Draft." Buttons [Void this Contract] (red) [Cancel].
- The buttons' bottom edge sat at 799.7px, so the panel was wholly on screen, just barely.
- Timing: in-page 5 ms. Focus: H3 "Void this Contract?".

**Act 12.** Pressed "Cancel".
- Screen: the panel closed and the page went back to scroll 131.
- Timing: in-page 4 ms. HTTP: none.
- **Focus returned to BUTTON "Void this Contract"**, the trigger link.

---

## Goal 5: what Imani owes, since when, and her choices (4 actions to find; 6 more to try each choice)

**Act 13.** Pressed "Clients". Imani's row read "$950.00 12 days overdue 1 Invoice". Timing: in-page 199 ms.

**Act 14.** Pressed "Imani Brooks", after scrolling.
- Screen: the header read "Owed $950.00 12 days overdue". The Care card read "Owed $950.00 12 days overdue", with **no date**.
- Timing: in-page 84 ms.

**Act 15.** Pressed "Postpartum".
- Screen: the engagement opened on the **Visits** pane. The Invoices nav item carries a red "!" and Contract carries a yellow ⚠.
- Timing: in-page 173 ms. HTTP: 14 GETs, all 200.

**Act 16.** Pressed "Invoices".
- Screen: "Owed $950.00 ⓘ $950.00 overdue since Nov 30". The row read "INV-0003 Nov 30 $950.00 Overdue". Its details were already open: "Sent Oct 31", the "Both mean Imani owes nothing on it…" line, then [Record payment] [Void] [Write off].
- Timing: in-page 4 ms. Focus: H2 "Invoices".

**Answer:** $950.00, overdue since Nov 30. I read it in the engagement Invoices pane.

**Act 17.** Pressed "Record payment".
- Screen: a modal reading "Record a payment of $950.00", with Date received, Method and Note (optional), and [Continue] [Cancel]. It was wholly on screen, top 156 to bottom 644.
- Timing: in-page 11 ms. Focus: the date INPUT.

**Act 18.** Pressed "Cancel". The modal closed. Timing: in-page 8 ms. Focus: BUTTON "Record payment".

**Act 19.** Pressed "Void".
- Screen: an inline panel reading "Void INV-0003?" and "Imani no longer owes this. The $950.00 goes back to Not billed yet, so you can bill it again. Use this for a bill sent by mistake or for the wrong amount." Buttons [Void this Invoice] [Cancel].
- While the panel was open, the "Both mean…" line and the Void and Write off buttons disappeared.
- Timing: in-page 6 ms. Focus: H3 "Void INV-0003?".

**Act 20.** Pressed "Cancel". Timing: in-page 6 ms. Focus: BUTTON "Void". HTTP: none.

**Act 21.** Pressed "Write off".
- Screen: "Write off INV-0003?" and "Imani no longer owes this, and you stop asking for it. The $950.00 stays billed: use this when you will not collect it." Buttons [Write off $950.00] [Cancel].
- Timing: in-page 5 ms. Focus: H3 "Write off INV-0003?".

**Act 22.** Pressed "Cancel". Timing: in-page 5 ms. Focus: BUTTON "Write off". HTTP: none.

---

## Goal 6: the request to cancel Imani's contract (1 action)

**Act 23.** Pressed "Contract".
- Screen, at the top of the pane: "⚠ Priya Raman asked to void this Contract", then "Dec 11", then "Imani moved in with her mother in Ohio after the baby came, so I will not be seeing her."
- Then the same voiding explanation as in act 11, with the buttons **[Void this Contract] [Decline]**.
- Below that, the timeline: Draft Aug 30 by Renata Alvarez; Sent Aug 30 by Renata Alvarez; Signed Aug 31 as Imani Brooks; Fee $950.00.
- Timing: in-page 5 ms. Focus: H2 "Contract".
- I did not answer the request.

---

## Goal 7: who Tamsin's work was offered to (7 actions)

**Act 24.** Pressed "Clients". Timing: in-page 146 ms.

**Act 25.** Pressed "Tamsin Reyes". Screen: "Doula No Doula yet", "Contract Sent Dec 7, not signed". Timing: in-page 86 ms.

**Act 26.** Pressed "Birth".
- Screen: the engagement opened on the Contract pane: "Sent Dec 7 by Dee Whitlock", "Not opened yet", "Signed, not yet, Waiting for Tamsin", and "The Client was emailed a reminder today. You can send it again on Dec 13."
- Timing: in-page 111 ms.

**Act 27.** Pressed "Offers".
- Screen: "1 Offer open, sent Dec 12." and [Offer this work].
- Timing: in-page 6 ms. Focus: H2 "Offers".
- The cards:

| Status | Doula | Fee | Offered |
| --- | --- | --- | --- |
| "Awaiting a decision until Dec 19", with [Withdraw] | Yolanda Prieto | $450.00 | Dec 12 |
| "Withdrawn Dec 12" | Lena Vasquez | $450.00 | Dec 12 |
| "Declined Dec 12" | Yolanda Prieto | $450.00 | Dec 12 |
| "Declined Dec 12" | Fern Okada | $450.00 | Dec 12 |
| "Expired Nov 19" | Fern Okada | $450.00 | Nov 12 |
| "Expired Nov 19" | Trish Halvorsen | $450.00 | Nov 12 |

- No card shows a reason for a decline; each has only "Read the terms".

**Act 28.** Pressed "Offer this work".
- Screen: a modal, top 21 to bottom 779 with its own scrollbar, so wholly on screen.
  - "Offer this work to", with the line "Choosing a contractor asks for the fee."
  - Radios: "Someone already at this Practice" and "Someone new, by email".
  - "Client's first initial", pre-filled "T". "General area", empty. "Due date", pre-filled 01/06/2027. "Terms", empty.
  - Buttons [Send Offer] [Cancel].
- Timing: in-page 11 ms. Focus: the INPUT radio "staff".

**Act 29.** Pressed "Someone already at this Practice".
- Screen: a "Doula" select appeared, reading "Choose a Doula", with 14 names. Yolanda Prieto was still in the list even though she has an open Offer. No fee field appeared.
- Timing: in-page 3 ms.

**Act 30.** Pressed "Cancel". Timing: in-page 8 ms. Focus: BUTTON "Offer this work". HTTP: no request.

---

## Goal 8: Reese Bishop's doula fee (6 actions)

**Act 31.** Pressed "Clients". Timing: in-page 112 ms.

**Act 32.** Pressed "Reese Bishop". Screen: "Doula Joss Adeyemi and Lena Vasquez", "Nothing owed". Timing: in-page 89 ms.

**Act 33.** Pressed "Birth". Screen: the engagement opened on Visits. The side nav now includes "Doula fees". Timing: in-page 110 ms.

**Act 34.** Pressed "Doula fees".
- Screen: "Not paid since Dec 12", then "Lena Vasquez $450.00 on this work since Dec 12", then [Mark fee paid to Lena Vasquez]. Below it: "Only a fee agreed on an Offer is listed here. Joss Adeyemi has no agreed fee on this work."
- Timing: in-page 4 ms. Focus: H2 "Doula fees".

**Act 35.** Pressed "Mark fee paid to Lena Vasquez".
- Screen: a modal reading "Record paying Lena Vasquez $450.00". Date paid was pre-filled 12/12/2026. Method offered Check, Bank transfer, Cash and Other. Note (optional). [Continue] [Cancel]. Wholly on screen, 140 to 660.
- Timing: in-page 10 ms. Focus: the date INPUT.

**Act 36.** Pressed "Cancel". Timing: in-page 7 ms. Focus: BUTTON "Mark fee paid to Lena Vasquez". HTTP: no request.

---

## Goal 9: Millie's on-call changes and who put Bethany on (7 actions, 2 of them spent in the wrong Activity)

**Act 37.** Pressed "Clients". Timing: in-page 113 ms.

**Act 38.** Pressed "Millie Boyd". Screen: "Owed Nothing owed". Timing: in-page 88 ms.

**Act 39.** Pressed the client-level "Activity". Nothing about on-call there. This was a dead end. Timing: in-page 5 ms.

**Act 40.** Pressed "Care". Timing: in-page 4 ms.

**Act 41.** Pressed "Birth". Timing: in-page 149 ms. HTTP: 16 GETs, all 200.

**Act 42.** Pressed the engagement "Activity".
- Screen: filters "Show: All | Care and Visits | Contract and money | Doulas and on call". Under "Today": Care Plan changed (Priya Raman 8:15am), Visit added (8:14am), Visit notes updated (8:12am), Payment recorded (Dee Whitlock 8:11am), Time out of reach recorded (Renata Alvarez 7:35am), then "Load more".
- Timing: in-page 4 ms.

**Act 43.** Pressed "Doulas and on call".
- Screen, under "Today":
  - "Time out of reach recorded — Renata Alvarez 7:35am"
  - "Doulas on call changed: Bethany Kroll, from Jan 1, 2027 — Renata Alvarez 7:35am"
  - "Doulas on call changed: Priya Raman, through Dec 31, 2026 — Renata Alvarez 7:35am"
  - "Doula added: Bethany Kroll — Renata Alvarez 7:35am"
- Under "Oct 3": "Doula added: Priya Raman — Priya Raman 11:20am".
- Timing: in-page 60 ms. Focus: A "Doulas and on call". HTTP: GET …/activity?kind=doulas 200.

**Answer:** Renata Alvarez made the most recent on-call change, today at 7:35am. Renata Alvarez also put Bethany on the birth, today at 7:35am ("Doula added: Bethany Kroll").

---

## Action counts per goal
| Goal | Actions | Where I read it |
| --- | --- | --- |
| G1 | 2 | Client Care card |
| G2 | 7 | Engagement Invoices pane |
| G3 | 1 | Contract pane |
| G4 | 2 | Contract pane |
| G5 | 4 to find, plus 6 to try each choice | Engagement Invoices pane |
| G6 | 1 | Contract pane |
| G7 | 7 | Offers pane |
| G8 | 6 | Doula fees pane |
| G9 | 7 | Engagement Activity, "Doulas and on call" filter |

## Changes my walk saved
- Exactly one: a $750.00 payment by check, received Dec 12, 2026, on INV-0036 for Millie Boyd.
- Nothing else was saved.

## In Dee's voice
**What I reached for and didn't find:**
- On Imani's overdue bill there's no "send her a reminder" or "resend the bill". The only choices are record payment, void or write off, and none of those is chasing her.
- The client page tells me "12 days overdue" but not since when. I had to dig into the booking to get "since Nov 30".
- When a doula said no to Tamsin's work, I can't see why. There's just "Declined Dec 12".
- The offer form told me "choosing a contractor asks for the fee", but I never saw a fee box. It looks like I'd be sending Yolanda another offer while she's still sitting on one.
- The client list says Millie "$750.00 paid", but she's paid $1,500 all told.
- Every booking opens on whatever the doula cares about, like On call or Visits, not the money or the agreement.
- When I backed out of voiding Millie's agreement, the Cancel was sitting right on the bottom edge of my screen.

**Words I'd have to ask about:**
- "Void" versus "Write off". The line "Both mean Millie owes nothing on it" comes before I've even seen the two buttons, so "both" what?
- "Contractor", in the offer form. Is that a doula, or someone else?
- "Not paid since Dec 12" on a doula's fee. Is that the date it became owed?
- "Reverse payment" versus "Refund payment" took a second read, though the line under them does explain it.
- "Time out of reach" is doula language to me.
- On Tamsin's agreement it says "The Client was emailed a reminder today". Who sent that, me or the system?
