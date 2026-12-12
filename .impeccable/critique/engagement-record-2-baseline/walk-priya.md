# Priya Raman: blind walk, baseline (364f012b)

Signed in as priya.raman@sim.doula.cloud at http://priya.localhost:5273, in a same-origin iframe 375×740 (`innerWidth` 375, `innerHeight` 740). No throttling. Timings are in-page (`performance.now()`). Console: no errors when checked at the end. The orchestrator copied this log from the walker's final message; its words are the walker's.

Counts: one tap or key press the screen answers; scrolling is not counted. Below 50rem every section replaces the section list, so every goal after the first starts with a tap on "← Millie Boyd".

## Getting to Millie

1. Menu (☰): the nav list opened. Overview had shown "Clients waiting on a reply: Millie Boyd, Last message 47 minutes ago". 5 ms.
2. "Clients": "Showing 5 of your Clients, soonest due first, then most recently ended." Filters "Who owe money", "Active, with no Contract", "Mine" (checked). Millie's card: "Millie Boyd / Birth Active · Contract signed / **$750.00 owed 1 Invoice** / Due Jan 1, 2027 / You, Bethany Kroll". 171 ms.
3. "Millie Boyd": the Client record opened ("Care Birth, Active / Doula Bethany Kroll and Priya Raman / **Owed $750.00** / Client since Oct 2026"; sections Care, Details, Practice questions, Notes, Activity). 139 ms.

## Goal 1: pain relief (4 actions from the Client record; 2 from arriving on the Engagement record)

- G1-1 "Care": "Active since Oct 3, 2026 / Birth / Due Jan 1, 2027 (37 weeks) / Contract Signed Oct 17, 2026 / Owed $750.00, due Dec 26". 5 ms.
- G1-2 "Birth" link: the Engagement record opened: "Message the Client", the phone number, "Care phase Active · Mark care complete", "Pregnancy 37 weeks, Due Jan 1, 2027 · Change", "Doulas Priya Raman, Bethany Kroll". Section list: On call ⚠, Birth Plan, Visits, Messages ⚠, Care Plan, Contract, Invoices, Birth outcome, Activity, Details. 246 ms.
- G1-3 "Birth Plan": "Answered 13 of 15 questions answered / Last changed Nov 28, 2026 by Priya Raman / Read Millie has not read it yet". Groups folded: "When labor starts 5 of 5", "Comfort and pain relief 3 of 4", "If plans change 2 of 3", "After the birth 3 of 3". 3 ms.
- G1-4 "Comfort and pain relief": expanded: "What helps you when you are in pain: Counter pressure on my lower back, a cold cloth, and Marcus counting with me." / "Preferred pain relief: Open to options in the moment" / "Anything else about pain relief: No epidural unless I ask twice. Nitrous if it is offered." / "Not answered: Anything you want to avoid". 1 ms.

## Goal 2: on call tonight (2 actions)

- G2-1 "← Millie Boyd": the section list came back. 47 ms.
- G2-2 "On call": ⚠ "Nobody on call tonight: Priya Raman cannot be reached until Sat Dec 12, 10:00am." Then "Bethany Kroll / On call for no other birth tonight / [Bethany covers tonight] / Every Owner and Admin has been told. / [Record a time out of reach]". Then "Doulas on this birth: Priya Raman On call Fri Dec 11 to Thu Dec 31; Bethany Kroll On call Fri Jan 1, 2027 to Fri Jan 15, 2027. On call from 37 weeks." Then "When a Doula cannot be reached: Priya Raman Sat Dec 12, 12:50am to 10:00am, Nobody covering, At a wedding four hours away, Change / Clear the gap for Priya Raman". 3 ms. Not pressed: "Bethany covers tonight".

## Goal 3: add to the last Visit's notes (4 actions)

