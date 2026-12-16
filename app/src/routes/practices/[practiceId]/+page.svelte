<script lang="ts">
	/*
	 * The Practice landing page -- archetype B, on `OverviewHub` (#423,
	 * ADR-0018).
	 *
	 * It used to be an `<h1>` and eight bare links, which is the abandon
	 * point `docs/journeys/evaluator-doula.md` names: "Six of the seven are
	 * administration. The words 'birth plan' and 'visit' do not appear."
	 * Those links are chrome, and chrome now lives in
	 * `practices/+layout.svelte` until #452 builds the real shell, so this
	 * page is free to answer "what needs me today" instead.
	 */
	import { onMount } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { resolve } from '$app/paths';
	import { apiFetch, apiFetchWithSession } from '#lib/api.js';
	import {
		isHomeScreenRequiredForPush,
		practicePushSubscriptionsPath,
		registerPushSubscription
	} from '#lib/pushRegistration.js';
	import { decideOffer, isOpen, type DecisionOutcome } from '#lib/offer.js';
	import {
		closeSecondFactorRecommendation,
		isConnectCardShown,
		isNoDoulaBlockShown,
		isRequestBlockShown,
		isRosterBlockShown,
		isTonightBlockShown,
		loadPracticeLanding,
		loadWaitingOnReplyPage,
		type ConnectHealth,
		type NoDoulaHealth,
		type NoDoulaItem,
		type PracticeLanding,
		type RequestHealth,
		type RosterHealth,
		type TonightHealth,
		type WaitingOnReply
	} from '#lib/practiceLanding.js';
	import { CONNECT_STATUS_BADGES } from '#lib/payments.js';
	import {
		EVERY_ROLE_SENTENCE,
		hasEveryRole,
		isAmbientContractor,
		hasOtherStaff,
		isDoula,
		isOwner,
		isOwnerOrAdmin
	} from '#lib/roles.js';
	import { PaginatedList } from '#lib/paginatedList.svelte.js';
	import {
		dateLine,
		isBillingNeedsShown,
		rejectionLine,
		taskLine,
		type BillingNeeds
	} from '#lib/billingNeeds.js';
	import {
		loadMyRequests,
		markMyRequestsSeen,
		myRequestLine,
		type MyRequest
	} from '#lib/engagementRequest.js';
	import { startHref } from './clients/new/intake.js';
	import {
		datedWaitingHref,
		datedWaitingLabel,
		isWaitingLineShown,
		undatedWaitingLabel,
		waitingEngagementLabel,
		type WaitingVisits
	} from '#lib/waitingVisits.js';
	import {
		activityFeedText,
		activityIcon,
		loadPracticeActivityPage,
		RECENT_ACTIVITY_ROWS,
		type ActivityEntry
	} from '#lib/activityLedger.js';
	import { formatActivityTimestamp, hasClockTime } from '#lib/dates.js';
	import { practiceZoneNote } from '#lib/practiceZone.js';
	import { takeOutcome } from '#lib/outcome.js';
	import type { PracticeSession } from './+layout.js';
	import OfferInbox from '#lib/components/organisms/OfferInbox.svelte';
	import OverviewHub from '#lib/components/templates/OverviewHub.svelte';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import SecondFactorRecommendation from '#lib/components/molecules/SecondFactorRecommendation.svelte';
	import DataTable from '#lib/components/organisms/DataTable.svelte';
	import ActivityLog from '#lib/components/molecules/ActivityLog.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import SummaryList, { type SummaryListRow } from '#lib/components/molecules/SummaryList.svelte';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';

	// The page's read: the landing blocks, with the two lists beside them
	// (below). Only the blocks can fail the page; a list says its own
	// failure in its own place.
	const landingRead = new PageRead<PracticeLanding>();
	const landing = $derived(landingRead.value);

	// What the act that sent her here did (#1710): creating the Practice
	// at signup (#2182), or agreeing to a changed Terms of Service or
	// Privacy Policy (#1549). Read once,
	// while the page renders, so a reload says nothing.
	const outcome = takeOutcome(page.url);

	// #486's Recent-activity feed, bounded by #2006: the newest few rows of
	// the feed's first page, and a link to the whole ledger on its own
	// screen. At 390px the whole page of rows stacked to 6,250px, and the
	// brief puts the ledger low on every page it appears on -- it is not
	// what a person comes to the Overview for. Eight is the drawing's
	// (`RECENT_ACTIVITY_ROWS`, shared with the Engagement page, #2105).
	let recentActivity = $state<ActivityEntry[]>([]);
	let activityError = $state('');

	// #455's roll-up: cursor-paginated on its own, unlike the one-shot
	// blocks loadPracticeLanding already merges into `landing` -- the same
	// reasoning as `activity` above.
	const waitingOnReply = new PaginatedList<WaitingOnReply>({
		first: { items: [], hasMore: false },
		loadPage: (cursor) => loadWaitingOnReplyPage(apiFetchWithSession, page.params.practiceId!, cursor),
		failureMessage: 'Failed to load more Clients waiting on a reply'
	});
	let waitingOnReplyError = $state('');

	// #2245, the Staff sibling of #2218: both lists start empty, so drawn
	// before their reads answer they said nothing had happened and nobody
	// was waiting. The page stays on its loading state until both have
	// answered, as Your care does (#2218), so neither empty line paints
	// before the data and no row arriving later moves the cards under it
	// (ADR-0020). The three reads run side by side, so the page waits for
	// the slowest, not their sum; the blocks' failure does not wait.

	// Resolved once by practices/[practiceId]/+layout.ts (#835), not a
	// fetch of loadPracticeLanding's own -- the Membership its roles are
	// read off.
	const session = $derived((page.data as { session: PracticeSession }).session);

	// The empty Practice's sentence about Credits (#1612): with the
	// balance where she may read it and the read worked, without it
	// otherwise.
	const creditSentence = $derived(
		landing?.credit && landing.credit !== 'unavailable'
			? `Adding a Client is free. Starting work with a Client uses 1 Credit, and this Practice has ${landing.credit.count}.`
			: "Adding a Client is free. Starting work with a Client uses 1 of the Practice's Credits."
	);

	// #3157: the Doula's own Requests. An Owner or an Admin decides a
	// Request she makes in the same act, and a contractor cannot make one
	// (ADR-0017), so only a Staff member who asks and waits is drawn it.
	let myRequests = $state<MyRequest[]>([]);
	let hasMoreMyRequests = $state(false);
	let myRequestsError = $state('');
	const isMyRequestsRead = $derived(!isOwnerOrAdmin(session) && !isAmbientContractor(session));

	async function loadMyRequestsBlock() {
		if (!isMyRequestsRead) return;
		try {
			const read = await loadMyRequests(apiFetchWithSession, page.params.practiceId!);
			myRequests = read.items;
			hasMoreMyRequests = read.hasMore;
			// Best effort, and not an act: it keeps the marks from showing
			// again on the next visit and writes no Activity row.
			void markMyRequestsSeen(apiFetch, page.params.practiceId!, read.items).catch(() => {});
		} catch (error_) {
			myRequestsError = error_ instanceof Error ? error_.message : 'Failed to load your requests';
		}
	}

	async function readLanding(): Promise<PracticeLanding> {
		const [loaded] = await Promise.all([
			loadPracticeLanding(apiFetchWithSession, page.params.practiceId!, session),
			loadActivity(),
			loadWaitingOnReply(),
			loadMyRequestsBlock()
		]);
		return loaded;
	}

	const clientHref = (clientId: string) =>
		resolve('/practices/[practiceId]/clients/[clientId]', { practiceId: page.params.practiceId!, clientId });

	async function loadActivity() {
		try {
			const first = await loadPracticeActivityPage(apiFetchWithSession, page.params.practiceId!, '');
			recentActivity = first.items.slice(0, RECENT_ACTIVITY_ROWS);
		} catch (error_) {
			activityError = error_ instanceof Error ? error_.message : 'Failed to load activity';
		}
	}

	async function loadWaitingOnReply() {
		try {
			waitingOnReply.reset(await loadWaitingOnReplyPage(apiFetchWithSession, page.params.practiceId!, ''));
		} catch (error_) {
			waitingOnReplyError =
				error_ instanceof Error ? error_.message : 'Failed to load Clients waiting on a reply';
		}
	}

	let isHomeScreenRequired = $state(false);

	onMount(async () => {
		isHomeScreenRequired = isHomeScreenRequiredForPush();
		await landingRead.load(readLanding, 'Failed to load your Practice');

		// Fire-and-forget: #61's "once per device after login" push
		// registration is best-effort and must never block landing on the
		// Practice page, or navigate the page away, on any failure (see
		// pushRegistration.ts's doc comment) -- apiFetch, not
		// apiFetchWithSession, since that helper's own 401 handling would
		// sign the person out and redirect on a failure this call is
		// supposed to swallow silently.
		void registerPushSubscription(
			practicePushSubscriptionsPath(page.params.practiceId!),
			apiFetch
		);
	});

	// #1533: the close is the BFF's to keep, so it holds on every device.
	// The control is gone once it works, so focus goes to the start of the
	// main content rather than falling to the document.
	async function closeRecommendation() {
		await closeSecondFactorRecommendation(apiFetchWithSession, page.params.practiceId!);
		landing!.secondFactorRecommended = false;
		document.querySelector<HTMLElement>('#main')?.focus();
	}

	// The whole hub is reloaded rather than the one Offer patched out:
	// accepting an Offer supersedes every other open Offer on the same
	// Engagement, and it can spend a credit, so the other blocks are stale too.
	async function handleDecide(offerId: string, action: 'accept' | 'decline') {
		const decision = await decideOffer(apiFetchWithSession, page.params.practiceId!, offerId, action);
		// A re-read in place: the decision went through, so a failure to
		// read the hub back is said beside the Offers, not in place of the
		// hub.
		await landingRead.refresh(
			() => loadPracticeLanding(apiFetchWithSession, page.params.practiceId!, session),
			'Failed to load your Practice'
		);
		return decision;
	}

	let offerOutcome = $state<DecisionOutcome>();

	const offerEngagementHref = (engagementId: string) =>
		resolve('/practices/[practiceId]/engagements/[engagementId]', {
			practiceId: page.params.practiceId!,
			engagementId
		});

	// #455: the roll-up of Engagements whose thread's latest Message came
	// from the Client. rowHref makes the Client's own name (accessor's
	// first column) the link through to that Engagement's detail page,
	// where the thread already renders -- DataTable's own treatment,
	// matching invoices/+page.svelte's engagementHref.
	function waitingOnReplyEngagementHref(item: WaitingOnReply): string {
		return resolve('/practices/[practiceId]/engagements/[engagementId]', {
			practiceId: page.params.practiceId!,
			engagementId: item.engagementId
		});
	}

	const waitingOnReplyColumns = [
		{ label: 'Client', accessor: (item: WaitingOnReply) => item.clientName },
		{
			label: 'Last message',
			accessor: (item: WaitingOnReply) => formatActivityTimestamp(item.lastMessageAt, session.timezone),
			variant: 'meta' as const,
			datetimeAccessor: (item: WaitingOnReply) => item.lastMessageAt
		}
	];

	// The words of the Getting paid card with no Stripe account (#1589).
	// An Owner can connect Stripe, so hers asks; an Admin cannot
	// (ADR-0035), so hers says who can. The last sentence is left out once
	// the Practice has chosen Stripe: it answered the question.
	const ownerAskStart =
		'Clients cannot pay you by card yet. To take card payments, connect Stripe. It takes about fifteen minutes, and then Stripe reviews your details.';
	const ownerAskEnd = 'If you collect payment yourself, you do not need Stripe.';
	const adminAsk = 'Clients cannot pay this Practice by card yet. A Practice Owner has to connect Stripe.';

	const isPracticeOwner = $derived(isOwner(session));

	const isOfferInboxShown = $derived(isDoula(session) && (hasOtherStaff(session) || (landing?.hasOffers ?? false)));

	const zoneNote = $derived(
		practiceZoneNote(
			(isDoula(session) && (landing?.openOffers.some((offer) => isOpen(offer)) ?? false)) ||
				waitingOnReply.items.some((item) => hasClockTime(item.lastMessageAt)) ||
				recentActivity.length > 0
		)
	);

	function names(list: string[]): string {
		return list.length <= 1 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;
	}

	function tonightRows(tonight: TonightHealth): SummaryListRow[] {
		const rows: SummaryListRow[] = [{ label: 'Free', value: names(tonight.free) || 'Nobody' }];
		if (tonight.uncovered.length > 0) rows.push({ label: 'Needs cover', value: names(tonight.uncovered) });
		if (tonight.onCall.length === 0) rows.push({ label: 'On call', value: 'No birth tonight' });
		for (const doula of tonight.onCall) {
			rows.push({ label: doula.name, value: `On call for ${names(doula.clients)}` });
		}
		if (tonight.away.length > 0) rows.push({ label: 'Cannot be reached', value: names(tonight.away) });
		return rows;
	}

	function declinedHref(item: NoDoulaItem): string {
		const engagement = resolve('/practices/[practiceId]/engagements/[engagementId]', {
			practiceId: page.params.practiceId!,
			engagementId: item.engagementId
		});
		return `${engagement}#offers`;
	}

	function declinedLine(item: NoDoulaItem): string {
		return `${item.clientName}, ${item.kind === 'postpartum' ? 'postpartum' : 'birth'}: ${item.name} ${item.reason === 'declined' ? 'declined' : 'was taken off'}`;
	}

	function notConnectedWords(connect: ConnectHealth): string {
		if (!isPracticeOwner) return adminAsk;
		return connect.billingMode === 'stripe' ? ownerAskStart : `${ownerAskStart} ${ownerAskEnd}`;
	}
