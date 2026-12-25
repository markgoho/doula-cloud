<script lang="ts">
	/*
	 * The Clients a Staff member is working with now (#3764), a row for each
	 * piece of care, each opening its Engagement. Completed care is left out.
	 */
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { doulaAdded } from '#lib/clientOutcomes.js';
	import { actStatus } from '#lib/actStatus.svelte.js';
	import { rememberRecordNames } from '#lib/recordNames.svelte.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import ListRow from '#lib/components/molecules/ListRow.svelte';
	import ReadFailure from '#lib/components/molecules/ReadFailure.svelte';
	import AddToClientDrawer from './AddToClientDrawer.svelte';
	import { CLIENTS_FAILED, type MemberCareList } from './memberCare.svelte.js';

	interface Properties {
		clients: MemberCareList;
		practiceId: string;
		staffId: string;
		name: string;
		isOwnRecord: boolean;
		isAddOpen: boolean;
		canAdd: boolean;
	}

	let { clients, practiceId, staffId, name, isOwnRecord, isAddOpen = $bindable(), canAdd }: Properties = $props();

	const care = $derived(clients.list);

	$effect(() => {
		rememberRecordNames((care.entries ?? []).map((piece) => ({ engagementId: piece.engagementId, name: piece.clientName })));
	});

	const added = actStatus();
	$effect(() => {
		if (isAddOpen) untrack(() => added.clear());
	});

	function sayAdded(clientName: string) {
		added.say(doulaAdded(clientName, isOwnRecord ? undefined : name));
		void clients.readAgain();
	}
</script>

{#snippet person()}
	<Avatar size="md" />
{/snippet}

{#if added.message}
	<Notice variant="status" message={added.message} isFocusedOnAppear />
{/if}
{#if care.entries}
	{#if care.entries.length === 0}
		<EmptyState message="No Clients in care" action={canAdd ? { label: 'Add to a Client', onClick: () => (isAddOpen = true) } : undefined} />
	{:else}
		<ul class="clients">
			{#each care.entries as piece (piece.engagementId)}
				<li>
					<ListRow
						href={resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId: piece.engagementId })}
						name={piece.clientName}
						status={piece.line}
						lead={person}
					/>
				</li>
			{/each}
		</ul>
		{#if care.loadMoreError}
			<Notice variant="error" message={care.loadMoreError} />
		{/if}
		{#if care.hasMore}
			<div><Button label="Load more Clients" variant="secondary" loading={care.isLoadingMore} onClick={() => void care.loadMore()} /></div>
		{/if}
	{/if}
{:else if care.loadMoreError}
	<ReadFailure message={CLIENTS_FAILED} onRetry={() => care.ask()} />
{:else}
	<Skeleton variant="entry" lines={3} label="Loading Clients" />
{/if}

<AddToClientDrawer bind:open={isAddOpen} {practiceId} {staffId} who={isOwnRecord ? 'You' : name} onAdded={sayAdded} />

<style>
	@layer components {
		.clients {
			display: grid;
			grid-template-columns: repeat(auto-fill, minmax(min(100%, calc(32 * var(--digit-width))), 1fr));
			margin: 0;
			padding: 0;
			list-style: none;
		}
	}
</style>
