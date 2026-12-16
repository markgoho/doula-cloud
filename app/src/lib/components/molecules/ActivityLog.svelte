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
	 * A record's history as a log (#3038): one entry per event, grouped under
	 * a heading for the day it happened. Nothing in it is compared down a
	 * column, so it is not a table. The icon in its soft circle is
	 * decoration; the event is semibold and carries the meaning, with who and
	 * the clock time under it, quiet, so a time is never across the screen
	 * from its event.
	 */
	import Button from '#lib/components/atoms/Button.svelte';
	import Details from '#lib/components/atoms/Details.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import type { IconName } from '#lib/components/atoms/Icon/manifest.js';
	import { formatActivityClock, formatActivityDay } from '#lib/dates.js';

	interface Properties {
		lines: readonly ActivityLogLine[];
		timeZone: string;
		/**
		 * The level of each day's heading: 3 under a section's own heading, 2 on a
		 * screen whose title is its only heading above the log.
		 */
		dayLevel?: 2 | 3;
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
		/**
		 * A log read a page at a time: "Load more" under it, a failed page's
		 * message above that button, and focus on the first new line once the
		 * page lands.
		 */
		more?: {
			hasMore: boolean;
			isLoading: boolean;
			error: string;
			onLoadMore: () => void;
		};
	}

	let { lines, timeZone, dayLevel = 3, kinds, more }: Properties = $props();

	let log = $state<HTMLElement>();
	let firstNewIndex = $state<number>();

	function loadMore() {
		firstNewIndex = lines.length;
		more?.onLoadMore();
	}

	$effect(() => {
		if (firstNewIndex === undefined || more?.isLoading) return;
		const index = firstNewIndex;
		if (lines.length <= index) {
			if (more?.error) firstNewIndex = undefined;
			return;
		}
		firstNewIndex = undefined;
		const entry = log?.querySelectorAll<HTMLLIElement>(':scope section > ul > li')[index];
		entry?.setAttribute('tabindex', '-1');
		entry?.focus();
	});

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

<div class="log" bind:this={log}>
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
			<Heading level={dayLevel} text={group.day} />
			<ul class="entries">
				{#each group.lines as line, index (index)}
					<li class="entry">
						<span class="mark"><Icon name={line.icon} size={20} /></span>
						<div class="what">
							<span class="event">{holdDatesTogether(line.text)}</span>
							<span class="meta">
								<span>{line.who}</span>
								<time datetime={line.at}>{formatActivityClock(line.at, timeZone)}</time>
							</span>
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
					</li>
				{/each}
			</ul>
		</section>
	{/each}
	{#if more?.error}
		<Notice variant="error" message={more.error} />
	{/if}
	{#if more?.hasMore}
		<div>
			<Button
				label={more.error ? 'Try again' : 'Load more'}
				variant="secondary"
				loading={more.isLoading}
				onClick={loadMore}
			/>
		</div>
	{/if}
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

		section > :global(:is(h2, h3)) {
			padding-block-end: var(--space-2);
		}

		.entry {
			display: flex;
			gap: var(--space-3);
			align-items: flex-start;
			padding-block: var(--space-2);
		}

		/* The event's icon in a soft circle (ADR-0077). */
		.mark {
			display: inline-flex;
			flex: none;
			align-items: center;
			justify-content: center;
			inline-size: var(--avatar-size-md);
			block-size: var(--avatar-size-md);
			border-radius: 50%;
			background-color: var(--color-surface-container-high);
			color: var(--color-on-surface-variant);
		}

		.what {
			display: flex;
			flex: 1 1 0;
			flex-direction: column;
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.event {
			font-weight: var(--font-weight-semibold);
		}

		.items {
			margin: 0;
			padding-inline-start: var(--space-5);
		}

		.meta {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-1) var(--space-3);
			color: var(--color-on-surface-variant);
		}

		time {
			font-variant-numeric: tabular-nums;
			white-space: nowrap;
		}
	}
</style>
