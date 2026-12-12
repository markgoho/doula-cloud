# Priya Raman (slug: priya): walk log

Walked SHA `e0dd0be3`. The walker's final report, as returned. Screenshots it saved were outside the repo and are not kept.

**Conditions:** I signed in at http://priya.localhost:5273/login as priya.raman@sim.doula.cloud. Every act after that happened inside a same-origin iframe 375×740, whose `contentWindow.innerWidth` read 375. The top-window viewport was 1920×945, so a frame CSS pixel shows at about 0.8167 screenshot pixels. Slow network, CPU and reduced motion: NOT APPLIED (none named). Pointer input throughout.

**Timing method:** I used the Arm/Read timer, installed on the frame's window. `in-page` is the time from pointerdown or keydown to the last DOM mutation that followed.

**HTTP:** NOT CAPTURED for acts 1–38. From act 39 on, the requests are listed.

**Console:** NOT CAPTURED per act. One read at the end of the walk (errors only) returned "No console errors or exceptions found for this tab".

**Counts:** a count is one tap or key the screen answered. Tool-side classifier retries and script scrolls are not counted. Typed text is counted as part of its submit act.

---

## Goal 1: pain relief (7 actions, done)

### Act 1
- Tap "Menu" (hamburger) on Overview.
- Saw: drawer opened with "Overview, Clients, Schedule, On call, Invoices, Contracts, Offers, Settings".
- Timing: in-page 7 ms. Focus: BUTTON "Close menu". Shot: ss_45892fyrb.
- Before this act, Overview already showed "Clients waiting on a reply: Millie Boyd, Last message 25 minutes ago". Recent activity showed "Price set on the Contract for Odette Fairweather", "Contract drafted for Odette Fairweather", "Client record created for Zuri Rutherford", and invitations for other people, all by Renata Alvarez (ss_9594s9kli).

### Act 2
- Tap "Clients".
- Saw: `/clients?mine=true`, "Showing 5 of your Clients, soonest due first, then most recently ended."
  - Filters: "Who owe money", "Active, with no Contract", "Mine" (checked).
  - Card: "Millie Boyd / Birth Active · Contract signed / $750.00 owed 1 Invoice / Due Jan 1, 2027 / You, Bethany Kroll".
  - Card: "Tessa Moreau … $1,500.00 paid".
- Timing: in-page 155 ms. Focus: BODY. Shot: ss_5199wbkyw.

### Act 3
- Tap "Millie Boyd".
- Saw: the Client page, not the Engagement. "Millie Boyd / (585) 555-0142 / Start new work / Care Birth, Active / Doula Bethany Kroll and Priya Raman / Owed $750.00 / Client since Oct 2026", then a list "Care, Details, Practice questions, Notes, Activity".
- Timing: in-page 143 ms. Focus: BODY. Shot: ss_9024ns1xk.

### Act 4
- Tap "Care".
- Saw: "Active since Oct 3, 2026 / Birth / Due Jan 1, 2027 (37 weeks) / Doula … / Contract Signed Oct 17, 2026 / Owed $750.00, due Dec 26".
- Timing: in-page 7 ms. Focus: H2 "Care". Shot: ss_3731v107w.

### Act 5
- Tap "Birth" link.
- Saw: the Engagement page. "Message the Client", phone, "Care phase Active Mark care complete", "Pregnancy 37 weeks Due Jan 1, 2027 Change", "Doulas Priya Raman, Bethany Kroll".
  - Sections: "On call" (warning icon), "Birth Plan", "Visits", "Messages" (warning icon), "Care Plan", "Contract", "Invoices", "Birth outcome", "Activity", "Details".
- Timing: in-page 250 ms. Focus: BODY. Shot: ss_3912qlnzh.

### Act 6
- Tap "Birth Plan".
- Saw: "Answered 13 of 15 questions answered / Last changed Nov 28, 2026 by Priya Raman / Read Millie has not read it yet". Four collapsed groups, including "Comfort and pain relief 3 of 4 answered". Buttons "Print or save as a PDF" and "Change the Birth Plan".
- Timing: in-page 6 ms. Focus: H2 "Birth Plan". Shot: ss_1838huu1s.

