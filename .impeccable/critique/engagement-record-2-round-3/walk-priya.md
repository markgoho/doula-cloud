# Walk log: priya (Priya Raman, Doula only), phone frame 375x740, origin http://priya.localhost:5273

Setup: I signed in at /login in the top-level tab as priya.raman@sim.doula.cloud. The app landed on /practices/8d46d6b6-…/ (Overview). I then added a same-origin iframe (375x740, contentWindow.innerWidth = 375) and did every goal inside it.

Conditions:
- Network or CPU throttling: NOT APPLIED (the brief named none).
- Saving shots: NOT APPLIED to the brief's folder. I had no file-write tool, so I could not copy shots into /home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/critique/engagement-record-2-round-3/shots/. The paths below are where the browser tool saved them. The caller needs to copy them as priya-goal-<n>.png.

How I pressed things: I pressed controls with element `.click()` inside the frame. I typed with real `computer` typing into a field I had focused inside the frame.

How I timed things: each timing is performance.now() before the press to after the wait for the expected change. The wait includes a fixed settle sleep of 300–1200 ms, so each number is an upper bound, not a true response time.

Other people's data: the data is shared with other walkers. Overview showed "Payment from Millie Boyd recorded — Dee Whitlock" during my walk, so the money figures could change while I was walking.

## Before goal 1 (what Overview showed when I landed)
- **Overview, as landed (not an act):**
  - Headings: "Offers awaiting your answer … You have no offers."; "Clients waiting on a reply: Millie Boyd, Last message 23 minutes ago".
  - "Recent activity" lists other Clients' business: "Price set on the Contract for Odette Fairweather", "Contract drafted for Odette Fairweather", "Client record created for Zuri Rutherford", "Ruthanne Kowalczyk invited to sign in" and others, all by Renata Alvarez.
  - Her: I do not know who Odette or Zuri are. Why am I seeing their prices?

## Goal 1: pain relief (7 actions, one of them wasted)
1. **Menu** (button), 808 ms. The nav opened: "Overview, Clients, Schedule, On call, Invoices, Contracts, Offers, Settings".
2. **Clients** link, 204 ms. Clients list: "Showing 5 of your Clients, soonest due first, then most recently ended." Filter is on "Mine". Rows:
   - "Millie Boyd … Money: $750.00, owed, 1 Invoice … Due Jan 1, 2027 … Doula: You, Bethany Kroll"
   - Tessa Moreau "$1,500.00, paid"
   - Imani Brooks "$600.00, 12 days overdue"
   - Grace Whitfield and Mira Castellanos (no money shown)
3. **Millie Boyd** (row link), 714 ms. Client page at /clients/37d09efe-…:
   - "Millie Boyd (585) 555-0142 | Start new work | Care: Birth, Active | Doula: Bethany Kroll and Priya Raman | Owed $750.00 | Client since Oct 2026"
   - Links: "Care, Details, Practice questions, Notes, Activity"
