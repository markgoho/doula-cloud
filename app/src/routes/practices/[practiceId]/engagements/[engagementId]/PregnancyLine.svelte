<script lang="ts">
	/*
	 * The Pregnancy cell of the header's facts strip (#3040): the weeks along,
	 * when on call opens and the due day, over a line of 42 weeks. The words
	 * carry every fact; the line is a picture of them and is hidden from
	 * assistive technology. It is Secondary Ink, never blue or amber.
	 */
	import type { Snippet } from 'svelte';
	import { formatCalendarDayThisYear } from '#lib/dates.js';
	import type { CareLine } from './careLine.js';

	interface Properties {
		weeks: number;
		dueDay: string;
		onCallFrom?: string;
		line: CareLine;
		timeZone: string;
		act?: Snippet;
	}

	let { weeks, dueDay, onCallFrom, line, timeZone, act }: Properties = $props();
</script>

<span class="pregnancy">
<span class="words">
	<span class="weeks">{weeks} weeks</span>
	{#if onCallFrom}
		<span class="on-call">On call {line.isOnCall ? 'since' : 'from'} <time datetime={onCallFrom}>{formatCalendarDayThisYear(onCallFrom, timeZone)}</time></span>
	{/if}
	<span class="due">Due <time datetime={dueDay}>{formatCalendarDayThisYear(dueDay, timeZone)}</time>{#if act}{@render act()}{/if}</span>
</span>
<span
	class="track"
	aria-hidden="true"
	style:--along="{line.along}%"
	style:--on-call={line.onCall === undefined ? undefined : `${line.onCall}%`}
	style:--due="{line.due}%"
>
	<span class="rail"></span>
	{#if line.onCall !== undefined}<span class="window"></span>{/if}
	<span class="fill"></span>
	<span class="tick"></span>
	<span class="now"></span>
</span>
</span>

<style>
	.pregnancy {
		display: grid;
		gap: var(--space-2);
	}

	.words {
		display: flex;
		flex-direction: column;
		column-gap: var(--space-4);
		color: var(--color-on-surface-variant);
		font-weight: var(--font-weight-normal);
	}

	.weeks,
	.due time {
		color: var(--color-on-surface);
		font-weight: var(--font-weight-medium);
	}

	.track {
		position: relative;
		display: block;
		block-size: calc(2 * var(--space-1));
	}

	.rail,
	.fill,
	.window,
	.tick,
	.now {
		position: absolute;
		inset-block: 0;
	}

	.rail,
	.fill {
		inset-block: calc(var(--space-1) / 2);
	}

	.rail {
		inset-inline: 0;
		background-color: var(--color-surface-container-highest);
	}

	.fill {
		inset-inline-start: 0;
		inline-size: var(--along);
		background-color: var(--color-on-surface-variant);
	}

	.window {
		inset-inline: var(--on-call) 0;
		border-inline-start: var(--border-thin) solid var(--color-outline);
		background-color: var(--color-surface-container-high);
	}

	.tick {
		inset-inline-start: var(--due);
		inline-size: var(--border-thin);
		background-color: var(--color-on-surface);
	}

	.now {
		inset-inline-start: calc(var(--along) - var(--border-thin));
		inline-size: calc(2 * var(--border-thin));
		background-color: var(--color-on-surface);
	}

	.due {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 0 var(--space-2);
		align-items: baseline;
	}

	.on-call {
		display: none;
	}

	@container (min-width: 34rem) {
		.on-call {
			display: inline;
		}

		.words {
			flex-flow: row wrap;
			justify-content: space-between;
		}
	}
</style>
