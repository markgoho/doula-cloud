<!--
@component
The graph of doulas enrolled in New York Medicaid. The line is an SVG
stretched to the box, and the dots and words are HTML placed over it, so the
type keeps its size at 320px. The page's table holds the same counts, and a
screen reader is given one sentence here in place of the drawing.
-->
<script lang="ts">
	import { formatUpdated } from '#lib/practicePage.js';
	import { across, allCounts, CEILING, directoryCounts, down, linePoints, pilotCount, slideCounts } from './counts.js';

	const TICKS = [0, 100, 200, 300, 400, CEILING];
	const YEARS = ['2023', '2024', '2025', '2026'];
	const OPENED = '2024-03-01';

	const gap = [...slideCounts.slice(-1), ...directoryCounts.slice(0, 1)];
	const at = (date: string) => allCounts.find((count) => count.date === date)!;
	const opening = at('2024-04-09');
	const peak = at('2025-01-31');
	const dip = at('2025-02-28');
	const latest = at('2026-12-18');

</script>

<figure>
	<figcaption>
		<span class="title">Doulas enrolled in New York Medicaid</span>
		<span class="note">Each dot is a count the state published. The dashed line covers months with no count.</span>
	</figcaption>
	<div
		class="graph"
		role="img"
		aria-label={`Line graph. ${opening.doulas} doulas were enrolled in April 2024 and ${latest.doulas} in December 2026, with one drop, from ${peak.doulas} to ${dip.doulas}, in February 2025. The table of every count is further down the page.`}
	>
		<div class="plot">
			{#each TICKS as tick (tick)}
				<span class="tick" style:--down={down(tick)}>{tick}</span>
			{/each}
			<svg viewBox="0 0 100 100" preserveAspectRatio="none">
				{#each TICKS as tick (tick)}
					<line class="grid" x1="0" x2="100" y1={down(tick)} y2={down(tick)} />
				{/each}
				<line class="opened" x1={across(OPENED)} x2={across(OPENED)} y1="0" y2="100" />
				<polyline class="line" points={linePoints(slideCounts)} />
				<polyline class="line is-gap" points={linePoints(gap)} />
				<polyline class="line" points={linePoints(directoryCounts)} />
			</svg>
			{#each allCounts as count (count.date)}
				<span class="dot" style:--across="{across(count.date)}%" style:--down={down(count.doulas)} title={`${formatUpdated(count.date).text}: ${count.doulas} doulas`}></span>
			{/each}
			<span class="words opened-words" style:--across="{across(OPENED)}%">Every county can enroll</span>
			<span class="words above from-start" style:--across="0%" style:--down={down(pilotCount.doulas)}><b>{pilotCount.doulas}</b> Erie County pilot</span>
			<span class="words below from-start" style:--across="{across(opening.date)}%" style:--down={down(opening.doulas)}><b>{opening.doulas}</b></span>
			<span class="words above from-end" style:--across="{across(peak.date)}%" style:--down={down(peak.doulas)}><b>{peak.doulas}</b></span>
			<span class="words below from-start" style:--across="{across(dip.date)}%" style:--down={down(dip.doulas)}><b>{dip.doulas}</b> Renewal deadline for pilot doulas</span>
			<span class="words above from-end" style:--across="{across(latest.date)}%" style:--down={down(latest.doulas)}><b>{latest.doulas}</b></span>
		</div>
		<div class="years">
			{#each YEARS as year (year)}
				<span style:--across="{across(`${year}-01-01`)}%">{year}</span>
			{/each}
		</div>
	</div>
</figure>

<style>
	figure {
		--percent: 0.22rem; /* tokens:ignore -- the graph's own height, for each hundredth of it */
		--dot-size: 0.625rem; /* tokens:ignore -- a dot's drawn size */
		--numbers-room: 2.75rem; /* tokens:ignore -- the width of "500" and its gap, beside the graph */
		margin-inline: auto;
	}

	figcaption {
		margin-block-end: var(--space-6);
	}

	.title,
	.note {
		display: block;
	}

	.title {
		font-size: var(--text-subheading-size);
		font-weight: var(--text-subheading-weight);
		line-height: var(--text-subheading-leading);
		letter-spacing: var(--text-subheading-tracking);
	}

	.note,
	.tick,
	.years,
	.words {
		color: var(--color-on-surface-variant);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
	}

	.graph {
		padding-inline: var(--numbers-room) var(--space-2);
	}

	/* The box is taller than the drawing by the half of the "0" that hangs
	   below the bottom line. */
	.plot {
		position: relative;
		block-size: calc(100 * var(--percent) + var(--space-4));
	}

	svg {
		position: absolute;
		inset: 0;
		inline-size: 100%;
		block-size: calc(100 * var(--percent));
		overflow: visible;
	}

	/* The box is stretched, so a stroke keeps its width only this way. */
	svg * {
		fill: none;
		vector-effect: non-scaling-stroke;
	}

	.grid {
		stroke: var(--color-outline-variant);
		stroke-width: var(--border-thin);
	}

	.opened {
		stroke: var(--color-outline);
		stroke-width: var(--border-thin);
	}

	.line {
		stroke: var(--color-primary);
		stroke-width: var(--border-active);
		stroke-linejoin: round;
	}

	.is-gap {
		stroke-dasharray: 5 5;
	}

	.tick {
		position: absolute;
		inset-block-start: calc(var(--down) * var(--percent));
		inset-inline-end: calc(100% + var(--space-2));
		translate: 0 -50%;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}

	.dot {
		position: absolute;
		inset: calc(var(--down) * var(--percent)) auto auto var(--across);
		inline-size: var(--dot-size);
		block-size: var(--dot-size);
		border: var(--border-thin) solid var(--color-surface);
		border-radius: 50%;
		background-color: var(--color-primary);
		translate: -50% -50%;
	}

	.words {
		position: absolute;
		inset: calc(var(--down, 0) * var(--percent)) auto auto var(--across);
		inline-size: max-content;
		overflow-wrap: normal;
	}

	.words b {
		display: block;
		inline-size: fit-content;
		background-color: var(--color-surface);
		color: var(--color-on-surface);
		font-variant-numeric: tabular-nums;
	}

	.above {
		translate: 0 calc(-100% - var(--space-2));
	}

	.below {
		margin-block-start: var(--space-2);
	}

	.above.from-start {
		max-inline-size: 27%;
	}

	.below.from-start {
		max-inline-size: 44%;
	}

	.above.from-end {
		translate: -100% calc(-100% - var(--space-2));
	}

	.opened-words {
		max-inline-size: 40%;
		padding-inline-start: var(--space-2);
	}

	.years {
		position: relative;
		block-size: 1lh;
	}

	.years span {
		position: absolute;
		inset-inline-start: var(--across);
	}
</style>