### Act 7
- Tap "Comfort and pain relief".
- Saw:
  - "What helps you when you are in pain: Counter pressure on my lower back, a cold cloth, and Marcus counting with me."
  - "Preferred pain relief: Open to options in the moment"
  - "Anything else about pain relief: No epidural unless I ask twice. Nitrous if it is offered."
  - "Not answered: Anything you want to avoid"
- Timing: in-page 3 ms. Focus: SUMMARY "Comfort and pain relief 3 of 4 answered". Shot: ss_2908cj6tr.

**Her:** "No epidural unless I ask twice. Nitrous if it is offered." She's open to options in the moment. Seven taps, and the Client card took me to a Client page first, not her birth.

## Goal 2: on call tonight (2 actions, done)

### Act 8
- Tap "← Millie Boyd" (back from Birth Plan). Saw: the section list returned.
- Timing: in-page 50 ms. Focus: A "Birth Plan". Shot: ss_7270rdovw.

### Act 9
- Tap "On call". Its accessible name is "On call, Nobody tonight".
- Saw:
  - Warning: "Nobody on call tonight: you cannot be reached until Sat Dec 12, 10:00am."
  - "Bethany Kroll / On call for no other birth tonight / [Bethany covers tonight] / Every Owner and Admin has been told. / [Record a time out of reach]"
  - "Doulas on this birth: Priya Raman On call Fri Dec 11 to Thu Dec 31; Bethany Kroll On call Fri Jan 1, 2027 to Fri Jan 15, 2027. On call from 37 weeks."
  - "When a Doula cannot be reached: Priya Raman Sat Dec 12, 5:17am to 10:00am Nobody covering / At a wedding four hours away / Change / Clear the gap for Priya Raman".
- Timing: in-page 7 ms. Focus: H2 "On call". Shot: ss_1648osd3z.
- I pressed nothing.

**Her:** Nobody. It says I'm the one on call but out of reach until 10am Saturday, and Bethany could cover if someone presses the button. That gap is a morning, though, and the banner says "tonight".

## Goal 3: notes on the last visit (5 actions, done)

### Act 10
- Tap "← Millie Boyd". Saw: the section list. Timing: in-page 50 ms. Focus: A "On call, Nobody tonight".

### Act 11
- Tap "Visits".
- Saw:
  - "Coming up / [Add a Visit] / Last Visit: Sat Nov 28"
  - "Tue Dec 15, 11:00am Prenatal, Priya Raman Write notes No notes yet."
  - "Not yet scheduled Prenatal, Priya Raman Write notes No notes yet."
  - "Earlier / Sat Nov 28, 3:00pm Prenatal, Priya Raman Change / Third prenatal visit…"
  - "Sat Nov 21 … Bethany Kroll Change".
- Timing: in-page 6 ms. Focus: H2 "Visits". Shot: ss_7250b7s5u.

### Act 12
- Tap "Last Visit: Sat Nov 28". Saw: the view scrolled to the Nov 28 entry.
- Timing: in-page 0 ms (no DOM change). Focus: LI "Sat Nov 28, 3:00pm Prenatal, Priya Raman Change Third prenatal visit…". Shot: ss_00013ip25.

### Act 13
- Tap "Change" on Nov 28.
- Saw: an inline form "Change the Visit / Scheduled date and time / Leave it empty if the Visit is not scheduled. / 11/28/2026 03:00 PM / Notes [existing text] / Save changes". There was no field for the kind of visit.
- Timing: in-page 8 ms. Focus: TEXTAREA (notes), caret at end. Shot: ss_6985yshvk.

### Act 14
- Typed " Walk check: talked through the drive to the hospital." and tapped "Save changes".
- Saw: "Visit saved: Sat Nov 28, 3:00pm." The notes now end "…Her iron is back in range. Walk check: talked through the drive to the hospital."
- Timing: in-page 80 ms. Focus: P "Visit saved: Sat Nov 28, 3:00pm." Shot: ss_13945ruk5.

**Her:** Saved, and the green line said so. The past visit's button is "Change" while the future ones say "Write notes". I'd have looked for "Write notes" on the one that already happened.

