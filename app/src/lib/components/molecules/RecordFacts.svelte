<script module lang="ts">
	import type { Snippet } from 'svelte';
	import type { IconName } from '#lib/components/atoms/Icon/manifest.js';

	export interface RecordFact {
		/**
		 * What the fact is. Drawn above the value where the fact has no `icon`
		 * or `lead`; with one, it is visually hidden text that still names the
		 * fact ("Phone", "Visit", "Invoice") where sight would rely on the icon.
		 */
		label: string;
		/**
		 * The id of the cell's label, for an act that points `describedBy` at it.
		 */
		labelId?: string;
		/**
		 * A small icon that stands where the label would, for a value that says
		 * what it is: "Today, 5:30pm", "418 Meigs Street, Rochester".
		 */
		icon?: IconName;
		/**
		 * Stands where `icon` would, for a fact that is a person: a small Avatar.
		 */
		lead?: Snippet;
		/**
		 * Stands where `icon` would, for a fact that is a person's name: the
		 * Avatar from the name. With a `personId` the circle takes that person's
		 * hue; without, it is neutral.
		 */
		avatar?: { name: string; personId?: string };
		/**
		 * The fact in words, medium weight. A fact that draws `rich` has none.
		 */
		value?: string;
		/**
		 * Makes the value a link to here. The link's name carries the label too.
		 */
		href?: string;
		/**
		 * `attention` is orange and `overdue` is red, in semibold, with a filled
		 * icon: a tone is never the only carrier.
		 */
		tone?: 'attention' | 'overdue';
		/**
		 * A calendar day, `YYYY-MM-DD`, when `value` is one: drawn as a `<time>`.
		 */
		datetime?: string;
		/**
		 * A second, lighter phrase after the value: "37 weeks" after a due day.
		 */
		more?: string;
		/**
		 * Replaces the value and `more` with a richer cell, such as words over a line.
		 */
		rich?: Snippet;
		/**
		 * A list of names in place of `value`, comma-joined, each kept whole on
		 * one line. The cell takes its names' width and its acts stand beside
		 * them, wrapping under them only where they do not fit.
		 */
		names?: readonly string[];
		/**
		 * Takes the room the other cells leave, for a value that is a list of names.
		 */
		isGrowing?: boolean;
		/**
		 * Takes more of the row than a plain cell, for a cell that holds a line.
		 */
		isWide?: boolean;
		/**
		 * The acts that change this fact, drawn after it: one link-variant
		 * `Button` per move, each naming what it does.
		 */
		acts?: Snippet;
		/**
		 * A fact that says nothing yet ("none open", "not recorded"), kept behind
		 * one "More" in a card. A toned fact is never quiet.
		 */
		isQuiet?: boolean;
	}
</script>

<script lang="ts">
	/*
	 * A record's facts, the one list of them (ADR-0077): a value with an icon
	 * or a small avatar in front of it and no visible label where the value
	 * says what it is, and a label over the value where it does not (two
	 * dates, two amounts, a bare number). Every fact has a name a screen
	 * reader hears. `row` wraps the facts under a heading; `card` stacks
	 * them in a tinted card. It knows nothing about what the facts are about.
	 */
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Link from '#lib/components/atoms/Link.svelte';

	interface Properties {
		facts: readonly RecordFact[];
		arrangement?: 'row' | 'card';
		/**
		 * The lines every cell's value holds at least, so a row whose values
		 * wrap does not grow when they land.
		 */
		minLines?: number;
		/**
		 * Cells sit together from the start: a growing cell grows no wider than
		 * its fact and a wide cell stays at its 22rem, so no cell takes the room
		 * the others leave. For a record's header, whose row is as wide as the
		 * page (#3213).
		 */
		isPacked?: boolean;
	}

	let { facts, arrangement = 'row', minLines, isPacked = false }: Properties = $props();
	const main = $derived(arrangement === 'card' ? facts.filter((fact) => !fact.isQuiet) : facts);
	const quiet = $derived(arrangement === 'card' ? facts.filter((fact) => fact.isQuiet) : []);