- G3-1 "← Millie Boyd". 46 ms.
- G3-2 "Visits": "Coming up / [Add a Visit] / Last Visit: Sat Nov 28"; "Tue Dec 15, 11:00am Prenatal, Priya Raman, No notes yet. [Write notes]"; "Not yet scheduled Prenatal, Priya Raman, No notes yet. [Write notes]"; "Earlier: Sat Nov 28, 3:00pm Prenatal, Priya Raman" with its notes ("Third prenatal visit. … Camille wants no visitors until the third day. Her iron is back in range.") and [Change]. 5 ms.
- G3-3 "Change" under Nov 28: an inline form with the date-time "11/28/2026 03:00 PM" and a "Notes" textarea, focused with the cursor at the end; [Save changes] [Cancel]. 5 ms.
- G3-4 typed the sentence, "Save changes": a green banner "**The Visit for Priya Raman is saved.**", focus on it. The Nov 28 notes now end "…Her iron is back in range. Walk check: talked through the drive to the hospital." 95 ms.

## Goal 4: book Thursday 2pm prenatal (4 taps plus typing)

- G4-1 "Add a Visit": inline form "Add a Visit / Scheduled date and time (optional) [mm/dd/yyyy --:-- --] / [Save Visit] [Cancel]". **No field for the Visit's type and none for which Doula.** 3 ms.
- G4-2 typed "121720260200P" into the month part: the year took six digits, the field showed "12/17/202602 12:-- --" and its value was empty; no warning.
- G4-3 typed again with ArrowRight between date and time: value 2026-12-17T14:00.
- G4-4 "Save Visit": banner "**Your Visit is added.**". The list: "Tue Dec 15, 11:00am Prenatal, Priya Raman" → "**Thu Dec 17, 2:00pm Prenatal, Priya Raman** No notes yet. [Write notes]" → "Not yet scheduled Prenatal…". In date order under "Coming up". 148 ms. HTTP: POST …/visits 201; GET …/visits 200; GET the record 200; GET …/on-call 200; GET …/activity 200.

## Goal 5: read Millie's latest and reply (4 actions; 2 from arriving by the header's "Message the Client" were not tried)

- G5-1 "← Millie Boyd". 48 ms.
- G5-2 "Messages": ⚠ "Unanswered since Sat Dec 12, 12:50am." and [Show earlier Messages]. Wed, Dec 9, Renata Alvarez 9:22am: "Renata here. I am Priya's backup…". Sat, Dec 12, Millie 12:50am: "Thank you. Could we move Thursday's visit to the afternoon?" Millie 12:50am: "**Also, the tightenings this morning came every ten minutes for about an hour, then stopped. Is that something to tell you about?**" Composer "Message Millie" with [Send] and attach. 15 ms.
- G5-3 tapped "Message Millie" and typed the reply.
- G5-4 "Send": the bubble appeared ("Priya Raman 1:42am Yes, Thursday afternoon works. See you at 2."), banner "**Message sent.**", the box cleared and kept focus. The first line changed from the warning to "**Answered.**" and the ⚠ beside Messages in the list is gone. 49 ms. HTTP: POST …/messages 201.

## Goal 6: the Staff-only notes (4 actions)

- G6-1 "← Millie Boyd". 42 ms.
- G6-2 "Care Plan": "**Only Staff see this; Millie never does.** Last changed Nov 21, 2026 by Renata Alvarez." Groups: Before this pregnancy, At home, What to watch for, After the birth. Each answer has a pencil. Two questions unanswered, each with [Add]: "Mood after the last birth", "Help lined up for the first two weeks". 4 ms.
- G6-3 "Add" under "Mood after the last birth": a labeled textarea, focused, [Save] [Cancel]. 4 ms.
- G6-4 typed "Walk check.", "Save": the answer shows "Walk check." with a pencil; focus on "Change: Mood after the last birth"; the header says "Last changed Dec 12, 2026 by Priya Raman." The page text includes "Saved: Mood after the last birth" but **nothing visible says it saved**. 76 ms. HTTP: PUT …/plans/care_plan/answers/mood 200; GET …/activity 200.

## Goal 7: Birth outcome, look and leave (4 actions)

