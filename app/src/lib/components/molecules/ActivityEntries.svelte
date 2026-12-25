<script lang="ts">
	/*
	 * Activity entries as the founder picked them on #3616 (#3624): what
	 * happened, whom it concerns, the value, then who and when, each on its
	 * own line under the one before, never across a gap at the right.
	 *
	 * An entry that opens something has its title underlined and its icon in
	 * a filled circle; one that only happened has a plain title and a bare
	 * icon. Both differences hold with no color and no hover.
	 *
	 * `moments`: what matters large, with its value at a heading's size; a
	 * small edit small, and a run of small edits folded behind "n small
	 * changes" when `folds`. `stacked`: every entry the same size. Words a
	 * person typed are body text in both, however much the entry matters.
	 * `arrangement="row"` lays the entries side by side where there is room,
	 * as the Client page's latest three.
	 *
	 * An entry's `lists` are what its title counted and did not name, each
	 * closed under it (#3212).
	 */
	import Details from '#lib/components/atoms/Details.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import LongText from '#lib/components/atoms/LongText.svelte';
	import type { ActivityEntryView } from '#lib/activityEntry.js';
	import type { NonEmpty } from '#lib/nonEmpty.js';

	interface Properties {
		entries: readonly ActivityEntryView[];
		size?: 'moments' | 'stacked';
		arrangement?: 'list' | 'row';
		folds?: boolean;
		/**
		 * Names the list for a screen reader where no heading does.
		 */
		label?: string;
	}

	let { entries, size = 'stacked', arrangement = 'list', folds = false, label }: Properties = $props();

	const DATE_IN_TEXT = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2})(?:, (\d{4}))?\b/g;

	function holdDatesTogether(text: string): string {
		return text.replaceAll(DATE_IN_TEXT, (date) => date.replaceAll(' ', '\u{A0}'));
	}

	type Group = { kind: 'entry'; entry: ActivityEntryView } | { kind: 'fold'; entries: NonEmpty<ActivityEntryView> };

	const groups = $derived.by(() => {
		const out: Group[] = [];
		for (const entry of entries) {
			const last = out.at(-1);
			if (folds && entry.isSmall) {
				if (last?.kind === 'fold') last.entries.push(entry);
				else out.push({ kind: 'fold', entries: [entry] });
			} else {
				out.push({ kind: 'entry', entry });
			}
		}
		return out.map((group) => (group.kind === 'fold' && group.entries.length === 1 ? { kind: 'entry' as const, entry: group.entries[0] } : group));
	});
</script>

