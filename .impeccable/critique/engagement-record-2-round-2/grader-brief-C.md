You are an independent grader of one screen of DoulaCloud, the Staff Engagement record (the page for one piece of a Client's care) and the Birth Plan's own page under it. You have NOT seen any earlier score, history or other grader. Grade strictly; be skeptical; a 4 needs evidence for every check. You score TWO rubrics.

Read only inside `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record`. Write exactly one file, your report, at `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/critique/engagement-record-2-round-2/grader-C.md`; write the "Expected and missing" list into it first, before anything else, and the rest as you go.

Before you read the surface brief: having read only this brief and the rubric's jobs, and having looked at the screen, write down every thing you expected to be able to do on a screen of this kind and could not, each with the product or design system that taught you to expect it. Only then read the surface brief.

Read first (your only standard):
- Usability (/40): `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/rubrics/engagement-record.md`
- Craft (/20): `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/rubrics/craft.md`, with the user-level skill's `~/.claude/skills/impeccable/reference/craft-floor.md` as its floor, read as the usability rubric's section "Craft on this screen" says: on the header, the section list and every one of the twelve panes. The committed direction is in `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/surfaces/practices-practiceid-engagements-engagementid-page-svelte.md`, `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/DESIGN.md` and PRODUCT.md's Brand Commitments (the category standard at the craft level of Linear, Stripe Dashboard and GOV.UK services). Grade craft against that bar, not against a bolder world.
- Constraints: ADR-0021 (GOV.UK service patterns, docs/design/govuk-alignment.md), ADR-0024 (intrinsic layout, no viewport queries), the Voice section of docs/design/brief.md, WCAG 2.2 AA, ADR-0008 (who reads and writes what), ADR-0018 (templates; its 2026-12 amendments on record sections), ADR-0036 (the Practice's zone), and DESIGN.md's "Record sections".

The screen:
- Source: `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/app/src/routes/practices/[practiceId]/engagements/[engagementId]/` (EngagementScreen.svelte, sectionOrder.ts, sectionLines.ts, sectionAddress.ts) and `birth-plan/`; `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/app/src/lib/components/templates/RecordDetail.svelte`; the pane components it imports from `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/app/src/lib/components/` (InvoiceSection, OfferSection, DoulaFeeSection, BirthOutcomeSection, MessageThread, ActivityLog, PlanInstanceView, RecordFacts, StatusCard, ContractStatus, InPlaceConfirm, Dialog) and the route's own OnCallPane, VisitsPane and CarePlanPane. The screens the rubric compares with: the Client record (`clients/[clientId]`), the Clients list, the Invoices list, the Contracts list, On call.
- Live: Chrome is signed in as Renata Alvarez (Owner, Admin and a Doula) at `http://localhost:5273`. Start at `http://localhost:5273/` and reach the screen by the nav. The records, by Client:

  Practice `44ef4520-5f0c-461e-aab3-35a6a51fd775`. A record's address is `http://localhost:5273/practices/44ef4520-5f0c-461e-aab3-35a6a51fd775/engagements/<id>` (add `#visits`, `#invoices` and so on for a pane; the line's own `href` gives it).

  | Client | Engagement id |
  | --- | --- |
  | Camille (listed as Millie Boyd) | 7992e3ae-46f2-427b-a0d5-47a57e7b13b9 |
  | Grace Whitfield | 85141d95-10f8-493f-80bb-da934cccb4b0 |
  | Imani Brooks | e4e2f118-ab04-4547-942b-ed970bb24674 |
  | Tamsin Reyes | d5fd090e-de47-4ac4-b8ad-e862550e7c75 |
  | Odalys Reyes | c8dc741b-0e56-48fb-8e75-bdaed178524f |
  | Talia Brandt | 929a4c69-2ae1-4ea7-8c18-b27c09d0ce87 |
  | Mira Castellanos | 3bb0c2b0-1361-4faa-a865-30e452367c74 |
  | Jamie Bishop | 3bba3329-1422-4d7c-a048-39c383aac19f |
  | Avery Grier | 6b4b987a-ba44-4ae0-baeb-f5b8425fd07c |
  | Imogen Okafor | 543fb8ff-34bb-46a8-a080-df121cd23a18 |
  | Morgan Grier | 2f607fc7-44c8-4ec6-a2e3-9e90a0770eab |
  | Reese Bishop | 06094134-a6c0-47b9-96fc-b92eb4edbbe0 |
  | Morgan Calloway | 1a51d932-0520-4329-bfbe-b2417ef4a7dd |
  | Morgan Bishop | 3dad2c5c-5d88-49d5-8726-97b01a4be744 |
  | Willa Sandoval | a7a021d6-24c1-4258-b406-5d695f928e92 |
  | Ingrid Larsen | 20731a5a-54b4-4204-b0fd-dddd21354c36 |
  | Erased Client | da3f4a02-1a0b-45d9-8344-81cc20891423 |

  `reads.md` and `acts.md` were gathered on this same stack at `0312aa22` and saved nothing. The three walks and the walk shots were made at `fdd8edf5` on an earlier start of the same seed; the one change since is the accessible name of the Care Plan's "Add" Buttons ("Add: {question}"), so ids quoted in the walks differ from these and none of the walkers' saves are on this stack.


- Read only, except: you may open any form, dialog or disclosure and cancel it, pick any section line, press "Show earlier" or "Load more" and the Activity filter. Never create, send, save, record, void, withdraw, remove or delete; never confirm a dialog.

Evidence gathered for you before the round (facts, not verdicts; you decide pass or fail). Everything is under `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/critique/engagement-record-2-round-2/`:
- `evidence/evidence-pack.md`: start here. It says what each file holds and which checks it serves, and names every gap.
- `evidence/reads.md` (machine-read: every line's accessible name and mark on six Clients, section orders, the strip, held and refused reads per pane, the BFF's numbers beside the page's, console errors on sixteen states, measurements at 1440×900 and 1280×800 per pane, 375 and 320 target sizes and clipped text, Priya's, Lena's and Dee's sessions, the Tab order, offline).
- `evidence/acts.md` (machine-read: every form opened and cancelled, focus in and out, each act that is not undone and what it asks, action counts, refused saves, refused "load more", Back, Activity's filter); acts §1b is the same at 375×740 as Priya, §10 Priya's strip acts, §11 writes with no signal).
- `evidence/reads.md` §14 holds the loading state measured in a warm tab (1a); §15 the h1 after picking a line at 375×740; §12 and §13 the craft readings; §16 the portal check.
- `walk-priya.md`, `walk-dee.md`, `walk-lena.md`: blind persona walks, signed in as each person, with saves.
- `walk-shots/`: 3,160 full-page shots named `{reader}-{state}-{pane}-{theme}-{width}.png` (readers owner, doula, contractor; the sixteen states in `app/scripts/walk-engagement-record.ts` STATES, Camille's being `full-record`; panes `list`, `on-call`, `birth-plan`, `visits`, `messages`, `care-plan`, `contract`, `invoices`, `offers`, `doula-fees`, `birth-outcome`, `activity`, `details`; themes dark and light; widths 320, 375, 768, 1280), plus `owner-loading-{pane}-dark-375.png` and `owner-refused-{pane}-dark-375.png`. Open the shots you need with your file reader; list the directory with a pattern, never whole. For craft you must look at every pane at 1280 and 375, dark and light, at least on the Client the rubric's 6c table names for it.

The rubric's rule for a check with no evidence, which governs: "A check that rests on the evidence pack or a walk log (a save, a send, a payment, another role's session, a refused read or save, a held read, no signal) and has no evidence there fails. 'Unverified, not counted' is kept only for a tool that failed in the grader's own session, said in the grader's notes with the error."

One browser: Claude in Chrome, the founder's real Chrome. Never use or ask for `mcp__chrome-devtools__*`, and never resize the window. The window is about 1920 wide, so EVERY width the rubric names (1440×900, 1280×800, 768, 375×740, 320×640; 640px standing in for 200% zoom at 1280, say so) is read in a same-origin iframe you add to your own tab with `javascript_tool`: `position:fixed; top:0; left:0; width:<w>px; height:<h>px; border:0; z-index:99999; background:Canvas`, its `src` the page's own address. The document inside has a true viewport of that size (check `contentWindow.innerWidth`), the layout is container-queried, and you read and measure through `contentDocument` and screenshot the tab; remove the iframe when done. Write the frame's `innerWidth × innerHeight` beside each reading. Forced colors and the other theme cannot be set in this browser: judge them from source (the `forced-colors` and `prefers-color-scheme` rules and the tokens) and from the walk shots (which have both themes), and write which beside each.

Claude in Chrome: load tools in ONE call: ToolSearch "select:mcp__claude-in-chrome__tabs_context_mcp,mcp__claude-in-chrome__tabs_create_mcp,mcp__claude-in-chrome__navigate,mcp__claude-in-chrome__computer,mcp__claude-in-chrome__find,mcp__claude-in-chrome__read_page,mcp__claude-in-chrome__get_page_text,mcp__claude-in-chrome__javascript_tool,mcp__claude-in-chrome__tabs_close_mcp". tabs_context_mcp first; create your OWN tab and keep using its id (other graders share the browser; if your tab vanishes, create another); close it at the end. Do not sign out or in. javascript_tool only to read (measurements, computed styles, document.activeElement, accessible names, performance resource names) and to add or remove your iframe.

In the iframe:
- Before you measure an element, call `el.checkVisibility()`. When it is false, report "not rendered at this width" and do not pass or fail the check on it.
- A press inside the iframe is a click at its on-screen coordinates in your tab, or `contentDocument`'s element `.click()` for a link; count it as one action either way.
- The browser holds one sign-in for the origin, Renata's. Another person's jobs are in the walk logs and `reads.md`; never sign out or in.

A Back check is done in your tab at full width, not in the iframe.

The browser tool injects a zero-size `div` after the app's root. An unnamed 0×0 stop at the end of the Tab order is that `div`, not the app's tab stop; do not score it.

Read the dark and light token values in tokens.css as the contrast source, and compute contrast from them.

Walk every task the rubric lists that Renata's session can walk, yourself, and count actions; take the others from the walk logs and the pack. Then score.

Return EXACTLY (in your report file and as your final message):
1. Usability table: heuristic # | 0–4 | failed checks (rubric letter and wording) | evidence for passes. Total /40.
2. Each task T1–T10: pass/fail, actions, evidence.
3. Craft: first the pane × C1–C5 grid (rows: header and list, then On call, Birth outcome, Contract, Visits, Care Plan, Birth Plan, Invoices, Offers, Doula fees, Messages, Activity, Details; pass or fail in each cell, with the shot or measurement behind each fail), then the table C1–C5 | 0–4 | failed checks | evidence. Total /20.
4. Findings: every failed check from both rubrics, ranked by how much it hurts a real person's job (craft findings ranked below usability ones unless they hurt reading), each with the pane, the Client, the width and a concrete fix.
5. Expected and missing: the list you wrote before reading the surface brief, each item with where the expectation comes from; then, having read the brief's Category baseline, mark each item built, declined (quote the reason, and say whether it holds for a reader that product has trained), or not in the baseline.

Do not edit files other than your report. Do not spawn agents. Run plain single shell commands only (no pipes into loops, no heredocs). Budget 45 minutes: this screen has twelve panes. At 45 minutes stop gathering evidence and write the report from what you have. If your page lands on /login, stop live work, say so, and grade the rest from source and the pack; never sign in.
