You are an independent grader of one screen of DoulaCloud, the Staff Engagement record (the page for one piece of a Client's care) and the Birth Plan's own page under it. You have NOT seen any earlier score, history or other grader. Grade strictly; be skeptical; a 4 needs evidence for every check. You score TWO rubrics.

Read only inside `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record`. Write exactly one file, your report, at `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/critique/engagement-record-2-round-4/grader-C.md`; write the "Expected and missing" list into it first, before anything else, and the rest as you go.

Before you read the surface brief: having read only this brief and the rubric's jobs, and having looked at the screen, write down every thing you expected to be able to do on a screen of this kind and could not, each with the product or design system that taught you to expect it. Only then read the surface brief.

Read first (your only standard):
- Usability (/40): `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/rubrics/engagement-record.md`
- Craft (/20): `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/rubrics/craft.md`, with the user-level skill's `~/.claude/skills/impeccable/reference/craft-floor.md` as its floor, read as the usability rubric's section "Craft on this screen" says: on the header, the section list and every one of the twelve panes. The committed direction is in `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/surfaces/practices-practiceid-engagements-engagementid-page-svelte.md`, `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/DESIGN.md` and PRODUCT.md's Brand Commitments (the category standard at the craft level of Linear, Stripe Dashboard and GOV.UK services). Grade craft against that bar, not against a bolder world.
- Constraints: ADR-0021 (GOV.UK service patterns, docs/design/govuk-alignment.md), ADR-0024 (intrinsic layout, no viewport queries), the Voice section of docs/design/brief.md, WCAG 2.2 AA, ADR-0008 (who reads and writes what), ADR-0018 (templates; its 2026-12 amendments on record sections), ADR-0036 (the Practice's zone), and DESIGN.md's "Record sections".

The screen:
- Source: `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/app/src/routes/practices/[practiceId]/engagements/[engagementId]/` (EngagementScreen.svelte, sectionOrder.ts, sectionLines.ts, sectionAddress.ts) and `birth-plan/`; `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/app/src/lib/components/templates/RecordDetail.svelte`; the pane components it imports from `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/app/src/lib/components/` (InvoiceSection, OfferSection, DoulaFeeSection, BirthOutcomeSection, MessageThread, ActivityLog, PlanInstanceView, RecordFacts, StatusCard, ContractStatus, InPlaceConfirm, Dialog) and the route's own OnCallPane, VisitsPane and CarePlanPane. The screens the rubric compares with: the Client record (`clients/[clientId]`), the Clients list, the Invoices list, the Contracts list, On call.
- Live: Chrome is signed in as Renata Alvarez (Owner, Admin and a Doula) at `http://localhost:5273`. Start at `http://localhost:5273/` and reach the screen by the nav. The records, by Client:

  Practice `59c4bcb6-051c-4917-80b4-24d1920eba57`. A record's address is `http://localhost:5273/practices/59c4bcb6-051c-4917-80b4-24d1920eba57/engagements/<id>` (add `#visits`, `#invoices` and so on for a pane; the line's own `href` gives it).

  | Client | Engagement id |
  | --- | --- |
  | Camille (listed as Millie Boyd) | 4dd22142-be99-42c5-b0dd-35d506ca8ddc |
  | Grace Whitfield | e510ef90-5203-4b0a-a575-f2695e7fa324 |
  | Imani Brooks | 2b28b46a-55b6-4367-86a0-f942f8f32277 |
  | Tamsin Reyes | 3b6398a0-e950-4b50-b1f8-1e667625fc97 |
  | Odalys Reyes | 5478d0a5-8382-4065-9a17-3624b22dfd8d |
  | Talia Brandt | d22ea86b-dcdd-47d5-8658-189d3a25ecc3 |
  | Mira Castellanos | e9c68b45-4536-4c5a-aca7-fcc5619be773 |
  | Jamie Bishop | 6e1fd7d9-5534-44dd-a73e-dbfaf2048cdf |
  | Avery Grier | c55359fd-a7a0-43a5-84bc-873b202266d3 |
  | Imogen Okafor | 6e865d0c-b0b3-4963-8ff5-2e830aab7955 |
  | Morgan Grier | f1d0c0a0-2045-47a2-9f2b-cc14119bbe46 |
  | Reese Bishop | 1123dea1-e696-41ea-a666-045dac477248 |
  | Morgan Calloway | 4fceb9d6-6730-4d6c-9521-95ff37d2f109 |
  | Morgan Bishop | 3dc30c3c-9441-478a-b32d-2c0771252ce2 |
  | Willa Sandoval | 1cea83fd-b604-4a9a-b23f-b51d1fbf2f48 |
  | Ingrid Larsen | 9920c0ef-9fd2-4186-9a61-8f8b4b05942f |
  | Erased Client | 4d4e7900-1edb-41a4-9dfc-11d33d738884 |

  This stack is a fresh seed of the same build (`fa9bb36e`) the pack and the three walks were made on, on earlier starts; ids quoted in the pack and the walks differ from these and none of the walkers' saves are on this stack. The walk shots are under `walk-shots/` (452 images: the Owner on seven states plus loading and refused, Priya on Camille, Lena on Morgan Grier, at 375 and 1280, dark and light); `walk-shots/overflow.json` holds the sideways-overflow measurement for every reader, state, pane and width (1,806 readings, 0 overflowing). The real browser window is small today (about 538×558): take every sized reading inside your same-origin iframe with `getBoundingClientRect`, never from a screenshot, and press what sits outside the window by focusing it in the frame and pressing a real key.

  This round's walks asked two things the earlier rounds' did not, so that T4's and 3b's clauses have a walker's evidence: Priya reads the Messages line before her reply and again after it without a reload (walk-priya.md, goal 5), and Dee opens the billing question's Change on Imani and backs out (walk-dee.md, goal 6).


- Read only, except: you may open any form, dialog or disclosure and cancel it, pick any section line, press "Show earlier" or "Load more" and the Activity filter. Never create, send, save, record, void, withdraw, remove or delete; never confirm a dialog.

Evidence gathered for you before the round (facts, not verdicts; you decide pass or fail). Everything is under `/home/mark/github/doula-cloud/.claude/worktrees/climb-2755-engagement-record/.impeccable/critique/engagement-record-2-round-4/`:
- `evidence/evidence-pack.md`: start here. It says what each file holds and which checks it serves, and names every gap.
- `evidence/reads.md` (machine-read: every line's accessible name and mark on six Clients, section orders, the strip, held and refused reads per pane, the BFF's numbers beside the page's, console errors on sixteen states, measurements at 1440×900 and 1280×800 per pane, 375 and 320 target sizes and clipped text, Priya's, Lena's and Dee's sessions, the Tab order, offline).
- `evidence/acts.md` (machine-read: every form opened and cancelled, focus in and out, each act that is not undone and what it asks, action counts, refused saves, refused "load more", Back, Activity's filter); acts §1b is the same at 375×740 as Priya, §10 Priya's strip acts, §11 writes with no signal, §12 each of Lena's acts against the BFF, §13 focus under the docked reply row, §14 T4: the Messages line before and after one real reply). In acts.md a 403 `FORBIDDEN` on a save the reader is drawn is the script's own stub (it fulfills every non-GET itself so nothing saves), not the BFF refusing; only §12 and §14 reach the BFF.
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
