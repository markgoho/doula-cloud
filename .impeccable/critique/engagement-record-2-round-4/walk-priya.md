# Priya walk (slug: priya), origin http://priya.localhost:5273

**Conditions:** the browser window was 538x558. I walked inside a same-origin iframe of 375x740, and `contentWindow.innerWidth` read 375. Because the window is only 558 tall, anything in the frame below y≈558 was out of my real viewport. I pressed those controls (Save changes, Save Visit, Send, the message box) with `.click()` or `.focus()` in the frame, and typed the text with real keystrokes.

**Network throttling, CPU throttling, reduced motion:** NOT APPLIED (none named; this browser can't set them anyway).

**HTTP and console:** NOT CAPTURED for every act. I did not call `read_network_requests` or `read_console_messages`.

**Timing:**
- The first acts used the Arm/Read timer.
- When an act was a JS `.click()`, no pointerdown fired, so Arm/Read could not time it. For those I used a top-window MutationObserver: `performance.now()` at the click, then the last mutation before 700–1000 ms of quiet.
- `ms` is exactly what each act returned. A low value such as 2–8 ms means the pane swapped in place with no network wait I could see.

**Screenshot ids:** almost every tool call had to be sent twice. The auto-mode classifier returned "repeat the identical call" on most of them. Ids below are the ones that came back.

**Before the goals: sign-in**
- I typed the email and password and pressed Enter. The page loaded "Overview — DoulaCloud" at /practices/61f9220f-….
- What the Overview showed:
  - "Offers awaiting your answer … You have no offers."
  - "Clients waiting on a reply: Millie Boyd, Last message 1 minute ago".
  - "Recent activity", with Renata's actions on other Clients: "Contract for Odette Fairweather changed", "Price set on the Contract for Odette Fairweather", "Client record created for Zuri Rutherford", "Client record created for Priscilla Okoye", plus "Ruthanne Kowalczyk / Imelda Vance / Brielle Tran invited to sign in".
- **Her:** I'm doula-only. Why do I see a price being set on Odette's contract, and new Clients who aren't mine?

## Goal 1: pain relief (7 actions)

**Act 1. Menu (☰), real click**
- Timing: in-page 11 ms. Shot: ss_54177uia5.
- Saw: the nav "Overview, Clients, Schedule, On call, Invoices, Contracts, Offers, Settings", then "Practice: Rooted Birth Collective".
- Her: Invoices and Contracts in my menu? I don't bill.

**Act 2. "Clients", real click**
- Timing: in-page 840 ms. Shot: ss_0849e0fu5.
- Saw:
  - "Show only: Who owe money / Active, with no Contract / Mine (checked)".
  - "Showing 5 of your Clients, soonest due first, then most recently ended."
  - Millie Boyd: "Status: Birth, Active, ·Contract signed; Money: $750.00, owed, 1 Invoice; Date: Due Jan 1, 2027; Doula: You, Bethany Kroll".
  - The other rows also carry money, for example Imani Brooks "$600.00, 12 days overdue".

**Act 3. "Millie Boyd", real click**
- Timing: in-page 739 ms. Shot: ss_2674g19rx.
- Saw the Client page:
  - "(585) 555-0142", "Start new work".
  - "Care: Birth, Active", "Doula: Bethany Kroll and Priya Raman", "Owed: $750.00", "Client since: Oct 2026".
  - Section list: "Care / Details / Practice questions / Notes / Activity".

**Act 4. "Care", real click**
- Timing: in-page 11 ms. Shot: ss_31410gqmb.
- Saw: "Care", then "Active since Oct 3, 2026", a "Birth" link, "Due Jan 1, 2027 (37 weeks)", "Contract Signed Oct 17, 2026", "Owed $750.00, due Dec 26".

**Act 5. "Birth" link, JS click**
- Timing: page-load 30 ms, from the Read function after a JS click, so this number is not reliable.
- Saw her care page:
  - "Millie Boyd", "Message the Client", "(585) 555-0142".
  - "Care Active End care", "Pregnancy 37 weeks, Due Jan 1, 2027 Change", "Doulas Priya Raman, Bethany Kroll".
  - Section list: On call (⚠ mark), Birth Plan, Visits, Messages (⚠ mark), Care Plan, Contract, Invoices, Birth outcome, Activity, Details.
- Shot: ss_1486b475e.

**Act 6. "Birth Plan", JS click**
- Timing: 8 ms.
- Saw:
  - "Answered 13 of 15 questions answered".
  - "Last changed Nov 28, 2026 by Priya Raman". I never changed it.
  - "Read: Millie has not read it yet".
  - Collapsed groups: "When labor starts 5 of 5 answered", "Comfort and pain relief 3 of 4 answered", "If plans change 2 of 3 answered", "After the birth 3 of 3 answered".

**Act 7. "Comfort and pain relief", JS click**
- Timing: 3 ms.
- Saw:
  - "What helps you when you are in pain: Counter pressure on my lower back, a cold cloth, and Marcus counting with me."
  - "Preferred pain relief: Open to options in the moment."
  - "Anything else about pain relief: No epidural unless I ask twice. Nitrous if it is offered."
  - "Not answered: Anything you want to avoid".
- Shot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797100811319-123.jpg
- **Answer, read out:** "No epidural unless I ask twice. Nitrous if it is offered." Also "Open to options in the moment".
- Her: Right, her. Seven taps to get there, though. The client list and the client page don't link straight to the birth plan; I had to go through "Care" and then a link called "Birth".

## Goal 2: on call tonight (2 actions)

**Act 8. "← Millie Boyd" back link, JS click**
- Timing: 35 ms.
- Saw the section list again. The On call line's accessible name is "On call, Nobody tonight".

**Act 9. "On call", JS click**
- Timing: 6 ms.
- Saw:
  - "Nobody on call from 6:00pm: you cannot be reached until Sun Dec 13, 10:00am."
  - "Bethany Kroll, On call for no other birth today, [Put Bethany on call tonight]".
  - "Every Owner and Admin has been told."
  - "Add a time a Doula cannot be reached".
  - "Doulas on this birth: Priya Raman On call Fri Dec 11 to Thu Dec 31; Bethany Kroll On call Fri Jan 1, 2027 to Fri Jan 15, 2027", then "On call from 37 weeks."
  - "When a Doula cannot be reached: Priya Raman Sat Dec 12, 6:00pm to Sun Dec 13, 10:00am, Nobody covering, At a wedding four hours away", with Change and Clear.
- Shot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797100838201-125.jpg
- **Answer:** No. In the On call section of her page, it says nobody is on call from 6:00pm because I can't be reached until Sun Dec 13, 10:00am. Bethany is free and there's a button to put her on.
- Her: That's clear, and the warning triangle on the list told me before I opened it. The data has me at a wedding, which doesn't fit "I'm in the corridor tonight". I'd still tap "Put Bethany on call tonight".

## Goal 3: add to the last visit's notes (7 actions, including 2 key or typing acts)

**Act 10. "← Millie Boyd" then "Visits", 2 JS clicks**
- Timing: 31 ms and 7 ms.
- Saw:
  - "Visits", "Coming up", "Add a Visit", "Last Visit: Sat Nov 28".
  - "Tue Dec 15, 11:00am, Prenatal, Priya Raman, Write notes, No notes yet."
  - "Not yet scheduled, Prenatal, Priya Raman, Write notes, No notes yet."
  - "Earlier: Sat Nov 28, 3:00pm, Prenatal, Priya Raman, Change", then that visit's notes.
- In the DOM text the kind reads "Prenatal, " with a trailing comma before the name, but the screen shows "Prenatal, Priya Raman".
- Shot: ss_47354v8cf.

**Act 11. "Last Visit: Sat Nov 28", JS click**
- Timing: 0 ms. Nothing in the DOM changed: the page scrolled, and focus moved to the Nov 28 item.
- Shot: ss_9569y7ygg.

**Act 12. "Change" under Nov 28, real click**
- Saw a "Change the Visit" form inline:
  - "Scheduled date and time: Leave it empty if the Visit is not scheduled." with 11/28/2026 03:00 PM.
  - "Notes": a textarea that already had focus.
  - "Save changes", "Cancel".
- There is no visit-type field.
- Shot: ss_7964xii5y.

**Act 13. Ctrl+End, then typed " Walk check: talked through the drive to the hospital."**

**Act 14. "Save changes", JS click (it was at y=735 in the frame)**
- Timing: 106 ms.
- Saw:
  - The form closed.
  - A green box, "Visit saved: Sat Nov 28, 3:00pm.", which took focus.
  - The Nov 28 notes now end with "…Her iron is back in range. Walk check: talked through the drive to the hospital."
- Shot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797100893710-130.jpg
- **What the screen did:** it closed the form, showed "Visit saved: Sat Nov 28, 3:00pm." in green near the top of Visits, and the sentence is now in the notes.
- Her: Good. I had to tap "Change" to write notes on a past visit, though. Upcoming ones say "Write notes".

## Goal 4: book a prenatal for next Thursday at 2pm (5 actions + 1 mistake)

**Act 15. "Add a Visit", real click**
- Timing: not captured.
- Saw: "Add a Visit", "Scheduled date and time (optional)" with an empty mm/dd/yyyy --:-- -- field, "Save Visit", "Cancel".
- There is no choice of prenatal, birth or postpartum.
- Shot: ss_0781d6nje.

**Act 16. Clicked the field and typed "121720260200P"**
- The year segment swallowed the digits and showed "12/17/202602 12:--". It took 6 digits.
- Her: oops.

**Act 17. Clicked the month segment again, typed "12172026", pressed Right, typed "0200P"**
- Value became 2026-12-17T14:00.

**Act 18. "Save Visit", JS click**
- Timing: 223 ms.
- Saw:
  - "Your Visit is added." (green, took focus).
  - The list now reads "Tue Dec 15, 11:00am Prenatal" / "Thu Dec 17, 2:00pm Prenatal, Priya Raman, Write notes, No notes yet." / "Not yet scheduled Prenatal" / Earlier….
- Shot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797100939364-133.jpg
- **Answer:** "Your Visit is added." The new Thu Dec 17, 2:00pm visit sits under "Coming up", after Dec 15 and before "Not yet scheduled", which is where I'd expect it.
- I couldn't pick "prenatal"; it labelled itself Prenatal.
- Her: Fine, but I'd want to say what kind of visit it is, the birth or a postpartum, not have it chosen for me. And what is that "Not yet scheduled" visit?

## Goal 5: messages (5 actions)

**Act 19. Back to the section list, JS click**
- Timing: 28 ms.
- **The Messages line, before opening:**
  - Visible words: "Messages", with a speech-bubble icon on the left and a yellow warning triangle on the right. It is the same triangle as On call.
  - Accessible name: "Messages, Unanswered since today".
- Shot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797100953692-134.jpg
- Also, the "Birth Plan" line still had a shaded "current" look while "Visits" had the focus ring.

**Act 20. "Messages", real click**
- Saw: "Messages", "Unanswered since Sat Dec 12, 1:36pm.", "Show earlier Messages", then:
  - Wed, Dec 9, Renata Alvarez 9:22am: "Renata here. I am Priya's backup if she is with another family when you call…"
  - Sat, Dec 12, Millie 1:36pm: "Thank you. Could we move Thursday's visit to the afternoon?"
  - Millie 1:36pm: "Also, the tightenings this morning came every ten minutes for about an hour, then stopped. Is that something to tell you about?"
- Below: a message box (placeholder and aria "Message Millie"), "Attach a file", "Send", "A JPG, PNG, GIF, WEBP or PDF, up to 10MB".
- **Most recent from her:** the tightenings message above.

**Act 21. Focused "Message Millie" and typed "Yes, Thursday afternoon works. See you at 2."**
- The box was below my real viewport, so I focused it with `.focus()`.

**Act 22. "Send", JS click**
- Timing: 38 ms.
- Saw:
  - The status line changed to "You answered Sat Dec 12, 1:43pm."
  - My bubble appeared: "Priya Raman 1:43pm Yes, Thursday afternoon works. See you at 2."
  - "Message sent." showed, as a live status.
  - The box emptied and kept focus.
- Shot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797100986295-137.jpg

**Act 23. "← Millie Boyd", without reloading**
- Timing: 33 ms.
- **The Messages line now:**
  - Visible words: "Messages".
  - Accessible name: "Messages", with no aria-label.
  - The warning mark is gone.
  - On call still reads "On call, Nobody tonight" with ⚠.
- Nothing on the page contains "Unanswered", "waiting", "reply" or "answer". I did not go back to Overview to check its "Clients waiting on a reply" box.
- Shot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797101003046-139.jpg
- Her: The flag cleared straight away, good. But the same triangle means "nobody on call" and "she's waiting for you". I only knew which by opening it.

## Goal 6: Renata's staff-only notes (3 actions + typing)

**Act 24. "Care Plan", real click**
- Saw:
  - "Care Plan: Only Staff see this; Millie never does. Last changed Nov 21, 2026 by Renata Alvarez."
  - Groups: "Before this pregnancy", "At home", …, "After the birth".
  - Each answer has a pencil ("Change: …").
  - Unanswered questions show a label and an "Add" button: "Mood after the last birth", "Help lined up for the first two weeks".

**Act 25. "Add" under "Mood after the last birth", real click**
- An inline textarea labelled "Mood after the last birth" opened with focus, plus "Save" and "Cancel".

**Act 26. Typed "Walk check." and clicked "Save" (JS click)**
- Timing: 83 ms.
- Saw:
  - "Mood after the last birth: Walk check." with "Change: Mood after the last birth".
  - "Saved." (took focus).
  - The header changed to "Last changed Dec 12, 2026 by Priya Raman."
- Shot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797101055895-142.jpg
- Her: Easy. The "Add" buttons only say "Add" on screen; I'd hear "Add: Mood after the last birth" with a reader.

## Goal 7: birth outcome, look and leave (4 actions)

**Act 27. "← Millie Boyd" then "Birth outcome", JS clicks**
- Timing: 33 ms and 4 ms.
- Saw "What happened to the pregnancy?" with three choices:
  - "The baby was born alive": "Still the answer if the baby died later. A neonatal death is a separate, later event."
  - "The pregnancy ended without a living baby": "Care after a loss carries on here, as the same work."
  - "Not known how the pregnancy ended": "For a Client who left before the end. No date is recorded with this answer."
- Then "Record this outcome".

**Act 28. Chose "The baby was born alive"**
- Timing: 2 ms.
- A date field appeared: "When did the pregnancy end? The day the pregnancy ended, which is often not the day you are recording it. For example, 11 3 2026 for November 3, 2026.", with Month, Day, Year, then "Record this outcome".
- Shot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797101071273-143.jpg

**Act 29. "← Millie Boyd" back link, real click**
- I left with nothing recorded. There was no warning and no Cancel button.
- What it asks: only which outcome and the date. Nothing on how the birth went: time, place, kind of birth, who was there, or a notes field.
- Her: It reads like a records form, not "how did the birth go". I'd write that in a visit note instead.

## Goal 8: money on her page (2 actions)

**Act 30. "Invoices", JS click**
- Timing: 4 ms.
- Saw:
  - "Owed $750.00, Due Dec 26"; "Billed $1,500.00 of the $1,500.00 fee"; "Left to bill $0.00 of the $1,500.00 fee".
  - "INV-0036 Status: Owed, Due Dec 26 · $750.00".
  - "INV-0001 Status: Paid, Due Oct 31 · $750.00 · Paid Oct 18 · Method: Bank transfer".
- Shot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797101091866-144.jpg

**Act 31. "← Millie Boyd" then "Contract", JS clicks**
- Saw:
  - "Draft, done Oct 8 by Renata Alvarez; Sent, done Oct 10 by Renata Alvarez; Signed, done Oct 17 as Camille Boyd".
  - "Fee $1,500.00".
  - "Download signed Contract (PDF)", "Read the Contract text", "Ask an Owner or Admin to void this Contract".

**Answer:** yes, money everywhere:
- Clients list: "Money: $750.00, owed, 1 Invoice".
- Client page header: "Owed $750.00".
- Care box: "Owed $750.00, due Dec 26".
- Invoices section: Owed, Billed and Left to bill, both invoices with amounts, and how she paid.
- Contract section: "Fee $1,500.00".
- Menu items: "Invoices" and "Contracts".
- Overview activity: "Price set on the Contract for Odette Fairweather", which is not my Client.

Her: I never set prices or send invoices. I don't need any of this, and I'm not sure I should see what she owes, or another family's contract price.

## Action counts
Goal 1: 7. Goal 2: 2. Goal 3: 7. Goal 4: 5 (+1 mistake on the date field). Goal 5: 5. Goal 6: 3 + typing. Goal 7: 4. Goal 8: 2. No goal hit the six-action give-up limit without progress.

## In Priya's voice
**What I reached for and didn't find:**
- A straight way from my client list to her birth plan. I went through Client page, then "Care", then a "Birth" link.
- A way to say what kind of visit I'm booking: prenatal, the birth, postpartum.
- A Cancel or "leave without saving" on the birth outcome form.
- A place to write how the birth actually went.
- A different mark for "she's waiting on you" versus "nobody's on call".

**Words I'd have to ask about:**
- "Care", as a section and as "End care": is that the same as my client?
- "Birth", as the link name: is that the client, or the birth itself?
- "Start new work".
- "Left to bill".
- "Not yet scheduled", a visit with no date.
- "Practice questions".
- "Last changed … by Priya Raman" on the birth plan, when I don't remember changing it.
- "A neonatal death is a separate, later event": I understood it, but I'd want Renata to tell me what I'm meant to do then.

The tab I opened is closed.
