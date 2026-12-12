# Dee Whitlock (slug: dee): walk log, Engagement record round 3

All 9 goals were reached. No goal hit the six-action give-up limit. I left nothing open and changed only one thing in the app: the $750.00 check payment on Millie's INV-0036 (goal 2).

## How this walk was run
- **Setup:** origin http://dee.localhost:5273, my own tab (735199184, now closed). Everything ran inside a same-origin iframe of 1280x800; contentWindow.innerWidth read 1280. I signed in myself as dee.whitlock@sim.doula.cloud. Sign-in is not counted as a goal action.
- **Conditions:** no network/CPU throttling, reduced motion or forced colors were requested. None were applied.
- **Timing:** the brief's Arm/Read timer ran inside the iframe's own window. `in-page` is the time from my last input to the last DOM change it caused. Every act after sign-in was an in-page change, so there are no `page-load` readings. The first Clients click was timed with a top-window performance.now() stopwatch instead. It read 12197 ms, and that figure is mostly tool retry latency, so treat it as **NOT CAPTURED**.
- **HTTP and console:** not captured. The brief's tool list had no read_network_requests or read_console_messages.
- **Screenshot paths (not saved where the brief asked):** the screenshot tool saves only to /tmp/claude-chrome-screenshots-YajFSb/. I had no file tool, so I could not copy shots to `.impeccable/critique/engagement-record-2-round-3/shots/dee-goal-<n>.png`. The real paths are listed under each goal.
- **Tool friction:** many tool calls were refused once with "repeat the identical call" by the auto-mode check and passed on retry. The page itself was not affected.

## Goal 1: what Millie owes and when (2 actions)
- **Act 1 (Clients tab, top nav):** the Clients list opened. Millie's row said "Birth Active · Contract signed", "$750.00 owed 1 Invoice", "Due Jan 1, 2027", "Bethany Kroll +1 more". Timing NOT CAPTURED (see above).
- **Act 2 ("Millie Boyd" link):** her client page, Care tab, in-page 177 ms. The header strip says "Owed $750.00". The Birth card says "Owed $750.00, due Dec 26" and "Contract Signed Oct 17, 2026".
- **Answer:** $750.00, due Dec 26. I read it on the client page: the header's Owed cell plus the Birth card's "Owed" line.
- **Shot:** /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797093370412-100.jpg

## Goal 2: record the check (7 actions)
- **Act 3 ("Birth" link on the card):** the Engagement opened on the **On call** pane (in-page 269 ms). The header strip has Care / Pregnancy / Doulas and **no Owed figure**.
- **Act 4 ("Invoices" in the left pane list):** 6 ms. "Owed $750.00 / Due Dec 26", "Billed $1,500.00 of the $1,500.00 fee", "Not billed yet $0.00". Rows:
  - INV-0036, Dec 26, $750.00, "Owed"
  - INV-0001, Oct 31, $750.00, "Paid", Oct 18, Bank transfer
- **Act 5 (Details chevron on INV-0036):** 8 ms. It expanded to show:
  - "Sent Nov 21"
  - buttons "Record payment", "Void", "Write off"
  - "Void: it was a mistake. Millie owes nothing on it, and the amount goes back to Not billed yet."
  - "Write off: you will not collect it. Millie owes nothing on it, and it stays billed."
- **Act 6 ("Record payment"):** 22 ms. A dialog titled "Record a payment of $750.00" with "Date received" pre-filled 12/12/2026, Method radios (Check / Bank transfer / Cash / Other), "Note (optional)", and "Continue" / "Cancel". **There is no amount field.** Focus landed on the date field.
- **Act 7 (Check radio):** 0 ms. Nothing on screen changed, and no check-number field appeared.
- **Act 8 ("Continue"):** 6 ms. A review step: "Check the payment", Amount $750.00, Method Check, Note —, Date received Dec 12, 2026, with buttons "Confirm and record" / "Change" / "Cancel". Focus went to the "Check the payment" heading.
- **Act 9 ("Confirm and record"):** 370 ms. The dialog closed and a green status read "Payment of $750.00 recorded: check, received Dec 12, 2026." Focus moved to that status. On the same screen, with no reload:
  - "Owed $0.00" (the Due line is gone)
  - Billed still $1,500.00; Not billed yet still $0.00
  - INV-0036 now reads "Paid", Dec 12, Check
  - The expanded row now offers "Refund payment" and "Reverse payment", with "Refund if you are giving the money back. Reverse if it never arrived, like a check that bounced."
  - Nothing else on the page changed; the header strip has no money figure to update.
