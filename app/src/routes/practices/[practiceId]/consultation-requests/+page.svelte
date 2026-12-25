<script lang="ts">
	/*
	 * The Consultation Requests inbox (#3177, #3604): the people who asked a
	 * Practice for a conversation through its request link and are not yet
	 * Clients, the one deleted soonest first, because it has the least time
	 * left to answer. A row is the person and when they wrote; it opens the
	 * request, drawn as the Overview's panel draws it.
	 */
	import { page } from '#lib/appState.svelte.js';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { listStatus } from './requestView.js';
	import { practiceTimeZone } from '#lib/practiceZone.js';
	import { loadConsultationRequests, type ConsultationRequestItem } from '#lib/consultationRequest.js';
	import { PaginatedList } from '#lib/paginatedList.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import IconCircle from '#lib/components/atoms/IconCircle.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import ListRow from '#lib/components/molecules/ListRow.svelte';
	import ListPage from '#lib/components/templates/ListPage.svelte';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { takeOutcome } from '#lib/outcome.js';

	const requests = new PaginatedList<ConsultationRequestItem>({
		first: { items: [], hasMore: false },
		loadPage: (cursor) => loadConsultationRequests(apiFetchWithSession, page.params.practiceId!, cursor),
		failureMessage: "We couldn't load more consultation requests."
	});
	const firstPage = new PageRead();
	const outcome = takeOutcome(page.url);
	const now = new Date();

	function requestHref(request: ConsultationRequestItem): string {
		return resolve('/practices/[practiceId]/consultation-requests/[requestId]', {
			practiceId: page.params.practiceId!,
			requestId: request.requestId
		});
	}

	// jscpd:ignore-start -- the first-page read every cursor-paged list screen wires the same way
	$effect(() => {
		void loadFirstPage();
	});

	function loadFirstPage() {
		return firstPage.load(async () => {
			requests.reset(await loadConsultationRequests(apiFetchWithSession, page.params.practiceId!));
		}, "We couldn't load the consultation requests.");
	}
	// jscpd:ignore-end
</script>

{#snippet content()}
	{#if requests.items.length === 0}
		<EmptyState message="No requests waiting" />
	{:else}
		<stack-l space="var(--space-3)">
			<ul>
				{#each requests.items as request (request.requestId)}
					<li>
						<ListRow
							href={requestHref(request)}
							name={request.name}
							status={listStatus(request, practiceTimeZone(), now)}
						>
							{#snippet lead()}<IconCircle icon={request.repliedAt ? 'check-circle' : 'tray'} />{/snippet}
						</ListRow>
					</li>
				{/each}
			</ul>
			{#if requests.loadMoreError}<Notice variant="error" message={requests.loadMoreError} />{/if}
			{#if requests.hasMore}
				<div><Button label="Show more" variant="text" loading={requests.isLoadingMore} onClick={() => requests.loadMore()} /></div>
			{/if}
		</stack-l>
	{/if}
{/snippet}

<ListPage
	title="Consultation requests"
	{outcome}
	read={firstPage.frame('Loading consultation requests')}
	{content}
/>

<style>
	@layer components {
		ul {
			margin: 0;
			padding: 0;
			list-style: none;
		}
	}
</style>
