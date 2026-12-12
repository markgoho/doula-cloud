# Persona walk: priya (Priya Raman, Doula only), phone frame at 375×740

Walked SHA `fdd8edf5`. The walker's final report, as returned. Screenshots it saved were outside the repo and are not kept.

## Summary
- **All 8 goals done.** No goal hit the six-wasted-actions limit.
- **Four records saved:** visit notes, a new visit, one message, one Care Plan answer. Nothing was saved in goals 7 or 8.
- **Not captured on any act:** network requests and console errors. Nearly every tool call was refused once by the auto-mode check and went through on the identical retry.

## Setup
- **Origin:** only http://priya.localhost:5273. Signed in at /login.
- **Phone frame:** a same-origin iframe, `position:fixed; 375×740`. `contentWindow.innerWidth` read 375.
- **Timer:** "in-page ms" is from her press to the last DOM change. "wall ms" includes tool round-trips, so treat it as an upper bound.
- **Conditions:** no throttling was asked for or applied.

## Act 0 (sign-in, full window, before the frame)
- Typed email and password, pressed Return.
- Landed on Overview. On the wide screen the top nav shows "Overview, Clients, Schedule, On call, Invoices, Contracts, Offers, Settings".
- The Overview's Recent activity lists other Clients' business, all by Renata Alvarez: "Contract for Odette Fairweather changed", "Price set on the Contract for Odette Fairweather", "Client record created for Zuri Rutherford", "Ruthanne Kowalczyk invited to sign in".

## Goal 1: pain relief (7 actions)
1. **Menu** (hamburger). The drawer opened with Overview, Clients, Schedule, On call, Invoices, Contracts, Offers, Settings, then "Practice / Rooted Birth Collective". in-page 6 ms. Focus: BUTTON "Close menu".
2. **Clients.** The list opened at `/clients?mine=true`, filter "Mine" already ticked: "Showing 5 of your Clients, soonest due first, then most recently ended."
   - Millie's card: "Millie Boyd / Birth Active · Contract signed / $750.00 owed 1 Invoice / Due Jan 1, 2027 / You, Bethany Kroll".
   - in-page 155 ms. Focus: BODY.
3. **Millie Boyd.** The Client page opened with "(585) 555-0142", "Start new work", Care "Birth, Active", Doula "Bethany Kroll and Priya Raman", Owed "$750.00", Client since "Oct 2026". Sections: Care, Details, Practice questions, Notes, Activity. There was no Birth Plan link at this level. in-page 131 ms. Focus: BODY.
4. **Care.** Opened "Care / Active since Oct 3, 2026 / Birth / Due Jan 1, 2027 (37 weeks) / Contract Signed Oct 17, 2026 / Owed $750.00, due Dec 26". in-page 8 ms. Focus: H2 "Care".
5. **"Birth"** (link inside the Care card). The Engagement opened.
   - Header: "Message the Client", "(585) 555-0142", "Care phase Active / Mark care complete", "Pregnancy 37 weeks / Due Jan 1, 2027 / Change", "Doulas Priya Raman, Bethany Kroll".
   - Pane list: On call ⚠, Birth Plan, Visits, Messages ⚠, Care Plan, Contract, Invoices, Birth outcome, Activity, Details.
   - in-page 218 ms. Focus: BODY.
6. **Birth Plan.** Showed "Answered 13 of 15 questions answered", "Last changed Nov 28, 2026 by Priya Raman", "Read: Millie has not read it yet". Sections, collapsed: When labor starts 5 of 5, Comfort and pain relief 3 of 4, If plans change 2 of 3, After the birth 3 of 3. in-page 7 ms. Focus: H2 "Birth Plan".
7. **"Comfort and pain relief"** (expand). in-page 4 ms. Focus: SUMMARY.

**What she said (read out exactly):**
- "What helps you when you are in pain: Counter pressure on my lower back, a cold cloth, and Marcus counting with me."
- "Preferred pain relief: Open to options in the moment"
- "Anything else about pain relief: No epidural unless I ask twice. Nitrous if it is offered."
- "Not answered: Anything you want to avoid"

## Goal 2: who is on call (2 actions)
8. **"← Millie Boyd"** (back to the pane list). in-page 49 ms. Focus: A "Birth Plan".
   - The On call row's accessible name is "On call, Nobody on call today". The Messages row's is "Messages, Unanswered since today".
9. **On call.** in-page 6 ms. Focus: H2 "On call". The screen read:
   - ⚠ "Nobody on call now: you cannot be reached until 10:00am."
   - "Bethany Kroll / On call for no other birth today", with a filled button "Bethany covers until 10:00am"
   - "Every Owner and Admin has been told."
   - "Record a time out of reach"
   - "Doulas on this birth: Priya Raman On call Fri Dec 11 to Thu Dec 31; Bethany Kroll On call Fri Jan 1, 2027 to Fri Jan 15, 2027. On call from 37 weeks."
   - "When a Doula cannot be reached: Priya Raman Sat Dec 12, 7:35am to 10:00am / Nobody covering / At a wedding four hours away / Change / Clear"