## Goal 4: book next Thursday 2pm prenatal (6 actions, done; type not choosable)

### Act 15
- Tap "Add a Visit".
- Saw: "Add a Visit / Scheduled date and time (optional) / mm/dd/yyyy --:-- -- / Save Visit / Cancel". The only field was date and time. There was no kind field: nothing for prenatal, birth or postpartum.
- Timing: in-page 5 ms. Focus: H4 "Add a Visit". Shot: ss_9930pl48q.

### Act 16 (first attempt)
- Tapped the month segment and typed "121720260200P".
- Saw: the field showed "12/17/202602 12:-- --". The year took 6 digits and the value was empty.

### Act 17
- Re-tapped the month and typed "12172026".

### Act 18
- Pressed Tab, then typed "0200P". Saw: value "2026-12-17T14:00".

### Act 19
- Tap "Save Visit".
- Saw: "Your Visit is added." and a new row "Thu Dec 17, 2:00pm Prenatal, Priya Raman Write notes No notes yet." between Dec 15 and "Not yet scheduled".
- Timing: in-page 139 ms. Focus: P "Your Visit is added." Shot: ss_0955hnlq7.

**Her:** It's there under Coming up, in date order. It says "Prenatal" although nothing let me choose that. I couldn't say "birth" or "postpartum" if I needed to. The 6-digit year was my typing, but on a phone I'd get the native picker.

## Goal 5: read and reply to Millie (4 actions, done)

### Act 20
- Tap "← Millie Boyd". Timing: in-page 51 ms. Focus: A "Visits". Shot: ss_3177fayrg.

### Act 21
- Tap "Messages".
- Saw:
  - Banner: "Unanswered since Sat Dec 12, 5:17am."
  - "Show earlier Messages"
  - "Wed, Dec 9 Renata Alvarez 9:22am: Renata here. I am Priya's backup…"
  - "Sat, Dec 12 Millie 5:17am: Thank you. Could we move Thursday's visit to the afternoon?"
  - "5:17am: Also, the tightenings this morning came every ten minutes for about an hour, then stopped. Is that something to tell you about?"
  - Composer "Message Millie", "Send", attach.
- Timing: in-page 17 ms. Focus: H2 "Messages". Shot: ss_1312i5tdr.

### Act 22
- Tap the "Message Millie" box. Focus: TEXTAREA "Message Millie".

### Act 23
- Typed "Yes, Thursday afternoon works. See you at 2." and tapped "Send".
- Saw: the bubble "Priya Raman 5:47am Yes, Thursday afternoon works. See you at 2." and "Message sent." The banner changed to "You answered Sat Dec 12, 5:47am."
- Timing: in-page 31 ms. Focus: TEXTAREA "Message Millie" (empty). Shot: ss_2893jiep3.
- Later checks:
  - After this, the section list's Messages warning icon was gone (ss_91956gvp9).
  - Overview later said "Nobody is waiting on a reply." (act 41).

**Her:** Her latest message is the tightenings one, and I only answered Thursday. The screen now says "You answered" and nobody is waiting, but her question about the contractions is still open.

## Goal 6: Renata's notes, answer an empty question (4 actions, done)

### Act 24
- Tap "← Millie Boyd". Timing: in-page 50 ms. Focus: A "Messages". Shot: ss_91956gvp9.

### Act 25
- Tap "Care Plan".
- Saw:
  - "Only Staff see this; Millie never does. Last changed Nov 21, 2026 by Renata Alvarez."
  - Groups: "Before this pregnancy", "At home", "What to watch for", "After the birth".
  - Empty: "Mood after the last birth [Add]" and "Help lined up for the first two weeks [Add]".
- Timing: in-page 6 ms. Focus: H2 "Care Plan".

### Act 26
- Tap "Add" under "Mood after the last birth".
- Saw: an inline "Mood after the last birth" textarea with Save and Cancel.
- Timing: in-page 5 ms. Focus: TEXTAREA. Shot: ss_7178rqy9s (after typing).

