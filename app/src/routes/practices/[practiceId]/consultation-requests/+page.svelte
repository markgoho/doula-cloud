<script lang="ts">
	/*
	 * The Consultation Requests inbox (#3177): the people who asked a
	 * Practice for a conversation through its request link and are not yet
	 * Clients. The soonest to be deleted comes first, because that is the
	 * request with the least time left to answer.
	 *
	 * The row names the person and links to the request's own page, where
	 * the message is read and the two ways out are. The frame, the heading
	 * and the loading and load-error states are `ListPage`'s.
	 */
	import { page } from '#lib/appState.svelte.js';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { formatInstant } from '#lib/dates.js';
	import { practiceTimeZone } from '#lib/practiceZone.js';
	import {
		loadConsultationRequests,
		type ConsultationRequestItem
	} from '#lib/consultationRequest.js';
	import { PaginatedList } from '#lib/paginatedList.svelte.js';
	import DataTable from '#lib/components/organisms/DataTable.svelte';
	import ListPage from '#lib/components/templates/ListPage.svelte';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { takeOutcome } from '#lib/outcome.js';

	const requests = new PaginatedList<ConsultationRequestItem>({
		first: { items: [], hasMore: false },
		loadPage: (cursor) => loadConsultationRequests(apiFetchWithSession, page.params.practiceId!, cursor),
		failureMessage: 'Failed to load more consultation requests'
	});
	const firstPage = new PageRead();
	const outcome = takeOutcome(page.url);

	const columns = [
		{ label: 'Name', accessor: (request: ConsultationRequestItem) => request.name },
		{ label: 'Email', accessor: (request: ConsultationRequestItem) => request.email },
		{
			label: 'Received',
			accessor: (request: ConsultationRequestItem) => formatInstant(request.receivedAt, practiceTimeZone())
		},
		{
			label: 'Deleted on',
			accessor: (request: ConsultationRequestItem) => formatInstant(request.deleteOn, practiceTimeZone())
		}
	];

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
		}, 'Failed to load consultation requests');
	}
	// jscpd:ignore-end
</script>

{#snippet content()}
	<DataTable
		{columns}
		rows={requests.items}
		rowHref={requestHref}
		hasMore={requests.hasMore}
		onLoadMore={() => requests.loadMore()}
		isLoadingMore={requests.isLoadingMore}
		loadMoreError={requests.loadMoreError}
		emptyMessage="No consultation requests are waiting."
	/>
{/snippet}

<ListPage
	title="Consultation requests"
	{outcome}
	read={firstPage.frame('Loading consultation requests')}
	{content}
/>