**Answer:** Nobody, right now. The Engagement's On call pane says I can't be reached until 10:00am. Bethany is free and there is a button for her to cover, but nobody is covering yet.

## Goal 3: last visit's notes (6 presses plus typing)
10. **"← Millie Boyd".** in-page 49 ms. Focus: A "On call".
11. **Visits.** in-page 6 ms. Focus: H2 "Visits".
    - Coming up: "Add a Visit", "Last Visit: Sat Nov 28", "Tue Dec 15, 11:00am / Prenatal, Priya Raman / Write notes / No notes yet.", "Not yet scheduled / Prenatal, Priya Raman / Write notes".
    - Earlier: "Sat Nov 28, 3:00pm / Prenatal, Priya Raman / Change / Third prenatal visit…", then "Sat Nov 21 … Bethany Kroll".
12. **"Last Visit: Sat Nov 28"** (link). in-page 0 ms: the page scrolled. Focus: LI "Sat Nov 28, 3:00pm…".
13. **"Change"** under Nov 28. An inline "Change the Visit" opened. Fields: "Scheduled date and time / Leave it empty if the Visit is not scheduled" (11/28/2026 03:00 PM), Notes (prefilled), "Save changes". in-page 8 ms. Focus: TEXTAREA (Notes).
14. **ctrl+End**, then typed " Walk check: talked through the drive to the hospital."
15. **"Save changes".** A green box: "Visit saved: Sat Nov 28, 3:00pm." The notes now end "…Her iron is back in range. Walk check: talked through the drive to the hospital." The page jumped from scrollY ~1222 to 407, back to the top of Visits. in-page 79 ms. Focus: P "Visit saved: Sat Nov 28, 3:00pm."

## Goal 4: book Thursday's visit (6 presses plus typing)
16. **"Add a Visit".** The form showed only "Add a Visit / Scheduled date and time (optional) / Save Visit / Cancel". It had no field for the kind of visit (prenatal) and no place for notes. in-page 5 ms. Focus: H4 "Add a Visit".
17. **Click into the date field**, typed "121720260200PM". The year segment swallowed 6 digits and showed "12/17/202602 12:-- --". The value stayed empty.
18–19. **shift+Tab ×2** to the year, typed "2026".
20. **Tab**, typed "0200P". The value read 2026-12-17T14:00.
21. **"Save Visit".** A green box: "Your Visit is added." Coming up now lists: Tue Dec 15 11:00am; **Thu Dec 17, 2:00pm / Prenatal, Priya Raman / Write notes / No notes yet.**; Not yet scheduled. It sits in date order under Coming up, where I expected it, and is labeled "Prenatal" without my choosing that. in-page 146 ms. Focus: P "Your Visit is added."

## Goal 5: read and reply (4 actions)
22. **"← Millie Boyd".** in-page 50 ms. Focus: A "Visits".
23. **Messages.** in-page 6 ms. Focus: H2 "Messages".
    - Banner: ⚠ "Unanswered since Sat Dec 12, 7:35am."
    - Thread: Renata Dec 9: "Renata here. I am Priya's backup…"
    - Millie 7:35am: "Thank you. Could we move Thursday's visit to the afternoon?"
    - Millie 7:35am (most recent): "Also, the tightenings this morning came every ten minutes for about an hour, then stopped. Is that something to tell you about?"
    - The newest message was cut off inside an inner scroll box until I scrolled it.
24. **Clicked "Message Millie"**, typed the reply.
25. **Send.** My bubble appeared, "Priya Raman 8:14am / Yes, Thursday afternoon works. See you at 2." Under it, green "Message sent." The banner changed to "You answered Sat Dec 12, 8:14am." The Messages ⚠ in the pane list is gone. The page scrolled (scrollY 463 to 729). in-page 32 ms. Focus: TEXTAREA "Message Millie", now empty.
- Later check (Menu then Overview): "Clients waiting on a reply: Nobody is waiting on a reply."
- **Answer:** nothing still tells me she's waiting. But my reply didn't touch her contractions question, and the app now calls the thread "answered".

## Goal 6: Care Plan, "Renata's notes" (4 actions)
26. **"← Millie Boyd".** in-page 49 ms. Focus: A "Messages".
27. **Care Plan.** in-page 6 ms. Focus: H2 "Care Plan".
    - "Only Staff see this; Millie never does. Last changed Nov 21, 2026 by Renata Alvarez."
    - Answered items each have "Change: <question>".
    - Two have no answer: "Mood after the last birth / Add" and "Help lined up for the first two weeks / Add".
    - Both Add buttons are named only "Add". They have no aria-label naming their question.
28. **Add** (Mood after the last birth). An inline "Mood after the last birth" textarea opened with Save and Cancel. Focus: TEXTAREA. Typed "Walk check."
29. **Save.** Shows "Mood after the last birth / Walk check. / Change", with a green "Saved." under it. The header now reads "Last changed Dec 12, 2026 by Priya Raman." in-page 68 ms. Focus: P "Saved."

