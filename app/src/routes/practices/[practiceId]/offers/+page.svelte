<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import OfferGroups from './OfferGroups.svelte';
	import PracticeOffers from './PracticeOffers.svelte';
	import { resolve } from '$app/paths';
	import type { PracticeSession } from '../+layout.js';
	import { practiceTimeZone } from '#lib/practiceZone.js';
	import {
		decideOffer,
		loadInboxGroup,
		loadUnansweredWork,
		loadWaitingOffers,
		type DecisionOutcome,
		type Offer,
		type OfferAnswer,
		type OfferGroup,
		type WaitingWork
	} from '#lib/offer.js';
	import type { NoDoulaItem } from '#lib/practiceLanding.js';
	import { PaginatedList, type CursorPage } from '#lib/paginatedList.svelte.js';
	import Text from '#lib/components/atoms/Text.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import { hasOtherStaff, isDoula, isOwnerOrAdmin } from '#lib/roles.js';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import NotificationsOffer from '#lib/components/organisms/NotificationsOffer.svelte';
	import ListPage from '#lib/components/templates/ListPage.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import { PageRead } from '#lib/pageRead.svelte.js';

	// The page's read, one request for each group the reader is shown. A failed
	// first read is said on its own, never over groups that would read as
	// "nothing offered".
	const inbox = new PageRead<(() => void)[]>();
	const LOAD_FAILURE = 'Failed to load offers';

	const session = $derived((page.data as { session: PracticeSession }).session);
	// An Owner or Admin reads what the Practice is waiting on (#4360), and
	// their own Offers to answer and accepted work only where they are a Doula.
	const isPractice = $derived(isOwnerOrAdmin(session));

	function readGroup(group: OfferGroup, cursor?: string) {
		return loadInboxGroup(apiFetchWithSession, page.params.practiceId!, group, cursor);
	}
	const readWaiting = (cursor?: string) => loadWaitingOffers(apiFetchWithSession, page.params.practiceId!, cursor);
	const readUnanswered = (cursor?: string) => loadUnansweredWork(apiFetchWithSession, page.params.practiceId!, cursor);

	function list<T>(loadPage: (cursor?: string) => Promise<CursorPage<T>>) {
		return new PaginatedList<T>({ first: { items: [], hasMore: false }, loadPage, failureMessage: 'Failed to load more offers' });
	}

	const toAnswer = list<Offer>((cursor) => readGroup('to-answer', cursor));
	const work = list<Offer>((cursor) => readGroup('work', cursor));
	const closed = list<Offer>((cursor) => readGroup('closed', cursor));
	const waiting = list<WaitingWork>(readWaiting);
	const unanswered = list<NoDoulaItem>(readUnanswered);

	// The first page of one list, returned as the step that shows it, so no list changes until all have answered.
	async function firstPage<T>(into: PaginatedList<T>, read: () => Promise<CursorPage<T>>): Promise<() => void> {
		const first = await read();
		return () => into.reset(first);
	}

	async function readInbox(): Promise<(() => void)[]> {
		const reads: Promise<() => void>[] = [];
		if (!isPractice || isDoula(session)) {
			reads.push(firstPage(toAnswer, () => readGroup('to-answer')), firstPage(work, () => readGroup('work')));
		}
		if (isPractice) {
			reads.push(firstPage(waiting, readWaiting), firstPage(unanswered, readUnanswered));
		} else {
			reads.push(firstPage(closed, () => readGroup('closed')));
		}
		const shows = await Promise.all(reads);
		for (const show of shows) show();
		return shows;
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

	const hasOwn = $derived(outcome !== undefined || toAnswer.items.length > 0 || work.items.length > 0);
	const isEmpty = $derived([toAnswer, work, closed, waiting, unanswered].every((each) => each.items.length === 0));
	const isAlone = $derived(inbox.state.status === 'loaded' && isEmpty && !hasOtherStaff(session));

	const engagementHref = (engagementId: string) =>
		resolve('/practices/[practiceId]/engagements/[engagementId]', {
			practiceId: page.params.practiceId!,
			engagementId
		});
	const offersHref = (engagementId: string) => `${engagementHref(engagementId)}#offers`;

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
		<stack-l space="var(--space-section)">
			<!-- Nothing a Doula does makes an Offer, so the empty list's one act is to hear of the next one. -->
			{#if !isPractice && isEmpty && !outcome}
				<NotificationsOffer staffId={session.staffId} practiceId={page.params.practiceId!} />
			{/if}
			{#if !isPractice || hasOwn}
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
			{/if}
			{#if isPractice}
				<PracticeOffers {waiting} {unanswered} timeZone={practiceTimeZone()} {offersHref} />
				{#if isEmpty && !outcome}
					<EmptyState message="No offers waiting." />
				{/if}
			{/if}
		</stack-l>
	{:else}
		<Skeleton variant="text" lines={3} label="Loading offers" />
	{/if}
{/snippet}

<ListPage title="Offers" {content} />
