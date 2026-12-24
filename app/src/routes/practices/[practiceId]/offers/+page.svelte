<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import OfferGroups from './OfferGroups.svelte';
	import { resolve } from '$app/paths';
	import type { PracticeSession } from '../+layout.js';
	import { practiceTimeZone } from '#lib/practiceZone.js';
	import { decideOffer, loadInboxGroup, type DecisionOutcome, type Offer, type OfferAnswer, type OfferGroup } from '#lib/offer.js';
	import { PaginatedList, type CursorPage } from '#lib/paginatedList.svelte.js';
	import Text from '#lib/components/atoms/Text.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import { hasOtherStaff } from '#lib/roles.js';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import ListPage from '#lib/components/templates/ListPage.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import { PageRead } from '#lib/pageRead.svelte.js';

	// The page's read, one request for each group. A failed first read is said
	// on its own, never over groups that would read as "nothing offered".
	const inbox = new PageRead<CursorPage<Offer>[]>();
	const LOAD_FAILURE = 'Failed to load your offers';

	function readPage(group: OfferGroup, cursor?: string) {
		return loadInboxGroup(apiFetchWithSession, page.params.practiceId!, group, cursor);
	}

	function groupList(group: OfferGroup) {
		return new PaginatedList<Offer>({
			first: { items: [], hasMore: false },
			loadPage: (cursor) => readPage(group, cursor),
			failureMessage: 'Failed to load more offers'
		});
	}

	const toAnswer = groupList('to-answer');
	const work = groupList('work');
	const closed = groupList('closed');

	async function readInbox(): Promise<CursorPage<Offer>[]> {
		const [answering, working, shut] = await Promise.all([readPage('to-answer'), readPage('work'), readPage('closed')]);
		toAnswer.reset(answering);
		work.reset(working);
		closed.reset(shut);
		return [answering, working, shut];
	}

	// The groups are reloaded rather than patched in place: accepting one
	// Offer supersedes every other open Offer on the same Engagement, and
	// those are rows this page may well be showing.
	async function handleDecide(offerId: string, action: OfferAnswer, reason?: string) {
		const decision = await decideOffer(apiFetchWithSession, page.params.practiceId!, offerId, action, reason);
		// In place: the decision went through, so the page stays drawn and
		// a failed re-read is said above it.
		await inbox.refresh(readInbox, LOAD_FAILURE);
		return decision;
	}

	let outcome = $state<DecisionOutcome>();

	const session = $derived((page.data as { session: PracticeSession }).session);
	const isAlone = $derived(
		inbox.state.status === 'loaded' && [toAnswer, work, closed].every((list) => list.items.length === 0) && !hasOtherStaff(session)
	);

	const engagementHref = (engagementId: string) =>
		resolve('/practices/[practiceId]/engagements/[engagementId]', {
			practiceId: page.params.practiceId!,
			engagementId
		});

	onMount(() => inbox.load(readInbox, LOAD_FAILURE));
</script>


{#snippet content()}
	{#if inbox.state.status === 'failed'}
		<Notice message={inbox.state.message} variant="error" />
	{:else if isAlone}
		<Text text="No one else is on Staff here, so there are no offers." />
		<Link href={resolve('/practices/[practiceId]', { practiceId: page.params.practiceId! })} label="Back to Overview" />
	{:else if inbox.state.status === 'loaded'}
		{#if inbox.refreshError}
			<Notice message={inbox.refreshError} variant="error" />
		{/if}
		<OfferGroups
			{toAnswer}
			{work}
			{closed}
			onDecide={handleDecide}
			practiceName={session.practiceName}
			timeZone={practiceTimeZone()}
			{engagementHref}
			bind:outcome
		/>
	{:else}
		<Skeleton variant="text" lines={3} label="Loading your offers" />
	{/if}
{/snippet}

<ListPage title="Your offers" {content} />
