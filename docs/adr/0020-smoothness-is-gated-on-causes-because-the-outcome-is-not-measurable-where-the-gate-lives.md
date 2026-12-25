# ADR-0020: Smoothness is gated on causes, because the outcome is not measurable where the gate lives

Status: accepted, 2026-08-28. Decided on [#418](https://github.com/markgoho/doula-cloud/issues/418).

## Context

[The design brief](../design/brief.md) makes smoothness the first place DoulaCloud's distinctiveness is spent, and says it "gets checked, not hoped for". It lists six requirements: nothing shifts after it paints; every action acknowledges itself within 100ms; loading is skeletal, not spinning; focus is visible and predictable; keyboard is a first-class path; and a dense list stays at 60fps under a real Practice's data.

Two of those six name a number a browser can report — Cumulative Layout Shift and Interaction to Next Paint — so the obvious design is to measure the outcome and fail the build on a threshold. Before committing to it, #418 measured whether the numbers can actually be read where a gate would run.

They cannot. A probe rendering `DataTable` at 350 and 2000 rows in the Vitest browser project, four runs:

| Instrument | Result | Usable? |
|---|---|---|
| `requestAnimationFrame` deltas | p50 **8.30ms in every run**, at both 350 and 2000 rows; worst frame 12ms | No. Headless Chromium paces frames at a fixed ~120Hz regardless of load, so an fps assertion always passes. |
| `longtask` entries | **Zero**, even at 2000 rows with a 65ms mount | No. |
| Element count | 1780 at 350 rows, 10030 at 2000 — exactly 5.086 per row, zero variance | Yes, exactly. |
| Mount cost | 13.9 / 16.9 / 15.5ms at 350; 65.5ms at 2000 | Partly. Real signal, ±20% run to run. |
| `layout-shift` in `supportedEntryTypes` | present | Yes. |

The second constraint is where a gate can live. CI's `app` job runs Postgres, the Firebase Auth emulator, the Go BFF and Chromium on one `ubuntu-latest` runner, and `playwright.config.ts` sets `retries: 2` with a comment explaining that timing stalls under that contention must not fail the build. A millisecond budget measured there would test the runner. Worse, a real latency regression would retry into green.

So the honest split is not "machine-checkable versus human-reviewed". It is **space versus time**. A fact about space — did something move, how many elements is this, is focus visible — reads the same on a contended runner as on an idle laptop. A fact about time does not.

## Decision

**Smoothness is enforced on its causes, in the unit suite, blocking. The outcome is measured only where the measurement is honest.**

Concretely:

- **Motion** is a parse gate. [`motion.spec.ts`](../../app/src/lib/styles/motion.spec.ts) reads every `.svelte` and `.css` file under `app/src` and asserts that no `transition` or `animation` carries a raw duration or easing keyword, that anything animating a transform sits inside a `prefers-reduced-motion: no-preference` block, that every `@keyframes` is justified, that no motion token is declared without a consumer, and that every `<img>` has an intrinsic width and height. It follows `tokens.spec.ts`: parse the source, not a rendered DOM, because a rendered check only sees what some test happened to mount.
- **Dense lists** are bounded rather than timed. [`DataTable.usage.spec.ts`](../../app/src/lib/components/organisms/DataTable.usage.spec.ts) asserts no route hands `DataTable` an unbounded list, and [`DataTable.performance.svelte.spec.ts`](../../app/src/lib/components/organisms/DataTable.performance.svelte.spec.ts) caps a row at six elements and asserts the row array itself is read a fixed, small number of times per row. A read count, not a millisecond budget: it catches per-row work that reads the rest of the list, which is what actually makes a list stutter, and — unlike the mount-time ratio this replaced (see the 2026-09-03 amendment below) — it means the same thing on any machine because nothing about it is a clock reading.
- **Layout stability** is the one outcome measured, at the component seam: [`Skeleton.layoutShift.svelte.spec.ts`](../../app/src/lib/components/atoms/Skeleton.layoutShift.svelte.spec.ts) asserts a skeleton reserves the space the content it stands in for will occupy.
- **Focus visibility and keyboard reachability** are handed to accessibility outright ([#447](https://github.com/markgoho/doula-cloud/issues/447)) rather than checked twice under two names. Focus *return* — where focus lands after a dialog closes — is a sequence no snapshot scanner can see, so it becomes a required behavior of the Dialog component's own spec when a Dialog is first built.
- **No database fixture is built for this**, and the pilot's 14-doula agency is not seeded. Scroll and render cost is pure client-side work, so a seeded Postgres would add minutes to every run and prove nothing the row count does not; `app/e2e/stack.ts`'s `execSQL` also spawns one `compose exec` subprocess per statement, which makes a 350-Client seed expensive. In-memory row arrays at 200 and 800 are what the budgets run against, and they are sufficient because the assertions are a ratio and an element count, not a wall-clock number. The agency-scale figures — roughly 14 Staff, 350 Clients, 450 Engagements, 40 ledger events per Engagement, 20 Practice-defined fields — belong to [#446](https://github.com/markgoho/doula-cloud/issues/446), where page size is the actual question.
- **The gate runs in the pre-commit hook** (`scripts/hooks/pre-commit`) as well as CI. The unit suite with the coverage gate is 5.5s, against 2.4s for `check` and 4.8s for `lint`. The Playwright e2e suite stays out: it builds the app and starts Postgres, the BFF and an emulator.

  **Amended, 2026-12-23 ([#4256](https://github.com/markgoho/doula-cloud/issues/4256)):** the gate runs in CI only. It moved from the commit to the push in [#3189](https://github.com/markgoho/doula-cloud/issues/3189), and by December the suite took minutes and each push waited for the others on the machine. It still blocks: `app` is a required check, so a change that breaks a smoothness rule cannot merge.

## What is deliberately not checked

Named here so the gap is a decision and not an oversight.

- **Frame rate.** No automated check asserts 60fps anywhere. The instrument lies in headless. Scroll feel is confirmed by a person, on a real display, when a ticket touches a list.
- **The 100ms acknowledgment floor and the 400ms Doherty completion budget.** Both are dominated by network and BFF latency, which is not what the brief's smoothness requirement is about, and neither can be read honestly on a shared runner.
- **Route-level Cumulative Layout Shift.** A route needs the SvelteKit runtime that browser-mode tests do not have, and route pop-in is fixed by giving each route a loading state rather than by observing that it lacks one.
- **The blank first frame.** The app is a client-rendered SPA — `adapter-static` with a `200.html` fallback and `ssr = false` — so every route paints blank before JS boots. No skeleton removes that. The intended answer is a service-worker precache rather than server rendering, and the groundwork is already paid for: `app/src/service-worker/index.ts` ships and is auto-registered, scoped to push only. It is fog on [#405](https://github.com/markgoho/doula-cloud/issues/405), not this ADR.

  **Amended, 2026-10-24 ([#1938](https://github.com/markgoho/doula-cloud/issues/1938)):** the precache is no longer fog. [ADR-0059](0059-going-offline-is-adopted-for-its-principles-and-the-app-is-offline-maybe-by-launch.md) decides it, and it is due by launch (January 2027) as the first part of offline-maybe: the service worker precaches the app's own built files and answers every navigation with the app shell, so the first frame paints from the device, and each deploy replaces the precache. It is built on [#1929](https://github.com/markgoho/doula-cloud/issues/1929). The rest of this section stands: the 100ms and 400ms budgets above stay unchecked in CI, for the reason this ADR gives.
- **Mount wall-clock time itself.** [#489](https://github.com/markgoho/doula-cloud/issues/489) removed it: nothing here measures how long a mount takes in milliseconds, at all, on any machine. See the 2026-09-03 amendment below for why the ratio it used to be checked as could not survive a contended runner either.
- **Per-row work performed on a private copy of the list.** The read-count instrument that replaced the mount-time ratio (below) only sees reads of the array actually passed in as `DataTable`'s `rows` prop. A `$derived(rows.toSorted(cmp))` or similar reads that array once, up front, and returns a plain array with no counting attached — any per-row cost paid against *that* copy is invisible to the gate. Real, but accepted: a sort or dedup added to `DataTable` would change the read counts the gate already asserts and force a conscious update, which is the same property `costPerRow`'s exact-equality check already relies on for element counts.

## Amendment, 2026-09-03: the last wall-clock assertion left the gate ([#489](https://github.com/markgoho/doula-cloud/issues/489))

The "Dense lists" bullet above originally asserted a mount-time ratio — 800 rows taking under a threshold times as long as 200 — reasoning that per-row work reading the rest of the list turns 4x the rows into 16x the time. It was the one wall-clock measurement left after this ADR moved everything else to space, and it flaked: 6.66, 6.67 and 6.57 against a threshold of six (all on commits that touched no front-end code), which moved the threshold to ten in commit `f989f6d` — without amending this ADR, the exact quiet-edit failure mode this decision exists to prevent. #489 then found 7.19 against the new threshold of ten, also on an unrelated commit.

Before changing the number again, #489 measured the spread deliberately: four reruns of one identical commit on CI read 2.75, 4.01, 6.94 and 6.97 — a 2.5x range on the *same* build. Combined with the historical readings, the ratio wanders across roughly 2.7 to 7.2, which leaves very little headroom below the ~16x the assertion exists to catch. No threshold in that gap would have been trustworthy for long.

The replacement is a countable signature for the same failure. `DataTable.performance.svelte.spec.ts` now wraps the `rows` array in a `Proxy` that counts every `get` trap — every index read, every `.length` check — while mounting. Measured at 200/400/800 rows: exactly 2 reads per row, zero variance, every run, because the array is indexed once for the table view and once for the record view (ADR-0024) and nothing else touches it. A column whose accessor calls `rows.indexOf(row)` — the shape of the failure this gate exists to catch — reads the array roughly n times per row instead of 2, which the spec proves directly with such a column rather than assuming it: at 200→800 rows it clears the gate's bound by two orders of magnitude. The gate is now a read count with a small constant bound, not a millisecond budget, and it means the same thing whether CI's runner is contended or idle.

## Consequences

A rule that fails on trunk today is the only evidence a rule works. All five motion rules did, and fixing them is what this decision cost: `Checkbox` hardcoded `150ms ease` instead of the brief's tokens; `Button`'s loading spinner ran an ungated infinite rotation; `MessageThread` had an unsized image; and all four motion tokens were declared and unused. `DataTable` also turned out not to implement the brief's own Density rule — its rows were ~22px against a specified 40px — which only surfaced because a skeleton cannot reserve honest space for a table that does not obey the brief.

The cost is that a component can satisfy every rule here and still feel wrong. Nothing in this ADR would catch that. It is accepted because the alternative on offer was not a better check but a check that cannot fail.

The escape hatch is `motion:ignore` in a comment attached to the declaration, carrying the reason — the same shape as `coverage:ignore` in `api/`. The app's single keyframe animation, `Button`'s spinner, uses it: an indeterminate rotation is neither a state change, an entrance, nor a navigation, so none of the three motion tokens describes it.

## Alternatives considered

- **Measure CLS and INP in the Playwright e2e suite and fail on a threshold.** Rejected on the probe: the runner is contended and `retries: 2` would retry a real regression into green. Kept in a reduced form — layout stability at the component seam, where it is a fact about space.
- **A committed smoothness report, with CI failing when its commit SHA falls behind `HEAD`.** Rejected: it fires on every unrelated commit and becomes noise people learn to bypass.
- **A nightly job on a dedicated runner.** Rejected for now. It would measure GitHub's scheduling as much as our design, and a non-blocking trend line is not what the brief asked for.
- **Deleting the unused motion tokens.** Rejected: the brief specifies all three durations. They are recorded as awaiting a named consumer instead, and the spec fails if one is adopted without being taken off that list.