</script>

{#snippet cell(fact: RecordFact)}
		{@const isLed = Boolean(fact.icon || fact.lead || fact.avatar)}
		<div
			class="fact"
			class:attention={fact.tone === 'attention'}
			class:overdue={fact.tone === 'overdue'}
			class:grows={fact.isGrowing && !fact.names}
			class:wide={fact.isWide}
			class:names={fact.names}
			class:led={isLed}
		>
			<dt id={fact.labelId} class:visually-hidden={isLed}>{fact.label}</dt>
			<dd class:with-acts={fact.acts || isLed} class:has-acts={fact.acts}>
				{#if fact.icon}<span class="lead"><Icon name={fact.icon} size={20} weight={fact.tone ? 'fill' : 'regular'} /></span>{:else if fact.lead}<span class="lead">{@render fact.lead()}</span>{:else if fact.avatar}<span class="lead"><Avatar firstName={fact.avatar.name.split(' ', 1).join('')} lastName={fact.avatar.name.split(' ').slice(1).join(' ')} personId={fact.avatar.personId} /></span>{/if}{#if fact.rich}
					{@render fact.rich()}
				{:else if fact.names}
					<span>{#each fact.names as name, index (index)}<span class="name">{name}</span>{#if index < fact.names.length - 1}<span>,&#32;</span>{/if}{/each}</span>
				{:else if fact.href}
					<Link
						href={fact.href}
						label={String(fact.value)}
						ariaLabel={String(fact.value).toLowerCase().includes(fact.label.toLowerCase()) ? undefined : `${fact.label}: ${fact.value}`}
					/>
				{:else if fact.datetime}
					<span><time datetime={fact.datetime}>{fact.value}</time>{#if fact.more}<span class="more">{fact.more}</span>{/if}</span>
				{:else}
					<span>{fact.value}{#if fact.more}<span class="more">{fact.more}</span>{/if}</span>
				{/if}
				{#if fact.acts}{@render fact.acts()}{/if}
			</dd>
		</div>
{/snippet}

<div class="facts {arrangement}" class:packed={isPacked} style:--fact-lines={minLines}>
	<dl class:compact={main.every((fact) => fact.icon || fact.lead || fact.avatar)}>
		{#each main as fact, index (`${index}:${fact.label}`)}
			{@render cell(fact)}
		{/each}
	</dl>
	{#if quiet.length > 0}
		<details class="more-facts">
			<summary>More</summary>
			<dl class:compact={quiet.every((fact) => fact.icon || fact.lead || fact.avatar)}>
				{#each quiet as fact, index (`${index}:${fact.label}`)}
					{@render cell(fact)}
				{/each}
			</dl>
		</details>
	{/if}
</div>
<style>
	.facts {
		--outer-text-size: var(--text-body-size);
	}

	.row {
		container-type: inline-size;
	}

	dl {
		margin: 0;
		--text-body-size: var(--outer-text-size);
		font-size: var(--text-body-size);
		font-variant-numeric: tabular-nums;
	}

	/* A phone's first screen is not four tall cells (#3040, the founder's
	   choice on #3026): narrower than 34rem each labeled fact in a row is a
	   row, label beside value, the values in one column. */
	.row dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: var(--space-2) var(--space-4);
	}

	.row .fact {
		display: grid;
		grid-column: 1 / -1;
		grid-template-columns: subgrid;
		align-items: baseline;
	}

	.row dt {
		white-space: nowrap;
	}

	.row .led dd {
		grid-column: 1 / -1;
	}

	.card {
		padding: var(--space-5);
		border-radius: var(--radius-card);
		background-color: var(--color-surface-container);
	}

	.card dl {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	.card .fact {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	.card dl.compact {
		gap: var(--space-1);
	}

	/* A link in the card is ink and underlined, so mulberry is not on every line. */
	.card dd :global(a) {
		color: var(--color-on-surface);
		text-decoration: underline;
		text-underline-offset: var(--link-underline-offset);
	}

	.card .more-facts {
		margin-block-start: var(--space-1);
	}

	.card .more-facts summary {
		display: flex;
		align-items: center;
		min-block-size: var(--hit-target-min);
		color: var(--color-on-surface-variant);
		font-weight: var(--font-weight-medium);
		cursor: pointer;
	}

	.card .more-facts summary:focus-visible {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}

	.card .fact.led {
		min-block-size: var(--hit-target-min);
	}

	.card .led dd {
		min-block-size: var(--hit-target-min);
	}

	.card .led dd :global(button.link) {
		flex: none;
		margin-block: 0;
	}

	.fact {
		min-inline-size: 0;
	}

	.fact.led {
		justify-content: center;
		min-block-size: var(--avatar-size-xs);
	}

	dt {
		color: var(--color-on-surface-muted);
		line-height: var(--text-label-leading);
	}

	dd {
		margin: 0;
		color: var(--color-on-surface);
		font-weight: var(--font-weight-medium);
		line-height: var(--text-label-leading);
		overflow-wrap: anywhere;
	}

	/* A value that is a link, such as an email address of 254 characters with
	   no space, breaks where it must rather than running past its cell, in the
	   wide row as in the narrow one. */
	dd,
	dd > :global(a) {
		min-inline-size: 0;
		max-inline-size: 100%;
	}

	.card dd {
		min-block-size: calc(var(--fact-lines, 1) * 1lh);
	}

	.card dd :global(button.link) {
		margin-block: calc((1lh - var(--hit-target-min)) / 2);
	}

	dd.with-acts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-3);
		align-items: baseline;
	}

	.led dd {
		flex-wrap: nowrap;
		align-items: center;
		gap: var(--space-2);
		font-weight: var(--font-weight-normal);
	}

	.led dd.has-acts {
		flex-wrap: wrap;
	}

	.lead {
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		color: var(--color-on-surface-muted);
	}

	.card .lead {
		align-self: center;
		min-inline-size: var(--avatar-size-xs);
	}

	.card dd:has(:global(a)) > .lead {
		align-self: center;
	}

	.attention,
	.overdue {
		font-weight: var(--font-weight-semibold);
	}

	.attention dd,
	.attention .lead {
		color: var(--color-warning);
	}

	.overdue dd,
	.overdue .lead {
		color: var(--color-error);
	}

	.attention dd,
	.overdue dd {
		font-weight: var(--font-weight-semibold);
	}

	.more {
		margin-inline-start: var(--space-2);
		color: var(--color-on-surface-variant);
		font-weight: var(--font-weight-normal);
	}

	.name {
		display: inline-block;
		max-inline-size: 100%;
	}

	@container (min-width: 34rem) {
		.row dl {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-3) var(--space-6);
		}

		.row .fact {
			display: flex;
			flex-direction: column;
			gap: var(--space-1);
		}

		.row dt {
			white-space: normal;
		}

		.row dd {
			min-block-size: calc(var(--fact-lines, 1) * 1lh);
		}

		.row dd :global(button.link) {
			margin-block: calc((1lh - var(--hit-target-min)) / 2);
		}

		.row .grows {
			flex: 1 1 calc(16 * var(--digit-width));
		}

		.row .wide {
			/* tokens:ignore -- the Pregnancy cell's least width: weeks, on call from and the due day on one line. */
			flex: 3 1 22rem;
		}

		.row .names {
			flex: 1 1 auto;
		}

		.packed .grows {
			max-inline-size: max-content;
		}

		.packed .wide {
			flex: 0 1 max-content;
			/* tokens:ignore -- the Pregnancy cell's least width, as the unpacked cell's basis above. */
			min-inline-size: min(22rem, 100%);
		}
	}
</style>
