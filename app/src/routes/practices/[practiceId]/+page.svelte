<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '#lib/appState.svelte.js';
	import { resolve } from '$app/paths';
	import { apiFetch, apiFetchWithSession } from '#lib/api.js';
	import {
		isHomeScreenRequiredForPush
	} from '#lib/pushRegistration.js';
	import { registerStaffDevice } from '#lib/staffPush.js';
	import { decideOffer, decisionOutcome, isOpen, type DecisionOutcome, type OfferAnswer, type OfferDecision } from '#lib/offer.js';
	import OfferInbox from '#lib/components/organisms/OfferInbox.svelte';
	import {
		closeSecondFactorRecommendation,
		isConnectCardShown,
		loadPracticeLanding,
		loadWaitingOnReplyPage,
		type PracticeLanding,
		type WaitingOnReply
	} from '#lib/practiceLanding.js';
	import {
		EVERY_ROLE_SENTENCE,
		hasDoulaChoice,
		hasEveryRole,
		isAmbientContractor,
		isDoula,
		isOwner,
		isOwnerOrAdmin
	} from '#lib/roles.js';
	import { PaginatedList, type CursorPage } from '#lib/paginatedList.svelte.js';
	import {
		loadMyRequests,
		markMyRequestsSeen,
		type MyRequest
	} from '#lib/engagementRequest.js';
	import { startHref } from './clients/new/intake.js';
	import { datedWaitingHref, datedWaitingLabel } from '#lib/waitingVisits.js';
	import { formatCalendarDayThisYear, hasClockTime } from '#lib/dates.js';
	import { needsFrom, visitRows, NEEDS_SHOWN, type Need } from '#lib/overview.js';
	import { onCallClockOf } from '#lib/onCallClock.js';
	import { practiceZoneNote } from '#lib/practiceZone.js';
	import { takeOutcome } from '#lib/outcome.js';
	import type { PracticeSession } from './+layout.js';
	import OverviewHub from '#lib/components/templates/OverviewHub.svelte';
	import TwoLayer from '#lib/components/templates/TwoLayer.svelte';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { CoveredFold } from '#lib/coveredFold.svelte.js';
	import SecondFactorRecommendation from '#lib/components/molecules/SecondFactorRecommendation.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import ListRow from '#lib/components/molecules/ListRow.svelte';
	import OnCallDoulas from '#lib/components/molecules/OnCallDoulas.svelte';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import IconCircle from '#lib/components/atoms/IconCircle.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import NeedPanel from './NeedPanel.svelte';
	import { VisitRequestList } from '#lib/visitRequestList.svelte.js';
	import { askedWhen } from '#lib/visitRequest.js';

	interface OverviewRead {
		landing: PracticeLanding;
		waitingOnReply?: CursorPage<WaitingOnReply>;
		waitingOnReplyError: string;
		myRequests: MyRequest[];
		myRequestsError: string;
	}

	const overviewRead = new PageRead<OverviewRead>({ hold: 'overview', holdSearch: [] });
	const landing = $derived(overviewRead.value?.landing);

	const outcome = takeOutcome(page.url);

	const waitingOnReply = new PaginatedList<WaitingOnReply>({
		first: { items: [], hasMore: false },
		loadPage: (cursor) => loadWaitingOnReplyPage(apiFetchWithSession, page.params.practiceId!, cursor),
		failureMessage: 'Failed to load more Clients waiting on a reply'
	});
	const waitingOnReplyError = $derived(overviewRead.value?.waitingOnReplyError ?? '');
	$effect.pre(() => {
		const first = overviewRead.value?.waitingOnReply;
		if (first) untrack(() => waitingOnReply.reset(first));
	});

	const session = $derived((page.data as { session: PracticeSession }).session);

	const myRequests = $derived(overviewRead.value?.myRequests ?? []);
	const myRequestsError = $derived(overviewRead.value?.myRequestsError ?? '');
	const isMyRequestsRead = $derived(!isOwnerOrAdmin(session) && !isAmbientContractor(session));

	const failureOf = (error_: unknown, fallback: string) => (error_ instanceof Error ? error_.message : fallback);

	async function readMyRequests(): Promise<Pick<OverviewRead, 'myRequests' | 'myRequestsError'>> {
		if (!isMyRequestsRead) return { myRequests: [], myRequestsError: '' };
		try {
			const read = await loadMyRequests(apiFetchWithSession, page.params.practiceId!);
			void markMyRequestsSeen(apiFetch, page.params.practiceId!, read.items).catch(() => {});
			return { myRequests: read.items, myRequestsError: '' };
		} catch (error_) {
			return { myRequests: [], myRequestsError: failureOf(error_, 'Failed to load your requests') };
		}
	}

	async function readWaitingOnReply(): Promise<Pick<OverviewRead, 'waitingOnReply' | 'waitingOnReplyError'>> {
		try {
			return {
				waitingOnReply: await loadWaitingOnReplyPage(apiFetchWithSession, page.params.practiceId!, ''),
				waitingOnReplyError: ''
			};
		} catch (error_) {
			return { waitingOnReplyError: failureOf(error_, 'Failed to load Clients waiting on a reply') };
		}
	}

	/*
	 * A read behind a held Overview (#3603) that loses a part the held one
	 * had is a failed refresh: the held page stays, said to be out of date,
	 * rather than a row turning into "Could not load".
	 */
	function hasLostSince(fresh: OverviewRead, held: OverviewRead): boolean {
		const blocks = Object.keys(fresh.landing) as (keyof PracticeLanding)[];
		const isBlockLost = blocks.some((key) => fresh.landing[key] === 'unavailable' && held.landing[key] !== 'unavailable');
		const errors = ['waitingOnReplyError', 'myRequestsError'] as const;
		return isBlockLost || errors.some((key) => fresh[key] !== '' && held[key] === '');
	}

	async function readOverview(): Promise<OverviewRead> {
		const held = untrack(() => overviewRead.value);
		const [loaded, waiting, requests] = await Promise.all([
			loadPracticeLanding(apiFetchWithSession, page.params.practiceId!, session),
			readWaitingOnReply(),
			readMyRequests()
		]);
		const read = { landing: loaded, ...waiting, ...requests };
		if (held !== undefined && hasLostSince(read, held)) throw new Error('Failed to load your Practice');
		return read;
	}

	let isHomeScreenRequired = $state(false);

	onMount(async () => {
		isHomeScreenRequired = isHomeScreenRequiredForPush();
		await overviewRead.load(readOverview, 'Failed to load your Practice');
		void registerStaffDevice({ staffId: session.staffId, practiceId: page.params.practiceId! }, apiFetch);
	});

	async function closeRecommendation() {
		await closeSecondFactorRecommendation(apiFetchWithSession, page.params.practiceId!);
		landing!.secondFactorRecommended = false;
		document.querySelector<HTMLElement>('#main')?.focus();
	}

	async function refreshLanding() {
		const held = $state.snapshot(overviewRead.value);
		await overviewRead.refresh(async () => {
			if (held === undefined) return readOverview();
			return { ...held, landing: await loadPracticeLanding(apiFetchWithSession, page.params.practiceId!, session) };
		}, 'Failed to load your Practice');
	}

	const practiceId = $derived(page.params.practiceId!);
	const timeZone = $derived(session.timezone);
	const isOneDoula = $derived(!hasDoulaChoice(session));
	const now = new Date();

	const connectHealth = $derived(
		landing && isConnectCardShown(landing.connect) && landing.connect !== 'unavailable' ? landing.connect : undefined
	);

	const hasFailedReads = $derived(
		landing
			? [
					landing.onCallRoster,
					landing.overdueInvoices,
					landing.unsignedContracts,
					landing.requests,
					landing.consultationRequests,
					landing.declined,
					landing.familyPicks,
					landing.cantDo,
					landing.billingNeeds
				].includes('unavailable') || waitingOnReplyError !== ''
			: false
	);

	let resolvedIds = $state<string[]>([]);
	let resolvedNote = $state('');
	let offerOutcome = $state<DecisionOutcome>();

	const offerNeedId = (offerId: string) => `offer-${offerId}`;
	const openOffers = $derived(
		(landing?.openOffers ?? []).filter((offer) => isOpen(offer) && !resolvedIds.includes(offerNeedId(offer.offerId)))
	);

	const needs = $derived.by<Need[]>(() => {
		if (!landing) return [];
		const list = needsFrom({
			staffId: session.staffId,
			clock: onCallClockOf(session),
			now,
			roster: landing.onCallRoster && landing.onCallRoster !== 'unavailable' ? landing.onCallRoster : undefined,
			noDoula: landing.declined && landing.declined !== 'unavailable' ? landing.declined.items : undefined,
			familyPicks: landing.familyPicks && landing.familyPicks !== 'unavailable' ? landing.familyPicks : undefined,
			cantDo: landing.cantDo && landing.cantDo !== 'unavailable' ? landing.cantDo : undefined,
			messages: waitingOnReply.items,
			invoices: landing.overdueInvoices && landing.overdueInvoices !== 'unavailable' ? landing.overdueInvoices : undefined,
			offers: openOffers,
			requests: landing.requests && landing.requests !== 'unavailable' ? landing.requests.items : undefined,
			consultations:
				landing.consultationRequests && landing.consultationRequests !== 'unavailable'
					? landing.consultationRequests.items
					: undefined,
			contracts: landing.unsignedContracts && landing.unsignedContracts !== 'unavailable' ? landing.unsignedContracts : undefined,
			billing: landing.billingNeeds && landing.billingNeeds !== 'unavailable' ? landing.billingNeeds : undefined,
			connect: connectHealth
				? { status: connectHealth.status, requirementsDue: connectHealth.requirementsDue, isOwner: isOwner(session) }
				: undefined,
			expiredInvitations:
				landing.roster && landing.roster !== 'unavailable' ? landing.roster.expiredInvitations : undefined
		});
		return list.filter((need) => !resolvedIds.includes(need.id));
	});

	let isShowingAllNeeds = $state(false);
	let chosenId = $derived(page.url.searchParams.get('item'));
	const chosenIndex = $derived(needs.findIndex((need) => need.id === chosenId));
	const shownNeeds = $derived(
		isShowingAllNeeds || chosenIndex >= NEEDS_SHOWN ? needs : needs.slice(0, NEEDS_SHOWN)
	);
	const hiddenNeeds = $derived(needs.length - shownNeeds.length);

	const chosen = $derived(needs.find((need) => need.id === chosenId));
	const active = $derived(chosen ?? needs[0]);

	let noteFor = $state('');
	$effect(() => {
		if ((chosenId ?? '') === noteFor) return;
		resolvedNote = '';
		offerOutcome = undefined;
	});

	function itemHref(need: Need): string {
		return `${resolve('/practices/[practiceId]', { practiceId })}?item=${encodeURIComponent(need.id)}`;
	}

	function choose(event: MouseEvent, need: Need) {
		if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		event.preventDefault();
		chosenId = need.id;
		void goto(itemHref(need), { reset: false });
	}

	async function answerOffer(offerId: string, action: OfferAnswer, reason?: string): Promise<OfferDecision> {
		resolvedNote = '';
		offerOutcome = undefined;
		const decision = await decideOffer(apiFetchWithSession, practiceId, offerId, action, reason);
		chosenId = '';
		noteFor = '';
		resolvedIds = [...resolvedIds, offerNeedId(offerId)];
		offerOutcome = decisionOutcome(decision, session.practiceName, offerEngagementHref);
		void goto(resolve('/practices/[practiceId]', { practiceId }), { replace: true, reset: false });
		await refreshLanding();
		return decision;
	}

	async function resolveNeed(id: string, message: string) {
		offerOutcome = undefined;
		const at = Math.max(needs.findIndex((need) => need.id === id), 0);
		if (id.startsWith('cover-')) {
			await refreshLanding();
			if (needs.some((need) => need.id === id)) {
				noteFor = id;
				resolvedNote = message;
				return;
			}
		} else {
			// Removing a Doula can leave the work with none, which is a row of its own.
			if (id.startsWith('pick-') || id.startsWith('cantdo-')) await refreshLanding();
			resolvedIds = [...resolvedIds, id];
		}
		const next = needs.filter((need) => need.id !== id)[at];
		chosenId = next?.id ?? '';
		noteFor = chosenId;
		resolvedNote = message;
		void goto(next ? itemHref(next) : resolve('/practices/[practiceId]', { practiceId }), { reset: false });
		if (!next) document.querySelector<HTMLElement>('#main')?.focus();
	}

	function reminded(contractId: string) {
		offerOutcome = undefined;
		resolvedNote = 'Reminder sent';
		void contractId;
	}

	function requestState(state: string): string {
		if (state === 'pending') return 'Waiting';
		return state === 'approved' ? 'Approved' : 'Refused';
	}

	const NOBODY_ON_CALL = 'Nobody on call';
	const isEmpty = $derived(landing ? !landing.hasClients : false);
	const isFirstRun = $derived(isEmpty && needs.every((need) => need.kind !== 'consultation'));

	const zoneNote = $derived(
		practiceZoneNote(
			(isDoula(session) && openOffers.length > 0) ||
				waitingOnReply.items.some((item) => hasClockTime(item.lastMessageAt))
		)
	);

	const dateLine = $derived(
		new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone }).format(now)
	);

	const onCallNow = $derived.by(() => {
		const roster = landing?.onCallRoster;
		if (!roster || roster === 'unavailable') return [];
		return roster.windows.filter(
			(window) => (window.tonight?.holders.length ?? 0) > 0 && !coveringNeedOf(window.engagementId)
		);
	});

	const visits = $derived.by(() => {
		const read = landing?.nextVisits;
		return read && read !== 'unavailable' ? visitRows(read, timeZone, now, 3) : [];
	});

	const waiting = $derived(landing?.waiting && landing.waiting !== 'unavailable' ? landing.waiting : undefined);
	const hasWaiting = $derived(waiting !== undefined && waiting.total > 0);

	const tonight = $derived(landing?.tonight && landing.tonight !== 'unavailable' ? landing.tonight : undefined);
	const isMe = (staffId: string) => staffId === session.staffId;
	const namesOf = (doulas: readonly { staffId: string; name: string }[]) =>
		doulas
			.toSorted((a, b) => Number(isMe(b.staffId)) - Number(isMe(a.staffId)))
			.map((doula) => (isMe(doula.staffId) ? 'You' : doula.name))
			.join(', ');
	const awayNames = $derived(namesOf(tonight?.away ?? []));
	const freeNames = $derived(namesOf(tonight?.free ?? []));
	const hasBirthsTonight = $derived(tonight !== undefined && tonight.covered.length + tonight.nobody.length > 0);
	const isTonightByBirth = $derived((tonight?.doulas ?? 0) > 1 && (hasBirthsTonight || awayNames !== ''));

	const coverNeedOf = (engagementId: string) =>
		needs.find((need) => need.kind === 'cover' && need.engagementId === engagementId);
	const coveringNeedOf = (engagementId: string) =>
		needs.find((need) => need.kind === 'covering' && need.engagementId === engagementId);
	const coveringTonight = $derived(
		(tonight?.covered ?? []).flatMap(({ row }) => coveringNeedOf(row.engagementId) ?? [])
	);
	const coveredFold = new CoveredFold(
		() => tonight?.covered.filter(({ row }) => !coveringNeedOf(row.engagementId)) ?? []
	);
	const tonightNeedIds = $derived(
		new Set(
			isTonightByBirth
				? [
						...tonight!.nobody.map((row) => coverNeedOf(row.engagementId)?.id),
						...tonight!.covered.map(({ row }) => coveringNeedOf(row.engagementId)?.id)
					]
				: []
		)
	);
	const listedNeeds = $derived(shownNeeds.filter((need) => !tonightNeedIds.has(need.id)));

	const isTonightFirst = $derived(isOwnerOrAdmin(session) && (onCallNow.length > 0 || hasBirthsTonight));

	const offerEngagementHref = (engagementId: string) =>
		resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId });
	const waitingScheduleHref = $derived(
		waiting
			? datedWaitingHref(resolve('/practices/[practiceId]/schedule', { practiceId }))
			: ''
	);
	const visitRequests = new VisitRequestList(
		() => page.params.practiceId!,
		() => (isOwnerOrAdmin(session) ? {} : { staffId: session.staffId })
	);
	$effect(() => {
		void practiceId;
		untrack(() => void visitRequests.read());
	});
	const requestsForYou = $derived(
		isOwnerOrAdmin(session)
			? visitRequests.items.filter((request) => request.doulas.length === 0 || request.doulas.some((doula) => doula.staffId === session.staffId))
			: visitRequests.items
	);
	const hasSection = $derived(
		requestsForYou.length > 0 ||
			onCallNow.length > 0 ||
			isTonightByBirth ||
			hasWaiting ||
			visits.length > 0 ||
			myRequests.length > 0 ||
			myRequestsError !== ''
	);