### Act 27
- Typed "Walk check." and tapped "Save".
- Saw: "Walk check." with an edit pencil, and "Saved." The header changed to "Last changed Dec 12, 2026 by Priya Raman."
- Timing: in-page 69 ms. Focus: P "Saved." Shot: ss_0482n6l0a.

**Her:** Found Renata's notes as "Care Plan". Saved fine.

## Goal 7: birth outcome, look and leave (4 actions plus 2 to verify, done)

### Act 28
- Tap "← Millie Boyd". Timing: in-page 50 ms. Focus: A "Care Plan".

### Act 29
- Tap "Birth outcome".
- Saw: "What happened to the pregnancy?" with three choices:
  - "The baby was born alive (Still the answer if the baby died later. A neonatal death is a separate, later event.)"
  - "The pregnancy ended without a living baby (Care after a loss carries on here, as the same work.)"
  - "Not known how the pregnancy ended (For a Client who left before the end. No date is recorded with this answer.)"
  - Button "Record this outcome".
- Timing: in-page 5 ms. Focus: H2 "Birth outcome". Shot: ss_315544ok8.

### Act 30
- Tap "The baby was born alive".
- Saw: a new question appeared below the fold: "When did the pregnancy end? The day the pregnancy ended, which is often not the day you are recording it. For example, 11 3 2026 for November 3, 2026. Month Day Year".
- Timing: in-page 5 ms. Focus: INPUT radio (value live_birth). Shot: ss_59875lq2h.

### Act 31
- Tap "← Millie Boyd" to leave. Saw: no warning and no dialog.
- Timing: in-page 50 ms. Focus: A "Birth outcome".

### Act 32 (verify)
- Tap "← Millie Boyd" from Contract. Timing: in-page 50 ms. Focus: A "Contract".

### Act 33 (verify)
- Tap "Birth outcome" again.
- Saw: the same question and "Record this outcome" button, so nothing was recorded. "The baby was born alive" was still selected and the date fields were still showing.
- Timing: in-page 6 ms. Focus: H2 "Birth outcome". Shot: ss_1648gdr9d. HTTP: none.

**Her:** It asks only what happened and the date. Nothing about how she labored, who was there, or how it went, which is what I'd call "how the birth went". Leaving didn't warn me, and the choice stayed ticked when I came back.

## Goal 8: money on Millie's page (8 actions, done)

### Act 34
- Tap "← Millie Boyd". Timing: in-page 50 ms. Focus: A "Birth outcome".

### Act 35
- Tap "Invoices".
- Saw: "Owed $750.00 Due Dec 26 / Billed $1,500.00 of the $1,500.00 fee / Not billed yet $0.00 / INV-0036 Owed Due Dec 26 · $750.00 / INV-0001 Paid Due Oct 31 · $750.00 · Paid Oct 18 Bank transfer".
- Timing: in-page 6 ms. Focus: H2 "Invoices". Shot: ss_0744at4ou.

### Act 36
- Tap "← Millie Boyd". Timing: in-page 49 ms. Focus: A "Invoices".

### Act 37
- Tap "Contract".
- Saw: "Fee $1,500.00 / Draft Oct 8 by Renata Alvarez / Sent Oct 10 by Renata Alvarez / Signed Oct 17 as Camille Boyd / [Download signed Contract (PDF)] / [Read the Contract text] / Ask an Owner or Admin to void this Contract".
- Timing: in-page 6 ms. Focus: H2 "Contract". Shot: ss_7272zqv1x.

### Act 38
- Back, then tap "Activity".
- Saw: filters "All / Care and Visits / Contract and money / Doulas and on call". Today's entries:
  - "Care Plan changed Priya Raman 5:49am"
  - "Visit added for Dec 17, 2026, 2:00pm Priya Raman 5:47am"
  - "Visit notes updated Priya Raman 5:46am"
  - "Payment recorded Dee Whitlock 5:44am"
  - "Time out of reach recorded Renata Alvarez 5:17am"
  - No entry for my message.
- Timing: in-page 6 ms. Focus: H2 "Activity". Shot: ss_34195602c.

