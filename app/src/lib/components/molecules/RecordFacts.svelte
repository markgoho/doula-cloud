<script module lang="ts">
	import type { Snippet } from 'svelte';

	export interface RecordFact {
		label: string;
		/**
		 * The id of the cell's label, for an act that points `describedBy` at it.
		 */
		labelId?: string;
		/**
		 * The fact in words, medium weight. A fact that draws `rich` has none.
		 */
		value?: string;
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
	}
</script>

<script lang="ts">
	/*
	 * A record's facts as a ruled strip (#3040): a hairline above and below,
	 * each fact a cell with its label over its value, and the cells divided by
	 * hairlines. Narrower than 34rem every fact is a row, label beside value.
	 * It shares the activity ledger's language (hairline rules, label over
	 * value, tabular figures) and knows nothing about what the facts are about.
	 */
	interface Properties {
		facts: readonly RecordFact[];
		/**
		 * The lines every cell's value holds at least, where the cells stand
		 * side by side, so a strip whose values wrap does not grow when they land.
		 */
		minLines?: number;
		/**
		 * Where the cells stand side by side, they sit together from the start:
		 * a growing cell grows no wider than its fact and a wide cell stays at
		 * its 28rem, so no cell takes the room the others leave. For a record's
		 * header, whose strip is as wide as the page (#3213).
		 */
		isPacked?: boolean;
	}

	let { facts, minLines, isPacked = false }: Properties = $props();
</script>

<div class="strip" class:packed={isPacked} style:--fact-lines={minLines}>
	<dl>
		{#each facts as fact (fact.label)}
			<div class:grows={fact.isGrowing && !fact.names} class:wide={fact.isWide} class:names={fact.names}>
				<dt id={fact.labelId}>{fact.label}</dt>
				<dd class:with-acts={fact.acts}>
					{#if fact.rich}
						{@render fact.rich()}
					{:else if fact.names}
						<span>{#each fact.names as name, index (index)}<span class="name">{name}</span>{#if index < fact.names.length - 1}<span>,&#32;</span>{/if}{/each}</span>
					{:else if fact.datetime}
						<span><time datetime={fact.datetime}>{fact.value}</time>{#if fact.more}<span class="more">{fact.more}</span>{/if}</span>
					{:else}
						<span>{fact.value}{#if fact.more}<span class="more">{fact.more}</span>{/if}</span>
					{/if}
					{#if fact.acts}{@render fact.acts()}{/if}
				</dd>
			</div>
		{/each}
	</dl>
</div>

<style>
	.strip {
		container-type: inline-size;
		--outer-text-size: var(--text-body-size);
		border-block: var(--border-thin) solid var(--color-outline-variant);
		overflow: clip;
	}

	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		margin: 0;
		--text-body-size: var(--outer-text-size);
		font-size: var(--text-body-size);
		font-variant-numeric: tabular-nums;
	}

	dl > div {
		display: grid;
		grid-column: 1 / -1;
		grid-template-columns: subgrid;
		align-items: baseline;
		column-gap: var(--space-4);
		min-inline-size: 0;
		padding-block: var(--space-2);
	}

	dl > div + div {
		border-block-start: var(--border-thin) solid var(--color-outline-variant);
	}

	dt {
		color: var(--color-on-surface-muted);
		line-height: var(--text-label-leading);
		white-space: nowrap;
	}

	dd {
		margin: 0;
		color: var(--color-on-surface);
		font-weight: var(--font-weight-medium);
		line-height: var(--text-label-leading);
		overflow-wrap: anywhere;
	}

	dd.with-acts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-3);
		align-items: baseline;
	}

	.more {
		margin-inline-start: var(--space-2);
		color: var(--color-on-surface-variant);
		font-weight: var(--font-weight-normal);
	}

	@container (min-width: 34rem) {
		dl {
			display: flex;
			flex-wrap: wrap;
			margin-inline-start: calc(-1 * var(--space-4) - var(--border-thin));
		}

		dl > div,
		dl > div + div {
			display: flex;
			flex-direction: column;
			align-items: stretch;
			gap: var(--space-1);
			padding-block: var(--space-3);
			padding-inline: var(--space-4);
			border-block-start: 0;
			border-inline-start: var(--border-thin) solid var(--color-outline-variant);
		}

		dd {
			min-block-size: calc(var(--fact-lines, 1) * 1lh);
		}

		dd :global(button.link) {
			margin-block: calc((1lh - var(--hit-target-min)) / 2);
		}

		dl > .grows {
			flex: 1 1 calc(16 * var(--digit-width));
		}

		dl > .wide {
			/* tokens:ignore -- the Pregnancy cell's least width: weeks, on call from and the due day on one line. */
			flex: 3 1 22rem;
		}

		dl > .names {
			flex: 1 1 auto;
		}

		.name {
			white-space: nowrap;
		}

		.packed dl > .grows {
			max-inline-size: max-content;
		}

		.packed dl > .wide {
			flex: 0 1 max-content;
			/* tokens:ignore -- the Pregnancy cell's least width, as the unpacked cell's basis above. */
			min-inline-size: 22rem;
		}
	}
</style>
