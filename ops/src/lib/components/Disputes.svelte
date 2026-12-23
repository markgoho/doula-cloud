<script lang="ts">
	import DataTable from '$ui/organisms/DataTable.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import { onMount } from 'svelte';
	import { CheckRead } from '../checkRead.svelte.ts';
	import { readDisputes, type Disputes } from '../disputes.ts';
	import { money } from '../money.ts';
	import { practiceLabel } from '../practices.ts';
	import { newYorkDay } from '../dates.ts';

	let { onsignedout, fetcher = fetch }: { onsignedout: () => void; fetcher?: typeof fetch } = $props();

	const check = new CheckRead<Disputes>(() => onsignedout());
	const read = $derived(check.value);

	const rowsOf = (disputes: Disputes) =>
		disputes.items.map((dispute) => ({
			name: practiceLabel({ name: dispute.practiceName, forTesting: dispute.forTesting }),
			amount: money(dispute.amountCents),
			opened: newYorkDay(dispute.openedAt)
		}));

	onMount(() => check.load(() => readDisputes(fetcher)));
</script>

<ErrorSummary errors={check.errors} />

{#if read}
	{#if read.items.length === 0}
		<p>No open disputes</p>
	{:else}
		<DataTable
			caption="Open disputes"
			emptyMessage=""
			columns={[
				{ label: 'Practice', accessor: (row) => row.name },
				{ label: 'Amount', accessor: (row) => row.amount, numeric: true },
				{ label: 'Opened', accessor: (row) => row.opened }
			]}
			rows={rowsOf(read)}
		/>
	{/if}
{/if}
