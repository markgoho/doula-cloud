<script lang="ts">
	import type { MergedRecord, RecordActivityEntry } from '#lib/clientDetail.js';
	import { actorWords } from '#lib/actorWords.js';
	import { formatInstant } from '#lib/dates.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import ActivityLog from '#lib/components/molecules/ActivityLog.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import { activityFactLists, activityIconFor, activityWords } from './clientSections.js';

	interface Properties {
		entries: readonly RecordActivityEntry[];
		isLoaded: boolean;
		error: string;
		hasMore: boolean;
		isLoadingMore: boolean;
		loadMoreError: string;
		zone: string;
		name: string;
		staffId: string;
		mergedFrom: readonly MergedRecord[];
		zoneNote: string | undefined;
		onRetry: () => void;
		onLoadMore: () => void;
	}

	let {
		entries,
		isLoaded,
		error,
		hasMore,
		isLoadingMore,
		loadMoreError,
		zone,
		name,
		staffId,
		mergedFrom,
		zoneNote,
		onRetry,
		onLoadMore
	}: Properties = $props();

	let log = $state<HTMLElement>();
	let firstNewIndex = $state<number>();

	function loadMore() {
		firstNewIndex = entries.length;
		onLoadMore();
	}

	$effect(() => {
		if (firstNewIndex === undefined || isLoadingMore) return;
		const index = firstNewIndex;
		if (entries.length <= index) {
			if (loadMoreError) firstNewIndex = undefined;
			return;
		}
		firstNewIndex = undefined;
		const entry = log?.querySelectorAll<HTMLLIElement>(':scope section > ul > li')[index];
		entry?.setAttribute('tabindex', '-1');
		entry?.focus();
	});

	const joined = $derived.by(() => {
		const last = mergedFrom.at(-1);
		if (!last) return;
		const by = last.mergedByName ? ` by ${last.mergedByName}` : '';
		const records = mergedFrom.length === 1 ? 'another record' : `${mergedFrom.length} other records`;
		return `${name}'s record was joined with ${records}, most recently on ${formatInstant(last.mergedAt, zone)}${by}. Entries from the other record say so.`;
	});
</script>

{#if zoneNote}
	<Text step="body-sm" tone="muted" text={zoneNote} />
{/if}
{#if joined}
	<Text text={joined} />
{/if}
{#if !isLoaded}
	<Skeleton label="Loading the Activity" />
{:else if error}
	<Notice variant="error" message={error} />
	<div><Button label="Try again" variant="secondary" onClick={onRetry} /></div>
{:else if entries.length === 0}
	<EmptyState message="Nothing has happened yet." />
{:else}
	<div bind:this={log}>
		<ActivityLog
			timeZone={zone}
			lines={entries.map((entry) => ({
				at: entry.at,
				icon: activityIconFor(entry),
				text: activityWords(entry),
				who: actorWords(entry.actorName, entry.actorStaffId, staffId),
				lists: activityFactLists(entry)
			}))}
		/>
	</div>
	{#if loadMoreError}
		<Notice variant="error" message={loadMoreError} />
	{/if}
	{#if hasMore}
		<div>
			<Button
				label={loadMoreError ? 'Try again' : 'Load more'}
				variant="secondary"
				loading={isLoadingMore}
				onClick={loadMore}
			/>
		</div>
	{/if}
{/if}
