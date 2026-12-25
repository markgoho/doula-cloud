<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { takeChangeFocus } from '#lib/changeFocus.js';
	import { firstName, fullName } from '#lib/personName.js';
	import { hasDoulaChoice, isOwnerOrAdmin } from '#lib/roles.js';
	import {
		ClientReadError,
		loadClientActivityPage,
		type RecordActivityPage,
		loadClientDetail,
		type ClientDetailRead,
		recordOf,
		survivorOf,
		type RecordActivityEntry
	} from '#lib/clientDetail.js';
	import { detailsLinkLabel } from '#lib/clientDetailsJourney.js';
	import { isLive } from '#lib/clientStanding.js';
	import {
		eraseClient,
		finishErasure,
		loadEraseEligibility,
		loadErasureHold,
		recordClientTold,
		type EraseEligibility,
		type ErasureHold
	} from '#lib/clientErasure.js';
	import { formatAddress, formatPhoneNumber } from '#lib/contactDetails.js';
	import { formatInstant, hasClockTime } from '#lib/dates.js';
	import { editMergeDraft } from '#lib/editMergeDraft.svelte.js';
	import { CONNECTION_PROBLEM } from '#lib/formErrors.js';
	import { sendPortalInvite } from '#lib/engagementDetail.js';
	import { hasFailedDelivery } from '#lib/portalInvite.js';
	import { takeOutcome } from '#lib/outcome.js';
	import { isOffline } from '#lib/readWords.js';
	import { practiceTimeZone, practiceZoneNote } from '#lib/practiceZone.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { PaginatedList } from '#lib/paginatedList.svelte.js';
	import { SectionState } from '#lib/sectionState.svelte.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import ActivityEntries from '#lib/components/molecules/ActivityEntries.svelte';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';
	import { entryView, loadClientMoments } from '#lib/activityEntry.js';
	import type { ActivityEntry } from '#lib/activityLedger.js';
	import { kindLabel } from '#lib/engagementRequest.js';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import RecordDetail from '#lib/components/templates/RecordDetail.svelte';
	import FailedRead from '../../FailedRead.svelte';
	import ActivitySection from './ActivitySection.svelte';
	import CareSection from './CareSection.svelte';
	import DetailsSection from './DetailsSection.svelte';
	import EraseSection from './EraseSection.svelte';
	import HeldRecords from './HeldRecords.svelte';
	import NotesSection from './NotesSection.svelte';
	import QuestionsSection from './QuestionsSection.svelte';
	import SealedReads from './SealedReads.svelte';
	import TelehealthConsent from './TelehealthConsent.svelte';
	import WrittenRecommendation from './WrittenRecommendation.svelte';
	import { callHrefOf, erasedContact, isUnderWay, mailHref, type ErasedContact } from './clientSections.js';
	import type { PageProps as PageProperties } from './$types';

	let { data }: { data?: PageProperties['data'] } = $props();
	const session = $derived(data?.session);
	const isOwner = $derived(data?.isOwner ?? false);
	const hasSecondFactor = $derived(data?.hasSecondFactor ?? true);
	const isAdminish = $derived(session ? isOwnerOrAdmin(session) : isOwner);
	const hasDoulaColumn = $derived(hasDoulaChoice(session ?? {}));
	const staffId = $derived(session?.staffId ?? '');
	const practiceId = $derived(page.params.practiceId!);
	const clientId = $derived(page.params.clientId!);

	const outcome = takeOutcome(page.url);
	const focusSlug = takeChangeFocus();
	const saved = outcome && focusSlug ? { slug: focusSlug, message: outcome } : undefined;
	const savedDetails = saved && !saved.slug.startsWith('sections') ? saved : undefined;
	const savedQuestions = saved && !savedDetails ? saved : undefined;

	const detailRead = new PageRead<ClientDetailRead>({ hold: 'client', holdSearch: [] });
	const detail = $derived(recordOf(detailRead.value));
	let isMissing = $state(false);

	const title = $derived(detail ? fullName(detail) : '');
	const name = $derived(detail ? firstName(detail) : '');
	const zone = $derived(practiceTimeZone());
	const isEditable = $derived(detail?.can.changeDetails ?? false);
	const isLiveRecord = $derived(isLive(detail));
	const canStartWork = $derived(Boolean(detail && !detail.erasedAt && detail.can.startWork));
	const newWorkHref = $derived(`/practices/${practiceId}/clients/${clientId}/engagement-requests/new`);

	const activity = new PaginatedList<RecordActivityEntry>({
		first: { items: [], hasMore: false },
		loadPage: async (cursor) => {
			try {
				return await loadClientActivityPage(apiFetchWithSession, page.params.practiceId!, page.params.clientId!, cursor);
			} catch (error) {
				if (error instanceof TypeError) throw error;
				throw new Error('We could not load more Activity.', { cause: error });
			}
		},
		failureMessage: 'We could not load more Activity.'
	});
	const activityLoad = new SectionState<RecordActivityPage | undefined>(undefined);
	const moments = new PageRead<ActivityEntry[]>({ hold: 'client-moments', holdSearch: [] });

	async function loadActivity() {
		void moments.load(() => loadClientMoments(apiFetchWithSession, practiceId, clientId), 'We could not load the latest activity.');
		let drawn = 0;
		await activityLoad.load(
			async () => {
				try {
					return await loadClientActivityPage(apiFetchWithSession, practiceId, clientId, '');
				} catch (error) {
					if (error instanceof TypeError) throw error;
					throw Object.assign(new Error('We could not load the Activity.', { cause: error }), {
						status: (error as { status?: number }).status
					});
				}
			},
			'We could not load the Activity.',
			{
				hold: 'client-activity',
				apply: (first) => {
					activity.reset(first);
					drawn = first.items.length;
				},
				canRedraw: () => !activity.isLoadingMore && activity.items.length <= drawn
			}
		);
	}

	let isDetailsOpen = $state(false);
	let eligibility = $state<EraseEligibility | undefined>();
	let eligibilityError = $state('');
	let eraseError = $state('');

	async function loadEligibility() {
		eligibilityError = '';
		eligibility = undefined;
		try {
			eligibility = await loadEraseEligibility(apiFetchWithSession, practiceId, clientId);
		} catch (error) {
			eligibilityError = isOffline(error) ? CONNECTION_PROBLEM : `We could not check whether ${name}'s data can be erased.`;
		}
	}

	const isEraseShown = $derived(isOwner && isLiveRecord);
	$effect(() => {
		if (!isDetailsOpen || !isEraseShown) return;
		untrack(() => {
			if (!eligibility && !eligibilityError) void loadEligibility();
		});
	});

	let hold = $state<ErasureHold | undefined>();
	let holdError = $state('');
	let toldContact = $state<ErasedContact | undefined>();
	let isTelling = $state(false);

	async function handleTold() {
		holdError = '';
		isTelling = true;
		try {
			hold = await recordClientTold(apiFetchWithSession, practiceId, clientId);
			void loadActivity();
		} catch (error) {
			holdError = isOffline(error) ? CONNECTION_PROBLEM : (error instanceof Error ? error.message : 'We could not record this. Try again.');
		} finally {
			isTelling = false;
		}
	}

	async function loadHold() {
		holdError = '';
		try {
			hold = await loadErasureHold(apiFetchWithSession, practiceId, clientId);
		} catch (error) {
			holdError = isOffline(error) ? CONNECTION_PROBLEM : `We could not read the records kept for ${name}.`;
		}
	}

	async function handleFinish() {
		holdError = '';
		try {
			hold = await finishErasure(apiFetchWithSession, practiceId, clientId);
			void loadActivity();
		} catch (error) {
			holdError = isOffline(error) ? CONNECTION_PROBLEM : (error instanceof Error ? error.message : 'We could not finish deleting these records. Try again.');
			throw error;
		}
	}

	async function handleErase() {
		eraseError = '';
		try {
			const before = detail;
			const { held } = await eraseClient(apiFetchWithSession, practiceId, clientId);
			const isReread = await detailRead.refresh(() => loadClientDetail(apiFetchWithSession, practiceId, clientId), () => "We could not load this Client's record.");
			if (!isReread && !held) detailRead.fail(detailRead.refreshError);
			isDetailsOpen = false;
			await tick();
			if (before && held) {
				toldContact = erasedContact(before, held.notice);
				hold = { held: true, canFinish: false, ...held };
			}
			void loadActivity();
		} catch (error) {
			eraseError = isOffline(error) ? CONNECTION_PROBLEM : 'We could not erase this data. Try again.';
			throw error;
		}
	}

	async function refresh() {
		await detailRead.refresh(() => loadClientDetail(apiFetchWithSession, practiceId, clientId), 'We could not load this Client\'s record.');
		void loadActivity();
	}

	let isInviteBusy = $state(false);
	let inviteSent = $state('');
	let inviteLink = $state('');
	let inviteError = $state('');

	async function sendInvite() {
		const care = detail?.engagements.toSorted((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)) ?? [];
		const target = care.find((piece) => isUnderWay(piece)) ?? care[0];
		if (!target) return;
		isInviteBusy = true;
		inviteError = '';
		inviteSent = '';
		inviteLink = '';
		try {
			const { inviteToken } = await sendPortalInvite(apiFetchWithSession, { practiceId, engagementId: target.engagementId });
			inviteLink = `${location.origin}/portal/accept-invite#token=${inviteToken}`;
			inviteSent = `Sent ${formatInstant(new Date().toISOString(), zone)}.`;
			void refresh();
			await tick();
			document.querySelector<HTMLElement>('[data-invite-sent]')?.focus();
		} catch (error) {
			inviteError = isOffline(error) ? CONNECTION_PROBLEM : 'We could not send the invite. Try again.';
		} finally {
			isInviteBusy = false;
		}
	}

	async function loadRecord() {
		await detailRead.load(
			() => loadClientDetail(apiFetchWithSession, page.params.practiceId!, page.params.clientId!),
			(error) => {
				isMissing = error instanceof ClientReadError && error.status === 404;
				return isOffline(error) ? CONNECTION_PROBLEM : "We could not load this Client's record.";
			}
		);
	}

	onMount(async () => {
		editMergeDraft.forgetStored(clientId);
		void loadActivity();
		await loadRecord();
		const survivor = survivorOf(detailRead.value);
		if (survivor) {
			await goto(`/practices/${page.params.practiceId}/clients/${survivor}`);
			return;
		}
		if (isOwner && detail?.erasedAt) void loadHold();
		const keptRecords = ['#telehealth-consent', '#written-recommendation'];
		const isDetailsReturn = ['#details', '#erase-data', ...keptRecords].includes(page.url.hash) || (focusSlug !== undefined && !focusSlug.startsWith('sections'));
		if (detail && isDetailsReturn) isDetailsOpen = true;
		if (keptRecords.includes(page.url.hash)) {
			await tick();
			document.querySelector<HTMLElement>(page.url.hash)?.focus();
		}
		if (focusSlug) {
			await tick();
			const changeLink = [...document.querySelectorAll<HTMLAnchorElement>('a[href*="step="]')].find(
				(link) => new URL(link.href).searchParams.get('step') === focusSlug
			);
			if (!outcome) {
				changeLink?.focus({ focusVisible: true });
			} else if (changeLink) {
				await new Promise((settled) => { requestAnimationFrame(settled); });
				const row = changeLink.closest('.row, .head') ?? changeLink;
				const box = row.getBoundingClientRect();
				if (box.height > 0 && (box.top < 0 || box.bottom > innerHeight)) row.scrollIntoView({ block: 'center' });
				if (isDetailsOpen) document.querySelector<HTMLElement>('#client-details [role="status"][tabindex="-1"]')?.focus({ preventScroll: true });
			}
		}
	});

	const isHeldShown = $derived(isOwner && (hold ? hold.held : holdError !== ''));
	const isUndelivered = $derived(detail ? hasFailedDelivery(detail) : false);
	const hasCare = $derived((detail?.engagements.length ?? 0) > 0 || (detail?.requests.waiting.length ?? 0) > 0);

	const reach = $derived.by((): RecordFact[] => {
		if (!detail || detail.erasedAt) return [];
		const facts: RecordFact[] = [];
		const call = callHrefOf(detail);
		if (call) facts.push({ label: 'Phone', icon: 'phone', value: formatPhoneNumber(detail.phone), href: call });
		if (detail.email) facts.push({ label: 'Email', icon: 'envelope-simple', value: detail.email, href: mailHref(detail.email) });
		const address = formatAddress(detail);
		if (address) facts.push({ label: 'Address', icon: 'map-pin', value: address });
		return facts;
	});

	const zoneNote = $derived(practiceZoneNote(activity.items.some((entry) => hasClockTime(entry.at))));
	const hasLatest = $derived(moments.state.status === 'failed' || (moments.value?.length ?? 0) > 0);
	const careKinds = $derived(new Map((detail?.engagements ?? []).map((piece) => [piece.engagementId, kindLabel(piece.kind)])));
	const careOf = (entry: ActivityEntry): string | undefined =>
		careKinds.size > 1 && entry.subjectKind === 'engagement' ? careKinds.get(entry.subjectId ?? '') : undefined;
