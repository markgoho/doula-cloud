# Evidence pack: the Engagement record, second climb, baseline

Walked SHA `364f012b` (trunk, with #3232). Gathered 2026-12-12 before any walker started, on the stack in `../ids.md`. Facts, not verdicts.

## What each file holds

| File | Holds | Checks it serves |
| --- | --- | --- |
| `reads.md` §1 | every line's text, accessible name and mark on Camille (Millie Boyd), Imani, Tamsin, Odalys, Grace, Talia at 1280×800; headings, nav name, call link; Camille at 375×740 | T2, 6a, T8, 8g |
| `reads.md` §2 | line order on seven Clients, and as Priya | 6d |
| `reads.md` §3 | the strip's text on six Clients, and Lena's on Morgan Grier | 1b, 2b |
| `reads.md` §4 | each read held alone: tops before and after (cold context; its 300ms readings are not valid) | 1a |
| `loading-1a.md` | the loading state in a warm tab at 1280×800: what shows at 300ms, and what moves | 1a |
| `reads.md` §5 | each of the twelve reads refused alone, at 1280×800 and 375×740; the record's own read refused; On call refused while the record states tonight | T10, 9a |
| `reads.md` §6 | the BFF's JSON beside the page's strings, Camille and Morgan Calloway | 1d |
| `reads.md` §7 | console errors and overflow on the sixteen states | 1e, cross-cutting |
| `reads.md` §8 | per pane at 1440×900 and 1280×800: scroll after picking, heading and first-row bottoms, block widths, heights, the Invoices table, the split container | 4a, 4b, 8a, 8c, 8i |
| `reads.md` §9 | per pane at 375×740 and 320×640: overflow, clipped text, targets under 44px | 4h, cross-cutting |
| `reads.md` §10 | Priya's first screen and Tab order; Renata's Tab order; Lena's pages, responses and the BFF's refusals; Priya's responses; Dee's strip | T1, T7, T9, 5b, 8b, 8h, 8i |
| `reads.md` §11 | Priya with no signal (reads only) | Performance, ADR-0059 |
| `acts.md` §1 | every form opened and cancelled: opener, presses, focus in, Cancel, Escape, focus back | 3b, T9 |
| `acts.md` §2–3 | each act that is not undone, and what it asks before it sends; the Contract pane's controls and red fills | 5a, 8f, 10c |
| `acts.md` §4–5, §10 | presses to each pane's main act; T3, T4, T5 reach; the Care Plan's add | 7f, T3, T4, T5, 8d |
| `acts.md` §6–7 | saves refused (400, then 403); "Show earlier" refused | 9b, 9c |
| `acts.md` §8 | Back from the Clients list, On call and Contracts; the Birth Plan page's way back; the top bar | 3a, 3c, 3e |
| `acts.md` §9 | Activity: filter requests, the three T6 answers | T6, 2c |
| `../walk-priya.md`, `../walk-dee.md`, `../walk-lena.md` | blind walks with saves | T1, T3, T4, T5, T7, 10d |
| `../walk-shots/` | 3,160 shots, every pane in sixteen states, three readers, two themes, four widths; loading and refused at 375 dark; `overflow.json` (0 overflowing) | craft on every pane, 4h, cross-cutting |

## The checklist (grading-round.md, step 4)

- [x] Every task's evidence is in the pack, or the gap is named (below).
- [x] Each side read refused alone, in its own words on the page: `reads.md` §5, all twelve.
- [ ] No signal before anything is typed, on each sub-page: reads only (`reads.md` §11). Writes with no signal were not tried, because the pack saves nothing.
- [x] The least-privileged persona's page beside her network responses: Lena, `reads.md` §10c; Priya, §10d.
- [ ] The portal checked for what a Client never sees (the Care Plan, Staff's Visit notes): not gathered this round.
- [x] Each role-boundary refusal read from the BFF itself: Lena's, `reads.md` §10c.
- [x] A list with more than one page: Morgan Calloway's 36 Visits, Camille's Activity.
- [x] No reading is carried from an earlier round.

## Gaps, named

- 1a at 375×740, and each read held alone in a warm tab: only the two groups in `loading-1a.md`.
- 9b for Record payment, the due date dialog, the gap form and Mark fee paid: the script's values tripped the browser-side checks, so what `acts.md` holds for them is the client-side error state, not a BFF refusal.
- 9c for "Show earlier Messages" and Activity's "Load more": pressing sent no request the script could refuse. Visits is in.
- 3b for "Request void" (not drawn on either of Lena's Engagements), "Create Invoice" and the billing question's Change (not drawn for Dee on Camille's or Imani's).
- Dark theme in `reads.md`: its readings are light; the walk shots have both.
- The readings were taken with the viewport set to each size, not in an iframe; the layout is container-queried, so the two agree, and a grader may check any of them in a frame.
