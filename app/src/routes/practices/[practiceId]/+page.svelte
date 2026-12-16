<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '#lib/appState.svelte.js';
	import { resolve } from '$app/paths';
	import { apiFetch, apiFetchWithSession } from '#lib/api.js';
	import {
		isHomeScreenRequiredForPush,
		practicePushSubscriptionsPath,
		registerPushSubscription
	} from '#lib/pushRegistration.js';
	import { decideOffer, isOpen, type DecisionOutcome } from '#lib/offer.js';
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
	import {
		activityFeedText,
		activityIcon,
		loadPracticeActivityPage,
		RECENT_ACTIVITY_ROWS,
		type ActivityEntry
	} from '#lib/activityLedger.js';
	import { formatCalendarDayThisYear, hasClockTime } from '#lib/dates.js';
	import { needsFrom, nameOnly, visitRows, NEEDS_SHOWN, type Need } from '#lib/overview.js';
	import { practiceZoneNote } from '#lib/practiceZone.js';
	import { takeOutcome } from '#lib/outcome.js';
	import type { PracticeSession } from './+layout.js';
	import OverviewHub from '#lib/components/templates/OverviewHub.svelte';
	import TwoLayer from '#lib/components/templates/TwoLayer.svelte';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import SecondFactorRecommendation from '#lib/components/molecules/SecondFactorRecommendation.svelte';
	import ActivityLog from '#lib/components/molecules/ActivityLog.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import ListRow from '#lib/components/molecules/ListRow.svelte';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import IconCircle from '#lib/components/atoms/IconCircle.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import NeedPanel from './NeedPanel.svelte';

	interface OverviewRead {
		landing: PracticeLanding;
		activity: ActivityEntry[];
		activityError: string;
		waitingOnReply?: CursorPage<WaitingOnReply>;
		waitingOnReplyError: string;
		myRequests: MyRequest[];
		myRequestsError: string;
	}

	const overviewRead = new PageRead<OverviewRead>({ hold: 'overview', holdSearch: [] });
	const landing = $derived(overviewRead.value?.landing);

	const outcome = takeOutcome(page.url);

	const recentActivity = $derived(overviewRead.value?.activity ?? []);
	const activityError = $derived(overviewRead.value?.activityError ?? '');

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

	async function readActivity(): Promise<Pick<OverviewRead, 'activity' | 'activityError'>> {
		try {
			const first = await loadPracticeActivityPage(apiFetchWithSession, page.params.practiceId!, '');
			return { activity: first.items.slice(0, RECENT_ACTIVITY_ROWS), activityError: '' };
		} catch (error_) {
			return { activity: [], activityError: failureOf(error_, 'Failed to load activity') };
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
		const errors = ['activityError', 'waitingOnReplyError', 'myRequestsError'] as const;
		return isBlockLost || errors.some((key) => fresh[key] !== '' && held[key] === '');
	}

	async function readOverview(): Promise<OverviewRead> {
		const held = untrack(() => overviewRead.value);
		const [loaded, activity, waiting, requests] = await Promise.all([
			loadPracticeLanding(apiFetchWithSession, page.params.practiceId!, session),
			readActivity(),
			readWaitingOnReply(),
			readMyRequests()
		]);
		const read = { landing: loaded, ...activity, ...waiting, ...requests };
		if (held !== undefined && hasLostSince(read, held)) throw new Error('Failed to load your Practice');
		return read;
	}

	let isHomeScreenRequired = $state(false);

	onMount(async () => {
		isHomeScreenRequired = isHomeScreenRequiredForPush();
		await overviewRead.load(readOverview, 'Failed to load your Practice');
		void registerPushSubscription(practicePushSubscriptionsPath(page.params.practiceId!), apiFetch);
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

	let offerOutcome = $state<DecisionOutcome>();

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
					landing.billingNeeds
				].includes('unavailable') || waitingOnReplyError !== ''
			: false
	);

	let resolvedIds = $state<string[]>([]);
	let resolvedNote = $state('');

	const needs = $derived.by<Need[]>(() => {
		if (!landing) return [];
		const list = needsFrom({
			staffId: session.staffId,
			timeZone,
			now,
			roster: landing.onCallRoster && landing.onCallRoster !== 'unavailable' ? landing.onCallRoster : undefined,
			noDoula: landing.declined && landing.declined !== 'unavailable' ? landing.declined.items : undefined,
			messages: waitingOnReply.items,
			invoices: landing.overdueInvoices && landing.overdueInvoices !== 'unavailable' ? landing.overdueInvoices : undefined,
			offers: landing.openOffers.filter((offer) => isOpen(offer)),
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
		if ((chosenId ?? '') !== noteFor) resolvedNote = '';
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

	async function resolveNeed(id: string, message: string) {
		const at = Math.max(needs.findIndex((need) => need.id === id), 0);
		if (id.startsWith('cover-')) {
			await refreshLanding();
			if (needs.some((need) => need.id === id)) {
				noteFor = id;
				resolvedNote = message;
				return;
			}
		} else {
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
		resolvedNote = 'Reminder sent';
		void contractId;
	}

	function requestState(state: string): string {
		if (state === 'pending') return 'Waiting';
		return state === 'approved' ? 'Approved' : 'Refused';
	}

	const isEmpty = $derived(landing ? !landing.hasClients : false);
	const isFirstRun = $derived(isEmpty && needs.every((need) => need.kind !== 'consultation'));

	const zoneNote = $derived(
		practiceZoneNote(
			(isDoula(session) && (landing?.openOffers.some((offer) => isOpen(offer)) ?? false)) ||
				waitingOnReply.items.some((item) => hasClockTime(item.lastMessageAt)) ||
				recentActivity.length > 0
		)
	);

	const dateLine = $derived(
		new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone }).format(now)
	);

	const onCallNow = $derived.by(() => {
		const roster = landing?.onCallRoster;
		if (!roster || roster === 'unavailable') return [];
		return roster.windows.filter((window) => (window.tonight?.holders.length ?? 0) > 0);
	});

	const visits = $derived.by(() => {
		const read = landing?.nextVisits;
		return read && read !== 'unavailable' ? visitRows(read, timeZone, now, 3) : [];
	});

	const waiting = $derived(landing?.waiting && landing.waiting !== 'unavailable' ? landing.waiting : undefined);
	const hasWaiting = $derived(waiting !== undefined && waiting.total > 0);

	const tonight = $derived(landing?.tonight && landing.tonight !== 'unavailable' ? landing.tonight : undefined);
	const doulaRows = $derived.by(() => {
		if (!tonight || tonight.doulas < 2) return [];
		return [
			...tonight.onCall.map((doula) => ({ name: doula.name, status: `On call, ${doula.clients.join(', ')}` })),
			...tonight.away
				.filter((name) => tonight.onCall.every((doula) => doula.name !== name))
				.map((name) => ({ name, status: 'Away' }))
		];
	});

	const freeCount = $derived(tonight?.free.length ?? 0);

	const offerEngagementHref = (engagementId: string) =>
		resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId });
	const waitingScheduleHref = $derived(
		waiting
			? datedWaitingHref(resolve('/practices/[practiceId]/schedule', { practiceId }))
			: ''
	);
	const hasSection = $derived(
		onCallNow.length > 0 ||
			doulaRows.length > 0 ||
			hasWaiting ||
			visits.length > 0 ||
			myRequests.length > 0 ||
			myRequestsError !== ''
	);
</script>

{#snippet avatarOf(name: string, id?: string)}
	{@const parts = nameOnly(name)}
	<Avatar firstName={parts.firstName} lastName={parts.lastName} size="md" personId={isOneDoula ? id : undefined} />
{/snippet}

{#snippet needRow(need: Need)}
	<ListRow
		href={itemHref(need)}
		name={need.name}
		status={need.status}
		amount={need.amount}
		isAmountOverdue={need.tone === 'overdue'}
		isCurrent={need.id === active?.id}
		onClick={(event) => choose(event, need)}
	>
		{#snippet lead()}
			{#if 'person' in need.lead}
				{@render avatarOf(need.lead.person.name, need.lead.person.id)}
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
			onDecided={refreshLanding}
			bind:offerOutcome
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
		{#if overviewRead.refreshError}<Notice variant="error" message={overviewRead.refreshError} />{/if}
	</stack-l>
{/snippet}

{#snippet list()}
	<stack-l space="var(--space-group)">
		{#if hasFailedReads}
			<Notice variant="error" message="Some of what needs you could not load." />
		{/if}
		{#if needs.length > 0}
			<section aria-label="Needs you">
				<stack-l space="var(--space-1)">
					<Heading level={2} variant="card" id="needs-you" text="Needs you" />
					<ul>
						{#each shownNeeds as need (need.id)}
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

		{#if doulaRows.length > 0}
			<section aria-label="Tonight">
				<stack-l space="var(--space-1)">
					<Heading level={2} variant="card" id="tonight" text="Tonight" />
					<ul>
						{#each doulaRows as row (row.name)}
							<li>
								<ListRow href={resolve('/practices/[practiceId]/on-call', { practiceId })} name={row.name} status={row.status}>
									{#snippet lead()}{@render avatarOf(row.name)}{/snippet}
								</ListRow>
							</li>
						{/each}
						{#if freeCount > 0}
							<li>
								<ListRow href={resolve('/practices/[practiceId]/on-call', { practiceId })} name="Free" status={`${freeCount} Doulas`}>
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
									{#snippet lead()}{@render avatarOf(item.clientName)}{/snippet}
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
									{#snippet lead()}{@render avatarOf(visit.clientName)}{/snippet}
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
										{#snippet lead()}{@render avatarOf(item.clientName, item.clientId)}{/snippet}
									</ListRow>
								</li>
							{/each}
						</ul>
					{/if}
				</stack-l>
			</section>
		{/if}

		{#if recentActivity.length > 0}
			<section aria-label="Activity">
				<stack-l space="var(--space-1)">
					<Heading level={2} variant="card" id="activity" text="Activity" />
					<ul>
						<li>
							<ListRow
								href={resolve('/practices/[practiceId]/activity', { practiceId })}
								name="Recent activity"
								status={activityFeedText(recentActivity[0]!, timeZone)}
							>
								{#snippet lead()}<IconCircle icon="clock" />{/snippet}
							</ListRow>
						</li>
					</ul>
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
	{#if active}
		{@render panelOf(active)}
	{:else}
		<stack-l space="var(--space-4)">
			<Heading level={2} variant="section" text="Recent activity" />
			{#if activityError}
				<Notice variant="error" message={activityError} />
			{:else if recentActivity.length === 0}
				<EmptyState message="Nothing has happened yet." />
			{:else}
				<ActivityLog
					timeZone={session.timezone}
					lines={recentActivity.map((row) => ({
						at: row.createdAt,
						icon: activityIcon(row.action),
						text: activityFeedText(row, session.timezone),
						who: row.actorName
					}))}
				/>
				<Link href={resolve('/practices/[practiceId]/activity', { practiceId })} label="See all activity" variant="secondary" />
			{/if}
		</stack-l>
	{/if}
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
			{#if landing && landing.openOffers.length > 0}
				<OfferInbox
					offers={landing.openOffers}
					onDecide={async (offerId, action) => {
						const decision = await decideOffer(apiFetchWithSession, practiceId, offerId, action);
						await refreshLanding();
						return decision;
					}}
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
					? `Adding a Client is free. Starting work with a Client uses 1 Credit, and this Practice has ${landing.credit.count}.`
					: "Adding a Client is free. Starting work with a Client uses 1 of the Practice's Credits."}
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
