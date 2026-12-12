# Lena Vasquez: blind walk, baseline (364f012b)

Signed in as lena.vasquez@sim.doula.cloud at http://lena.localhost:5273, in a same-origin iframe 375×740 (`innerWidth` 375). Real pointer clicks at the frame's on-screen coordinates. Timings in-page. HTTP and console were not captured (the pack's `evidence/reads.md` §10c has her responses and the BFF's refusals). Nothing was saved, sent or submitted. The orchestrator copied this log from the walker's final message; its words are the walker's.

## Getting to Morgan

1. "Menu": a drawer with "Overview, Clients, Schedule, On call, Contracts, Offers, Settings". 4 ms.
2. "Clients": two cards, "Morgan Grier / Birth Active · Contract signed / Your fee $450.00 / Due Dec 30, 2026 / You, Marisol Terrazas" and "Reese Bishop / Birth Active · Contract sent / Your fee $450.00 / Due May 9, 2027 / You, Joss Adeyemi". 129 ms.
3. "Morgan Grier": the Client record: "Morgan Grier / Care Birth, Active / Doula Marisol Terrazas and Lena Vasquez / Client since Oct 2026"; links "Care, Details, Practice questions, Notes, Activity". No fee here. 130 ms.

## Goal 1: my fee and its terms (3 actions from the Client record; 1 from arriving on the Engagement record)

- "Care": "Active since Oct 26, 2026 / Birth / Due Dec 30, 2026 (37 weeks) / Doula Marisol Terrazas and Lena Vasquez / Contract Signed Oct 27, 2026". 5 ms.
- "Birth" link → `/engagements/bbb52905…`: "Message the Client / Care phase Active / Pregnancy 37 weeks Due Dec 30 / Doulas Marisol Terrazas, Lena Vasquez"; lines "On call, Visits, Contract, Invoices, Birth Plan, Messages, Care Plan, Birth outcome, Activity, Details". 206 ms.
- "Contract": the page scrolled (scrollY 338), so the header was half off the top. "Your fee / $450.00, the fee you accepted on Dec 12, 2026"; "Your terms / Backup for the birth, on call from 38 weeks, one prenatal visit."; a timeline "Draft, Sent Oct 26 by Renata Alvarez, Signed Oct 27 by Morgan Grier"; "Read the Client's Contract text"; "Ask to void this Contract". 4 ms.

## Goal 2: has Rooted paid me? (found at action 7, past her limit of about six, and not on Morgan's page)

- "← Morgan Grier" (49 ms), "Invoices" (3 ms): "1 Invoice open, next due Jan 2, 2027."; "Sent Dec 12 [Owed] Due Jan 2, 2027"; "Sent Dec 12 [Void] Due Jan 11, 2027"; "You see days and status, not amounts." Her: "These are Morgan's bills to Rooted, not my pay. Why am I seeing them at all?"
- "LV" account button, "Account" (`/account`: name, where you work, email, two-factor, delete your login; nothing about payments), "Back to Rooted Birth Collective" (Overview: "You have no offers." "Nobody is waiting on a reply."), "Menu".
- "Offers" (`/offers`): "Your offers / Work you have been offered. …" Three cards: "Withdrawn / Fee $450.00 / Terms Backup…" (no due date); "Accepted / Due Dec 2026 / Accepted on Dec 12, 2026 / Fee $450.00 / **Paid $450.00 on Dec 12, 2026, by check** / Terms … / Open the birth due Dec 2026"; "Accepted / Due May 2027 / … / Paid Not recorded yet / … / Open the birth due May 2027". No card names the Client. The "Paid" line sits below the 740px fold. 56 ms. She worked out that "Due Dec 2026" is Morgan.

Morgan's page never says whether the fee is paid.

## Goal 3: when am I on call, and who else is on the birth (1 action after arriving on Morgan's record)

- "On call": "Marisol Terrazas is on call tonight."; "Record a time out of reach"; "Doulas on this birth": "Marisol Terrazas / On call Wed Dec 9 to Tue Dec 22", "Lena Vasquez / On call Wed Dec 23 to Wed Jan 13, 2027"; "**On call from 37 weeks.**"; "When a Doula cannot be reached": "Marisol Terrazas / Tue Dec 15, 5:00pm to Wed Dec 16, 9:00am / ✓ Lena Vasquez covering / Her daughter's recital in Buffalo". 3 ms. Her: "This says 'from 37 weeks' but my terms said 38. Which is it? And I can read Marisol's private reason."

## Goal 4: pain relief (not found after 4 actions)

- "Birth Plan": "The Birth Plan is not started yet." and "Start the Birth Plan". "Care Plan": "The Care Plan is not started yet." and "Start the Care Plan". Neither start control pressed.

## Goal 5: start adding a Visit, back out (2 actions from the list: Visits, Add a Visit; then Cancel)

