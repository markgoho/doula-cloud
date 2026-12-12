<script module lang="ts">
	export interface ActivityLogLine {
		/**
		The instant, kept as the `<time>`'s machine-readable value.
		*/
		at: string;
		icon: IconName;
		/**
		What happened, a finished sentence.
		*/
		text: string;
		who: string;
	}
</script>

<script lang="ts">
	/*
	 * A record's history as a log (#3038): one ruled line per event, grouped
	 * under a heading for the day it happened. Nothing in it is compared down
	 * a column, so it is not a table. The icon is decoration; the sentence
	 * carries the meaning, then who and the clock time, quiet, at the line's
	 * end, wrapping under the sentence where the line is narrow.
	 */
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import type { IconName } from '#lib/components/atoms/Icon/manifest.js';
	import { formatActivityClock, formatActivityDay } from '#lib/dates.js';

	interface Properties {
		lines: readonly ActivityLogLine[];
		timeZone: string;
		/**
		 * A set of links that narrows the log by kind (#2755), drawn above it.
		 * The current one takes `aria-current="true"` and the record list's
		 * current style; `onPick` runs as a link is followed, for a caller
		 * that navigates without a reload.
		 */
		kinds?: {
			current: string;
			options: readonly { kind: string; label: string; href: string }[];
			onPick?: (kind: string, event: MouseEvent) => void;
		};
	}

	let { lines, timeZone, kinds }: Properties = $props();

	const kindsLabelId = $props.id();

	const days = $derived.by(() => {
		const grouped: { day: string; lines: ActivityLogLine[] }[] = [];
		for (const line of lines) {
			const spoken = formatActivityDay(line.at, timeZone);
			const day = spoken.charAt(0).toUpperCase() + spoken.slice(1);
			const last = grouped.at(-1);
			if (last?.day === day) last.lines.push(line);
			else grouped.push({ day, lines: [line] });
		}
		return grouped;
	});
</script>

<div class="log">
	{#if kinds}
		<div class="kinds">
			<span class="kinds-label" id={kindsLabelId}>Show:</span>
			<ul aria-labelledby={kindsLabelId}><!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
				{#each kinds.options as option (option.kind)}
					<li>
						<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- Link's current is aria-current="page"; a filter's current kind is "true" and takes the record list's current style (#2755) -->
						<a
							href={option.href}
							aria-current={option.kind === kinds.current ? 'true' : undefined}
							onclick={(event) => kinds.onPick?.(option.kind, event)}>{option.label}</a
						>
					</li>
				{/each}
			</ul>
		</div>
	{/if}
	{#each days as group, index (index)}
		<section>
			<Heading level={3} text={group.day} />
			<ul>
				{#each group.lines as line, index (index)}
					<li>
						<Icon name={line.icon} size={20} />
						<span class="what">{line.text}</span>
						<span class="meta">
							<span>{line.who}</span>
							<time datetime={line.at}>{formatActivityClock(line.at, timeZone)}</time>
						</span>
					</li>
				{/each}
			</ul>
		</section>
	{/each}
</div>

<style>
	@layer components {
		.log {
			display: grid;
			gap: var(--space-5);
			max-inline-size: var(--measure);
		}

		.kinds {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-2);
			align-items: center;
		}

		.kinds-label {
			color: var(--color-on-surface-variant);
		}

		.kinds ul {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-2);
		}

		.kinds a {
			display: inline-flex;
			align-items: center;
			min-block-size: var(--hit-target-min);
			padding-inline: var(--space-3);
			border-inline-start: var(--border-active) solid transparent;
			color: var(--color-on-surface);
			text-decoration: none;
		}

		.kinds a:hover {
			background-color: var(--color-surface-container);
		}

		.kinds a:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.kinds a[aria-current] {
			background-color: var(--color-surface-container);
			border-inline-start-color: var(--color-primary);
			color: var(--color-primary);
		}

		ul {
			margin: 0;
			padding: 0;
			list-style: none;
		}

		section > :global(h3) {
			padding-block-end: var(--space-2);
		}

		li {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-1) var(--space-3);
			align-items: baseline;
			padding-block: var(--space-2);
			border-block-start: var(--border-thin) solid var(--color-outline-variant);
		}

		li > :global(svg) {
			align-self: start;
			flex: none;
		}

		.what {
			flex: 1 1 12rem;
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.meta {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-1) var(--space-3);
			margin-inline-start: auto;
			color: var(--color-on-surface-variant);
		}

		time {
			font-variant-numeric: tabular-nums;
		}
	}
</style>
