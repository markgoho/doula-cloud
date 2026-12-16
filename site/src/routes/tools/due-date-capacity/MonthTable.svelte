<!--
@component
The month-by-month table (#3092), read by the fixed worked example and by
the planner, so the two cannot disagree. Plain HTML. The status is words,
never color alone.
-->
<script lang="ts">
	import type { MonthRow, MonthStatus } from './capacity.js';

	interface Properties {
		months: readonly MonthRow[];
		birthsPerMonth: number;
		caption: string;
	}

	let { months, birthsPerMonth, caption }: Properties = $props();

	const WORDS: Record<MonthStatus, string> = {
		open: 'Room left',
		full: 'Full',
		over: 'Over'
	};

	function words(status: MonthStatus, count: number): string {
		if (status === 'over') return `Over by ${count - birthsPerMonth}`;
		return WORDS[status];
	}
</script>

<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- static page and a plain table that reads with the script off; DataTable draws a second, hidden record tree of the same words at every width, which a crawler and a text search would read twice (#3578) -->
<table>
	<caption>{caption}</caption>
	<thead>
		<tr>
			<th scope="col">Month</th>
			<th scope="col">Could give birth</th>
			<th scope="col">With {birthsPerMonth} a month</th>
		</tr>
	</thead>
	<tbody>
		{#each months as month (month.label)}
			<tr class={month.status}>
				<th scope="row">{month.label}</th>
				<td>{month.count}</td>
				<td>{words(month.status, month.count)}</td>
			</tr>
		{/each}
	</tbody>
</table>

<style>
	table {
		min-inline-size: min(100%, var(--page-measure, var(--measure)));
		border-collapse: collapse;
	}

	caption {
		padding-block-end: var(--space-2);
		text-align: start;
		color: var(--color-on-surface-variant);
	}

	th,
	td {
		padding: var(--space-3) var(--space-2);
		border-block-end: var(--border-thin) solid var(--color-outline-variant);
		text-align: start;
		vertical-align: top;
	}

	th[scope='row'] {
		font-weight: normal;
	}

	thead th {
		font-weight: var(--text-label-weight);
	}

	td {
		font-variant-numeric: tabular-nums;
	}

	.full td:last-child,
	.over td:last-child {
		font-weight: var(--text-label-weight);
	}
</style>
