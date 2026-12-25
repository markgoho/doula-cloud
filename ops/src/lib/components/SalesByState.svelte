<script lang="ts">
	import DataTable from '$ui/organisms/DataTable.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import { onMount } from 'svelte';
	import { CheckRead } from '../checkRead.svelte.ts';
	import { money } from '../money.ts';
	import { readSalesByState, type SalesByState } from '../salesByState.ts';

	let { onsignedout, fetcher = fetch }: { onsignedout: () => void; fetcher?: typeof fetch } = $props();

	const check = new CheckRead<SalesByState>(() => onsignedout());
	const read = $derived(check.value);

	const taxOf = (row: SalesByState['states'][number]) => {
		if (row.registered) return 'Collected';
		return row.nearTaxLine ? 'Check the state’s rule' : '';
	};

	onMount(() => check.load(() => readSalesByState(fetcher)));
</script>

<ErrorSummary errors={check.errors} />

{#if read}
	{#if read.states.length === 0}
		<p>No Credits sold in {read.year - 1} or {read.year}</p>
	{:else}
		<DataTable
			caption="Credit sales by state"
			emptyMessage=""
			columns={[
				{ label: 'State', accessor: (row) => row.state ?? 'No US state' },
				{ label: `Sales in ${read.year}`, accessor: (row) => String(row.sales), numeric: true },
				{ label: `Amount in ${read.year}`, accessor: (row) => money(row.amountCents), numeric: true },
				{ label: `Sales in ${read.year - 1}`, accessor: (row) => String(row.lastYearSales), numeric: true },
				{ label: `Amount in ${read.year - 1}`, accessor: (row) => money(row.lastYearAmountCents), numeric: true },
				{ label: 'Sales tax', accessor: taxOf }
			]}
			rows={read.states}
		/>
	{/if}
{/if}
