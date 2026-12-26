<script lang="ts">
	import DataTable from '$ui/organisms/DataTable.svelte';
	import { resolve } from '$app/paths';
	import { monthName, readMonthlyCredits, type MonthlyCredits } from '../monthlyCredits.ts';
	import { practiceLabel } from '../practices.ts';
	import MonthRead from './MonthRead.svelte';

	let {
		month,
		onmonth,
		onsignedout,
		fetcher = fetch
	}: { month: string | undefined; onmonth: (month: string) => void; onsignedout: () => void; fetcher?: typeof fetch } = $props();

	const sourceOf = (practice: MonthlyCredits['practices'][number]) =>
		[practice.utmSource, practice.utmMedium, practice.utmCampaign, practice.utmContent].filter(Boolean).join(' · ');

	const rowsOf = (credits: MonthlyCredits) => [
		...credits.practices.map((practice) => ({
			name: practiceLabel(practice),
			bought: practice.creditsBought,
			spent: practice.creditsSpent,
			source: sourceOf(practice)
		})),
		{ name: 'Total', bought: credits.totals.creditsBought, spent: credits.totals.creditsSpent, source: '' }
	];
</script>

<MonthRead title="Monthly Credits" address={resolve('/credits')} {month} read={(wanted) => readMonthlyCredits(wanted, fetcher)} {onmonth} {onsignedout}>
	{#snippet children(read: MonthlyCredits)}
		<p>Months begin and end in New York time.</p>
		{#if read.practices.length === 0}
			<p>No Practice had signed up by the end of {monthName(read.month)}.</p>
		{:else}
			<DataTable
				caption="Credits in {monthName(read.month)}"
				emptyMessage=""
				columns={[
					{ label: 'Practice', accessor: (row) => row.name },
					{ label: 'Credits bought', accessor: (row) => String(row.bought), numeric: true },
					{ label: 'Credits spent', accessor: (row) => String(row.spent), numeric: true },
					{ label: 'Signup source', accessor: (row) => row.source }
				]}
				rows={rowsOf(read)}
			/>
			<p>Practices who bought again: {read.totals.practicesBoughtAgain}</p>
			<p>A count by signup source is a floor, never a total.</p>
			{#if read.practices.some((practice) => practice.forTesting)}
				<p>A Practice for testing is listed but left out of the Total and of this count.</p>
			{/if}
		{/if}
	{/snippet}
</MonthRead>
