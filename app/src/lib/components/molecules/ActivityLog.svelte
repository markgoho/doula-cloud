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
		/**
		Every item the sentence counted rather than named, each list behind
		a disclosure under it.
		*/
		lists?: readonly ActivityLogList[];
	}

	export interface ActivityLogList {
		summary: string;
		items: readonly string[];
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
	import Details from '#lib/components/atoms/Details.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import type { IconName } from '#lib/components/atoms/Icon/manifest.js';
	import { formatActivityClock, formatActivityDay } from '#lib/dates.js';

	interface Properties {
		lines: readonly ActivityLogLine[];
		timeZone: string;
		/**
		 * A set of links that narrows the log by kind (#2755), drawn above it.
		 * The current one takes `aria-current="true"` and the chip's applied style; `onPick` runs as a link is followed, for a caller
		 * that navigates without a reload.
		 */
		kinds?: {
			current: string;
			options: readonly { kind: string; label: string; href: string }[];
			onPick?: (kind: string, event: MouseEvent) => void;
		};
	}

	let { lines, timeZone, kinds }: Properties = $props();

	const DATE_IN_TEXT = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2})(?:, (\d{4}))?\b/g;

	function holdDatesTogether(text: string): string {
		return text.replaceAll(DATE_IN_TEXT, (_match, month: string, day: string, year?: string) =>
			year ? `${month}\u{A0}${day},\u{A0}${year}` : `${month}\u{A0}${day}`
		);
	}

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
						<Link
							href={option.href}
							label={option.label}
							variant="chip"
							current={option.kind === kinds.current ? 'true' : false}
							onClick={(event) => kinds.onPick?.(option.kind, event)}
						/>
					</li>
				{/each}
			</ul>
		</div>
	{/if}
	{#each days as group, index (index)}
		<section>
			<Heading level={3} text={group.day} />
			<ul class="entries">
				{#each group.lines as line, index (index)}
					<li class="entry">
						<Icon name={line.icon} size={20} />
						<div class="what">
							<span>{holdDatesTogether(line.text)}</span>
							{#each line.lists ?? [] as list (list.summary)}
								<Details summary={list.summary}>
									<ul class="items">
										{#each list.items as item, itemIndex (itemIndex)}
											<li>{item}</li>
										{/each}
									</ul>
								</Details>
							{/each}
						</div>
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

		.kinds ul,
		.entries {
			margin: 0;
			padding: 0;
			list-style: none;
		}

		section > :global(h3) {
			padding-block-end: var(--space-2);
		}

		.entry {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-1) var(--space-3);
			align-items: baseline;
			padding-block: var(--space-2);
		}

		section li {
			border-block-start: var(--border-thin) solid var(--color-outline-variant);
		}

		.entry > :global(svg) {
			align-self: start;
			flex: none;
		}

		.what {
			flex: 1 1 12rem;
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.items {
			margin: 0;
			padding-inline-start: var(--space-5);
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
			white-space: nowrap;
		}
	}
</style>
