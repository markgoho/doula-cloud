# What the earlier clusters left for the route (round 1, #2755)

Each line is something another cluster built the far side of and could not wire, because the route's files were not theirs.

## From A (BFF and types, landed)

- `EngagementSummary.pastDoulas?: string[]`: `doulaSummaryItem` (`app/src/lib/engagementDetail.ts`) draws them on a completed Engagement (design call item 3).
- `AgreedFee.paid?`: `yourFeeRows` draws the "Paid" row and the "Your fee" / "The Client's Contract" headings and line (item 11).
- `contract.drafted?: Stamp` (its `by` may be empty): pass to `ContractStatus` as `drafted`.
- Visits (for the Visits pane's builder): draw "Coming up" from `first.upcoming`, the Earlier run from `first.earlier` (`visits.reset({ ...first, items: first.earlier })`), delete the `items: [...upcoming, ...wire.items]` line in `loadVisitsPage`, and move the future-dated rows in `page.fixture.ts` into `upcoming`.

## From B2 (money, confirms, landed)

- `engagement-detail.svelte.spec.ts` near lines 2407, 4412 and 4824 expects "by Anne-Marie…" on the signed step; the words are now "as Anne-Marie…" (20e). These three tests fail until changed.
- Pass `drafted` to `ContractStatus`, `clientName` (the name as listed) to `InvoiceSection`, and `doulasWithoutFee: string[]` (the Doulas on the work who hold no fee) to `DoulaFeeSection`.
- The route's own three `Dialog`s (due date, Mark care complete, the Doulas) keep their Buttons in a bare `cluster-l` inside a `stack-l`; `Dialog`'s sticky action row matches only `form > .cluster-l` and `section > .cluster-l`. Make the route's dialogs match, or widen the selector in `Dialog` (say which).
- "Take off" in the Doulas dialog uses the shared `molecules/InPlaceConfirm.svelte` (item 10).
- Item 8's Invoices frame was not built: `inline-size: max-content` collapsed it, because `DataTable` and `RecordFacts` are inline-size containers, and the continuum check failed at 320px. It needs another mechanism: decide it with the template's `data-width` work (for example a third pane width, a token for the table's measured floor), so the figures strip and the table share one right edge at 1280 and 1440 and nothing changes below the table's floor.
- Item 17, Doula fees refused: B2 found the route already draws "We could not load the Doula fees." with "Try again". The baseline evidence (`reads.md` §5) showed "No Doula on this work has an agreed fee." on a 403. Reproduce with the read refused (403 and 500) before deciding nothing is needed.

## From B3 (thread, Activity, landed)

- 20c: `EngagementScreen.svelte` (near the thread's first-line words, "Answered.") becomes `You answered {day, time}.` when the newest Staff Message's sender is the reader and `{sender's name} answered {day, time}.` otherwise; a helper to find that Message belongs in `threadSummary.ts`.
- 20l: `ActivityLog` has a new optional `kinds` prop (`{ current, options: [{ kind, label, href }], onPick }`) that draws the kind filter with `aria-current="true"` and the list's current style. Render the filter through it in place of the route's `cluster-l` of `Link`s, drop the `.activity-kinds` CSS, keep `EmptyState` for no rows. Grep the specs and `app/scripts/climb-evidence/` for `aria-current="page"` on the filter.
- 19: the Activity words now read "Time out of reach recorded/changed/cleared" with no Doula or hours, because the row carries only ids and times. Not required this round.
- 16: the empty thread was checked on the style-guide story only; check Ingrid's record.

## From B1 (template, strip, landed)

- `+page.svelte` (loading frame) and the screen pass `title={knownName(engagementId) ?? ""}` (`app/src/lib/recordNames.svelte.ts`), `pendingFactLines={2}` and `minLines={2}`; the placeholder words are the landed words' length (design call item 1, decision 3).
- The Doulas fact passes `names: doulas.map((d) => d.name)` in place of `value` (each name unbroken; acts stack under the names).
- The reserved call-link box (item 1, decision 5): an `aria-hidden`, `visibility: hidden` outline `Link` the number's width in the header's actions list until the Client read settles, and in the loading frame's moves.
- Sections: `width: "entries"` on Visits, Care Plan and Activity; `capsCards: true` on Offers and Doula fees. Until `width: "entries"` is passed, Visits is capped at 652px.
- The On call and Visits panes drop `.column` (their builders).
- `SwapEntry` takes an optional `acts` snippet drawn in the left column under the facts: the Visits pane passes Change (or Write notes) and Reassign through it (item 14).
- Item 1 decision 1 (no read-dependent act in the strip until the roster read settles) is the route's.
