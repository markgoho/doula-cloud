<script lang="ts">
	/*
	 * PROTOTYPE (#3028): the On call pane's top, two ways. `ledger` rules
	 * tonight's answer and gives each Doula a cell, label over value; `track`
	 * draws each Doula's days and the times she cannot be reached on the
	 * window's own line, the header's care line again. The words are the
	 * built pane's own.
	 */
	import type { Snippet } from 'svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import type { CoverageGap, DayRange } from '#lib/onCall.js';

	interface Row {
		staffId: string;
		label: string;
		from?: string;
		to?: string;
		value: string;
		changes?: string;
		isDetailShown?: boolean;
	}

	interface Props {
		variant: 'ledger' | 'track';
		tonight?: { text: string; isNobody: boolean };
		window?: DayRange;
		rows: Row[];
		gaps: CoverageGap[];
		today: string;
		sayDay: (day: string) => string;
		onChange: (staffId: string) => void;
		form: Snippet<[Row]>;
		acts?: Snippet;
	}

	let { variant, tonight, window, rows, gaps, today, sayDay, onChange, form, acts }: Props = $props();

	const DAY_MS = 86_400_000;
	const startMs = $derived(window ? Date.parse(`${window.start}T00:00:00Z`) : 0);
	const spanMs = $derived(window ? Date.parse(`${window.end}T00:00:00Z`) + DAY_MS - startMs : 1);
	const share = (ms: number) => Math.min(100, Math.max(0, ((ms - startMs) / spanMs) * 100));
	const dayShare = (day: string, isEnd = false) => share(Date.parse(`${day}T00:00:00Z`) + (isEnd ? DAY_MS : 0));
	const todayShare = $derived(window && today >= window.start && today <= window.end ? dayShare(today) + (100 * DAY_MS) / spanMs / 2 : undefined);
</script>

{#if tonight}
	<div class="tonight column" data-nobody={tonight.isNobody ? '' : undefined}>
		<p>
			{#if tonight.isNobody}<Icon name="warning" size={24} />{/if}
			<span>{tonight.text}</span>
		</p>
		{#if tonight.isNobody && acts}
			<div class="acts">{@render acts()}</div>
		{/if}
	</div>
{/if}

{#if variant === 'ledger'}
	<ul class="cells column">
		{#each rows as row (row.staffId)}
			<li>
				<span class="name">{row.label}</span>
				<span class="days">
					{#if row.from && row.to}
						On call <time datetime={row.from}>{sayDay(row.from)}</time> to <time datetime={row.to}>{sayDay(row.to)}</time>
					{:else}
						{row.value}
					{/if}
				</span>
				{#if row.changes}
					<span class="change"><Button label="Change" variant="link" expanded={row.isDetailShown} onClick={() => onChange(row.staffId)} /></span>
				{/if}
			</li>
		{/each}
	</ul>
	{#each rows.filter((row) => row.isDetailShown) as row (row.staffId)}
		{@render form(row)}
	{/each}
{:else if window}
	<div class="chart column">
		<div class="axis" aria-hidden="true">
			<span>{sayDay(window.start)}</span>
			{#if todayShare !== undefined && todayShare > 20 && todayShare < 80}<span class="axis-today" style:inset-inline-start="{todayShare}%">Today</span>{/if}
			<span>{sayDay(window.end)}</span>
		</div>
		<ul class="lanes">
			{#each rows as row (row.staffId)}
				<li>
					<div class="who">
						<span class="name">{row.label}</span>
						<span class="days">
							{#if row.from && row.to}
								On call <time datetime={row.from}>{sayDay(row.from)}</time> to <time datetime={row.to}>{sayDay(row.to)}</time>
							{:else}
								{row.value}
							{/if}
						</span>
					</div>
					<div class="lane" aria-hidden="true">
						{#if row.from && row.to}
							<span class="held" style:inset-inline-start="{dayShare(row.from)}%" style:inline-size="{dayShare(row.to, true) - dayShare(row.from)}%"></span>
						{/if}
						{#each gaps.filter((each) => each.staffId === row.staffId) as each (each.id)}
							<span
								class="out"
								data-covered={each.coveringStaffName ? '' : undefined}
								style:inset-inline-start="{share(Date.parse(each.startsAt))}%"
								style:inline-size="{share(Date.parse(each.endsAt)) - share(Date.parse(each.startsAt))}%"
							></span>
						{/each}
						{#if todayShare !== undefined}<span class="now" style:inset-inline-start="{todayShare}%"></span>{/if}
					</div>
					{#if row.changes}
						<span class="change"><Button label="Change" variant="link" expanded={row.isDetailShown} onClick={() => onChange(row.staffId)} /></span>
					{/if}
					{#if row.isDetailShown}
						<div class="lane-form">{@render form(row)}</div>
					{/if}
				</li>
			{/each}
		</ul>
	</div>
{/if}

<style>
	.tonight {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3) var(--space-6);
		padding-block: var(--space-4);
		border-block: var(--border-thin) solid var(--color-outline-variant);
	}

	.tonight p {
		display: flex;
		gap: var(--space-2);
		align-items: flex-start;
		margin: 0;
		max-inline-size: 52rem;
		font-size: var(--text-subheading-size);
		font-weight: 600;
		line-height: 1.3;
	}

	.tonight :global(svg) {
		flex: none;
		color: var(--color-warning);
	}

	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		align-items: center;
	}

	.name {
		color: var(--color-on-surface-variant);
	}

	.days {
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}

	.cells {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
		margin: 0;
		padding: 0;
		border-block-end: var(--border-thin) solid var(--color-outline-variant);
		list-style: none;
	}

	.cells li {
		display: grid;
		gap: var(--space-1);
		align-content: start;
		padding: var(--space-3) var(--space-4) var(--space-3) 0;
	}

	.cells li + li {
		padding-inline-start: var(--space-4);
		border-inline-start: var(--border-thin) solid var(--color-outline-variant);
	}

	.chart {
		display: grid;
		gap: var(--space-2);
	}

	.axis {
		position: relative;
		display: flex;
		justify-content: space-between;
		color: var(--color-on-surface-muted);
		font-variant-numeric: tabular-nums;
	}

	.axis-today {
		position: absolute;
		translate: -50% 0;
		color: var(--color-on-surface);
		font-weight: 600;
	}

	.lanes {
		display: grid;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.lanes li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: var(--space-2) var(--space-4);
		align-items: baseline;
		padding-block: var(--space-3);
		border-block-start: var(--border-thin) solid var(--color-outline-variant);
	}

	.who {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-4);
		align-items: baseline;
	}

	.who {
		grid-area: 1 / 1;
	}

	.lanes .change {
		grid-area: 1 / 2;
	}

	.lane,
	.lane-form {
		grid-column: 1 / -1;
	}

	.lane {
		position: relative;
		block-size: var(--space-2);
		background-color: var(--color-surface-container);
	}

	.lane span {
		position: absolute;
		inset-block: 0;
	}

	.held {
		background-color: var(--color-on-surface-variant);
	}

	.out {
		min-inline-size: var(--space-1);
		background-color: var(--color-warning);
		outline: var(--border-thin) solid var(--color-surface);
	}

	.out[data-covered] {
		background-color: var(--color-surface);
		outline-color: var(--color-on-surface-variant);
	}

	.now {
		inset-block: calc(-1 * var(--space-1)) !important;
		inline-size: var(--border-active);
		background-color: var(--color-on-surface);
	}
</style>
