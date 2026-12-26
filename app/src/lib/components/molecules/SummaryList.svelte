<script module lang="ts">
	export type { SummaryListRow } from './SummaryList.types.js';
	import type { SummaryListRow } from './SummaryList.types.js';
</script>

<script lang="ts" generics="Row extends SummaryListRow">
	/*
	 * GOV.UK's Summary list with row actions: a label, a value and, on a
	 * row the reader may change, a "Change". Extracted from `CheckAnswers`
	 * on #1998, when the Engagement page became the second page that wants
	 * it -- ADR-0058's bar, two consumers that should change together. A
	 * change to how a Change row reads should reach both the same way.
	 *
	 * The one key/value list (#2021, decided on #2001): every record's
	 * facts, every check-answers row, each record of `DataTable`'s record
	 * view, each section of a Birth Plan and an Offer's facts render
	 * through this, and nothing else writes a `<dl>`. `DescriptionList`,
	 * the action-less twin it replaced, drew its rule twice per row (once
	 * under the key, once under the value, with the column gap between)
	 * and capped the value rather than the list, so four lists on one page
	 * ended at four right edges.
	 *
	 * The action is a Snippet, not an href, because the two consumers
	 * act differently: `CheckAnswers`' Change is a link back to the
	 * question, and the Engagement's Change opens an in-place form. The
	 * Snippet gets the id of the visually-hidden "what it changes" text,
	 * so whatever it draws is described by it.
	 */
	import type { Snippet } from 'svelte';
	import Badge from '../atoms/Badge.svelte';
	import type { Properties } from './SummaryList.types.js';

	let {
		rows,
		value,
		action,
		detail,
		isBordered = false,
		isStacked = false,
		isCompact = false,
		isWide = false,
		describedBy
	}: Properties<Row> = $props();

	const listId = $props.id();
</script>

<dl
	class:bordered={isBordered}
	class:stacked={isStacked}
	class:compact={isCompact}
	class:wide={isWide}
	aria-describedby={describedBy}
>
	<!--
		Keyed on index, not on the label (#464): a record can show the same
		label twice -- two phone numbers, two Practice-defined fields a
		Practice named alike -- and a duplicate key collapses both rows into
		one silently.
	-->
	{#each rows as row, index (index)}
		<div class="row">
			<dt>{row.label}</dt>
			<dd class="value">
				{#if value}{@render value(row, index)}{:else}{row.value}{/if}
			</dd>
			{#if action && row.changes}
				<dd class="action">
					{@render action(row, `${listId}-${index}-changes`)}
					<span class="visually-hidden" id="{listId}-{index}-changes">{row.changes}</span>
				</dd>
			{/if}
			<!--
				#2008: the tag and the status share one line under the row, the
				tag under the label and the status at the row's end. Under the
				label itself, a 30% key column wrapped the badge inside its own
				pill; on the label's line, the status pushed past the value's
				20rem and dropped to a line of its own anyway.
			-->
			{#if row.tag || (row.status && !(action && row.changes))}
				<dd class="note">
					{#if row.tag}<Badge label={row.tag} variant="neutral" />{/if}
					{#if row.status && !(action && row.changes)}<span class="status">{row.status}</span>{/if}
				</dd>
			{/if}
			{#if detail && row.isDetailShown}
				<dd class="detail">{@render detail(row)}</dd>
			{/if}
		</div>
	{/each}
</dl>

<style>
	@layer components {
		/*
		 * The list takes the column it is placed in, so every list in a column
		 * ends at one right edge, as Stripe's detail rows and GOV.UK's
		 * full-width summary list do (ADR-0018, 2026-11-15). The measure caps
		 * a value's running text, not the row: a Change wraps only when the
		 * key, the value and the Change do not fit the width the list is given.
		 */
		dl {
			margin: 0;
		}

		/*
		 * The tinted card some summaries sit in (ADR-0077): a surface is a tint,
		 * not an outline. The prop keeps its name from when it was an outline.
		 */
		dl.bordered {
			padding: var(--space-2) var(--space-5);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		/*
		 * Rows are set apart by space and no rules, quieter than the hairline
		 * per row (#2021) this replaced (ADR-0077): the key's muted color and
		 * the row gap are the grouping cue.
		 *
		 * Each row is a wrapping flex line. The key stands over its value at every width, and the Change sits
		 * right after the value (#3619): a fact at the left and an act across
		 * a gap at the right read as two things, and the eye had to carry the
		 * one across to the other. The Change wraps under the value only when
		 * the two cannot share the row's width. A key is as wide as the row
		 * (a pasted URL wraps, #725), and a value as wide as its own text, to
		 * the measure. `align-items: baseline` puts the value and the Change
		 * on one text line, though the Change is a 44px target and the value
		 * is not.
		 *
		 * (#564 dropped a grid of `repeat(auto-fit, minmax(min-content,
		 * 1fr))` because Chromium drops it whole; this is a flex line with
		 * definite bases, which does not meet that restriction.)
		 */
		.row {
			display: flex;
			flex-wrap: wrap;
			align-items: baseline;
			gap: var(--space-1) var(--space-3);
			padding-block: var(--space-3);
		}

		dt {
			flex: 1 0 100%;
			min-inline-size: 0;
			margin: 0;
			font-weight: var(--font-weight-medium);
			color: var(--color-on-surface-variant);
			overflow-wrap: anywhere;
		}

		dd {
			margin: 0;
			color: var(--color-on-surface);
		}

		/* `min-inline-size: 0` and `anywhere`, so an unbreakable value (a
		   pasted URL, #530) shrinks rather than widening the page. */
		.value {
			flex: 0 1 auto;
			max-inline-size: var(--measure);
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.action {
			flex: none;
			max-inline-size: 100%;
		}

		.row > .note {
			display: flex;
			flex-basis: 100%;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-1) var(--space-4);
		}

		/* What stands where a Change would be is a remark, not a control. */
		.status {
			margin-inline-start: auto;
			font-size: var(--text-meta-size);
			line-height: var(--text-meta-leading);
			color: var(--color-on-surface-muted);
		}

		/* Every key above its value at every width (`isStacked`). */
		.stacked .value {
			flex-basis: 100%;
		}

		/* `isCompact`: one grid whose rows share its two tracks, so every key
		   is one column wide and every value starts at one edge. */
		dl.compact {
			display: grid;
			grid-template-columns: fit-content(50%) minmax(0, 1fr);
			column-gap: var(--space-2);
		}

		.compact > .row {
			grid-column: 1 / -1;
			display: grid;
			grid-template-columns: subgrid;
			padding-block: calc(var(--space-1) / 2);
		}

		/* Nothing given yet: the act stands where the value will. */
		.row:has(> .action) > .value:empty {
			display: none;
		}

		dl.wide {
			container: summary-list / inline-size;
		}

		/* The base size again, in the new container (ADR-0024 rule 4). */
		.wide > .row {
			font-size: var(--text-body-size);
		}

		@container summary-list (min-width: 34rem) {
			.wide > .row {
				display: grid;
				/* tokens:ignore -- the key column: "Two-factor authentication" on one line. */
				grid-template-columns: 14rem auto minmax(min-content, 1fr);
			}

			.wide > .row > :is(.note, .detail) {
				grid-column: 1 / -1;
			}
		}

		/* The in-place form takes the row's whole width, on a line of its own. */
		.row > .detail {
			flex-basis: 100%;
			padding-block-start: var(--space-3);
		}
	}
</style>