## Goal 7: birth outcome, then leave (4 actions)
30. **"← Millie Boyd".** in-page 50 ms. Focus: A "Care Plan".
31. **Birth outcome.** in-page 6 ms. Focus: H2 "Birth outcome". "What happened to the pregnancy?" with three radios:
    - "The baby was born alive (Still the answer if the baby died later. A neonatal death is a separate, later event.)"
    - "The pregnancy ended without a living baby (Care after a loss carries on here, as the same work.)"
    - "Not known how the pregnancy ended (For a Client who left before the end. No date is recorded with this answer.)"
    - Button: "Record this outcome".
32. **"The baby was born alive"** (radio). A new field appeared: "When did the pregnancy end? / The day the pregnancy ended, which is often not the day you are recording it. For example, 11 3 2026 for November 3, 2026. / Month Day Year". Nothing else is asked. in-page 4 ms. Focus: INPUT "live_birth".
33. **"← Millie Boyd".** It left with no warning about the half-filled answer. Nothing was recorded. in-page 50 ms. Focus: A "Birth outcome".

## Goal 8: out of reach, then back out (4 actions)
34. **Menu.** in-page 8 ms. Focus: BUTTON "Close menu".
35. **On call.** The page opened at /on-call?mine=true. in-page 68 ms. Focus: BODY.
    - "Showing your 2 births on call from Sat Dec 12 to Sun Jan 10, 2027, nobody tonight first. 1 needs cover, tonight."
    - Millie's row: "Tonight: nobody / You, until Thu Dec 31 / … ⚠ Needs cover / You cannot be reached Sat Dec 12, 7:35am to 10:00am, nobody covering".
36. **"Record a time you cannot be reached".** The page opened at /on-call/cannot-be-reached/when. in-page 88 ms. Focus: BODY. "Back", "Step 1 of 2 · When", "When can you not be reached?" Fields: From (date-time), Until (date-time), "Reason — Optional. Owners, Admins and the Doulas on each birth can read it; the Client never does.", Continue.
37. **Back.** Returned to /on-call?mine=true with nothing saved. in-page 60 ms. Focus: BODY.

## Findings (reported as seen)

**On call says two different things.**
- The Engagement row's accessible name says "Nobody on call today" and the On call list (the Practice's page) says "Tonight: nobody".
- The same pane says I'm on call Dec 11–Dec 31 and out of reach only from 7:35am to 10:00am.

**Records I may not be entitled to.**
- Priya's Overview "Recent activity" shows Practice-wide events for Clients not on her list.
- She also sees money on her own Clients: "$750.00 owed", "12 days overdue", and "Payment from Millie Boyd recorded — Dee Whitlock".
- The wide nav shows Invoices, Contracts, Offers, Settings, and the Clients page offers "Find or add a Client".

**Date entry.** The datetime-local year segment took 6 digits on a typed run, so the first attempt silently stayed empty.

**Smaller points.**
- There is no visit-kind choice on "Add a Visit", yet every visit shows "Prenatal".
- The two save confirmations are worded differently: "Visit saved: …" and "Your Visit is added."
- Both Care Plan "Add" buttons have no accessible name beyond "Add".
- After saving visit notes and after sending a message, the page scroll jumped.
- Focus never moved to a heading after a full route change (Clients list, Client page, On call page). It stayed on BODY.
- The newest message was hidden inside an inner scroll box.

## Her answers
**What did I reach for and not find?**
- A Birth Plan link on Millie's own page. I had to go Care, then "Birth", to get to it.
- A way to say this was a prenatal, the birth or a postpartum when adding a visit, and somewhere to jot what we'll cover.
- A clear "who do I call tonight" line that doesn't contradict itself.
- On the birth outcome, anywhere to say how the birth actually went: time, place, what happened.

**Any word I'd have to ask someone about?**
- "Care phase", "Mark care complete" and "Start new work" made me stop. Is "Mark care complete" for me, or for Renata?
- "time out of reach" against "cannot be reached": are those the same thing?
- "Birth outcome": "A neonatal death is a separate, later event". Where does that get recorded?
- "Bethany covers until 10:00am" looks like a status but is a button. Does pressing it sign Bethany up without asking her?

## Changes this walk saved
1. Millie's Sat Nov 28, 3:00pm visit notes now end "Walk check: talked through the drive to the hospital."
2. New visit: Thu Dec 17, 2026, 2:00pm, Millie Boyd, Priya Raman. It shows as "Prenatal".
3. Message to Millie sent 8:14am: "Yes, Thursday afternoon works. See you at 2."
4. Care Plan "Mood after the last birth" = "Walk check."

Nothing was recorded for the birth outcome (goal 7) or time out of reach (goal 8).

## Action counts per goal
G1 7 · G2 2 · G3 6 (plus typing) · G4 6 (plus typing) · G5 4 (plus 2 more to check Overview) · G6 4 · G7 4 · G8 4.