- **Shot:** /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797093436815-106.jpg
- **Seen later:** back on the Clients list, Millie's Money cell read **"$750.00 paid"**, though both invoices ($1,500 total) are now paid. Her client page read "Owed: Nothing owed".

## Goal 3: is the contract signed, who sent it, when (1 action)
- **Act 10 ("Contract" pane):** 8 ms. The pane shows:
  - "Draft, done, Oct 8 by Renata Alvarez"
  - "Sent, done, Oct 10 by Renata Alvarez"
  - "Signed, done, Oct 17 as Camille Boyd"
  - "Fee $1,500.00"
  - "Download signed Contract (PDF)", "Read the Contract text", "Void this Contract"
- **Answer:** signed Oct 17 (as Camille Boyd). Renata sent it Oct 10. The pane shows no year; the client page gave 2026.
- **Shot:** /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797093446482-107.jpg

## Goal 4: start cancelling Millie's contract, then back out (2 actions)
- "Void this Contract" is a link-styled button below the 800px fold. I scrolled to it (scrolling is not counted).
- **Act 11 ("Void this Contract"):** 11 ms. A confirm panel opened inline, not as a dialog. It reads "Void this Contract?" and: "Voiding ends this Contract for good. Nothing more can be invoiced under it. An Invoice already sent stays owed until it is paid, or until an Owner or Admin writes it off. A new Contract starts again from a Draft." Buttons: red "Void this Contract" and "Cancel". Focus went to the "Void this Contract?" heading.
- **Act 12 ("Cancel"):** 12 ms. The panel closed.
- **Focus after backing out:** it returned to the "Void this Contract" link-button.
- **Note:** the word on screen is "Void"; Dee says "cancel". Nothing anywhere said "cancel".
- **Shot:** /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797093477611-110.jpg

## Goal 5: Imani's overdue payment (6 actions)
- **Act 13 (Clients):** 371 ms. The list row says "Imani Brooks, Postpartum Active, Contract signed, $600.00, 12 days overdue, 1 Invoice".
- **Act 14 (click the Name filter) and Act 15 (type "Imani", Enter):** 133 ms. The list filtered to one row.
- **Act 16 ("Imani Brooks"):** 149 ms. The header says "Owed $600.00, 12 days overdue". No date is shown.
- **Act 17 ("Postpartum" card link):** 230 ms. The Engagement opened on **Visits**. The pane list is in a different order here: Visits, Invoices (red !), Birth outcome, Contract (warning), Care Plan, Messages, Birth Plan, Offers, On call, Activity, Details.
- **Act 18 ("Invoices"):** 6 ms. The pane shows:
  - "Owed $600.00", "$600.00 overdue since Nov 30"
  - "Billed $600.00 of the $950.00 fee"
  - "Not billed yet $350.00 left to bill on the $950.00 fee", a "Create Invoice" button, "due Jan 11, 2027", "Change"
  - INV-0003, due Nov 30, $600.00, "Overdue", **already expanded**: "Sent Oct 31", "Record payment", "Void", "Write off", with the same Void and Write off sentences as Millie's (naming Imani)
