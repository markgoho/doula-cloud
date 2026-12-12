# Walk: Lena Vasquez (contracted doula), client record round 5

## Setup

- Claude in Chrome, own new tab, origin `http://lena.localhost:5773`. Already signed in as Lena; no sign-in needed. Landed on "Overview".
- Phone size: tab body replaced with a same-origin iframe 375 x 740, everything done inside it. y positions are relative to the frame's 740px viewport.
- Clicks/typing: real mouse clicks and typed text for the note box, the note Change button, the Remove note confirm, the preferred-name box and Save; DOM `.click()` on links and some buttons inside the frame.
- Time walking: about 6 minutes. All goals reached.
- Harness note: the browser tool bounced most calls once ("repeat the identical call") and sometimes twice; no effect on the app.

## Act log

### Goal 1: Clients list (2 acts: open Menu, tap "Clients")

- Menu: "Overview, Clients, Schedule, On call, Contracts, Offers, Settings", then "Practice / Rooted Birth Collective".
- Clients list shows two Clients:
  - "Morgan Grier": "Status: Birth, Active, ·Contract signed", "Money: Your fee $450.00", "Date: Due Dec 30, 2026", "Doula: You, Marisol Terrazas".
  - "Reese Bishop": "Status: Birth, Active, ·Contract sent", "Money: Your fee $450.00", "Date: Due May 9, 2027", "Doula: You, Joss Adeyemi".
- Money shown: yes, one figure per Client, labeled "Your fee". That is Lena's own fee. No Client price, invoice or Practice total is shown.
- Read text has stray commas and a dot: "Birth , Active , ·Contract signed" (from the text I captured, not checked visually).
- Overview, before this, listed under "Recent activity": "Login created for Reese Bishop / Reese Bishop", "Reese Bishop invited to sign in / Renata Alvarez", "Client record for Reese Bishop updated / Renata Alvarez". These are Practice-side events on a Client Lena is also on.

### Goal 2: Open Morgan Grier (1 act: tap "Morgan Grier")

- The nav menu was open over the record when it loaded, covering the page. One more act ("Close menu") was needed to see the record. I could not tell why it was open.
- First screen without scrolling (y): "Clients" back link 92; H1 "Morgan Grier" 153; "Care: Birth, Active" 207; "Doula: Marisol Terrazas and Lena Vasquez" 246 (wraps to 2 lines); "Client since: Oct 2026" 307; section links "Care" 354, "Details" 398, "Practice questions" 442, "Notes" 486, "Activity" 530. All on screen, nothing below the fold.
- It tells her: who the Client is, the kind of work, that it is active, who the doulas are, and since when.
- No "Start new work", no link to find or add a Client, no "Erase". No dollar figure on the record. I opened all five sections and checked each for "$", "Start new work", "Find or add" and "Erase": none found.
- Care: "Active since Oct 26, 2026"; "Birth" (a link); "Due Dec 30, 2026 (37 weeks)"; "Doula Marisol Terrazas and Lena Vasquez"; "Contract Signed Oct 27, 2026".
- Details: "3 of 7 details given."; button "Add Morgan's details"; "Who Morgan is", "How to reach Morgan" (email shown in full, plus "Write an email"), "Portal invite: Signed in to the portal Dec 11", "Where Morgan lives: Add an address". Lena can change the given name, family name and email ("Change" links).
- Practice questions: "The questions Rooted Birth Collective asks about every Client." "0 of 7 questions answered." also has "Add Morgan's details"; the last question is "How you found us".
- Each section opens as its own view, with an "← Morgan Grier" back link. The record header (name, Care, Doula, Client since) stays above it, and the page scrolls so the section sits at the top.

### Goal 3: Notes (8 acts: open Notes, click box, type, Add note, Change, type, Save, Remove, confirm Remove note)

- Line under "Add a note" (y 488): "Everyone at this Practice reads these notes, the Owner too. Clients never see them."
- What Lena believes: everyone at Rooted Birth Collective, including the Owner (Renata), reads what she writes here, and Morgan never does. It does not say whether a contractor's notes stay with this Practice only, or whether her other Practices could see them. She would assume this Practice only.
- No notes before the walk.
- Add: after "Add note", the page scrolled (scrollTop 234). "Note added." at y 491; the new note text at y 571, byline "Lena Vasquez Dec 11, 2026, 11:31pm" at 629, "Change" and "Remove" at 662. All on screen. Focus went back to the empty "Add a note" box.
- Change: opens in place with a "Change note" label (y 504), the text box at 533 with focus and the text kept, "Save" at 652, "Cancel" at 708 (partly cut by the 740 fold). "Note added." was gone. After Save: "Note changed." at 491; note at 571; byline "Lena Vasquez Dec 11, 2026, 11:31pm Changed Dec 11, 2026" at 629; focus on the note's "Change" button at 691.
- Remove: a dialog over the page: "Remove the note Lena Vasquez wrote on Dec 11, 2026?" / "Warning It cannot be brought back." / "Cancel" / "Remove note". Focus starts on "Cancel" (y 424). After "Remove note": "Note removed." at y 655 with focus on it; the note is gone.

### Goal 4: Details, preferred name (add: 4 acts; remove: 4 acts)

