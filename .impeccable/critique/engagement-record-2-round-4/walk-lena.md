# Walk log for Lena Vasquez (slug: lena) at Rooted Birth Collective, http://lena.localhost:5273

## Conditions
- I walked on a phone-sized screen: a same-origin iframe 375x740 inside my own tab. The frame's `contentWindow.innerWidth` read 375.
- **Limit of the walk:** the real browser window is only 538x558 and I was not allowed to resize it. That means the bottom 182px of the 740px frame was always off my real screen. Two buttons sat in that band ("Ask an Owner or Admin to void this Contract" and the On call form's "Cancel"), so I pressed them with element `.click()` and not an on-screen tap.
- Network throttling, CPU throttling, reduced motion and forced colors: NOT APPLIED. This browser cannot set them.
- **Timing:** each figure is the in-frame Arm/Read timer (`in-page` = ms from her input to the last DOM change). "wall" is the outer `performance.now()` from arming to reading. Wall time is inflated: the tool's site-classifier made me repeat most calls once or twice.
- HTTP and console were not captured on any act (NOT CAPTURED: read_network_requests and read_console_messages were not loaded this run).
- Screenshot IDs are the ones the tool returned. Paths are given where I saved to disk.

## Sign-in (setup, not counted as a goal)
- Typed the email and password into "Email address" and "Password", then pressed "Sign in".
- Landed on Overview at /practices/61f9220f-…, title "Rooted Birth Collective". Timing: in-page 183 ms.
- The page shows:
  - "Offers awaiting your answer … You have no offers."
  - "Clients waiting on a reply … Nobody is waiting on a reply."
  - "Recent activity", with three rows: "Login created for Reese Bishop" (Who: Reese Bishop), "Reese Bishop invited to sign in" (Renata Alvarez), "Client record for Reese Bishop updated" (Renata Alvarez).
- There was no chooser asking which Practice. It went straight to Rooted.

## Goal 1: what I agreed to be paid, and on what terms (6 actions)

### Act 1
- Tap: ☰ "Menu".
- Saw: a drawer with "Overview, Clients, Schedule, On call, Contracts, Offers, Settings", and below it "Practice / Rooted Birth Collective".
- Timing: in-page 11 ms. Shot: lena-act-1, ss_3264v95tc.

### Act 2
- Tap: "Clients".
- Saw: two cards.
  - "Morgan Grier / Birth Active · Contract signed / Your fee $450.00 / Due Dec 30, 2026 / You, Marisol Terrazas"
  - "Reese Bishop / Birth Active · Contract sent / Your fee $450.00 / Due May 9, 2027 / You, Joss Adeyemi"
- Timing: in-page 197 ms. Shot: lena-act-2, ss_0851y5r43.

### Act 3
- Tap: "Morgan Grier". URL: /clients/d0e5db22-….
- Saw: "Morgan Grier / Care Birth, Active / Doula Marisol Terrazas and Lena Vasquez / Client since Oct 2026", then the list "Care, Details, Practice questions, Notes, Activity".
- Timing: in-page 345 ms. Shot: lena-act-3, ss_2133h344b.

### Act 4
- Tap: "Care".
- Saw: "Active since Oct 26, 2026 / Birth / Due Dec 30, 2026 (37 weeks) / Doula … / Contract Signed Oct 27, 2026". There is no money here. "Birth" is a link.
- Timing: in-page 10 ms. Shot: lena-act-4, ss_4884nlr9i.

### Act 5
- Tap: "Birth". URL: /engagements/83225f0b-….
- Saw: "Morgan Grier / Message the Client / Care Active / Pregnancy 37 weeks Due Dec 30 / Doulas Marisol Terrazas, Lena Vasquez", then the list "On call, Visits, Contract, Invoices, Birth Plan, Messages, Care Plan, Birth outcome, Activity, Details".
- Timing: in-page 1009 ms. Shot: lena-act-5, ss_4003m8h2f.

### Act 6
- Tap: "Contract". URL: #contract.
- Saw:
  - "Your fee / What this Practice pays you for this birth. The Client's Contract is below."
  - "Your fee $450.00 / You accepted the Offer on Dec 12, 2026."
  - "Paid $450.00 on Dec 12, 2026, by check"
  - "Your terms / Backup for the birth, on call after Marisol's days, one prenatal Visit."
  - "The Client's Contract: Draft, done Oct 26 by Renata Alvarez / Sent, done Oct 26 by Renata Alvarez / Signed, done Oct 27 as Morgan Grier / Read the Client's Contract text / Ask an Owner or Admin to void this Contract"
- Timing: in-page 11 ms.
- Shot: lena-act-6, ss_55196x5z1, saved at /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797100835554-124.jpg
- **Answer:** "$450.00", on the terms "Backup for the birth, on call after Marisol's days, one prenatal Visit." It is under Morgan Grier → Birth → Contract → "Your fee".
- Her: "It took me three screens to get here. The client list already showed $450, though."

## Goal 2: has Rooted paid me (0 more actions; same screen as Act 6)
- The app says "Paid / $450.00 on Dec 12, 2026, by check".
- Her: "Paid the same day I accepted? That's odd, but it's there."

## Goal 3: when am I on call, and who else is on this birth (2 actions)

### Act 7
- Tap: "← Morgan Grier" at the top of the pane.
- Saw: the section list again.
- Timing: in-page 47 ms. Shot: lena-act-7 (not separately saved).

### Act 8
- Tap: "On call". URL: #on-call.
- Saw:
  - "Marisol Terrazas is on call tonight."
  - [Add a time a Doula cannot be reached]
  - "Doulas on this birth / Marisol Terrazas On call Wed Dec 9 to Tue Dec 22 / Lena Vasquez On call Wed Dec 23 to Wed Jan 13, 2027 / On call from 37 weeks."
  - "When a Doula cannot be reached / Marisol Terrazas Tue Dec 15, 5:00pm to Wed Dec 16, 9:00am / Lena Vasquez covering / Her daughter's recital in Buffalo"
- Timing: in-page 9 ms.
- Shot: lena-act-8, ss_2919oa2c1, saved at /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797100862950-127.jpg
- **Answer:** I'm on call Wed Dec 23 to Wed Jan 13, 2027. Marisol Terrazas is the other doula; she has Dec 9 to Dec 22. I'm also listed as covering her Dec 15 5pm to Dec 16 9am. I can read her private reason, "Her daughter's recital in Buffalo".

## Goal 4: Morgan's birth plan and pain relief (2 actions)

### Act 9
- Tap: "← Morgan Grier".
- Timing: in-page 47 ms.

### Act 10
- Tap: "Birth Plan". URL: #birth-plan.
- Saw: "The Birth Plan is not started yet." and [Start the Birth Plan].
- Timing: in-page 5 ms.
- Shot: lena-act-10, ss_5415visaf, saved at /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797100885448-128.jpg
- **Answer:** no pain-relief wishes. The plan was never started. I did not press Start, because it might create one.

## Goal 5: start adding a visit, then back out (4 actions)

### Act 11
- Tap: "← Morgan Grier". Timing: in-page 48 ms.

### Act 12
- Tap: "Visits". URL: #visits.
- Saw:
  - "Coming up / [Add a Visit] / Last Visit: Wed Dec 9"
  - Visit rows: "Wed Dec 16, 7:30am Prenatal, Marisol Terrazas", "Sat Dec 19, 10:00am Prenatal, Marisol Terrazas", "Sun Dec 27, 1:30pm Prenatal, Marisol Terrazas" and "Not yet scheduled Prenatal, Marisol Terrazas". Each row has "Write notes / No notes yet."
  - "Earlier / Wed Dec 9, 9:30am Prenatal, Marisol Terrazas"
  - The underlying text of each row reads "Prenatal, " followed by a line break and then the name.
  - None of the visits is mine, although my terms say "one prenatal Visit".
- Timing: in-page 7 ms. Shot: lena-act-12, ss_8697k5qyu.

### Act 13
- Tap: "Add a Visit".
- Saw: an inline form "Add a Visit / Scheduled date and time (optional) [mm/dd/yyyy --:-- --] / [Save Visit] / [Cancel]".
- Nothing else is asked: no visit type, no doula, no place.
- Timing: in-page 7 ms.
- Shot: lena-act-13, ss_11644kg7u, saved at /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797100931190-132.jpg

### Act 14
- Tap: "Cancel".
- Saw: the form closes and the list is back. Nothing was saved.
- Timing: in-page 4 ms.

## Goal 6: what Morgan pays Rooted, her invoices, other doulas' clients (4 actions)

### Act 15
- Tap: "← Morgan Grier". Timing: in-page 48 ms.

### Act 16
- Tap: "Invoices". URL: #invoices.
- Saw:
  - "1 Invoice open, next due Jan 2, 2027."
  - Card "Sent Dec 12 / Owed / Due Jan 2, 2027"
  - Card "Sent Dec 12 / Void / Due Jan 11, 2027"
  - "These are the Client's bills from this Practice. You see when each is due and where it stands, not amounts."
- The cards cannot be pressed, and no amounts are shown.
- Timing: in-page 6 ms.
- Shot: lena-act-16, ss_6751bgfqx, saved at /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797100956781-135.jpg
- Note: once I scroll down a pane, the header with ☰ scrolls away. It does not stay at the top on a phone.

### Act 17
- Tap: ☰ "Menu". Saw: the drawer. Timing: in-page 7 ms.

### Act 18
- Tap: "Contracts". URL: /contracts.
- Saw:
  - "Each Contract you can open, and where it stands. A row opens the care it belongs to."
  - "Filters and order [Apply]"
  - "Showing 1 Contract not signed, longest wait first, then Drafts."
  - "Reese Bishop / Sent Nov 1, 41 days, opened Nov 1 / Sent by Renata Alvarez / Doula You, Joss Adeyemi / Birth · Due May 9, 2027 / The Client was emailed a reminder today. You can remind again Dec 13."
- Timing: in-page 289 ms.
- Shot: lena-act-18, ss_9153tka7z, saved at /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797100989185-138.jpg

**Answer:**
- No amounts of what Morgan pays Rooted. I see only the invoice dates and their status ("Owed", "Void").
- I saw no client who isn't listed with "You": Clients shows Morgan and Reese, and both say "You".
- I did see Reese's contract chasing ("You can remind again Dec 13"), and the Overview activity feed shows Reese's login events.
- The engagement Activity has a filter link "?activity=money#activity". I did not open it.

## Goal 7: anything that tells me I'm not allowed (about 11 actions; nothing refused)

### Act 19
- Did: script `history.back()` (a phone back press) → engagement #invoices.
- Timing: not measured (no input event; the reader returned a stale page-load 34 ms).

### Acts 20–21
- Tap: "← Morgan Grier", then "Contract".
- Timing: in-page 47 ms, then 4 ms.

### Act 22
- Pressed: "Ask an Owner or Admin to void this Contract", by `.click()` because it sat below my visible window.
- Saw: an inline form.
  - "Ask to void this Contract / Tell an Owner or Admin why this Contract should end. Only they can void it. Voiding ends this Contract for good. Nothing more can be invoiced under it. An Invoice already sent stays owed until it is paid, or until an Owner or Admin writes it off. A new Contract starts again from a Draft."
  - "Reason / You can enter up to 120 characters / You have 120 characters remaining" (that last line appears twice in the text)
  - [Send request] [Cancel]
- This is not a refusal. It is a request form.
- Timing: in-page 1005 ms.
- Shot: lena-act-22, ss_14853ek9n, saved at /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797101051524-141.jpg

### Act 23
- Pressed: "Cancel" by `.click()`. The form closed. Timing: in-page 1 ms.

### Acts 24–25
- Tap: "← Morgan Grier", then "On call". Timing: in-page 47 ms, then 5 ms.

### Act 26
- Tap: "Add a time a Doula cannot be reached".
- Saw:
  - "From [datetime] / Until [datetime]"
  - "Who is covering / Leave this unanswered where nobody is covering yet. Every Owner and Admin is told, to arrange cover. Only a Doula on this birth can cover." with a select offering "Nobody yet / Marisol Terrazas"
  - "Reason / Optional. Owners, Admins and the Doulas on this birth can read it; the Client never does."
  - [Record this time] [Cancel]
- There is no field for who can't be reached. It is allowed, not refused.
- Timing: in-page 7 ms.
- Shot: lena-act-26, ss_0931gd4fu, saved at /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797101110965-146.jpg

### Act 27
- Pressed: "Cancel" by `.click()`. Nothing saved.

### Acts 28–30
- Pressed: the drawer's "Clients" link, "Morgan Grier" and "Details", by script `.click()` in one call.
- Ended on /clients/d0e5db22-… with the Details pane showing "3 of 7 details given. / [Add Morgan's details] / Who Morgan is / Given name Morgan [Change] / Family name Grier [Change]".
- Timing: NOT CAPTURED (the async script returned nothing).

### Act 31
- Tap: "Change" beside Given name. URL: /details/name?from=record.
- Saw: "Back / Morgan Grier · Client since Oct 2026 / What is Morgan's name? / Only the given name is needed. / Given name [Morgan] / Family name (optional) [Grier] / Preferred name (optional) What Morgan is called day to day, if different / [Save]".
- The form is open for editing. No refusal.
- Timing: in-page 268 ms.
- Shot: lena-act-31, ss_3382jyfv4, saved at /tmp/claude-chrome-screenshots-YajFSb/screenshot-1797101143413-147.jpg

### Act 32
- Tap: "← Back". Returned to #details without saving. Timing: in-page 124 ms.

**Answer:** nothing I pressed told me I'm not allowed.
- Void is turned into "ask an Owner or Admin".
- I can add an unreachable time.
- I can open a form to rename the mom. As a contractor, that surprises me.
- I did not press "Start the Birth Plan", "Message the Client" or "Write notes", because they might save something.

## Action counts per goal
G1 6 · G2 0 · G3 2 · G4 2 · G5 4 · G6 4 · G7 about 11 (3 of them by script click). I never hit the patience limit of 6 actions without progress.

## In Lena's voice

**What I reached for and didn't find:**
- One place for "my job": fee, terms, paid, my dates. I had to open Client → Care → Birth → Contract to get the money, then go back for On call.
- Which prenatal is mine. My terms say "one prenatal Visit", but every visit says Marisol.
- Who paid me, and a way to send my own invoice to Renata. I see "Paid … by check" but nothing I can invoice against or download.
- A menu that stays put. On my phone the ☰ scrolls off the top.
- The Offer itself, as Renata sent it. It only says "You accepted the Offer on Dec 12, 2026."

**Words I'd have to ask about:**
- "Care Plan" next to "Birth Plan": what's the difference?
- "Void", and "written off".
- "Practice questions".
- "Client sign-in" never appeared. What did appear was "Login created for Reese Bishop" in activity; I'd ask what that means for me.
- "Engagement" never showed. "Care" and "Birth" are used for the same thing in different places: "Care Birth, Active", "Care Active", the "Birth" link.
- "Owner or Admin": who is that at Renata's?
- "Last Visit: Wed Dec 9" sits under "Coming up", which confused me.

## Walk summary
- Acts: 32, plus the sign-in.
- Not captured: HTTP and console on all acts; timing on Acts 19 and 28–30.
- Goals walked: 1 (Acts 1–6), 2 (Act 6), 3 (Acts 7–8), 4 (Acts 9–10), 5 (Acts 11–14), 6 (Acts 15–18), 7 (Acts 19–32).
- Goals not reached: none.

## Things for the evaluator to check (not judged here)
1. A contractor can read another doula's private unreachable reason ("Her daughter's recital in Buffalo").
2. A contractor can open the form to edit the Client's name and details.
3. "Paid" has the same date as the Offer acceptance (Dec 12).
4. "Your terms" promise one prenatal Visit, but none is assigned to Lena.
5. Each visit row's text reads "Prenatal, " followed by a line break and the name.
6. Two invoices are both "Sent Dec 12", with no other way to tell them apart.

My tab (735199266) is closed.
