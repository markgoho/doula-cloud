<script lang="ts">
	// PROTOTYPE (#3026), header variant B: a ruled strip of facts, label over value.
	import { formatCalendarDay } from '#lib/dates.js';

	interface Properties {
		carePhase: string;
		dueDay?: string;
		weeks?: number;
		doulaLabel?: string;
		doulas?: string;
	}

	let { carePhase, dueDay, weeks, doulaLabel, doulas }: Properties = $props();
</script>

<div class="strip">
	<dl>
		<div>
			<dt>Care phase</dt>
			<dd>{carePhase}</dd>
		</div>
		{#if dueDay}
			<div>
				<dt>Due</dt>
				<dd>
					<time datetime={dueDay}>{formatCalendarDay(dueDay)}</time>{#if weeks !== undefined}<span class="more">{weeks} weeks</span>{/if}
				</dd>
			</div>
		{/if}
		{#if doulaLabel && doulas}
			<div class="grows">
				<dt>{doulaLabel}</dt>
				<dd>{doulas}</dd>
			</div>
		{/if}
	</dl>
</div>

<style>
	.strip {
		container-type: inline-size;
		border-block: var(--border-thin) solid var(--color-outline-variant);
		overflow: clip;
	}

	dl {
		display: flex;
		flex-wrap: wrap;
		margin: 0;
		margin-inline-start: calc(-1 * var(--space-4) - var(--border-thin));
		font-size: var(--text-body-sm-size);
	}

	dl > div {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-inline-size: 0;
		padding-block: var(--space-3);
		padding-inline: var(--space-4);
		border-inline-start: var(--border-thin) solid var(--color-outline-variant);
	}

	dl > .grows {
		flex: 1 1 16ch;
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
	}

	.more {
		margin-inline-start: var(--space-2);
		color: var(--color-on-surface-variant);
		font-weight: var(--font-weight-normal);
	}

	/* Narrow: each fact is a row, label beside value, ruled between. */
	@container (max-width: 34rem) {
		dl {
			display: grid;
			grid-template-columns: max-content 1fr;
			margin-inline-start: 0;
		}

		dl > div {
			display: grid;
			grid-column: 1 / -1;
			grid-template-columns: subgrid;
			column-gap: var(--space-4);
			padding-block: var(--space-2);
			padding-inline: 0;
			border-inline-start: 0;
		}

		dl > div + div {
			border-block-start: var(--border-thin) solid var(--color-outline-variant);
		}
	}
</style>