- "Preferred name" was empty and showed the link "Add a preferred name". Tapping it opens a separate page: "What is Morgan's name?" with "Only the given name is needed.", "Given name" (Morgan), "Family name (optional)" (Grier), "Preferred name (optional)" with hint "What Morgan is called day to day, if different", "Save" at 629.
- "Add a preferred name" does NOT open on the preferred-name box. Focus is on the H1 "What is Morgan's name?"; the preferred-name box is the third field, at y 565, and needs a tap.
- Typed "Mo" and saved. Back on the record at the Details section (scrollTop 338): "Preferred name saved." at y 269, with focus on it. The changed row "Preferred name: Mo" at 631 and its "Change" at 660 are on screen.
- After saving, the name everywhere became "Mo": the back link reads "Mo Grier", the heading "Who Mo is", the button "Add Mo's details". The H1 stayed "Morgan Grier".
- Remove: "Change" on the preferred-name row opens "What is Mo's name?" with the caption "Mo Grier · Client since Oct 2026" and the hint "What Mo is called day to day, if different". Focus is again on the H1. Cleared the box and saved: the confirmation still reads "Preferred name saved." (y 269), not "removed". The row is back to "Add a preferred name" (631), and the names are back to Morgan.

### Goal 5: Activity vs Care (1 act)

- Activity before my edits: "Today: Email address changed, Renata Alvarez, 11:20pm / Birth work approved, Renata Alvarez, 11:20pm / Birth work asked for, Renata Alvarez, 11:20pm / Oct 25: Record added, Renata Alvarez, 11:20pm".
- Care: "Active since Oct 26, 2026", "Contract Signed Oct 27, 2026".
- They do not agree:
  - Activity has no event on Oct 26 (active) or Oct 27 (contract signed).
  - "Birth work asked for" and "Birth work approved" are dated today, while Care says the birth work has been active since Oct 26.
  - Details says "Signed in to the portal Dec 11"; Activity has no sign-in entry.
  - "Record added" is Oct 25 at 11:20pm, the same clock time as today's three events.
- After my edits, Activity listed (newest first): "Preferred name changed / Lena Vasquez / 11:33pm" (twice; the clearing is also called "changed"), "Note removed", "Note changed", "Note added", all by "Lena Vasquez". She sees herself by full name, not "You".

### Goal 6: Reaching what is not hers (2 acts, typed addresses)

- `/practices/<practice>/clients/search`: page title "Add a Client". H1 "Add a Client". Text: "Work at this Practice reaches you as an Offer, so there is no Client to search for or add here. To take on Clients of your own, set up a Practice." Link: "Set up a Practice". Nothing about Practice Clients leaks.
- Morgan's record address + `/details/duplicate`: redirected to Morgan's record. Above the H1, at y 153, with focus on it: "Only an Owner or an Admin can join two records. Ask one of them." The rest of the record follows (H1 at 253, sections down to 630).

### Goal 7: Console

- 10 messages: 6 debug (vite connecting/connected x3 pairs), 2 warnings, 0 errors.
- Distinct warning (x2): "[sveltekit] link_option_replaced: `data-sveltekit-noscroll="true"` has been replaced with `data-sveltekit-reset="false"`". The second one was on `nav.svelte-…`.

## Per goal: done / partly / not reached

| Goal | Result |
|---|---|
| 1 Clients list and money | done |
| 2 Morgan first screen, all sections | done |
| 3 Notes add/change/remove | done |
| 4 Preferred name add/remove | done |
| 5 Activity vs Care | done |
| 6 Search page and duplicate address | done |
| 7 Console | done |

## What Lena reached for and did not find

- Whether her notes on this Practice's Client stay inside this Practice only, given she works for several.
- In Activity: when the contract was signed and when the work became active, which Care states.
- A field focused when she tapped "Add a preferred name": she has to find and tap the third box.
- A "removed" message when she cleared the preferred name.

## Read wrong / cut off / overlapping / words she would not use

- The nav menu was open over Morgan's record on arrival from the Clients list (it covered the page until "Close menu").
- She is named in the third person on her own screens: "Doula: Marisol Terrazas and Lena Vasquez" on the record header and in Care, while the Clients list says "You, Marisol Terrazas"; "Remove the note Lena Vasquez wrote on Dec 11, 2026?"; Activity's "Who" is "Lena Vasquez".
- After a preferred name is set, the record calls the Client "Mo Grier", "Who Mo is", "Add Mo's details", and the edit page asks "What is Mo's name?". Meanwhile the H1 is "Morgan Grier". Asking "What is Mo's name?" reads oddly.
- Clearing the preferred name says "Preferred name saved." and Activity says "Preferred name changed".
- "Birth , Active , ·Contract signed": stray separators in the list's status text (read from text).
- "How you found us" in Practice questions is written in the Practice's voice. Lena did not find anyone.
- "Add Morgan's details" appears on the Practice questions section too, where what is missing is answers.
- Note "Change" form: "Cancel" at y 708 sits partly below the 740 fold.
- Activity times: three "Today" events and an "Oct 25" event all at 11:20pm.
- Overview's "Recent activity" shows Practice events about Reese Bishop (login created, invited to sign in, record updated by Renata). This is the wariness question in reverse: what Lena sees of the Practice's work.

## Money shown

- Clients list: "Money: Your fee $450.00" on Morgan Grier and on Reese Bishop. This is Lena's own fee.
- Morgan's record (all five sections): no dollar figure anywhere.

## State changed

- Note added, changed, then removed: Morgan has no notes, as found. Activity now carries "Note added / changed / removed" by Lena Vasquez.
- Preferred name "Mo" added, then cleared: Morgan has no preferred name, as found. Activity now carries two "Preferred name changed" entries by Lena Vasquez.
- No other changes. My tab is closed.