</script>

{#snippet offerInbox()}
	<Heading level={2} variant="section" text="Offers awaiting your answer" />
	<Text
		text="Work you have been offered. Accepting puts you on the birth; declining is final for that offer."
		tone="variant"
	/>
	<OfferInbox
		offers={landing!.openOffers}
		onDecide={handleDecide}
		practiceName={session.practiceName}
		timeZone={session.timezone}
		engagementHref={offerEngagementHref}
		bind:outcome={offerOutcome}
	/>
	{#if landingRead.refreshError}
		<Notice variant="error" message={landingRead.refreshError} />
	{/if}
{/snippet}

{#snippet primary()}
	<!--
		#2234: at 2 a.m. on her phone the Overview is the screen that says
		who is free tonight, with nothing to press, so it adds no decision.
		First in the column (#2571): the notice below it took the whole
		first screen at 390x844, and at 320x640 its short form still did.
	-->
	{#if isHomeScreenRequired}
		<Notice
			variant="info"
			message="To get notifications on this device, add DoulaCloud to your Home Screen: tap Share, then Add to Home Screen. Safari only sends notifications to apps on your Home Screen."
		/>
	{/if}
	{#if isTonightBlockShown(landing!.tonight)}{@render tonightBlock(landing!.tonight)}{/if}
	{#if isWaitingLineShown(landing!.waiting)}{@render waitingBlock(landing!.waiting)}{/if}
	<!--
		#1533: after who is free tonight, before the rest of her work. Only
		in `primary`, which the empty Practice never draws (ADR-0048); the
		BFF also says no before First Value.
	-->
	{#if landing!.secondFactorRecommended}
		<SecondFactorRecommendation
			returnTo={resolve('/practices/[practiceId]', { practiceId: page.params.practiceId! })}
			onClose={closeRecommendation}
		/>
	{/if}
	<!-- An Offer goes to a Doula (#2141): a Staff member without the role
	     can never be offered work, so an inbox that could only ever say
	     "You have no offers." is not drawn for her. -->
	{#if zoneNote}
		<Text text={zoneNote} tone="muted" />
	{/if}
	{#if isOfferInboxShown}{@render offerInbox()}{/if}
	{#if myRequestsError || myRequests.length > 0}{@render yourRequestsBlock()}{/if}

	<!--
		#455: computed from thread authorship (the latest Message on the
		thread came from the Client), not read state -- ADR-0028 (#454)
		settled that there is no notification bell, and read state is
		inherently per-person while this roll-up is Practice-scoped. "Who is
		waiting on me" belongs beside Offers: both answer "what needs me
		today", for any Staff role.
	-->
	<Heading level={2} variant="section" text="Clients waiting on a reply" />
	<!-- #2245: a failed read says so in place of the list, never above
		an empty one that says nobody is waiting. -->
	{#if waitingOnReplyError}
		<Notice variant="error" message={waitingOnReplyError} />
	{:else}
		<div class="waiting-table">
			<DataTable
				columns={waitingOnReplyColumns}
				rows={waitingOnReply.items}
				rowHref={waitingOnReplyEngagementHref}
				hasMore={waitingOnReply.hasMore}
				onLoadMore={() => waitingOnReply.loadMore()}
				isLoadingMore={waitingOnReply.isLoadingMore}
				loadMoreError={waitingOnReply.loadMoreError}
				emptyMessage="Nobody is waiting on a reply."
			/>
		</div>
	{/if}

	<!--
		#2228: what else needs her, each block only where it asks something
		of her, so on a quiet day the page holds the work and the way out of
		it. These used to sit in a rail beside the column, with a Credits
		block and a roster that only repeated the top bar; in the column
		they need no space held for them while the page loads.
	-->
	{#if isRequestBlockShown(landing!.requests)}{@render requestBlock(landing!.requests)}{/if}
	{#if isRequestBlockShown(landing!.consultationRequests)}
		{@render consultationBlock(landing!.consultationRequests)}
	{/if}
	{#if isNoDoulaBlockShown(landing!.declined)}{@render declinedBlock(landing!.declined)}{/if}
	{#if isBillingNeedsShown(landing!.billingNeeds)}{@render billingNeedsBlock(landing!.billingNeeds)}{/if}
	{#if isConnectCardShown(landing!.connect)}{@render connectBlock(landing!.connect)}{/if}
	{#if isRosterBlockShown(landing!.roster)}{@render rosterBlock(landing!.roster)}{/if}
{/snippet}

<!--
	#3157: what became of the work she asked to start. Waiting first, then
	each decision from the last thirty days, a new one marked. Each Client
	is one link to the record. No notification carries a decision (ADR-0038:
	a state change the reader will see on the screen she already goes to
	notifies nobody), so this is where she learns it.
-->
{#snippet yourRequestsBlock()}
	<section>
		<stack-l space="var(--space-3)">
			<Heading level={2} variant="section" text="Your requests" />
			{#if myRequestsError}
				<Notice variant="error" message={myRequestsError} />
			{:else}
				<ul class="declined-list">
					{#each myRequests as item (item.requestId)}
						<li>
							<stack-l space="var(--space-1)">
								<cluster-l space="var(--space-3)" align="center">
									<Link href={clientHref(item.clientId)} label={item.clientName} variant="secondary" />
									{#if item.isNew}<Badge label="New" variant="accent" />{/if}
								</cluster-l>
								<Text text={myRequestLine(item, session.timezone)} tone="variant" />
								{#if item.reason}<Text text={`Reason: ${item.reason}`} tone="variant" />{/if}
							</stack-l>
						</li>
					{/each}
				</ul>
				{#if hasMoreMyRequests}
					<Text text="Showing the first {myRequests.length} requests." tone="muted" />
				{/if}
			{/if}
		</stack-l>
	</section>
{/snippet}

{#snippet tonightBlock(tonight: TonightHealth | 'unavailable')}
	<section>
		<stack-l space="var(--space-3)">
			<Heading level={2} variant="section" text="Who is free tonight" />
			{#if tonight === 'unavailable'}
				<Text text="Could not load who is on call just now." tone="muted" />
			{:else}
				<SummaryList rows={tonightRows(tonight)} />
			{/if}
		</stack-l>
	</section>
{/snippet}

{#snippet waitingBlock(waiting: WaitingVisits | 'unavailable')}
	<section>
		<stack-l space="var(--space-3)">
			<Heading level={2} variant="section" text="Visits that need a new Doula" />
			{#if waiting === 'unavailable'}
				<Text text="Could not load the Visits that need a new Doula just now." tone="muted" />
			{:else}
				{#if waiting.datedCount > 0}
					<Link
						href={datedWaitingHref(
							resolve('/practices/[practiceId]/schedule', { practiceId: page.params.practiceId! }),
							waiting,
							new Date(),
							session.timezone
						)}
						label={datedWaitingLabel(waiting)}
						variant="secondary"
					/>
				{/if}
				{#if waiting.undatedCount > 0}
					<Text text={`${undatedWaitingLabel(waiting)}:`} tone="variant" />
					<ul class="declined-list">
						{#each waiting.items as item (item.engagementId)}
							<li>
								<Link
									href={offerEngagementHref(item.engagementId)}
									label={waitingEngagementLabel(item)}
									variant="secondary"
								/>
							</li>
						{/each}
					</ul>
					{#if waiting.hasMore}
						<Text text="Showing the first {waiting.items.length} Clients." tone="muted" />
					{/if}
				{/if}
			{/if}
		</stack-l>
	</section>
{/snippet}

{#snippet rosterBlock(roster: RosterHealth | 'unavailable')}
	<section>
		<stack-l space="var(--space-3)">
			<Heading level={2} variant="section" text="Your people" />
			{#if roster === 'unavailable'}
				<Text text="Could not load the roster just now." tone="muted" />
			{:else}
				<SummaryList
					rows={[
						{ label: 'Members', value: String(roster.members) },
						{ label: 'Invitations pending', value: String(roster.pendingInvitations) }
					]}
				/>
				<!-- A cluster, not two stack children: `stack-l` spaces with
				     `margin-block-start`, which an inline Badge and an inline
				     Link ignore, so they would share a line with a single space
				     between them. Drawn only with an expired invitation
				     (#2228), the one thing this block asks of her. -->
				<cluster-l space="var(--space-3)" align="center">
					<Badge
						label={`${roster.expiredInvitations} invitation${roster.expiredInvitations === 1 ? '' : 's'} expired`}
						variant="warning"
					/>
					<Link
						href={resolve('/practices/[practiceId]/staff', { practiceId: page.params.practiceId! })}
						label="Manage staff"
						variant="secondary"
					/>
				</cluster-l>
			{/if}
		</stack-l>
	</section>
{/snippet}

<!--
	Where a stopped Doula becomes visible (#503). ADR-0017: a pending
	Request stops her from doing any work at all, so the hub whose question
	is "what needs me today" has to answer with it. The block counts and
	hands off -- the decision itself is made on the inbox, one click on.
	Drawn only where a Request waits (#2228; #2032 had already taken away
	the link to an empty inbox).
-->
{#snippet consultationBlock(requests: RequestHealth | 'unavailable')}
	<section>
		<stack-l space="var(--space-3)">
			<Heading level={2} variant="section" text="Consultation requests waiting" />
			{#if requests === 'unavailable'}
				<Text text="Could not load consultation requests just now." tone="muted" />
			{:else}
				<cluster-l space="var(--space-3)" align="center">
					<Badge label={`${requests.count}${requests.hasMore ? '+' : ''} to answer`} variant="accent" />
					<Link
						href={resolve('/practices/[practiceId]/consultation-requests', {
							practiceId: page.params.practiceId!
						})}
						label="Read consultation requests"
						variant="secondary"
					/>
				</cluster-l>
			{/if}
		</stack-l>
	</section>
{/snippet}

{#snippet requestBlock(requests: RequestHealth | 'unavailable')}
	<section>
		<stack-l space="var(--space-3)">
			<Heading level={2} variant="section" text="Requests awaiting approval" />
			{#if requests === 'unavailable'}
				<Text text="Could not load pending requests just now." tone="muted" />
			{:else}
				<cluster-l space="var(--space-3)" align="center">
					<Badge label={`${requests.count}${requests.hasMore ? '+' : ''} waiting`} variant="accent" />
					<Link
						href={resolve('/practices/[practiceId]/engagement-requests', {
							practiceId: page.params.practiceId!
						})}
						label="Review requests"
						variant="secondary"
					/>
				</cluster-l>
			{/if}
		</stack-l>
	</section>
{/snippet}

<!--
	#2508: a decline mails nobody, so it is read here, by every Owner and
	Admin, while the work still has no Doula and no open Offer. Each line
	opens that Engagement's Offers; the list is one decision.
-->
{#snippet declinedBlock(declined: NoDoulaHealth | 'unavailable')}
	<section>
		<stack-l space="var(--space-3)">
			<Heading level={2} variant="section" text="No Doula yet" />
			{#if declined === 'unavailable'}
				<Text text="Could not load the work without a Doula just now." tone="muted" />
			{:else}
				<Text text="Nobody has this work now, and no Offer is open." tone="variant" />
				<ul class="declined-list">
					{#each declined.items as item (item.id)}
						<li>
							<Link href={declinedHref(item)} label={declinedLine(item)} variant="secondary" />
						</li>
					{/each}
				</ul>
				{#if declined.hasMore}
					<Text text="Showing the newest {declined.items.length}." tone="muted" />
				{/if}
			{/if}
		</stack-l>
	</section>
{/snippet}

<!--
	#3471: derived on every read, so a task closed or a date changed is gone
	at the next load. Each line opens the place the work is done.
-->
{#snippet billingNeedsBlock(needs: BillingNeeds | 'unavailable')}
	<section>
		<stack-l space="var(--space-3)">
			<Heading level={2} variant="section" text="Billing needs you" />
			{#if needs === 'unavailable'}
				<Text text="Could not load what billing needs just now." tone="muted" />
			{:else}
				<ul class="declined-list">
					{#each needs.tasks as task (task.id)}
						<li>
							<Link
								href={resolve('/practices/[practiceId]/enrollment-tasks/[taskId]', {
									practiceId: page.params.practiceId!,
									taskId: task.id
								})}
								label={taskLine(task)}
								variant="secondary"
							/>
						</li>
					{/each}
					{#each needs.rejections as rejection (rejection.id)}
						<li>
							<Link
								href={resolve('/practices/[practiceId]/settings/billing-setup', {
									practiceId: page.params.practiceId!
								})}
								label={rejectionLine(rejection)}
								variant="secondary"
							/>
						</li>
					{/each}
					{#each needs.dates as date (`${date.kind}-${date.staffId}-${date.payerName}`)}
						<li>
							<Link
								href={resolve('/practices/[practiceId]/staff/[staffId]/program-enrollments', {
									practiceId: page.params.practiceId!,
									staffId: date.staffId
								})}
								label={dateLine(date)}
								variant="secondary"
							/>
						</li>
					{/each}
				</ul>
			{/if}
		</stack-l>
	</section>
{/snippet}

{#snippet connectBlock(connect: ConnectHealth | 'unavailable')}
	<section>
		<stack-l space="var(--space-3)">
			<Heading level={2} variant="section" text="Getting paid" />
			{#if connect === 'unavailable'}
				<Text text="Could not load your Stripe status just now." tone="muted" />
			{:else if connect.status === 'not_connected'}
				<Text text={notConnectedWords(connect)} />
				<Link
					href={resolve('/practices/[practiceId]/settings/payments', {
						practiceId: page.params.practiceId!
					})}
					label={isPracticeOwner ?'Set up card payments' : 'Getting paid'}
					variant={isPracticeOwner ? 'start' : 'secondary'}
				/>
			{:else}
				{#if connect.requirementsDue.length > 0}
					<Text
						text={`Stripe is waiting on ${connect.requirementsDue.length} more detail${connect.requirementsDue.length === 1 ? '' : 's'}.`}
						tone="variant"
					/>
				{/if}
				<cluster-l space="var(--space-3)" align="center">
					<Badge
						label={CONNECT_STATUS_BADGES[connect.status].label}
						variant={CONNECT_STATUS_BADGES[connect.status].variant}
					/>
					<Link
						href={resolve('/practices/[practiceId]/settings/payments', {
							practiceId: page.params.practiceId!
						})}
						label="Getting paid"
						variant="secondary"
					/>
				</cluster-l>
			{/if}
		</stack-l>
	</section>
{/snippet}

<!--
	#486 AC1/AC3: the practice-wide feed, gated per row by #485's
	activitygate and rendered here with the brief's own ledger treatment --
	a meta date column, the event in body text, the actor muted, hairline
	rows, no vertical column rule. Low prominence per the design brief's
	own #433 amendment, which is why it renders through OverviewHub's
	`feed` slot rather than inside `primary`.
-->
{#snippet activityFeed()}
	<section>
		<stack-l space="var(--space-3)">
			<Heading level={2} variant="card" text="Recent activity" />
			<!-- #2245: in place of the list, never above an empty one. -->
			{#if activityError}
				<Notice variant="error" message={activityError} />
			{:else}
				{#if recentActivity.length === 0}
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
				{/if}
			{/if}
			{#if recentActivity.length > 0}
				<Link
					href={resolve('/practices/[practiceId]/activity', { practiceId: page.params.practiceId! })}
					label="See all activity"
					variant="secondary"
				/>
			{/if}
		</stack-l>
	</section>
{/snippet}

{#snippet empty()}
	<!--
		The zero-Client state is the reason ADR-0018 makes `empty` a required
		prop. It names the work rather than the filing cabinet, and it offers
		one action, not a menu -- a menu is what made this page the abandon
		point in the first place.

		The words name nobody as the Doula (#1599). Signup gives a solo Owner
		and an agency Owner the same three roles and nothing asks her which
		she is before this screen, so "your visits" and "between you" were
		untrue for an Owner who attends no births. One set of words is true
		for the two of them.
	-->
	{#if isAmbientContractor(session)}
		<!--
			#2273: a contractor who holds neither Owner nor Admin originates
			nothing (ADR-0017), so the BFF refuses her a Client of her own,
			and the Practice's Credits are not hers to spend. Her empty
			Overview says how work reaches her and draws the Offers that wait
			on her, which an empty hub would otherwise hide: she is the person
			whose work arrives as one.
		-->
		<stack-l space="var(--space-4)">
			<Text
				text="Work at this Practice reaches you as an Offer. Once you accept one, your work with the Client is here."
			/>
			{@render offerInbox()}
		</stack-l>
	{:else}
		<stack-l space="var(--space-4)">
			<!--
				#290, moved here from signup by #2049: the person who set the
				Practice up holds every role, and is told so on the first screen
				she lands on. Only for a person who does: an invited Doula or
				Admin on an empty Practice holds the roles she was given.
			-->
			{#if hasEveryRole(session)}
				<Text text={EVERY_ROLE_SENTENCE} />
			{/if}
			<Text
				text="Nothing is here yet, because no Client is. Add one and this becomes the Client's Birth Plan, the Visits with the Client, and the Contract and Invoices between the Client and your Practice."
			/>
			<!--
				What uses a Credit, and how many the Practice has, said at the
				start point (#1612, GOV.UK's "Start using a service"): its own
				paragraph, before the link. A fact, not a link and not a live
				region, so the screen keeps its one action (ADR-0048). A person
				who cannot read the balance (ADR-0008), or whose read of it
				failed, gets the sentence with no number. No price: the Credits
				screen is the one place that says one (#285).
			-->
			<Text text={creditSentence} />
			<!--
				Straight to the name question, not through the search (#1609,
				ADR-0017's amendment of 2026-10-02). This snippet only shows while
				the Practice holds no Client record, and then the search can find
				nobody: it would be two presses and a screen with no result. The
				collision check at the save still runs. From the first Client on,
				the search is the only door again. `from` sends the name
				question's Back here.
			-->
			<Link href={startHref(page.params.practiceId!, 'overview')} label="Add your first Client" variant="start" />
		</stack-l>
	{/if}
	<!--
		#3177: a new Practice's first Consultation Requests arrive before its
		first Client does, so the count is drawn here too.
	-->
	{#if isRequestBlockShown(landing?.consultationRequests)}
		{@render consultationBlock(landing!.consultationRequests as RequestHealth | 'unavailable')}
	{/if}
{/snippet}

<!--
	The title is the nav item's own name (#2141), the GOV.UK rule that a
	link's words and the page's heading match. It used to welcome her to
	the Practice by name on every visit: a first-visit greeting shown
	forever, which said nothing the top bar's Practice name does not, and
	read "Welcome to Jamie Owner" when signup left the name to default.
-->
<OverviewHub
	title="Overview"
	isEmpty={landing ? !landing.hasClients : false}
	{primary}
	feed={landing ? activityFeed : undefined}
	{empty}
	read={landingRead.frame('Loading your Practice')}
	{outcome}
/>

<style>
	@layer components {
		/* The floors of this hub's two tables (#2063), each lower than
		   `DataTable`'s own 55rem: both sit in the primary column, which is
		   about 840px at a 1280px window, and each is a few short columns.
		   Below its floor a table shows its records; from it, the table.
		   Measured on this route's typical pilot screen (#1981), the
		   activity table's eight rows of the week and the waiting table's
		   one Client. `DataTable.svelte`'s floor comment says why a route
		   can set a floor lower than the component's.

		   Measured 2026-10-26 on macOS/Chromium: the waiting table needs
		   427px of a 456px column and fits from 27rem. Re-measured
		   2026-11-08 on Linux/Chromium, once a table's first column starts
		   at its edge (ADR-0063): it needs 404px of a 410px column and fits
		   from 25.5rem; with Figtree (2026-12-15) it needs 423px and fits from 26.5rem. The activity table's
		   What column wraps since #2112, so its floor is When and Who beside
		   a sentence's longest word: it needs 455px of a 448px column, its
		   cells growing with the column's fluid type, and fits from 28.5rem
		   (it was 48rem with the column unwrapped). */
		.waiting-table {
			container: waiting-table / inline-size;
		}

		.declined-list {
			display: grid;
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-2);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.waiting-table > :global(*) {
			font-size: var(--text-body-size);
			--data-table-table-display: none;
			--data-table-records-display: grid;
		}

		@container waiting-table (min-width: 26.5rem) {
			.waiting-table > :global(*) {
				--data-table-table-display: table;
				--data-table-records-display: none;
			}
		}
	}
</style>