{#snippet one(entry: ActivityEntryView)}
	<li class="entry" data-small={size === 'moments' && entry.isSmall ? '' : undefined} data-opens={entry.href ? '' : undefined}>
		<span class="mark" data-alarm={entry.isAlarm ? '' : undefined}>
			<Icon name={entry.icon} size={size === 'moments' && !entry.isSmall ? 24 : 20} weight={entry.isAlarm ? 'fill' : 'regular'} />
		</span>
		<div class="body">
			<p class="title">
				{#if entry.href}<Link href={entry.href} label={entry.title} />{:else}<span class="plain">{holdDatesTogether(entry.title)}</span>{/if}{#if entry.subject}<span>{` ${entry.subject}`}</span>{/if}
			</p>
			{#if entry.value && 'typed' in entry.value}
				<LongText text={entry.value.typed} about={[entry.title, entry.subject].filter(Boolean).join(' ')} />
			{:else if entry.value}
				<p class="value">
					{#if 'fact' in entry.value}
						{entry.value.fact}
					{:else}
						<span class="was"><span class="visually-hidden">From </span>{entry.value.was}</span>
						<span class="now"><span class="arrow" aria-hidden="true"><Icon name="arrow-right" size={16} /></span><span class="visually-hidden"> to </span>{entry.value.now}</span>
					{/if}
				</p>
			{/if}
			<p class="meta"><time datetime={entry.at}>{entry.meta}</time></p>
			{#each entry.lists ?? [] as list (list.summary)}
				<Details summary={list.summary}>
					<ul class="items">
						{#each list.items as item, index (index)}
							<li>{item}</li>
						{/each}
					</ul>
				</Details>
			{/each}
		</div>
	</li>
{/snippet}

<ul class="entries" data-size={size} data-arrangement={arrangement} aria-label={label}>
	{#each groups as group (group.kind === 'entry' ? group.entry.id : `fold-${group.entries[0].id}`)}
		{#if group.kind === 'entry'}
			{@render one(group.entry)}
		{:else}
			<li class="fold" data-size={size}>
				<details>
					<summary>
						<span class="caret" aria-hidden="true"><Icon name="caret-right" size={16} /></span>
						{group.entries.length} small changes
					</summary>
					<ul class="entries" data-size={size}>
						{#each group.entries as entry (entry.id)}
							{@render one(entry)}
						{/each}
					</ul>
				</details>
			</li>
		{/if}
	{/each}
</ul>

<style>
	@layer components {
		.entries {
			display: flex;
			flex-direction: column;
			gap: var(--space-4);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.entries[data-size='moments'] {
			gap: var(--space-5);
		}

		.entries[data-arrangement='row'] {
			display: grid;
			grid-template-columns: repeat(auto-fill, minmax(min(var(--list-column-min), 100%), 1fr));
			gap: var(--space-5) var(--space-7);
		}

		.entry {
			display: grid;
			grid-template-columns: var(--avatar-size-md) minmax(0, 1fr);
			gap: 0 var(--space-3);
			align-items: start;
		}

		.entries[data-size='moments'] > .entry {
			grid-template-columns: var(--avatar-size-lg) minmax(0, 1fr);
		}

		.mark {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			justify-self: center;
			inline-size: var(--avatar-size-md);
			block-size: var(--avatar-size-md);
			border-radius: 50%;
			color: var(--color-on-surface-variant);
		}

		.entries[data-size='moments'] > .entry:not([data-small]) > .mark {
			inline-size: var(--avatar-size-lg);
			block-size: var(--avatar-size-lg);
		}

		/* What opens sits in a filled circle; what only happened stands bare. */
		.entry[data-opens] > .mark {
			background-color: var(--color-surface-container-high);
		}

		.mark[data-alarm] {
			color: var(--color-error);
		}

		.entry[data-opens] > .mark[data-alarm] {
			background-color: var(--color-error-container);
		}

		.body {
			display: flex;
			flex-direction: column;
			min-inline-size: 0;
			padding-block-start: var(--space-1);
			overflow-wrap: anywhere;
		}

		.body > p {
			margin: 0;
		}

		.entry .title :global(a),
		.plain {
			font-weight: var(--font-weight-semibold);
		}

		.entry[data-small] .title :global(a),
		.entry[data-small] .plain {
			font-weight: var(--font-weight-medium);
		}

		.entry .title :global(a) {
			color: inherit;
			text-decoration: underline;
			text-decoration-thickness: var(--link-underline-thickness);
			text-underline-offset: var(--link-underline-offset);
			text-decoration-color: var(--color-on-surface-variant);
		}

		.entry .title :global(a:hover) {
			text-decoration-thickness: var(--border-active);
			text-decoration-color: currentcolor;
		}

		.entry .title :global(a:focus-visible) {
			border-radius: var(--radius-chart);
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.value {
			display: flex;
			flex-wrap: wrap;
			gap: 0 var(--space-2);
			align-items: baseline;
			overflow-wrap: anywhere;
		}

		.entries[data-size='moments'] > .entry:not([data-small]) .value {
			font-size: var(--text-subheading-size);
			font-weight: var(--font-weight-semibold);
			letter-spacing: var(--text-subheading-tracking);
			line-height: var(--text-subheading-leading);
		}

		.was {
			color: var(--color-on-surface-variant);
			font-weight: var(--font-weight-normal);
		}

		.now {
			display: inline-flex;
			gap: var(--space-2);
			align-items: baseline;
		}

		.arrow {
			display: inline-flex;
			align-self: center;
			color: var(--color-on-surface-variant);
		}

		.meta {
			color: var(--color-on-surface-variant);
		}

		.items {
			margin: 0;
			padding-inline-start: var(--space-5);
		}

		.fold summary {
			display: inline-grid;
			grid-template-columns: var(--avatar-size-md) auto;
			column-gap: var(--space-3);
			align-items: center;
			min-block-size: var(--hit-target-min);
			padding-inline-end: var(--space-4);
			border-radius: var(--radius-pill);
			color: var(--color-on-surface-variant);
			font-weight: var(--font-weight-medium);
			list-style: none;
			cursor: pointer;
		}

		.fold summary::-webkit-details-marker {
			display: none;
		}

		.fold summary:hover {
			background-color: var(--color-surface-container);
			color: var(--color-on-surface);
		}

		.fold summary:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.fold[data-size='moments'] summary {
			grid-template-columns: var(--avatar-size-lg) auto;
		}

		.caret {
			display: inline-flex;
			justify-self: center;
		}

		.fold details[open] .caret {
			rotate: 90deg;
		}

		.fold details[open] > .entries {
			padding-block: var(--space-3) var(--space-2);
		}
	}
</style>
