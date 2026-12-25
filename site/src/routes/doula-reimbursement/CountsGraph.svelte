<!--
@component
A graph of the dated counts of doulas a state published. The lines are an SVG
stretched to the box, and the dots and words are HTML placed over it, so the
type keeps its size at 320px. The page's table holds the same counts, and a
screen reader is given one sentence here in place of the drawing.
-->
<script lang="ts">
	import { formatUpdated } from '#lib/practicePage.js';
	import type { DatedCount, GraphLine, GraphWords, Scale } from './graphScale.js';

	interface Properties {
		title: string;
		note: string;
		// The sentence in place of the drawing.
		description: string;
		scale: Scale;
		ticks: number[];
		years: string[];
		counts: DatedCount[];
		lines: GraphLine[];
		words: GraphWords[];
		// The day something changed, drawn as an upright line with its words.
		change: { date: string; text: string };
	}

	let { title, note, description, scale, ticks, years, counts, lines, words, change }: Properties = $props();
</script>

<figure>
	<figcaption>
		<span class="title">{title}</span>
		<span class="note">{note}</span>
	</figcaption>
	<div class="graph" role="img" aria-label={description}>
		<div class="plot">
			{#each ticks as tick (tick)}
				<span class="tick" style:--down={scale.down(tick)}>{tick}</span>
			{/each}
			<svg viewBox="0 0 100 100" preserveAspectRatio="none">
				{#each ticks as tick (tick)}
					<line class="grid" x1="0" x2="100" y1={scale.down(tick)} y2={scale.down(tick)} />
				{/each}
				<line class="opened" x1={scale.across(change.date)} x2={scale.across(change.date)} y1="0" y2="100" />
				{#each lines as line (line.counts[0]?.date)}
					<polyline class={['line', line.isGap && 'is-gap']} points={scale.linePoints(line.counts)} />
				{/each}
			</svg>
			{#each counts as count (count.date)}
				<span class="dot" style:--across="{scale.across(count.date)}%" style:--down={scale.down(count.doulas)} title={`${formatUpdated(count.date).text}: ${count.doulas} doulas`}></span>
			{/each}
			<span class="words opened-words" style:--across="{scale.across(change.date)}%">{change.text}</span>
			{#each words as word (word.count.date)}
				<span class={['words', word.side, `from-${word.from}`]} style:--across="{scale.across(word.count.date)}%" style:--down={scale.down(word.count.doulas)}><b>{word.count.doulas}</b>{word.text ? ` ${word.text}` : ''}</span>
			{/each}
		</div>
		<div class="years">
			{#each years as year (year)}
				<span style:--across="{scale.across(`${year}-01-01`)}%">{year}</span>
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
