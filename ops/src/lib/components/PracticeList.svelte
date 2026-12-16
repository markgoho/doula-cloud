<script lang="ts">
	import { onMount } from 'svelte';
	import { PagedList } from '../pagedList.svelte.ts';
	import { practiceFacts, practiceLabel, readPractices, type PracticeRow } from '../practices.ts';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import DataTable from '$ui/organisms/DataTable.svelte';

	let {
		onsignedout,
		fetcher = fetch
	}: { onsignedout: () => void; fetcher?: typeof fetch } = $props();

	const practices = new PagedList<PracticeRow>((cursor) => readPractices('deleted', cursor, fetcher), () => onsignedout());

	// The facts a Practice states, in the order practiceFacts gives them. Source is not a column:
	// twelve columns do not fit 1440px without a word breaking (#2615), and Source reads "Not
	// recorded yet" for every Practice until it is captured; it belongs on the Practice's page.
	const factColumns = [
		'Signed up',
		'Owners',
		'Staff',
		'Stripe Connect',
		'Credits held',
		'Engagements started',
		'Founding grant',
		'Deletion',
		'Source',
		'Open Feedback'
	].map((label, index) => ({
		label,
		accessor: (practice: PracticeRow) => practiceFacts(practice)[index]!.value,
		numeric: ['Staff', 'Credits held', 'Engagements started', 'Open Feedback'].includes(label)
	})).filter((column) => column.label !== 'Source');

	const columns = [
		{ label: 'Practice', accessor: practiceLabel },
		...factColumns
	];

	onMount(() => practices.load());
</script>

<ErrorSummary errors={practices.errors} />

{#if practices.state.status === 'loaded'}
	<div class="practice-table">
		<DataTable
			{columns}
			rows={practices.state.items}
			recordColumns="fill"
			hasMore={practices.state.nextCursor !== undefined}
			onLoadMore={() => practices.more()}
			isLoadingMore={practices.isLoadingMore}
			emptyMessage="No Practice has been deleted."
		/>
	</div>
{/if}

<style>
	@layer components {
		.practice-table {
			container: practice-table / inline-size;
		}

		.practice-table > :global(*) {
			--data-table-table-display: none;
			--data-table-records-display: grid;
		}

		@container practice-table (min-width: 82rem) {
			.practice-table > :global(*) {
				--data-table-table-display: table;
				--data-table-records-display: none;
			}
		}
	}

	/* Unlayered, so it outranks DataTable's layered `anywhere`: a cell here
	   breaks at a space or a hyphen and never inside a word. */
	.practice-table :global(:is(th, td)) {
		max-inline-size: none;
		overflow-wrap: normal;
	}

</style>
