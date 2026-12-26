<script lang="ts">
	/*
	 * New Invoice from the list (#4728): whose, by name, with what is left to
	 * bill. A search finds a Client who can't be billed yet too, with the reason. A choice opens the Engagement's own form, so there is one form for
	 * raising an Invoice.
	 */
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { loadBillableContracts, type ContractsPage } from '#lib/contract.js';
	import { isBillable } from '#lib/invoice.js';
	import { drawerRows, searchResultWords } from '#lib/listSearch.js';
	import { SettledSearch } from '#lib/settledSearch.svelte.js';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import ReadFailure from '#lib/components/molecules/ReadFailure.svelte';
	import SearchField from '#lib/components/molecules/SearchField.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import BillableRows from './BillableRows.svelte';

	interface Properties {
		open: boolean;
		practiceId: string;
		/**
		With several Doulas the Doulas carry the hues, so a Client's circle is neutral.
		*/
		hasManyDoulas: boolean;
	}

	let { open = $bindable(), practiceId, hasManyDoulas }: Properties = $props();

	const search = new SettledSearch();
	const applied = $derived(search.applied);
	let page = $state.raw<ContractsPage>();
	let hasFailed = $state(false);

	// Read only once a page is here.
	const found = $derived(drawerRows([...page!.items].toSorted((a, b) => Number(isBillable(b)) - Number(isBillable(a))), page!.hasMore));
	const result = $derived(
		page && !hasFailed ? searchResultWords({ count: found.choices.length, one: 'result', many: 'results', none: 'No Contracts match', hasMore: found.hasMore }) : ''
	);

	let readCount = 0;
	async function read(name: string) {
		const mine = ++readCount;
		hasFailed = false;
		try {
			const landed = await loadBillableContracts(apiFetchWithSession, practiceId, name);
			if (mine !== readCount) return;
			page = landed;
		} catch {
			if (mine === readCount) hasFailed = true;
		}
	}

	function clear() {
		readCount++;
		search.typed = '';
		page = undefined;
	}

	$effect(() => {
		if (!open) {
			untrack(clear);
			return;
		}
		const name = applied;
		untrack(() => void read(name));
	});
</script>

<Drawer bind:open heading="New Invoice" initialFocus="first-field">
	{#if open}
		<stack-l space="var(--space-4)">
			<SearchField label="Find a Client by name" value={search.typed} onInput={(value) => (search.typed = value)} {result} />
			{#if hasFailed}
				<ReadFailure message="Your Contracts didn't load." onRetry={() => read(applied)} />
			{:else if !page}
				<Skeleton variant="entry" lines={4} label="Loading your Contracts" />
			{:else if found.choices.length > 0}
				<BillableRows contracts={found.choices} {practiceId} {hasManyDoulas} />
				{#if found.hasMore}
					<Text text="First {found.choices.length} shown" tone="muted" />
				{/if}
			{:else if applied}
				<EmptyState message="No Contracts match" />
			{:else}
				<EmptyState message="Nothing left to bill" action={{ label: 'All Contracts', href: resolve('/practices/[practiceId]/contracts', { practiceId }) }} />
			{/if}
		</stack-l>
	{/if}
</Drawer>
