<script lang="ts">
	/*
	 * The Practice's whole activity ledger (#2006): every row the feed's
	 * reader may see, newest first, a page at a time. The Overview shows
	 * the newest few and links here, so the Overview stays short at any
	 * width and the record stays whole one press away -- CLAUDE.md's audit
	 * trail asks that "how did this come to be?" always has an answer.
	 *
	 * Drawn as the day-grouped log every other Activity is (#3058), and
	 * with the same per-row gate on the BFF (#486): a Doula reads the rows about
	 * her own work, an Owner or Admin reads the Practice's.
	 */
	import { onMount } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import {
		activityFeedText,
		activityIcon,
		loadPracticeActivityPage,
		type ActivityEntry
	} from '#lib/activityLedger.js';
	import { practiceTimeZone, practiceZoneNote } from '#lib/practiceZone.js';
	import { PaginatedList } from '#lib/paginatedList.svelte.js';
	import ListPage from '#lib/components/templates/ListPage.svelte';
	import ActivityLog from '#lib/components/molecules/ActivityLog.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import { PageRead } from '#lib/pageRead.svelte.js';

	const activity = new PaginatedList<ActivityEntry>({
		first: { items: [], hasMore: false },
		loadPage: (cursor) => loadPracticeActivityPage(apiFetchWithSession, page.params.practiceId!, cursor),
		failureMessage: 'Failed to load more activity'
	});
	// The first page's read; the pages after it are `activity`'s own.
	const firstPage = new PageRead();
	const zoneNote = $derived(practiceZoneNote(activity.items.length > 0));

	onMount(() =>
		firstPage.load(async () => {
			activity.reset(await loadPracticeActivityPage(apiFetchWithSession, page.params.practiceId!, ''));
		}, 'Failed to load activity')
	);
</script>

{#snippet intro()}
	<Text text="Who did what, and when, newest first." tone="variant" />
	{#if zoneNote}
		<Text text={zoneNote} tone="muted" />
	{/if}
{/snippet}

{#snippet content()}
	{#if activity.items.length === 0}
		<EmptyState message="Nothing has happened yet." />
	{:else}
		<ActivityLog
			dayLevel={2}
			timeZone={practiceTimeZone()}
			lines={activity.items.map((row) => ({
				at: row.createdAt,
				icon: activityIcon(row.action),
				text: activityFeedText(row, practiceTimeZone()),
				who: row.actorName
			}))}
			more={{
				hasMore: activity.hasMore,
				isLoading: activity.isLoadingMore,
				error: activity.loadMoreError,
				onLoadMore: () => activity.loadMore()
			}}
		/>
	{/if}
{/snippet}

<ListPage
	title="Activity"
	{intro}
	{content}
	read={firstPage.frame('Loading activity')}
/>