</script>

{#snippet recordLead()}
	<Avatar size="xl" personId={hasDoulaColumn ? undefined : clientId} />
{/snippet}

{#snippet contact()}
	{#if reach.length > 0}
		<RecordFacts facts={reach} isPacked />
	{:else}
		<span class="quiet no-reach">{detail!.erasedAt ? `Erased ${formatInstant(detail!.erasedAt, zone)}` : 'No contact details'}</span>
	{/if}
{/snippet}

{#snippet editActs()}
	<span class="reach-acts">
		<Button
			label={isEditable ? 'Edit' : 'Details'}
			variant="link"
			ariaLabel={isEditable ? `Edit ${name}'s details` : `${name}'s details`}
			onClick={() => (isDetailsOpen = true)}
		/>
		{#if isUndelivered}<Badge label="Invite not delivered" variant="error" />{/if}
	</span>
{/snippet}

{#snippet pendingEdit()}
	<span class="pending-act" aria-hidden="true"></span>
{/snippet}

{#snippet pendingContact()}
	<div class="pending-line"><Skeleton variant="text" lines={1} /></div>
{/snippet}

{#snippet pendingRecord()}
	<stack-l space="var(--space-section)">
		<stack-l space="var(--space-4)">
			<div class="pending-head"><Heading level={2} variant="section" text="Care" /></div>
			<div>
				<div class="pending-card"><Skeleton variant="text" lines={5} /></div>
			</div>
		</stack-l>
		<div class="about">
			<div class="about-grid">
				<stack-l space="var(--space-4)">
					<Heading level={3} variant="card" text="Notes" />
					<Skeleton variant="text" lines={4} />
				</stack-l>
				<stack-l space="var(--space-4)">
					<Heading level={3} variant="card" text="Practice questions" />
					<Skeleton variant="text" lines={4} />
				</stack-l>
			</div>
		</div>
	</stack-l>
{/snippet}

{#snippet startWork()}
	{#if canStartWork}
		<Link href={newWorkHref} label="Start new work" variant={hasCare ? 'outline' : 'pill'} icon="plus" />
	{/if}
{/snippet}

{#snippet careSection()}
	<CareSection
		detail={detail!}
		fullName={title}
		{zone}
		{practiceId}
		{staffId}
		canDecide={isAdminish}
		isDoulaShown={hasDoulaColumn}
		onWithdrawn={refresh}
	/>
{/snippet}

{#snippet aboutSection()}
	<div class="about">
		<div class="about-grid">
			<NotesSection {practiceId} {clientId} {zone} {staffId} canAdd={isLiveRecord} onChanged={loadActivity} />
			<QuestionsSection
				detail={detail!}
				{practiceId}
				{clientId}
				{isEditable}
				canAddQuestion={isAdminish}
				saved={savedQuestions}
			/>
		</div>
		{#if (detail!.consultationRequests?.length ?? 0) > 0}
			<div class="consultation">
				<Heading level={3} variant="card" text="Consultation requests" />
				<ul>
					{#each detail!.consultationRequests ?? [] as request (request.requestId)}
						<li>
							<Link
								href={resolve('/practices/[practiceId]/consultation-requests/[requestId]', {
									practiceId,
									requestId: request.requestId
								})}
								label="Request received {formatInstant(request.receivedAt, zone)}"
							/>
						</li>
					{/each}
				</ul>
			</div>
		{/if}
	</div>
{/snippet}

{#snippet allActivity()}
	<Link href={`/practices/${practiceId}/activity?client=${clientId}`} label="All activity" />
{/snippet}

{#snippet latestSection()}
	{#if moments.state.status === 'failed'}
		<Notice variant="error" message={moments.state.message} />
	{:else}
		<ActivityEntries
			size="moments"
			arrangement="row"
			entries={(moments.value ?? []).map((entry) =>
				entryView(entry, {
					here: { practiceId, clientId },
					zone,
					viewerId: staffId,
					subjectOf: careOf
				})
			)}
		/>
	{/if}
{/snippet}

{#snippet activitySection()}
	<ActivitySection
		entries={activity.items}
		isLoaded={activityLoad.hasSettled && !activityLoad.isBusy}
		error={activityLoad.error}
		hasMore={activity.hasMore}
		isLoadingMore={activity.isLoadingMore}
		loadMoreError={activity.loadMoreError}
		{zone}
		{name}
		{staffId}
		mergedFrom={detail!.mergedFrom ?? []}
		{zoneNote}
		onRetry={loadActivity}
		onLoadMore={() => activity.loadMore()}
	/>
{/snippet}

{#snippet heldSection()}
	{#if hold}
		<HeldRecords {hold} {name} {zone} error={holdError} contact={toldContact} {isTelling} onTold={handleTold} onFinish={handleFinish} />
	{:else}
		<Notice variant="error" message={holdError} />
		<div><Button label="Try again" variant="secondary" onClick={loadHold} /></div>
	{/if}
{/snippet}

{#if isMissing}
	<FailedRead kind="notFound" />
{:else}
	<RecordDetail
		{title}
		tabTitle="Client record"
		outcome={saved ? undefined : outcome}
		lead={recordLead}
		summary={detail ? contact : undefined}
		actions={detail ? editActs : undefined}
		loadingActions={pendingEdit}
		pendingSummary={pendingContact}
		pendingSections={pendingRecord}
		sections={detail
			? [
					...(isHeldShown ? [{ heading: 'Held records', content: heldSection }] : []),
					{ heading: 'Care', content: careSection, aside: startWork },
					{ heading: `About ${name}`, content: aboutSection },
					...(hasLatest ? [{ heading: 'Latest', content: latestSection, aside: allActivity }] : [])
				]
			: []}
		read={detailRead.frame('Loading the Client')}
		onRetry={loadRecord}
	/>
	{#if detail}
		<Drawer bind:open={isDetailsOpen} id="client-details" heading="Details" description={title}>
			<div class="drawer-body" id="details">
				<DetailsSection
					{detail}
					{name}
					{practiceId}
					{clientId}
					{isEditable}
					canActOnInvite={isEditable}
					canOpenBlockedAddresses={isAdminish}
					canJoin={detail.can.join}
					hasCare={detail.engagements.length > 0}
					{isInviteBusy}
					{inviteSent}
					{inviteLink}
					{inviteError}
					runLabel={detailsLinkLabel(detail)}
					saved={savedDetails}
					onInvite={sendInvite}
				/>
				{#if detail.recommendation}
					<WrittenRecommendation asked={detail.recommendation} {zone} {practiceId} {clientId} canRecord={isEditable} onRecorded={refresh} />
				{/if}
				{#if detail.telehealthConsent}
					<TelehealthConsent asked={detail.telehealthConsent} {name} {zone} {practiceId} {clientId} canRecord={isEditable} onRecorded={refresh} />
				{/if}
				{#if isDetailsOpen}
					<div class="history" id="activity">
						<Heading level={3} variant="card" text="History" />
						{@render activitySection()}
					</div>
					{#if isOwner}
						<SealedReads {practiceId} {clientId} {zone} {staffId} />
					{/if}
				{/if}
				{#if isEraseShown && isDetailsOpen}
					<div class="erase" id="erase-data">
						<Heading level={3} variant="card" text="Erase data" />
						<EraseSection
							{eligibility}
							error={eligibilityError}
							{name}
							{zone}
							{practiceId}
							{hasSecondFactor}
							returnTo={page.url.pathname}
							{eraseError}
							onRetry={loadEligibility}
							onErase={handleErase}
						/>
					</div>
				{/if}
			</div>
		</Drawer>
	{/if}
{/if}

<style>
	@layer components {
		.reach-acts {
			display: inline-flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-2) var(--space-4);
		}

		.quiet {
			color: var(--color-on-surface-variant);
		}

		.pending-line,
		.no-reach {
			display: flex;
			align-items: center;
			max-inline-size: var(--measure);
			min-block-size: var(--hit-target-min);
		}

		.pending-line > :global(*) {
			flex: 1;
		}

		.pending-act {
			display: inline-block;
			inline-size: var(--hit-target-min);
			block-size: var(--hit-target-min);
		}

		.pending-head {
			display: flex;
			align-items: center;
			min-block-size: var(--hit-target-min);
		}

		.pending-card {
			padding: var(--space-6);
			border-radius: var(--radius-panel);
			background-color: var(--color-surface-container);
		}

		.about {
			display: grid;
			gap: var(--space-section);
		}

		.about-grid {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-section) var(--space-12);
		}

		.about-grid > :global(*) {
			/* tokens:ignore -- the least width a column of notes or answers reads at before the two stack. */
			flex: 1 1 22rem;
		}

		.about-grid > :global(:first-child) {
			flex-grow: 1.35;
		}

		.consultation {
			display: grid;
			gap: var(--space-2);
		}

		.consultation ul {
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.drawer-body {
			display: grid;
			gap: var(--space-section);
		}

		.erase,
		.history {
			display: grid;
			gap: var(--space-4);
		}
	}
</style>