- **Answer:** $600.00, overdue since Nov 30. I read it in the Engagement's Invoices pane. The client page and the list only say "12 days overdue".
- **The choices on that invoice:**
  - **Record payment:** no explanation line; on Millie's it opened a date/method form.
  - **Void:** "it was a mistake. Imani owes nothing on it, and the amount goes back to Not billed yet."
  - **Write off:** "you will not collect it. Imani owes nothing on it, and it stays billed."
  - There was no reminder or send-again control on this invoice.
- **Shot:** /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797093542583-113.jpg

## Goal 6: the request to cancel Imani's contract (1 action)
- **Act 19 ("Contract" pane, which carries a warning icon):** 11 ms. The request sits at the top:
  - "Priya Raman asked to void this Contract", "Dec 11"
  - "Imani moved in with her mother in Ohio after the baby came, so I will not be seeing her."
  - the same Voiding explanation as Millie's
  - buttons "Void this Contract" (red) and "Decline"
  - below that, the timeline: Draft Aug 30 by Renata Alvarez, Sent Aug 30 by Renata Alvarez, Signed Aug 31 as Imani Brooks, Fee $950.00
- I did not answer it.
- **Shot:** /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797093551333-114.jpg

## Goal 7: Tamsin's offers (7 actions)
- **Act 20 (Clients):** 249 ms.
- **Act 21 ("Tamsin Reyes"):** 160 ms. "Doula: No Doula yet", "Contract: Sent Dec 7, not signed", "Nothing owed".
- **Act 22 ("Birth" link):** 202 ms. The Engagement opened on **Contract**: Sent Dec 7 by Dee Whitlock, "Not opened yet", "Waiting for Tamsin", and "The Client was emailed a reminder today. You can send it again on Dec 13." The header has "Intake, Start care" and "No Doula yet, Put a Doula on".
- **Act 23 ("Offers"):** 7 ms. The pane shows:
  - "1 Offer open, sent Dec 12." and an "Offer this work" button
  - "Awaiting a decision until Dec 19", Yolanda Prieto, $450.00 offered Dec 12, "Read the terms", "Withdraw"
  - Earlier Offers:
    - Withdrawn Dec 12, Lena Vasquez $450.00
    - Declined Dec 12, Yolanda Prieto $450.00
    - Declined Dec 12, Fern Okada $450.00
    - Expired Nov 19, Fern Okada $450.00
    - Expired Nov 19, Trish Halvorsen $450.00
  - Each earlier offer has only "Read the terms". No reason for a decline is shown.
  - Yolanda appears both as declined and as open, both dated Dec 12. Other walkers share this data today, so this may be their activity.
- **Act 24 ("Offer this work"):** 44 ms. A dialog "Offer this work":
  - "Offer this work to" with the line under it "If the Doula is a contractor, you will be asked for the fee."
  - radios "Someone already at this Practice" / "Someone new, by email"
  - "Client's first initial" pre-filled "T", "General area" (empty), "Due date" 01/06/2027, "Terms" (empty)
  - "Send Offer" / "Cancel"
  - Focus went to the first radio.
- **Act 25 ("Someone already at this Practice"):** 5 ms. A "Doula" select appeared, "Choose a Doula", listing 14 names. The list includes Yolanda Prieto, Fern Okada, Lena Vasquez and Trish Halvorsen, with no mark that they were already offered or declined.
- **Act 26 ("Cancel"):** 12 ms. The dialog closed and focus returned to "Offer this work".
- **Shot:** /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797093593308-117.jpg

## Goal 8: Reese Bishop's unpaid doula fee (6 actions)
- **Act 27 (Clients):** 210 ms. There are two Reeses: "Reese Calloway" and "Reese Bishop" ("Contract sent, Due May 9, 2027, Joss Adeyemi +1 more"). Reese Bishop was below the fold; I scrolled.
- **Act 28 ("Reese Bishop"):** 124 ms.
- **Act 29 ("Birth"):** 177 ms. The Engagement opened on **Visits**. This one has a "Doula fees" pane.
- **Act 30 ("Doula fees"):** 8 ms. The pane shows:
  - "Owed to Lena Vasquez since Dec 12"
  - Lena Vasquez, $450.00, "on this work since Dec 12"
  - "Mark fee paid to Lena Vasquez"
  - "Only a fee agreed on an Offer is listed here. Joss Adeyemi has no agreed fee on this work."