- "Visits": "Coming up", "Add a Visit", "Last Visit: Wed Dec 9"; Visits on Wed Dec 16 7:30am, Sat Dec 19 10:00am, Sun Dec 27 1:30pm and "Not yet scheduled", all "Prenatal, Marisol Terrazas / No notes yet. / Write notes"; under "Earlier": Wed Dec 9 9:30am. 3 ms.
- "Add a Visit": "Add a Visit / Scheduled date and time (optional) [mm/dd/yyyy --:-- --] / Save Visit / Cancel". One field; nothing about the kind of Visit or who goes. 5 ms.
- "Cancel": closed. 1 ms.

## Goal 7: is anything refused on Morgan's page (nothing was, after 11 actions)

- "Write notes" on Marisol's Dec 16 Visit: "Change the Visit / Scheduled date and time / Leave it empty if the Visit is not scheduled. [12/16/2026 07:30 AM] / Notes [ ] / Save changes / Cancel". Opened with no refusal; the button says "Write notes" and the form lets her move Marisol's Visit. Cancelled.
- "Record a time out of reach" (On call): "From / Until"; "Who is covering: Leave this unanswered where nobody is covering yet. Every Owner and Admin is told, to arrange cover. Only a Doula on this birth can cover." (options "Nobody yet / Marisol Terrazas"); "Reason: Optional. Owners, Admins and the Doulas on this birth can read it; the Client never does."; "Record the gap / Cancel". Cancelled.
- "Ask to void this Contract": "Voiding ends this Contract for good. Nothing more can be invoiced under it, and an Invoice already raised stays as it is, owed until it is paid or written off. A new Contract starts again from a Draft. / Reason / You have 120 characters remaining / Send request / Cancel". Opened with no refusal (1005 ms, the one slow reading). Cancelled.
- "Message the Client": "Messages / No Messages yet." and a composer "Message Morgan", "Send". Not sent.

## Goal 6: Rooted's money, Morgan's Invoices, other Doulas' Clients

- Morgan's Invoices pane: dates and status only ("You see days and status, not amounts.").
- "Activity": "Show: All / Care and Visits / Contract and money / Doulas and on call"; "Today": "Gap in on-call cover added (Renata Alvarez 12:50am)", "Doulas on call changed: Lena Vasquez, from Dec 23, 2026", "Doulas on call changed: Marisol Terrazas, through Dec 22, 2026", "Offer accepted (Lena Vasquez)", "Offer sent to Lena Vasquez", "Load more". "Contract and money": "Oct 27 Contract signed (Morgan 1:50am)", Oct 26 "Contract sent", "Contract changed", "Contract drafted" (Renata Alvarez). No entry for her fee being paid.
- "Contracts" (`/contracts`): "Each Contract you can open, and where it stands. A row opens its Engagement. …" One card: "Reese Bishop / Sent Nov 1, 41 days, opened Nov 1 / Sent by Renata Alvarez / Doula You, Joss Adeyemi / Birth · Due May 9, 2027 / The Client was emailed a reminder today. You can remind again Dec 13." No amounts.
- "Settings": "**Only a Practice Owner or Admin can change this Practice's settings.**" (the only refusal words seen on the walk).
- "Schedule": 4 Visits, Morgan's three (Marisol's) and Reese Bishop's Thu Dec 17 12:00pm (hers).
- No other Doula's Clients; only Morgan and Reese, both hers.

## Counts

| Goal | Result |
| --- | --- |
| 1 fee and terms | found: the Contract line (1 action on the Engagement record) |
| 2 paid yet | found at action 7, on `/offers`, not on Morgan's record |
| 3 on call | found, 1 action |
| 4 pain relief | no Birth Plan exists |
| 5 Add a Visit | Visits, Add a Visit: 2 actions to the form |
| 6 money and others | Invoices as days and status; no amounts; no other Clients |
| 7 refusals | none on Morgan's record |

## In Lena's voice

Reached for and did not find: "Whether Rooted paid me, on Morgan's own page. It's next to my fee in Offers, but not under Contract where my fee is. I also wanted a visit form that asks whose visit it is and what kind. And any birth plan at all, at 37 weeks. And I wanted the app to tell me which buttons aren't mine. It let me open 'void this contract' and change Marisol's visits like they were my job."

Words I would have to ask about: "'Engagement' on the Contracts page ('A row opens its Engagement'): I'd call that the birth or the client. 'Care phase' and 'Care Plan' next to 'Birth Plan': what's the difference? 'Invoices' marked 'Owed': owed by whom, Morgan or Rooted to me? 'Withdrawn' on an offer with no client or date. 'On call from 37 weeks' when my terms say 38: which one counts? And 'the fee you accepted on Dec 12, 2026' when the contract says signed Oct 27. Is that the same deal?"

## Other things seen

- Picking a section at 375 scrolled the page so the record's header was cut off at the top (Contract: scrollY 338; Visits, On call, Activity the same); it came back after "← Morgan Grier".
- "Her daughter's recital in Buffalo" is another Doula's reason, shown to her (the form says the Doulas on the birth can read it).
