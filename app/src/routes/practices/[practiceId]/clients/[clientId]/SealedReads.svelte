<script lang="ts">
	import { untrack } from 'svelte';
	import { actorWords } from '#lib/actorWords.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { historyEntries } from '#lib/historyEntries.js';
	import { PaginatedList } from '#lib/paginatedList.svelte.js';
	import { FIELD_CHOICES, loadSealedReads, readWords, sourceIcon, type SealedRead } from '#lib/sealedReads.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Details from '#lib/components/atoms/Details.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import ActivityDays from '#lib/components/molecules/ActivityDays.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';

	interface Properties {
		practiceId: string;
		clientId: string;
		zone: string;
		staffId: string;
		open?: boolean;
	}

	let { practiceId, clientId, zone, staffId, open = false }: Properties = $props();

	const FAILED = "We couldn't load who read these details.";

	function listOf(field: string) {
		return PaginatedList.deferred<SealedRead>({
			loadPage: (cursor) => loadSealedReads(apiFetchWithSession, { practiceId, clientId, field, cursor }),
			failureMessage: FAILED
		});
	}

	let field = $state('');
	let reads = $state.raw(untrack(() => listOf('')));

	function choose(next: string) {
		field = next;
		reads = listOf(next);
		void reads.ask();
	}
</script>

<Details
	summary="Who read private details"
	{open}
	onToggle={(isOpen) => {
		if (isOpen) void reads.ask();
	}}
>
	<div class="reads">
		<div><Select pill ariaLabel="Detail" name="detail" options={FIELD_CHOICES} value={field} onChange={choose} /></div>
		{#if reads.entries === undefined}
			{#if reads.loadMoreError}
				<Notice variant="error" message={reads.loadMoreError} />
				<div><Button label="Try again" variant="secondary" onClick={() => reads.ask()} /></div>
			{:else if reads.isLoadingMore}
				<Skeleton label="Loading who read private details" />
			{/if}
		{:else if reads.entries.length === 0}
			<EmptyState message="No reads recorded." />
		{:else}
			<ActivityDays
				timeZone={zone}
				entries={historyEntries(
					reads.entries.map((read) => ({
						at: read.at,
						icon: sourceIcon(read),
						title: readWords(read),
						who: actorWords(read.readerName, read.readerStaffId, staffId)
					})),
					zone
				)}
				more={{
					hasMore: reads.hasMore,
					isLoading: reads.isLoadingMore,
					error: reads.loadMoreError,
					onLoadMore: () => reads.loadMore()
				}}
			/>
		{/if}
	</div>
</Details>

<style>
	@layer components {
		.reads {
			display: grid;
			gap: var(--space-4);
			padding-block-start: var(--space-3);
		}
	}
</style>
