You are an independent grader of one screen of DoulaCloud, the Staff Engagement record (the page for one piece of a Client's care) and the Birth Plan's own page under it. You have NOT seen any earlier score, history or other grader. Grade strictly; be skeptical; a 4 needs evidence for every check. You score TWO rubrics.

Read only inside `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record`. Write exactly one file, your report, at `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/critique/engagement-record-2-round-3/grader-C.md`; write the "Expected and missing" list into it first, before anything else, and the rest as you go.

Before you read the surface brief: having read only this brief and the rubric's jobs, and having looked at the screen, write down every thing you expected to be able to do on a screen of this kind and could not, each with the product or design system that taught you to expect it. Only then read the surface brief.

Read first (your only standard):
- Usability (/40): `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/rubrics/engagement-record.md`
- Craft (/20): `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/rubrics/craft.md`, with the user-level skill's `~/.claude/skills/impeccable/reference/craft-floor.md` as its floor, read as the usability rubric's section "Craft on this screen" says: on the header, the section list and every one of the twelve panes. The committed direction is in `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/surfaces/practices-practiceid-engagements-engagementid-page-svelte.md`, `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/DESIGN.md` and PRODUCT.md's Brand Commitments (the category standard at the craft level of Linear, Stripe Dashboard and GOV.UK services). Grade craft against that bar, not against a bolder world.
- Constraints: ADR-0021 (GOV.UK service patterns, docs/design/govuk-alignment.md), ADR-0024 (intrinsic layout, no viewport queries), the Voice section of docs/design/brief.md, WCAG 2.2 AA, ADR-0008 (who reads and writes what), ADR-0018 (templates; its 2026-12 amendments on record sections), ADR-0036 (the Practice's zone), and DESIGN.md's "Record sections".

The screen:
- Source: `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/app/src/routes/practices/[practiceId]/engagements/[engagementId]/` (EngagementScreen.svelte, sectionOrder.ts, sectionLines.ts, sectionAddress.ts) and `birth-plan/`; `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/app/src/lib/components/templates/RecordDetail.svelte`; the pane components it imports from `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/app/src/lib/components/` (InvoiceSection, OfferSection, DoulaFeeSection, BirthOutcomeSection, MessageThread, ActivityLog, PlanInstanceView, RecordFacts, StatusCard, ContractStatus, InPlaceConfirm, Dialog) and the route's own OnCallPane, VisitsPane and CarePlanPane. The screens the rubric compares with: the Client record (`clients/[clientId]`), the Clients list, the Invoices list, the Contracts list, On call.
- Live: Chrome is signed in as Renata Alvarez (Owner, Admin and a Doula) at `http://localhost:5273`. Start at `http://localhost:5273/` and reach the screen by the nav. The records, by Client:

  Practice `efaa6070-0827-4a07-8bf1-207464992399`. A record's address is `http://localhost:5273/practices/efaa6070-0827-4a07-8bf1-207464992399/engagements/<id>` (add `#visits`, `#invoices` and so on for a pane; the line's own `href` gives it).

  | Client | Engagement id |
  | --- | --- |
  | Camille (listed as Millie Boyd) | 1d76a6b6-a94b-4559-8c7e-e9e3418743bf |
  | Grace Whitfield | 4aebc81c-cf3d-47d0-b96f-a1cff8d831d4 |
  | Imani Brooks | 9842aca2-eebf-4151-b0bd-ac355d548cae |
  | Tamsin Reyes | 33b8f0b6-a241-4f9a-a41b-a84aad6d3dc5 |
  | Odalys Reyes | 30d2aca5-fd9b-4959-8cbb-3f4f5527fa33 |
  | Talia Brandt | 7ba53447-bc16-4d92-907a-503ea34b57ce |
  | Mira Castellanos | 6f7cae39-84f8-48ff-89bd-7155aa2afffd |
  | Jamie Bishop | 5a3f72c1-f4d8-419f-88eb-0bb936953fa7 |
  | Avery Grier | a45d4bf3-f7ba-4c14-b93d-6cfd0d8dd22a |
  | Imogen Okafor | e225e5c8-ff87-4c08-adff-9e073b4be7fe |
  | Morgan Grier | db128139-e640-4866-86a7-a7ccbaf8c2e2 |
  | Reese Bishop | 19105ea5-9d40-4601-bd88-d3104e290a89 |
  | Morgan Calloway | 6b482b4e-c13e-4597-9ba2-7f362643df77 |
  | Morgan Bishop | c7dc5c63-3fb0-4f15-a3a7-471efcda4402 |
  | Willa Sandoval | 98b0359b-e1db-40cc-8150-8e0bc7f254f6 |
  | Ingrid Larsen | cec0d366-d486-46e1-936e-e2228bef0de3 |
  | Erased Client | bbabfcea-d75e-4da4-89be-01ee2aec3901 |

  This stack is a fresh seed of the same build (`a20defbf`) the pack and the three walks were made on, on earlier starts; ids quoted in the pack and the walks differ from these and none of the walkers' saves are on this stack. The walk shots are under `walk-shots/` (452 images: the Owner on seven states plus loading and refused, Priya on Camille, Lena on Morgan Grier, at 375 and 1280, dark and light); `walk-shots/overflow.json` holds the sideways-overflow measurement for every reader, state, pane and width (1,806 readings, 0 overflowing).


- Read only, except: you may open any form, dialog or disclosure and cancel it, pick any section line, press "Show earlier" or "Load more" and the Activity filter. Never create, send, save, record, void, withdraw, remove or delete; never confirm a dialog.

Evidence gathered for you before the round (facts, not verdicts; you decide pass or fail). Everything is under `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/critique/engagement-record-2-round-3/`:
- `evidence/evidence-pack.md`: start here. It says what each file holds and which checks it serves, and names every gap.
- `evidence/reads.md` (machine-read: every line's accessible name and mark on six Clients, section orders, the strip, held and refused reads per pane, the BFF's numbers beside the page's, console errors on sixteen states, measurements at 1440×900 and 1280×800 per pane, 375 and 320 target sizes and clipped text, Priya's, Lena's and Dee's sessions, the Tab order, offline).
- `evidence/acts.md` (machine-read: every form opened and cancelled, focus in and out, each act that is not undone and what it asks, action counts, refused saves, refused "load more", Back, Activity's filter); acts §1b is the same at 375×740 as Priya, §10 Priya's strip acts, §11 writes with no signal, §12 each of Lena's acts against the BFF, §13 focus under the docked reply row). In acts.md a 403 `FORBIDDEN` on a save the reader is drawn is the script's own stub (it fulfills every non-GET itself so nothing saves), not the BFF refusing; §12 alone reaches the BFF.
- `evidence/reads.md` §14 holds the loading state measured in a warm tab (1a); §15 the h1 after picking a line at 375×740; §12 and §13 the craft readings; §16 the portal check; §17 each line picked after another at 1280×800 and 1440×900 (scrollY, the h1, the Care Plan page height).
- `walk-priya.md`, `walk-dee.md`, `walk-lena.md`: blind persona walks, signed in as each person, with saves.
- `walk-shots/`: 452 full-page shots (the states and readers named above the list, at 375 and 1280 only; read any other state or width live in your frame) named `{reader}-{state}-{pane}-{theme}-{width}.png` (readers owner, doula, contractor; the sixteen states in `app/scripts/walk-engagement-record.ts` STATES, Camille's being `full-record`; panes `list`, `on-call`, `birth-plan`, `visits`, `messages`, `care-plan`, `contract`, `invoices`, `offers`, `doula-fees`, `birth-outcome`, `activity`, `details`; themes dark and light; widths 320, 375, 768, 1280), plus `owner-loading-{pane}-dark-375.png` and `owner-refused-{pane}-dark-375.png`. Open the shots you need with your file reader; list the directory with a pattern, never whole. For craft you must look at every pane at 1280 and 375, dark and light, at least on the Client the rubric's 6c table names for it.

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