### Act 39
- Back, then tap "Details".
- Saw: name, email "camille.boyd@sim.doula.cloud", phone, "418 Meigs Street, Apt 2, Rochester, NY 14607", "Portal invite: Accepted", "View Client", "Change Millie's details", "Care Birth Postpartum Started Oct 3". No money.
- Timing: in-page 5 ms. Focus: H2 "Details". Shot: ss_538164qf6.

### Act 40
- Back, then "Invoices", then tap the INV-0036 chevron.
- Saw: it expanded to "Sent Nov 21". Nothing was offered to press.
- Timing: in-page 5 ms. Focus: BUTTON "Details". Shot: ss_4117ckoqf. HTTP: only `data:` GETs.

### Act 41
- Tap "Menu", then tap "Overview".
- Saw: "Clients waiting on a reply: Nobody is waiting on a reply." Recent activity:
  - "Care Plan for Millie Boyd changed — Priya Raman"
  - "Visit added for Millie Boyd"
  - "Visit notes for Millie Boyd updated"
  - "Payment from Millie Boyd recorded — Dee Whitlock"
  - "Contract for Odette Fairweather changed / Price set on the Contract for Odette Fairweather — Renata Alvarez"
- Timing: in-page 8 ms (menu), 81 ms (Overview). Focus: BUTTON "Close menu", then BODY. Shot: ss_7216rcion.
- HTTP: GET /api/practices/:id/session → 200; …/offers → 200; …/clients/count → 200; …/activity → 200; …/messages/awaiting-reply → 200.

**Her (money):** Money is everywhere:
- Clients list: "$750.00 owed 1 Invoice", plus a "Who owe money" filter.
- Client page: "Owed $750.00".
- Care: "Owed $750.00, due Dec 26".
- Invoices section: "Billed $1,500.00 of the $1,500.00 fee", INV-0036 Owed $750, INV-0001 Paid $750 "Bank transfer".
- Contract: "Fee $1,500.00".
- Activity: "Payment recorded".
- Overview: "Payment from Millie Boyd recorded", and the Odette Fairweather "Price set" line.
- The menu shows "Invoices" and "Contracts" to me as well.

On Activity, "Payment recorded" (5:44am) was logged before I opened Invoices, and Invoices still showed $750.00 owed.

---

## Saved changes (all as Priya, on Millie Boyd)
1. Nov 28 visit notes: " Walk check: talked through the drive to the hospital." appended.
2. New Visit Thu Dec 17, 2026, 2:00pm, shown as "Prenatal, Priya Raman".
3. Message to Millie: "Yes, Thursday afternoon works. See you at 2."
4. Care Plan "Mood after the last birth": "Walk check."
5. Birth outcome: nothing recorded. On re-open, "Record this outcome" was still offered.

## Two questions, in Priya's voice
- **What did I reach for and not find?**
  - A way to say what kind of visit I'm booking (prenatal, birth, postpartum). The form only asks for a date.
  - A "Write notes" on the visit that already happened; it's called "Change".
  - Somewhere on the birth outcome to write how the birth actually went.
  - From my Clients list I wanted to land on her birth, not a Client page with "Practice questions" and "Notes".
- **Any word I'd have to ask about?**
  - "Care phase … Mark care complete": does that end my work with her?
  - "Not billed yet": is that mine to care about?
  - "Record a time out of reach", and "Clear the gap": what gap?
  - "Practice questions" next to "Notes", and "Care Plan" next to Renata's notes: which one is Renata's?
  - "Nobody on call tonight" when the gap shown is 5:17 to 10:00 in the morning.

## Walk summary
- Actions per goal: G1 7, G2 2, G3 5, G4 6 (including the failed first date entry and the Tab), G5 4, G6 4, G7 4 plus 2 to verify, G8 8 plus 2 menu/Overview.
- NOT CAPTURED: HTTP for acts 1–38; per-act console; timing for acts 16–18 and 22; shots for some acts.
- Stages walked: Stage 4: acts 1–2. Stage 5: acts 3–5. Stage 6: acts 6–7. Stage 7: acts 10–19. Stage 8: acts 20–23. Outside these stages: Care Plan (24–27), Birth outcome (28–33), money check (34–41).
