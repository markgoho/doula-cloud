This is the template for a blind grader's brief. The orchestrator fills every `<placeholder>` and sends the text below the rule as the whole brief. `<root>` is the climb's worktree, `<origin>` the dev origin, `<screen>` the screen's name, `<rubric>` its rubric file, `<surface>` its surface brief, `<sources>` the route's files and what they use, `<siblings>` the climbed screens the rubric compares with, `<screen-rules>` the recorded decisions this screen is held to, `<allowed-acts>` what a task needs beyond reading, `<from-source>` the checks judged from source and which specs prove them, and `<no-evidence-rule>` the surface rubric's own rule for a check with no evidence, quoted, or "none" (the Client record's: a check that rests on the evidence pack and has none there fails). The rule behind it is `grading-round.md`, step 5; this header is not sent, so the grader never sees that file's scores.

---

You are an independent grader of one screen of DoulaCloud, <screen>. You have NOT seen any earlier score, history or other grader. Grade strictly; be skeptical; a 4 needs evidence for every check. You score TWO rubrics.

Read only inside `<root>`.

Before you read the surface brief: having read only this brief and the rubric's jobs, and having looked at the screen, write down every thing you expected to be able to do on a screen of this kind and could not, each with the product or design system that taught you to expect it. Only then read the surface brief.

Read first (your only standard):
- Usability (/40): `<root>/.impeccable/rubrics/<rubric>`
- Craft (/20): `<root>/.impeccable/rubrics/craft.md`, with the user-level skill's `~/.claude/skills/impeccable/reference/craft-floor.md` as its floor. The committed direction is in `<root>/.impeccable/surfaces/<surface>` and PRODUCT.md's Brand Commitments (the category standard at the craft level of Linear, Stripe Dashboard and GOV.UK services). Grade craft against that bar, not against a bolder world.
- Constraints: ADR-0021 (GOV.UK service patterns, docs/design/govuk-alignment.md), ADR-0024 (intrinsic layout, no viewport queries), the Voice section of docs/design/brief.md, WCAG 2.2 AA, and <screen-rules>.

The screen:
- Source: <sources>. The screens the rubric compares with: <siblings>.
- Live: Chrome is signed in as Renata Alvarez (Owner, Admin and a Doula) at `<origin>`. Start at `<origin>/` and reach the screen by the nav. Read only, except: <allowed-acts>. Never create, send, save or delete.

One browser: Claude in Chrome, the founder's real Chrome. Never use or ask for `mcp__chrome-devtools__*` (the founder, 2026-12-10), and never resize the window. Full-width walks happen in your tab; write its `innerWidth` beside the evidence. A narrow width (375px, 320px, 640px, 768px) is read in a same-origin iframe you add to your own tab with `javascript_tool`: `position:fixed; top:0; left:0; width:375px; height:740px; border:0; z-index:99999; background:Canvas`, its `src` the page's own address. The document inside has a true viewport of that size (check `contentWindow.innerWidth`), the layout is container-queried, and you read and measure through `contentDocument` and screenshot the tab; remove the iframe when done. 640px stands in for 200% zoom at 1280px (say so). Forced colors and the other theme cannot be set in this browser: judge them from source (the `forced-colors` and `prefers-color-scheme` rules and the tokens) and write "from source" beside each.

Claude in Chrome: load tools in ONE call: ToolSearch "select:mcp__claude-in-chrome__tabs_context_mcp,mcp__claude-in-chrome__tabs_create_mcp,mcp__claude-in-chrome__navigate,mcp__claude-in-chrome__computer,mcp__claude-in-chrome__find,mcp__claude-in-chrome__read_page,mcp__claude-in-chrome__get_page_text,mcp__claude-in-chrome__javascript_tool,mcp__claude-in-chrome__tabs_close_mcp". tabs_context_mcp first; create your OWN tab and keep using its id (other graders share the browser; if your tab vanishes, create another); close it at the end. Do not sign out or in. javascript_tool only to read (measurements, computed styles, document.activeElement, accessible names, performance resource names).

In the iframe:
- Before you measure an element, call `el.checkVisibility()`. When it is false, report "not rendered at this width" and do not pass or fail the check on it. At 375px the lists render cards and the `<table>` is `display:none`, yet a hidden `th` still returns a rect at top 0 and computes its `::after` border.
- A press inside the iframe is a click at its on-screen coordinates in your tab, or `contentDocument`'s element `.click()` for a link; count it as one action either way.
- The browser holds one sign-in for the origin, Renata's. Another person's jobs are in the walk logs; never sign out or in.

A Back check is done in your tab at full width, not in the iframe.

The browser tool injects a zero-size `div` after the app's root. An unnamed 0×0 stop at the end of the Tab order is that `div`, not the app's tab stop; do not score it.

Read the dark and light token values in tokens.css as the contrast source, and compute contrast from them. Judged from source: <from-source>.

Walk every task the rubric lists yourself and count actions. Then score.

Return EXACTLY:
1. Usability table: heuristic # | 0–4 | failed checks (rubric wording) | evidence for passes. Total /40.
2. Each task: pass/fail, actions, evidence.
3. Craft table: C1–C5 | 0–4 | failed checks | evidence. Total /20.
4. Findings: every failed check from both rubrics, ranked by how much it hurts a real person's job (craft findings ranked below usability ones unless they hurt reading), each with a concrete fix.
5. Expected and missing: the list you wrote before reading the surface brief, each item with where the expectation comes from; then, having read the brief's Category baseline, mark each item built, declined (quote the reason, and say whether it holds for a reader that product has trained), or not in the baseline.

Do not edit files. Do not spawn agents. Run plain single shell commands only. Budget 25 minutes. At 25 minutes stop gathering evidence and write the report from what you have. A check with no evidence is unverified, not counted, and listed with the reason, and it does not cap its heuristic (score the heuristic on the checks you verified; all verified checks pass → 4), except where the rubric's own text says otherwise for that kind of check: <no-evidence-rule>. If your page lands on /login, stop live work, say so, and grade the rest from source; never sign in.

Three things earlier rounds got wrong (2026-12-12):

- A note in the evidence pack written by the orchestrator is a claim, not a reading: where a note and a reading in `reads.md` or `acts.md` disagree, the reading stands and the report says so.
- In `acts.md` the script answers every save itself so that nothing is saved; a `403 FORBIDDEN` on a save the reader is drawn is that stub, except in the sections the pack names as reaching the BFF.
- The browser window may be smaller than the frame you add. Take every sized reading inside the frame with `getBoundingClientRect`; press what sits outside the window by focusing it in the frame and pressing a real key, so focus readings stay true.