- G7-1 "← Millie Boyd". 48 ms.
- G7-2 "Birth outcome": "What happened to the pregnancy?" with "The baby was born alive (Still the answer if the baby died later. A neonatal death is a separate, later event.)", "The pregnancy ended without a living baby (Care after a loss carries on here, as the same work.)", "The Practice never learned what happened (For a Client who left before the end. No date is recorded with this answer.)", then [Record this outcome]. 3 ms.
- G7-3 picked "The baby was born alive": "When did the pregnancy end? The day the pregnancy ended, which is often not the day you are recording it. For example, 11 3 2026 for November 3, 2026." with Month / Day / Year. 2 ms.
- G7-4 "← Millie Boyd": left without recording; no "unsaved" prompt. 44 ms.

## Goal 8: money on Millie's page

Before any tap: the Clients list ("$750.00 owed 1 Invoice", the filter "Who owe money"), the Client record ("Owed $750.00"), the Care card ("Owed $750.00, due Dec 26"); the top nav includes Invoices, Contracts, Offers.

- G8-1 "Invoices": "Owed $750.00 Due Dec 26 / Billed $1,500.00 of the $1,500.00 fee / Not billed yet $0.00"; "INV-0036 Owed, Due Dec 26 · $750.00"; "INV-0001 Paid, Due Oct 31 · $750.00 · Paid Oct 18, Bank transfer". 3 ms.
- G8-3 "Contract": "Fee $1,500.00 / Draft ✓ / Sent Oct 10 by Renata Alvarez / Signed Oct 17 by Camille Boyd / [Download signed Contract (PDF)] [Read the Contract text] / Ask to void this Contract". 3 ms.

## Counts

| Goal | Actions | Result |
| --- | --- | --- |
| 1 | 4 from the Client record (2 on the Engagement record) | found |
| 2 | 2 | found |
| 3 | 4 | saved |
| 4 | 4 taps plus date typing (one wasted re-type) | saved |
| 5 | 4 | sent |
| 6 | 4 | saved |
| 7 | 4 | looked and left |
| 8 | 0 to see "Owed"; 1 for Invoices; 3 for Contract | answered |

Gave up on nothing.

## In Priya's voice

Reached for and did not find:
- Picking the kind of visit when I booked Thursday. It just called it "Prenatal", which was right this time, but what about the birth or a postpartum?
- After I replied, something to tell me Millie's question about the tightenings was still open. The screen said "Answered." even though I only answered the first half.
- On my phone, a quicker way between sections than going back to "← Millie Boyd" every time. Every single goal started with that tap.
- A plain line on the On call screen telling me what to do myself. It says nobody's on call because of me, and that I'm "At a wedding four hours away". I'm standing in the hospital, so either that's wrong or I'm reading about someone else.
- After saving Renata's note, something on the screen that says it saved. I only knew because the box turned back into text.

Words I would have to ask about:
- "Care phase" and "Mark care complete". Is that the end of postpartum, or something the office does?
- "The Practice never learned what happened".
- "Billed / of the $1,500.00 fee / Not billed yet", "INV-0036", and "Ask to void this Contract". That's Renata's business, and I don't know why I'm seeing it.
- "The Visit for Priya Raman is saved." It's Millie's visit, so why does it say my name?
- She's "Millie" everywhere, but the notes and the Contract say "Camille".

## Facts for a grader

1. Money is on a Doula-only reader's screens: "Owed $750.00" on the Client record and list, a full Invoices pane, the Contract's "Fee $1,500.00".
2. The On call pane names Priya as out of reach tonight while listing her "On call Fri Dec 11 to Thu Dec 31", and shows her "Bethany covers tonight".
3. One reply turns the thread to "Answered." and clears the mark.
4. Add a Visit has one field, the date and time: no type, no Doula.
5. The Care Plan save has no visible confirmation; "Saved: …" is in the page text only.
6. The Visit-saved banner names the Doula, not the Client.
7. Leaving Birth outcome with a choice picked gives no warning.

Changes the walk left on the stack: the Nov 28 Visit's notes, a new Visit Thu Dec 17 2:00pm, one Message, the Care Plan's "Mood after the last birth".