</script>

{#snippet avatarOf(id?: string)}
	<Avatar size="md" personId={isOneDoula ? id : undefined} />
{/snippet}

{#snippet needRow(need: Need, status: string = need.status, isStatusAttention: boolean = false)}
	<ListRow
		href={itemHref(need)}
		name={need.name}
		{status}
		{isStatusAttention}
		amount={need.amount}
		isAmountOverdue={need.tone === 'overdue'}
		isCurrent={need.id === active?.id}
		onClick={(event) => choose(event, need)}
	>
		{#snippet lead()}
			{#if 'person' in need.lead}
				{@render avatarOf(need.lead.person.id)}
			{:else}
				<IconCircle icon={need.lead.icon} tone={need.tone} />
			{/if}
		{/snippet}
	</ListRow>
{/snippet}

{#snippet panelOf(need: Need)}
	{#key need.id}
		<NeedPanel
			{need}
			{practiceId}
			practiceName={session.practiceName}
			{timeZone}
			{isOneDoula}
			canAct={isOwnerOrAdmin(session)}
			{session}
			connect={connectHealth}
			isFocusedOnAppear={chosenId === need.id}
			onResolved={resolveNeed}
			onReminded={reminded}
			onAnswerOffer={answerOffer}
		/>
	{/key}
{/snippet}

{#snippet pendingIntro()}
	<Text text={dateLine} tone="muted" />
{/snippet}

{#snippet intro()}
	<stack-l space="var(--space-3)">
		<Text text={dateLine} tone="muted" />
		{#if outcome}<Notice variant="status" message={outcome} isFocusedOnAppear />{/if}
		{#if isHomeScreenRequired}
			<Notice
				variant="info"
				message="To get notifications on this device, add DoulaCloud to your Home Screen: tap Share, then Add to Home Screen. Safari only sends notifications to apps on your Home Screen."
			/>
		{/if}
		{#if resolvedNote}<Notice variant="status" message={resolvedNote} />{/if}
		{#if offerOutcome}
			<stack-l space="var(--space-2)">
				<Notice variant="status" message={offerOutcome.message} isFocusedOnAppear />
				{#if offerOutcome.link}<Link href={offerOutcome.link.href} label={offerOutcome.link.label} />{/if}
			</stack-l>
		{/if}
		{#if overviewRead.refreshError}<Notice variant="error" message={overviewRead.refreshError} />{/if}
	</stack-l>
{/snippet}

{#snippet needsBlock()}
{#if listedNeeds.length > 0}
	<section aria-label="Needs you">
		<stack-l space="var(--space-1)">
			<Heading level={2} variant="card" id="needs-you" text="Needs you" />
			<ul>
				{#each listedNeeds as need (need.id)}
					<li>{@render needRow(need)}</li>
				{/each}
			</ul>
			{#if hiddenNeeds > 0}
				<div class="flush"><Button label={`Show ${hiddenNeeds} more`} variant="text" onClick={() => (isShowingAllNeeds = true)} /></div>
			{/if}
			{#if waitingOnReply.hasMore}
				<Button
					label="Show more"
					variant="text"
					loading={waitingOnReply.isLoadingMore}
					onClick={() => waitingOnReply.loadMore()}
				/>
			{/if}
		</stack-l>
	</section>
{/if}
{/snippet}

{#snippet tonightBlock()}
{#if isTonightByBirth}
	<section aria-label="Tonight">
		<stack-l space="var(--space-1)">
			<Heading level={2} variant="card" id="tonight" text="Tonight" />
			<ul bind:this={coveredFold.list}>
				{#each tonight!.nobody as row (row.engagementId)}
					{@const need = coverNeedOf(row.engagementId)}
					<li>
						{#if need}
							{@render needRow(need, need.kind === 'cover' && need.noDoula ? need.status : NOBODY_ON_CALL, true)}
						{:else}
							<ListRow href={`${offerEngagementHref(row.engagementId)}#on-call`} name={row.clientName} status={NOBODY_ON_CALL} isStatusAttention>
								{#snippet lead()}<IconCircle icon="phone-x" tone="attention" />{/snippet}
							</ListRow>
						{/if}
					</li>
				{/each}
				{#each coveringTonight as need (need.id)}
					<li>
						{@render needRow(need)}
					</li>
				{/each}
				{#each coveredFold.shown as { row, holders } (row.engagementId)}
					<li data-covered>
						<ListRow href={`${offerEngagementHref(row.engagementId)}#on-call`} name={row.clientName}>
							{#snippet lead()}<IconCircle icon="phone-call" />{/snippet}
							{#snippet detail()}<OnCallDoulas doulas={holders} readerId={session.staffId} />{/snippet}
						</ListRow>
					</li>
				{/each}
				{#if coveredFold.hidden > 0}
					<li class="flush"><Button label={coveredFold.label} variant="text" onClick={coveredFold.open} /></li>
				{/if}
				{#if awayNames}
					<li>
						<ListRow href={resolve('/practices/[practiceId]/on-call', { practiceId })} name="Doulas away" status={awayNames}>
							{#snippet lead()}<IconCircle icon="phone" />{/snippet}
						</ListRow>
					</li>
				{/if}
				{#if freeNames}
					<li>
						<ListRow href={resolve('/practices/[practiceId]/on-call', { practiceId })} name="Doulas free" status={freeNames}>
							{#snippet lead()}<IconCircle icon="phone" />{/snippet}
						</ListRow>
					</li>
				{/if}
			</ul>
		</stack-l>
	</section>
{:else if onCallNow.length > 0}
	<section aria-label="On call now">
		<stack-l space="var(--space-1)">
			<Heading level={2} variant="card" id="on-call-now" text="On call now" />
			<ul>
				{#each onCallNow as window (window.engagementId)}
					<li>
						<ListRow
							href={offerEngagementHref(window.engagementId)}
							name={window.clientName}
							status={window.dueDate ? `Due ${formatCalendarDayThisYear(window.dueDate, timeZone, now)}` : undefined}
						>
							{#snippet lead()}<IconCircle icon="phone-call" />{/snippet}
						</ListRow>
					</li>
				{/each}
			</ul>
		</stack-l>
	</section>
{/if}
{/snippet}

{#snippet list()}
	<stack-l space="var(--space-group)">
		{#if hasFailedReads}
			<Notice variant="error" message="Some of what needs you could not load." />
		{/if}
		{#if isTonightFirst}{@render tonightBlock()}{/if}
		{@render needsBlock()}
		{#if !isTonightFirst}{@render tonightBlock()}{/if}

		{#if waiting && hasWaiting}
			<section aria-label="Needs a Doula">
				<stack-l space="var(--space-1)">
					<Heading level={2} variant="card" id="needs-a-doula" text="Needs a Doula" />
					<ul>
						{#if waiting.datedCount > 0}
							<li>
								<ListRow href={waitingScheduleHref} name="Schedule" status={datedWaitingLabel(waiting)}>
									{#snippet lead()}<IconCircle icon="calendar-x" tone="attention" />{/snippet}
								</ListRow>
							</li>
						{/if}
						{#each waiting.items as item (item.engagementId)}
							<li>
								<ListRow
									href={offerEngagementHref(item.engagementId)}
									name={item.clientName}
									status={`${item.undatedCount} ${item.undatedCount === 1 ? 'Visit' : 'Visits'}, no date`}
								>
									{#snippet lead()}{@render avatarOf()}{/snippet}
								</ListRow>
							</li>
						{/each}
					</ul>
				</stack-l>
			</section>
		{/if}

		{#if visits.length > 0}
			<section aria-label="Visits">
				<stack-l space="var(--space-1)">
					<Heading level={2} variant="card" id="visits" text="Visits" />
					<ul>
						{#each visits as visit (visit.visitId)}
							<li>
								<ListRow href={offerEngagementHref(visit.engagementId)} name={visit.clientName} status={visit.when}>
									{#snippet lead()}{@render avatarOf(visit.clientId)}{/snippet}
								</ListRow>
							</li>
						{/each}
					</ul>
				</stack-l>
			</section>
		{/if}

		{#if requestsForYou.length > 0}
			<section aria-label="Visit requests">
				<stack-l space="var(--space-1)">
					<Heading level={2} variant="card" id="visit-requests" text="Visit requests" />
					<ul>
						{#each requestsForYou as request (request.id)}
							<li>
								<ListRow
									href={resolve('/practices/[practiceId]/schedule', { practiceId })}
									name={request.clientName}
									status={askedWhen(request)}
								>
									{#snippet lead()}{@render avatarOf(request.clientId)}{/snippet}
								</ListRow>
							</li>
						{/each}
					</ul>
				</stack-l>
			</section>
		{/if}

		{#if myRequestsError || myRequests.length > 0}
			<section aria-label="Your requests">
				<stack-l space="var(--space-1)">
					<Heading level={2} variant="card" id="your-requests" text="Your requests" />
					{#if myRequestsError}
						<Notice variant="error" message={myRequestsError} />
					{:else}
						<ul>
							{#each myRequests as item (item.requestId)}
								<li>
									<ListRow
										href={resolve('/practices/[practiceId]/clients/[clientId]', { practiceId, clientId: item.clientId })}
										name={item.clientName}
										status={requestState(item.state)}
									>
										{#snippet lead()}{@render avatarOf(item.clientId)}{/snippet}
									</ListRow>
								</li>
							{/each}
						</ul>
					{/if}
				</stack-l>
			</section>
		{/if}

		{#if needs.length === 0 && !hasSection}
			<EmptyState message="Nothing needs you." />
		{/if}

		{#if zoneNote}<Text text={zoneNote} tone="muted" />{/if}
		{#if landing?.secondFactorRecommended}
			<SecondFactorRecommendation
				returnTo={resolve('/practices/[practiceId]', { practiceId })}
				onClose={closeRecommendation}
			/>
		{/if}
	</stack-l>
{/snippet}

{#snippet nothingChosen()}
	{#if active}{@render panelOf(active)}{/if}
{/snippet}

{#snippet detail()}
	{#if chosen}{@render panelOf(chosen)}{/if}
{/snippet}

{#snippet startAction()}
	<Link href={startHref(practiceId, 'overview')} label="Add your first Client" variant="start" />
{/snippet}

{#snippet firstRun()}
	<stack-l space="var(--space-4)">
		{#if landing?.secondFactorRecommended}
			<SecondFactorRecommendation
				returnTo={resolve('/practices/[practiceId]', { practiceId })}
				onClose={closeRecommendation}
			/>
		{/if}
		{#if isAmbientContractor(session)}
			<Text text="Work at this Practice reaches you as an Offer. Once you accept one, your work with the Client is here." />
			{#if openOffers.length > 0 || offerOutcome}
				<OfferInbox
					offers={openOffers}
					onDecide={answerOffer}
					practiceName={session.practiceName}
					timeZone={session.timezone}
					engagementHref={offerEngagementHref}
					bind:outcome={offerOutcome}
				/>
			{/if}
		{:else}
			{#if hasEveryRole(session)}
				<Text text={EVERY_ROLE_SENTENCE} />
			{/if}
			<Text
				text="Nothing is here yet, because no Client is. Add one and this becomes the Client's Birth Plan, the Visits with the Client, and the Contract and Invoices between the Client and your Practice."
			/>
			<Text
				text={landing?.credit && landing.credit !== 'unavailable'
					? `Adding a Client is free. Starting work with a Client uses 1 Credit, for a birth or for postpartum care on its own. This Practice has ${landing.credit.count}.`
					: 'Adding a Client is free. Starting work with a Client uses 1 Credit, for a birth or for postpartum care on its own.'}
			/>
		{/if}
	</stack-l>
{/snippet}

{#if isFirstRun}
	<OverviewHub
		title="Overview"
		isEmpty
		primary={firstRun}
		actions={isAmbientContractor(session) ? undefined : startAction}
		empty={firstRun}
		read={overviewRead.frame('Loading your Practice')}
		{outcome}
	/>
{:else}
	<TwoLayer
		title="Overview"
		{intro}
		{pendingIntro}
		{list}
		{detail}
		{nothingChosen}
		hasSelection={chosen !== undefined}
		isEmpty={needs.length === 0 && !hasSection}
		listHref={resolve('/practices/[practiceId]', { practiceId })}
		listLabel="Needs you"
		read={overviewRead.frame('Loading your Practice')}
	/>
{/if}

<style>
	@layer components {
		.flush {
			margin-inline-start: calc(-1 * var(--space-4));
		}

		ul {
			margin: 0;
			padding: 0;
			list-style: none;
		}
	}
</style>
