# Round 3 build brief: the Engagement record's second climb (#2755)

Read `engagement-record-build-brief-r5.md` for the builder rules; they hold. Round 2 scored 33–35/40 and 18/20; the target is 38 and 18. Every item below is a failed check from round 2's graders (`.impeccable/critique/engagement-record-2-round-2/grader-*.md`) or a founder decision of 2026-12-12.

## Founder decisions, 2026-12-12

- **F1. The strip's labels are renamed.** "Care phase" becomes **"Care"** (the Client record's strip word) and the act "Mark care complete" becomes **"End care"**; its dialog's heading and confirm Button follow ("End care" where they said "Mark care complete"). The reverse act "Mark care as active" becomes **"Reopen care"**. This replaces #3040's labels. Every screen, spec, e2e selector, style-guide page, the rubric (`.impeccable/rubrics/engagement-record.md`), DESIGN.md and GLOSSARY.md that names the old words is updated; Activity's sentences ("Care marked complete") keep their past-tense facts unless they quote the Button.
- **F2. Add a Visit's fields stay as they are.** #2992 and #2420 hold that work.

## Cluster A: template, strip, On call

1. **8a: picking Messages (after another line, or first) at 1280×800 scrolls the page to scrollY 312 and the h1 leaves the screen.** Cause to confirm: the thread's scroll-to-newest (or the reply field's focus) scrolls the document, not the thread's own box. Contract: picking any line at 1280×800 and 1440×900 leaves `scrollY` at 0 where the pane's first row fits, and never scrolls the h1 off; the thread scrolls inside itself. Reproduce first: pick Birth Plan, then Visits, then Messages. Spec it in a real layout.
2. **4f/T8 and 10d: one word for when.** The section line's accessible name, the pane's first sentence and the Practice's On call list say the same fact with the same word. Decision: the line's mark names the pane's own state sentence, shortened: "On call, nobody on call now" while a gap is open now; "On call, nobody tonight" only when tonight is the uncovered time. The On call list's row (off this record) uses the same rule. Never "today".
3. **6a: Tamsin (no Doula on the work).** The On call pane opens on **"No Doula on this work yet."** with the amber mark, then "Put a Doula on this birth" under it (where the reader may), then "On call starts {day}, at 37 weeks." The line's mark and the pane's first line agree.
4. **C4 On call headings.** Each h3 ("Doulas on this birth", "When a Doula cannot be reached") sits closer to its own rows than to the rule before it: the space above a heading is larger than the space below it (tokens only).
5. **"Bethany covers until 10:00am" reads as a status.** The Button's label is an act: **"Put Bethany on call until 10:00am"** (and "… tonight" in the tonight case).
6. **C2: one weight for a link in a pane.** A body link computes weight 600 on this record, 400 on the Client record and 500 on the Invoices list. Find the three rules; one role, one weight, from the token DESIGN.md names for links. Check the Clients list layout spec still passes.
7. **C4 at 375: the header's height.** "Message the Client" and the phone link share one row at 375 and 320 where both fit (wrap only when they do not), so the first pane line starts higher. Hold 8b and 8h.
8. **F1** in `RecordFacts`/the strip and the dialog.

## Cluster B: money, offers, Contract

9. **9b: Offer this work refused with a 400 shows no error on a field.** `OfferSection.svelte` keys the error to a radio's id while the summary links `#offer-doula`. The error shows on the group (or the select) the summary links, with one id; spec that a refused save draws the message on the field and the summary's link moves focus there.
10. **10d: "Both mean … owes nothing on it" comes before the Buttons it explains.** Put each explanation with its own Button: under the row, two short lines led by the Button's own word: "**Void**: it was a mistake. {Client} owes nothing on it, and the amount goes back to Not billed yet." / "**Write off**: you will not collect it. {Client} owes nothing on it, and it stays billed." (no bold in the markup unless the design system has a term style; use the pattern the Refund/Reverse line uses, reworded the same way).
11. **10d: "Not paid since {day}"** on a Doula's fee becomes **"Owed to {Doula} since {day}"**.
12. **10d: "Choosing a contractor asks for the fee."** becomes **"If the Doula is a contractor, you will be asked for the fee."**; confirm the fee field does appear when a contractor is chosen.
13. **3b/6c: no seeded Client has money left to bill.** In `app/scripts/demo-practice.ts`, give Imani Brooks (or the Client the rubric's 6c table names for Invoices) a Contract fee larger than what is billed, so "Create Invoice" and the billing question's Change are drawn; keep every other state the walk script's STATES names. Update the walk script and evidence scripts if a name or count they rely on moves.

## Cluster C: Care Plan, Details, glossary, evidence

14. **8c: Camille's Care Plan page is 1803px at 1440×900 (cap 1800), and at 375 the first answer starts at about y 817.** Take one spacing step out between a question and its answer or between parts (tokens), so the page is under the cap with margin (aim ≤ 1760), and at 375 the first answer is on the first screen after the pick.
15. **10d: "Portal invite: Accepted"** in Details becomes **"Client sign-in: set up"** / "Client sign-in: invited, not used yet" / "Client sign-in: not invited" (check the states the code has and word each the same way).
16. **2a: GLOSSARY.md.** "Coverage gap" gains the Staff-facing words: on screen it is "a time out of reach"; "Care" (the strip's label) names the care phase. Add both under the existing entries, not as new terms.
17. **Evidence scripts** (`app/scripts/climb-evidence/`): selectors for the renamed labels; 3b's Create Invoice and Change on the newly seeded Client; 8a at 1280×800 picking each line after another line (not only from a fresh load), recording `scrollY` and the h1's rect; the Care Plan's height.
18. **Rubric rewordings** (`.impeccable/rubrics/engagement-record.md`, dated foot block): F1's labels wherever T9, 5a, 6b name them; 6c's Doula fees first line ("Owed to {Doula} since {day}"); the T8 example for the On call line.

## Added from grader A

- **Cluster B, 19. C4 Offers (Tamsin, 1280 and 375).** The open Offer stays a card; closed ones (Withdrawn, Declined, Expired) sit under an h3 **"Earlier Offers"** as compact rows (status and day, Doula, fee, "Read the terms"), so six Offers do not make a 1950px page of equal cards. Hold 4d (an expired Offer is neutral) and the Withdraw confirm.
- **Cluster C, 20. C4 Details (Camille, 1280 and 375).** The card's gaps are 26, 18, 10, 23 and 36px: one gap token between the contact lines, a larger one before the sign-in line and the links group.
- **Cluster C, 21. Activity.** A date inside an entry ("Jan 1, 2027") does not break across lines (`white-space: nowrap` on the `time`).
- **Cluster C, 22. Evidence.** `acts.ts` §6 reports "fields carrying a message: none" for Offer this work while the shot shows the Doula field in red: fix the script's reading (and still do item 9 if the summary's link and the field's id differ).
- **Cluster B, 13 (decided).** Seed the left-to-bill state on **Imani Brooks** (the rubric's 6c Client for Invoices): fee above what is billed, so the third figure draws "Create Invoice". If her overdue state and marks would change, use the next Client the rubric names and say so.

## Hold still

Everything round 2 passed: T1–T7, T9, T10, 1a (0px), 4a (the Invoices frame), 4h (44px), 5a–5c, 7f, the focus rule, no overflow at 320 on any state (run `bun run --cwd app walk:engagement <origin> <dir>` and read `overflow.json`: 0).