4. **Care** link (#care), 808 ms. "Active since Oct 3, 2026 / Birth Due Jan 1, 2027 (37 weeks) / Doula … / Contract Signed Oct 17, 2026 / Owed $750.00, due Dec 26". No Birth Plan here. Wasted action.
5. **Birth** link (to /engagements/9565bcf8-…), 1017 ms. Engagement page:
   - Header: "Millie Boyd | Message the Client | (585) 555-0142 | Care Active | End care | Pregnancy 37 weeks | Due Jan 1, 2027 Change | Doulas Priya Raman, Bethany Kroll"
   - Pane list: "On call, Birth Plan, Visits, Messages, Care Plan, Contract, Invoices, Birth outcome, Activity, Details"
6. **Birth Plan** (#birth-plan), 724 ms. "Answered 13 of 15 questions answered | Last changed Nov 28, 2026 by Priya Raman | Read: Millie has not read it yet". Sections collapsed: "When labor starts 5 of 5 answered / Comfort and pain relief 3 of 4 answered / If plans change 2 of 3 / After the birth 3 of 3". Below them: "Print or save as a PDF", "Change the Birth Plan".
7. **Comfort and pain relief** (disclosure), 301 ms. It reads exactly:
   - "What helps you when you are in pain: Counter pressure on my lower back, a cold cloth, and Marcus counting with me."
   - "Preferred pain relief: Open to options in the moment."
   - "Anything else about pain relief: No epidural unless I ask twice. Nitrous if it is offered."
   - "Not answered: Anything you want to avoid"
- Shot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797093367674-99.jpg
- Her: There it is: no epidural unless she asks twice. It took me a wrong turn through "Care" on her Client page first. I had to know that the word "Birth" was the way into her care.

## Goal 2: on call tonight (1 action)
8. **On call** (#on-call), 821 ms. The On call pane:
   - Warning: "Nobody on call from 6:00pm: you cannot be reached until Sun Dec 13, 10:00am."
   - "Bethany Kroll — On call for no other birth today — [Put Bethany on call tonight]"
   - "Every Owner and Admin has been told."
   - "[Add a time a Doula cannot be reached]"
   - "Doulas on this birth: Priya Raman On call Fri Dec 11 to Thu Dec 31; Bethany Kroll On call Fri Jan 1, 2027 to Fri Jan 15, 2027. On call from 37 weeks."
   - "When a Doula cannot be reached: Priya Raman Sat Dec 12, 6:00pm to Sun Dec 13, 10:00am, Nobody covering, At a wedding four hours away, Change, Clear"
- Shot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797093380611-101.png
- Her: Nobody is on call for Millie tonight from 6pm, and the "you" is me, because I am at a wedding. The answer is in the On call section of her page. Bethany is free, and there is a big button to put her on. I am not sure I am allowed to press it.

## Goal 3: add to the last visit's notes (3 actions)
9. **Visits** (#visits), 910 ms.
   - "Coming up: [Add a Visit] | Last Visit: Sat Nov 28 | Tue Dec 15, 11:00am Prenatal, Priya Raman, Write notes, No notes yet. | Not yet scheduled Prenatal, Priya Raman, Write notes, No notes yet."
   - "Earlier: Sat Nov 28, 3:00pm Prenatal, Priya Raman [Change] Third prenatal visit. Walked the way to the hospital entrance…"
   - Then Nov 21 (Bethany) and Nov 14.
10. **Change** (aria-label "Change the Visit on Sat Nov 28, 3:00pm"), 803 ms.
    - An inline form opened: "Change the Visit | Scheduled date and time (2026-11-28T15:00) | Leave it empty if the Visit is not scheduled. | Notes [existing text] | Save changes | Cancel".
    - Focus moved into Notes. I typed " Walk check: talked through the drive to the hospital." at the end.
11. **Save changes**, 812 ms.
    - The form closed. Status banner: "Visit saved: Sat Nov 28, 3:00pm." It took focus.
    - The notes now end "…Her iron is back in range. Walk check: talked through the drive to the hospital."
- Shot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797093426532-104.png
- Her: Easy. But the button said "Change", not "notes", so I had to guess that the notes lived behind it.

## Goal 4: book next Thursday 2pm prenatal (3 actions)
12. **Add a Visit**, 814 ms.
    - The form is "Add a Visit | Scheduled date and time (optional) | Save Visit | Cancel".
    - Focus went to the form heading. The form has no choice of prenatal, birth or postpartum.
    - I tapped the date field and typed 12/17/2026 02:00 PM. The value read 2026-12-17T14:00.
13. Date field entry (counted as one action).
14. **Save Visit**, 808 ms.
    - Status: "Your Visit is added."
    - The list is now "Tue Dec 15, 11:00am Prenatal… / Thu Dec 17, 2:00pm Prenatal, Priya Raman, Write notes, No notes yet. / Not yet scheduled Prenatal…".
- Shot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797093469415-109.png
- Her: It landed where I expected, in date order under Coming up, and it says Prenatal. But I was never asked what kind of visit it was. What if this had been the postpartum?

## Goal 5: read and reply to Millie (4 actions)
15. Back to the pane list (tapped "Millie Boyd"), 610 ms.
16. **Messages** (#messages), 1219 ms.
    - Top: "Unanswered since Sat Dec 12, 11:11am."
    - Thread: Renata Dec 9 "Renata here. I am Priya's backup…", then Sat Dec 12, Millie 11:11am: "Thank you. Could we move Thursday's visit to the afternoon?"
    - Most recent, Millie 11:11am: "Also, the tightenings this morning came every ten minutes for about an hour, then stopped. Is that something to tell you about?"
    - Composer: "Message Millie" (placeholder, which is also the aria-label; no visible label), "Attach a file", "Send", "A JPG, PNG, GIF, WEBP or PDF, up to 10MB".
17. Tapped the composer and typed "Yes, Thursday afternoon works. See you at 2."
18. **Send**, 1011 ms.
    - My bubble appeared: "Priya Raman 11:38am Yes, Thursday afternoon works. See you at 2."
    - Status: "Message sent." The composer cleared and kept focus.
    - The top line changed to "You answered Sat Dec 12, 11:38am."
    - Later, on Overview: "Clients waiting on a reply: Nobody is waiting on a reply."
- Shot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797093494213-112.png
- Her: Sent, and the app now says nobody is waiting. But her most recent message, about the tightenings every ten minutes, is still unanswered. Nothing on the screen tells me that anymore.

## Goal 6: Renata's staff-only notes (3 actions)
19. **Care Plan** (#care-plan), 1220 ms.
    - "Only Staff see this; Millie never does. Last changed Nov 21, 2026 by Renata Alvarez."
    - Answered questions each have "Change: <question>". The two empty ones show "Mood after the last birth [Add]" and "Help lined up for the first two weeks [Add]".
20. **Add** (aria "Add: Mood after the last birth"), 803 ms. A textarea labeled "Mood after the last birth" took focus, with Save and Cancel. I typed "Walk check."
21. **Save**, 813 ms.
    - It now reads "Mood after the last birth: Walk check." with a pencil icon. Status: "Saved."
    - The header changed to "Last changed Dec 12, 2026 by Priya Raman."
- Shot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797093560505-115.png
- Her: Clear. "Care Plan" is Renata's notes. The line saying Millie never sees it is what I needed.

## Goal 7: start the birth record, then leave (3 actions)
22. **Birth outcome** (#birth-outcome), 1017 ms. "What happened to the pregnancy?" with three radios:
    - "The baby was born alive — Still the answer if the baby died later. A neonatal death is a separate, later event."
    - "The pregnancy ended without a living baby — Care after a loss carries on here, as the same work."
    - "Not known how the pregnancy ended — For a Client who left before the end. No date is recorded with this answer."
    - Then "[Record this outcome]".
23. Chose **The baby was born alive**, 715 ms.
    - Added: "When did the pregnancy end? The day the pregnancy ended, which is often not the day you are recording it. For example, 11 3 2026 for November 3, 2026."
    - Fields: Month, Day, Year.
    - Nothing else is asked: no time, place, type of birth, or how it went. I saw no Cancel button.
24. Tapped **← Millie Boyd** to leave, 812 ms. Back at the pane list with no warning about my unsaved choice. Activity showed no outcome recorded.
- Shot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797093582804-116.png
- Her: I came to write down how the birth went, and it only wants whether the baby lived and the date. Where do I put the story?

## Goal 8: money on Millie's page (2 actions, plus what I had already seen)
25. **Contract** (#contract), 1012 ms.
    - "Draft, done Oct 8 by Renata Alvarez / Sent, done Oct 10 by Renata Alvarez / Signed, done Oct 17 as Camille Boyd / Fee $1,500.00"
    - Buttons: "Download signed Contract (PDF)", "Read the Contract text", "Ask an Owner or Admin to void this Contract"
26. **Invoices** (#invoices), 1008 ms.
    - "Owed $750.00 Due Dec 26 / Billed $1,500.00 of the $1,500.00 fee / Not billed yet $0.00 left to bill on the $1,500.00 fee"
    - "INV-0036 Owed, Due Dec 26 · $750.00 [Details]"
    - "INV-0001 Paid, Due Oct 31 · $750.00 · Paid Oct 18 · Bank transfer [Details]"
- Money seen elsewhere:
  - Client page header: "Owed $750.00".
  - Client page Care section: "Owed $750.00, due Dec 26".
  - Clients list: "$750.00, owed, 1 Invoice", and other Clients' money ("$1,500.00, paid", "$600.00, 12 days overdue").
  - Main nav has "Invoices" and "Contracts".
  - Overview activity: "Price set on the Contract for Odette Fairweather" and "Payment from Millie Boyd recorded — Dee Whitlock".
- Shot: /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797093606424-118.png
- Her: Money is everywhere: her fee is $1,500, $750 is owed by Dec 26, and the invoice numbers and how she paid are all here. I never send invoices, so I should not need any of it.

## Action counts
G1: 7 · G2: 1 · G3: 3 · G4: 3 · G5: 4 · G6: 3 · G7: 3 · G8: 2. I did not give up on any goal.

## Her answers
- **What I reached for and did not find:**
  - A way into her Birth Plan from her Client page. "Care" there showed money, not her plan, and I had to know that "Birth" was the door.
  - A choice of prenatal, birth or postpartum when adding a visit.
  - Anywhere to write how the birth went. Birth outcome only asks whether the baby lived and the date.
  - Something that keeps Millie's tightenings question flagged after my reply. The app says "Nobody is waiting on a reply" even though I only answered her first message.
- **Words I would have to ask about:**
  - "Start new work" on her Client page. Is that a new client, or a new job for her?
  - "Care", which is used for both the status ("Care Active") and a section holding money.
  - "End care", next to everything else in the header. Scary to have one tap away.
  - "Ask an Owner or Admin to void this Contract", "Billed" / "Not billed yet … left to bill" and "Bank transfer": business words that are not mine.
  - "A neonatal death is a separate, later event". I know the term, but I would want Renata to tell me where that later event gets recorded.

Walk changed data: a sentence added to the Nov 28 visit notes, a new visit on Thu Dec 17 at 2:00pm, a sent message, and "Walk check." in the Care Plan. My tab (735199182) is closed.