- **Act 31 ("Mark fee paid to Lena Vasquez"):** 18 ms. A dialog "Record paying Lena Vasquez $450.00" with "Date paid" 12/12/2026, Method radios Check / Bank transfer / Cash / Other, "Note (optional)", and "Continue" / "Cancel". Focus went to the date.
- **Act 32 ("Cancel"):** 9 ms. The dialog closed and focus returned to "Mark fee paid to Lena Vasquez".
- **Shot:** /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797093655767-120.jpg

## Goal 9: who changed Millie's on-call cover, and who put Bethany on (5 actions)
- **Act 33 (Clients):** 188 ms.
- **Act 34 ("Millie Boyd"):** 154 ms. It now says "Owed Nothing owed".
- **Act 35 ("Birth"):** 248 ms. The Engagement opened on On call.
- **Act 36 ("Activity"):** 16 ms. Filters: All / Care and Visits / Contract and money / Doulas and on call. Under "Today":
  - "Care Plan changed", Priya Raman, 11:38am
  - "Visit added for Dec 17, 2026, 2:00pm", Priya Raman, 11:37am
  - "Payment recorded", Dee Whitlock, 11:37am
  - "Visit notes updated", Priya Raman, 11:37am
  - "Time a Doula cannot be reached recorded", Renata Alvarez, 11:11am
  - "Load more"
- **Act 37 ("Doulas and on call" filter):** 103 ms (URL ?activity=doulas). Under "Today":
  - "Time a Doula cannot be reached recorded", Renata Alvarez, 11:11am
  - "Doulas on call changed: Bethany Kroll, from Jan 1, 2027", Renata Alvarez, 11:11am
  - "Doulas on call changed: Priya Raman, through Dec 31, 2026", Renata Alvarez, 11:11am
  - "Doula added: Bethany Kroll", Renata Alvarez, 11:11am
  - Under "Oct 3": "Doula added: Priya Raman", Priya Raman, 11:20am
- **Answer:** Renata Alvarez changed the on-call cover most recently, today at 11:11am. Renata Alvarez also put Bethany on, today at 11:11am. All of Renata's entries share the same time stamp, so I can't tell which came last.
- **Shot:** /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797093687540-121.jpg

## Action counts per goal
| Goal | Actions |
|---|---|
| G1 | 2 |
| G2 | 7 |
| G3 | 1 |
| G4 | 2 |
| G5 | 6 |
| G6 | 1 |
| G7 | 7 |
| G8 | 6 |
| G9 | 5 |

37 acts in total. NOT CAPTURED: act 1's timing; HTTP and console for every act.

## Dee's two answers

**What did I reach for and not find?**
"Once I'm inside the booking, I want to see what she owes up in that top strip, like the client page shows. Instead I have to open Invoices. The client page and the list just say '12 days overdue', and I had to dig into the booking to get the real date, Nov 30. On Imani's overdue bill there's no 'send a reminder' button, only pay, void or write off. When I went to offer Tamsin's work, the doula picker didn't tell me Yolanda already has it open, or that Fern and Lena had already passed. And the offers list says 'Declined' but never why. Back on the client list, Millie shows '$750.00 paid' when she's paid the whole $1,500, so I'd second-guess that column. Little things: every booking opens on a different tab, and the contract dates don't show a year."

**Was there a word I'd have to ask someone about?**
"'Void' versus 'Write off'. Each comes with a line telling me what it does, and I did read it, but I still had to stop and think. And Renata said 'cancel', which the screen never says. 'Reverse payment' versus 'Refund payment' is the same kind of thing, though that sentence is clear enough. 'On call since Dec 11' and 'Earlier Offers' I get. 'Not billed yet' I understand, but I'd say 'left to bill'."


