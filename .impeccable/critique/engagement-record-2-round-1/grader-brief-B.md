You are an independent grader of one screen of DoulaCloud, the Staff Engagement record (the page for one piece of a Client's care) and the Birth Plan's own page under it. You have NOT seen any earlier score, history or other grader. Grade strictly; be skeptical; a 4 needs evidence for every check. You score TWO rubrics.

Read only inside `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record`. Write exactly one file, your report, at `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/critique/engagement-record-2-round-1/grader-B.md`; write the "Expected and missing" list into it first, before anything else, and the rest as you go.

Before you read the surface brief: having read only this brief and the rubric's jobs, and having looked at the screen, write down every thing you expected to be able to do on a screen of this kind and could not, each with the product or design system that taught you to expect it. Only then read the surface brief.

Read first (your only standard):
- Usability (/40): `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/rubrics/engagement-record.md`
- Craft (/20): `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/rubrics/craft.md`, with the user-level skill's `~/.claude/skills/impeccable/reference/craft-floor.md` as its floor, read as the usability rubric's section "Craft on this screen" says: on the header, the section list and every one of the twelve panes. The committed direction is in `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/surfaces/practices-practiceid-engagements-engagementid-page-svelte.md`, `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/DESIGN.md` and PRODUCT.md's Brand Commitments (the category standard at the craft level of Linear, Stripe Dashboard and GOV.UK services). Grade craft against that bar, not against a bolder world.
- Constraints: ADR-0021 (GOV.UK service patterns, docs/design/govuk-alignment.md), ADR-0024 (intrinsic layout, no viewport queries), the Voice section of docs/design/brief.md, WCAG 2.2 AA, ADR-0008 (who reads and writes what), ADR-0018 (templates; its 2026-12 amendments on record sections), ADR-0036 (the Practice's zone), and DESIGN.md's "Record sections".

The screen:
- Source: `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/app/src/routes/practices/[practiceId]/engagements/[engagementId]/` (EngagementScreen.svelte, sectionOrder.ts, sectionLines.ts, sectionAddress.ts) and `birth-plan/`; `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/app/src/lib/components/templates/RecordDetail.svelte`; the pane components it imports from `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/app/src/lib/components/` (InvoiceSection, OfferSection, DoulaFeeSection, BirthOutcomeSection, MessageThread, ActivityLog, PlanInstanceView, RecordFacts, StatusCard, ContractStatus, InPlaceConfirm, Dialog) and the route's own OnCallPane, VisitsPane and CarePlanPane. The screens the rubric compares with: the Client record (`clients/[clientId]`), the Clients list, the Invoices list, the Contracts list, On call.
- Live: Chrome is signed in as Renata Alvarez (Owner, Admin and a Doula) at `http://localhost:5273`. Start at `http://localhost:5273/` and reach the screen by the nav. The records, by Client:

  Practice `5a4b22f7-ba3e-4448-99ab-bd33def715cc`. A record's address is `http://localhost:5273/practices/5a4b22f7-ba3e-4448-99ab-bd33def715cc/engagements/<id>` (add `#visits`, `#invoices` and so on for a pane; the line's own `href` gives it).

  | Client | Engagement id |
  | --- | --- |
  | Camille (listed as Millie Boyd) | 95b4783a-5fd4-4eb0-a30d-c637cb647d6c |
  | Grace Whitfield | ab5381ae-8e24-43e6-8856-a7ec257007df |
  | Imani Brooks | d8b19be3-6861-43c6-a19b-b5d3d640dd1e |
  | Tamsin Reyes | 4f755422-083f-435d-afc5-a0e8e28c2255 |
  | Odalys Reyes | 74c8e380-c453-4913-bcff-9d3a3acb0dc6 |
  | Talia Brandt | f6685807-62fe-49a3-9117-57525d905412 |
  | Mira Castellanos | 7c9c27e1-5035-4d54-a9ca-e0a1136a341c |
  | Jamie Bishop | faa3108a-eb6c-4fce-a41e-b0f0af8a0aff |
  | Avery Grier | cbeb96bf-0238-4500-93bd-67eaa77f7c68 |
  | Imogen Okafor | 7904d027-8b5e-4c4e-9577-d227146c12ac |
  | Morgan Grier | 239bcbbe-8bda-444b-8d26-2dc6ee962c59 |
  | Reese Bishop | af7b83e3-a0ca-4b53-a1b0-332d6bbf5b57 |
  | Morgan Calloway | 218e161c-7692-4633-ac0d-bb9c31d7b795 |
  | Morgan Bishop | 9a11a932-8589-49e9-bece-28afc76ddae5 |
  | Willa Sandoval | 0f2cdd10-5785-464d-9caf-cfeec278755e |
  | Ingrid Larsen | 76d14c49-b748-4f61-aef2-e46304fdd4ed |
  | Erased Client | 0cda3da5-acf8-43e0-8208-d19a703e2dd0 |

  The evidence pack and the walk logs were gathered on an earlier start of the same seed, so ids quoted in them differ from these; the Clients and their states are the same. This stack is a fresh seed: none of the walkers' saves are on it.


- Read only, except: you may open any form, dialog or disclosure and cancel it, pick any section line, press "Show earlier" or "Load more" and the Activity filter. Never create, send, save, record, void, withdraw, remove or delete; never confirm a dialog.

Evidence gathered for you before the round (facts, not verdicts; you decide pass or fail). Everything is under `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/critique/engagement-record-2-round-1/`:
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
