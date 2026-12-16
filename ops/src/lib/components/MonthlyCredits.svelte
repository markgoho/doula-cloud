<script lang="ts">
	import Heading from '$ui/atoms/Heading.svelte';
	import DataTable from '$ui/organisms/DataTable.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { CheckRead } from '../checkRead.svelte.ts';
	import { monthName, readMonthlyCredits, type MonthlyCredits } from '../monthlyCredits.ts';
	import { practiceLabel } from '../practices.ts';
	import MonthPicker from './MonthPicker.svelte';

	let {
		month,
		onsignedout,
		fetcher = fetch
	}: { month: string | undefined; onsignedout: () => void; fetcher?: typeof fetch } = $props();

	const check = new CheckRead<MonthlyCredits>(() => onsignedout());
	const read = $derived(check.value);

	const rowsOf = (credits: MonthlyCredits) => [
		...credits.practices.map((practice) => ({
			name: practiceLabel(practice),
			bought: practice.creditsBought,
			spent: practice.creditsSpent
		})),
		{ name: 'Total', bought: credits.totals.creditsBought, spent: credits.totals.creditsSpent }
	];

	onMount(() => check.load(() => readMonthlyCredits(month, fetcher)));
</script>

<ErrorSummary errors={check.errors} />

{#if check.state.status === 'failed'}
	<p><Link href={resolve('/credits')} label="Show the last month that has ended" /></p>
{/if}

{#if read}
	<stack-l>
		<MonthPicker action={resolve('/credits')} months={read.months} month={read.month} />

		{#if read.practices.length === 0}
			<p>No Practice had signed up by the end of {monthName(read.month)}.</p>
		{:else}
			<Heading level={2} text="Credits in {monthName(read.month)}" />
			<DataTable
				caption="Credits in {monthName(read.month)}"
				emptyMessage=""
				columns={[
					{ label: 'Practice', accessor: (row) => row.name },
					{ label: 'Credits bought', accessor: (row) => String(row.bought), numeric: true },
					{ label: 'Credits spent', accessor: (row) => String(row.spent), numeric: true }
				]}
				rows={rowsOf(read)}
			/>
			<p>Practices who bought again: {read.totals.practicesBoughtAgain}</p>
			{#if read.practices.some((practice) => practice.forTesting)}
				<p>A Practice for testing is listed but left out of the Total and of this count.</p>
			{/if}
		{/if}
	</stack-l>
{/if}
