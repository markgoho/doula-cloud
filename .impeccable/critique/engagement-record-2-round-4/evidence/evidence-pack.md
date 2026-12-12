# Evidence pack: the Engagement record, second climb, round 4

Walked SHA `fa9bb36e`. Gathered 2026-12-12 by `app/scripts/walk-engagement-record.ts`, `app/scripts/climb-evidence/reads.ts` and `acts.ts`, before any walker started, on a fresh seed. Nothing in it was saved to the BFF. Facts, not verdicts. Ids in the pack are from the stack it ran on; the graders' stack is a later start of the same seed.

## What each file holds

| File | Holds | Checks it serves |
| --- | --- | --- |
| `reads.md` §1 | every line's text, accessible name and mark on Camille (Millie Boyd), Imani, Tamsin, Odalys, Grace, Talia at 1280×800; headings, nav name, call link, the strip's Buttons' names; Camille at 375×740 | T2, 6a, T8, 8g |
| `reads.md` §2 | line order on seven Clients, and as Priya | 6d |
| `reads.md` §3 | the strip's text on six Clients, and Lena's on Morgan Grier | 1b, 2b |
| `reads.md` §4 | each read held alone on a cold, deep-linked load: the rubric's 1a reads the warm arrival (§14); §4 is kept beside it | 1a |
| `reads.md` §14 | 1a in a warm context, navigating from the Client record: every pane read held, the record's own read held, the roster read alone, at 1280×800 and 375×740: the `h1` at 300ms, and the list's top, the pane heading's top and the last line's bottom held and landed | 1a |
| `reads.md` §5 | each of the twelve reads refused alone, at 1280×800 and 375×740 | T10, 9a |
| `reads.md` §7 | console errors and overflow on the sixteen states | 1e, cross-cutting |
| `reads.md` §8 | per pane at 1440×900 and 1280×800: scroll after picking, heading and first-row bottoms, block widths, heights, the Invoices table | 4a, 4b, 8a, 8c, 8i |
| `reads.md` §9, §15 | per pane at 375×740 and 320×640: overflow, clipped text, targets; at 375×740, each line picked from the list scrolled to its end, and whether the `h1` is on screen | 4h, 8a, cross-cutting |
| `reads.md` §10 | Priya's first screen and Tab order; Renata's Tab order; Lena's pages, responses and the BFF's refusals; Priya's responses; Dee's strip | T1, T7, T9, 5b, 8b, 8h, 8i |
| `reads.md` §11; `acts.md` §11 | Priya with no signal: reads, and a Visit note and a Message written | Performance, ADR-0059 |
| `reads.md` §12 | computed type styles, role by screen: the Engagement record, the Client record, the Invoices list | craft C2 |
| `reads.md` §13 | caret, scrollbar, selection, link underline, focus ring and its contrast, light and dark | craft C3 |
| `reads.md` §16 | the portal as the Client: no Care Plan or Staff note in any response or page | Security |
| `acts.md` §1, §1b | every form opened and cancelled, at 1280×800 and at 375×740 as Priya: opener, focus in, Cancel, Escape, focus back; Lena's ask to void | 3b, T9, 7f |
| `acts.md` §3 | the Contract pane's controls and red fills; Void this Contract | 5a, 8f |
| `acts.md` §5 | T3, T4, T5 reach | T3, T4, T5 |
| `acts.md` §6 | saves refused by the BFF's shape (a 400 with a field error, then a 403), on nine forms, with values the page accepts | 9b |
| `acts.md` §7 | the real next page refused before the press: Visits, Messages, Activity | 9c |
| `acts.md` §8 | Back from the Clients list (a name applied, and a filter in the address), On call and Contracts; the Birth Plan page's way back | 3a, 3c, 3e, 4e |
| `acts.md` §9 | Activity: filter requests, the three T6 answers | T6, 2c |
| `acts.md` §10 | the strip's acts drawn for Priya, and the BFF's answer to each | 5b |
| `acts.md` §12 | T7: every act drawn for Lena on Morgan Grier, and the BFF's answer to each (a probe refused on validation, so nothing is written: a 400 is the grant), and a 403 for each act that is not drawn for her | T7, 5c |
| `acts.md` §13 | Tab through the thread to Send and back with the reply row docked, at 375×740 and 1280×800: which focused elements sit under the row | 4g, T9 |
| `reads.md` §6, `responses/` | 1d: each drawn string beside the response value it comes from, the Invoices read included; whole responses as JSON files | 1d |
| `reads.md` §17 | each section line picked after another at 1280×800 and 1440×900, read after the pane's own read lands and settles: `scrollY`, the h1's rect, and the Care Plan page's height | 8a, 8c |
| `acts.md` §14 | T4's save clause, as Priya at 375×740 on Camille: the Messages line's name and mark before a reply, one reply sent to the BFF for real (the pack's one save, run last), then the line's name and mark and the pane's first line with no reload | T4, 7d |
| `../walk-priya.md`, `../walk-dee.md`, `../walk-lena.md` | blind walks, Priya and Dee saving | T1, T3, T4, T5, T7, 10d |
| `../walk-shots/` | 3,160 shots: every pane in sixteen states, three readers, two themes, four widths; loading and refused at 375 dark; `overflow.json` (0 overflowing) | craft on every pane, 4h |

## Where 5a's acts are read

The acts that are not undone (Withdraw, a gap's Clear, an Invoice's Void and Write off, Void this Contract, Take off) are in `acts.md` §1: each opener's press, what is drawn, what request (if any) was sent before the confirm, Cancel and Escape.

## Gaps, named

- 5b: the due date's probe answers 400 to Priya and to Renata alike, so the grant is read from source (`api/internal/engagement/`), and "Mark care complete" sends nothing until its dialog is confirmed.
- Dark theme in `reads.md` §1–§11: light; §13 and the walk shots have both.
- The readings were taken with the viewport set to each size, not in an iframe; the layout is container-queried, so the two agree, and a grader may check any of them in a frame.

## Notes for a reader of this pack (round 4)

- In `acts.md`, the script fulfills every non-GET itself so that nothing is saved; its default answer is `403 {code: FORBIDDEN}`. A 403 on a save the reader is drawn (Dee's "Create Invoice" on Imani, for one) is that stub, not the BFF refusing. Only §12 (Lena's probes) and §14 (Priya's one reply) reach the BFF.
- The billing question beside "Create Invoice" ("due …", Change) is an in-place form; §1 holds its opener's name, where focus goes on opening, and its Cancel.
- `walk-shots/` holds 452 images (the Owner on seven states plus loading and refused, Priya on Camille, Lena on Morgan Grier, at 375 and 1280, dark and light); `walk-shots/overflow.json` holds the sideways-overflow reading for every reader, state, pane and width.
- Labels changed this round: the Invoices pane's third figure is "Left to bill"; "portal invite" is "Client sign-in" everywhere; End care's confirm Button reads "End care"; Details' group is "Kind of care". The rubric carries the new words.
