<script lang="ts">
	import { onMount, tick } from 'svelte';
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
		loadClientDetail,
		type ClientDetail,
		type RecordActivityEntry
	} from '#lib/clientDetail.js';
	import { detailsLinkLabel } from '#lib/clientDetailsJourney.js';
	import { isLive } from '#lib/clientStanding.js';
	import {
		eraseClient,
		finishErasure,
		loadEraseEligibility,
		loadErasureHold,
		type EraseEligibility,
		type ErasureHold
	} from '#lib/clientErasure.js';
	import { formatInstant, hasClockTime } from '#lib/dates.js';
	import { formatAmount } from '#lib/invoice.js';
	import { editMergeDraft } from '#lib/editMergeDraft.svelte.js';
	import { CONNECTION_PROBLEM } from '#lib/formErrors.js';
	import { portalInviteURL } from '#lib/engagementDetail.js';
	import { formatPhoneNumber } from '#lib/contactDetails.js';
	import { isBlockedInvite } from '#lib/portalInvite.js';
	import { takeOutcome } from '#lib/outcome.js';
	import { isOffline } from '#lib/readWords.js';
	import { practiceTimeZone, practiceZoneNote } from '#lib/practiceZone.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { PaginatedList } from '#lib/paginatedList.svelte.js';
	import { SectionState } from '#lib/sectionState.svelte.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';
	import RecordDetail from '#lib/components/templates/RecordDetail.svelte';
	import FailedRead from '../../FailedRead.svelte';
	import ActivitySection from './ActivitySection.svelte';
	import CareSection from './CareSection.svelte';
	import DetailsSection from './DetailsSection.svelte';
	import EraseSection from './EraseSection.svelte';
	import HeldRecords from './HeldRecords.svelte';
	import NotesSection from './NotesSection.svelte';
	import QuestionsSection from './QuestionsSection.svelte';
	import { sectionOfHash } from './clientSectionAddress.js';
	import {
		callHrefOf,
		hasOverdue,
		hasUnsentContract,
		headerFacts,
		isUnderWay
	} from './clientSections.js';
	import type { PageProps as PageProperties } from './$types';

	let { data }: { data?: PageProperties['data'] } = $props();
	const session = $derived(data?.session);
	const isOwner = $derived(data?.isOwner ?? false);
	const hasSecondFactor = $derived(data?.hasSecondFactor ?? true);
	const isAdminish = $derived(session ? isOwnerOrAdmin(session) : isOwner);
	const hasDoulaColumn = $derived(hasDoulaChoice(session ?? {}));
	const practiceName = $derived(session?.practiceName || 'the Practice');
	const practiceId = $derived(page.params.practiceId!);
	const clientId = $derived(page.params.clientId!);

	const outcome = takeOutcome(page.url);
	const focusSlug = takeChangeFocus();
	const saved = outcome && focusSlug ? { slug: focusSlug, message: outcome } : undefined;
	const savedDetails = saved && !saved.slug.startsWith('sections') ? saved : undefined;
	const savedQuestions = saved && !savedDetails ? saved : undefined;

	const detailRead = new PageRead<ClientDetail>({ hold: 'client', holdSearch: [] });
	const detail = $derived(detailRead.value);
	let isMissing = $state(false);
	let staffId = $state('');

	const title = $derived(detail ? fullName(detail) : '');
	const name = $derived(detail ? firstName(detail) : '');
	const zone = $derived(practiceTimeZone());
	const isEditable = $derived(detail?.can?.changeDetails ?? false);
	const isLiveRecord = $derived(isLive(detail));
	const facts = $derived(detail ? headerFacts(detail, zone, { showDoula: hasDoulaColumn }) : undefined);
	const phoneWords = $derived(detail ? formatPhoneNumber(detail.phone) : '');
	const call = $derived(detail ? callHrefOf(detail) : undefined);
	const canStartWork = $derived(detail?.can?.startWork ?? false);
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
	const activityLoad = new SectionState<void>(undefined);

	async function loadActivity() {
		await activityLoad.load(async () => {
			try {
				activity.reset(await loadClientActivityPage(apiFetchWithSession, practiceId, clientId, ''));
			} catch (error) {
				if (error instanceof TypeError) throw error;
				throw new Error('We could not load the Activity.', { cause: error });
			}
		}, 'We could not load the Activity.');
	}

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

	let hold = $state<ErasureHold | undefined>();
	let holdError = $state('');

	async function loadHold() {
		try {
			hold = await loadErasureHold(apiFetchWithSession, practiceId, clientId);
		} catch {
			holdError = `We could not read the records kept for ${name}.`;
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
			await eraseClient(apiFetchWithSession, practiceId, clientId);
			detailRead.set(await loadClientDetail(apiFetchWithSession, practiceId, clientId));
			void loadHold();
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
	let inviteError = $state('');

	async function sendInvite() {
		const care = detail?.engagements.toSorted((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)) ?? [];
		const target = care.find((piece) => isUnderWay(piece)) ?? care[0];
		if (!target) return;
		isInviteBusy = true;
		inviteError = '';
		inviteSent = '';
		try {
			const response = await apiFetchWithSession(portalInviteURL({ practiceId, engagementId: target.engagementId }), {
				method: 'POST'
			});
			if (!response.ok) throw new Error('refused');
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

	async function loadStaffId() {
		try {
			const response = await apiFetchWithSession('/api/staff/session');
			if (response.ok) staffId = ((await response.json()) as { staffId: string }).staffId;
		} catch {
			return;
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
		void loadStaffId();
		void loadActivity();
		await loadRecord();
		const survivor = detailRead.value?.mergedInto;
		if (survivor) {
			await goto(`/practices/${page.params.practiceId}/clients/${survivor}`);
			return;
		}
		if (isOwner && isLive(detail)) void loadEligibility();
		if (isOwner && detail?.erasedAt) void loadHold();
		if (focusSlug) {
			await tick();
			const changeLink = [...document.querySelectorAll<HTMLAnchorElement>('a[href*="step="]')].find(
				(link) => new URL(link.href).searchParams.get('step') === focusSlug
			);
			if (!outcome) {
				changeLink?.focus({ focusVisible: true });
			} else if (changeLink) {
				await new Promise((settled) => requestAnimationFrame(settled));
				const row = changeLink.closest('.row') ?? changeLink;
				const box = row.getBoundingClientRect();
				if (box.height > 0 && (box.top < 0 || box.bottom > innerHeight)) row.scrollIntoView({ block: 'center' });
			}
		}
	});

	const isEraseShown = $derived(isOwner && isLiveRecord);
	const isHeldShown = $derived(isOwner && hold?.held === true);
	const hasConsultationRequests = $derived((detail?.consultationRequests?.length ?? 0) > 0);
	const sectionIds = $derived([
		'care',
		'details',
		'practice-questions',
		'notes',
		...(hasConsultationRequests ? ['consultation-requests'] : []),
		'activity',
		...(isEraseShown ? ['erase-data'] : []),
		...(isHeldShown ? ['held-records'] : [])
	]);
	const picked = $derived(sectionOfHash(page.url.hash, sectionIds));

	const cardFacts = $derived.by((): RecordFact[] => {
		if (!detail) return [];
		const rows: RecordFact[] = [];
		if (call && !detail.erasedAt) rows.push({ label: 'Phone', icon: 'phone-call', value: phoneWords, href: call });
		if (detail.owed && detail.engagements.length > 0 && detail.owed.cents > 0) {
			rows.push({
				label: 'Owed',
				icon: 'receipt',
				value: `${formatAmount(detail.owed.cents)} owed${detail.owed.oldestOverdueDays > 0 ? `, ${detail.owed.oldestOverdueDays} ${detail.owed.oldestOverdueDays === 1 ? 'day' : 'days'} overdue` : ''}`,
				href: '#care',
				...(detail.owed.oldestOverdueDays > 0 && { tone: 'overdue' as const })
			});
		}
		if (careState) {
			rows.push({
				label: 'Care',
				icon: 'hand-heart',
				value: `Care, ${careState.words}`,
				href: '#care',
				tone: careState.tone === 'error' ? 'overdue' : 'attention'
			});
		}
		if (activityState) {
			rows.push({ label: 'Activity', icon: 'clock-counter-clockwise', value: `Activity, ${activityState.words}`, href: '#activity', tone: 'overdue' });
		}
		const panes: [string, string, RecordFact['icon']][] = [
			['details', 'Details', 'identification-card'],
			['practice-questions', 'Practice questions', 'list-checks'],
			['notes', 'Notes', 'notebook'],
			...(hasConsultationRequests ? [['consultation-requests', 'Consultation requests', 'tray'] as [string, string, RecordFact['icon']]] : []),
			...(isEraseShown ? [['erase-data', 'Erase data', 'eraser'] as [string, string, RecordFact['icon']]] : []),
			...(isHeldShown ? [['held-records', 'Held records', 'identification-card'] as [string, string, RecordFact['icon']]] : [])
		];
		for (const [id, label, icon] of panes) {
			const state = id === 'details' ? detailsState : (id === 'erase-data' ? eraseState : undefined);
			rows.push({
				label,
				icon,
				value: state ? `${label}, ${state.words}` : label,
				href: `#${id}`,
				...(state && { tone: state.tone === 'error' ? ('overdue' as const) : ('attention' as const) })
			});
		}
		return rows;
	});

	const careState = $derived.by(() => {
		if (!detail) return;
		if (hasOverdue(detail)) return { words: 'an Invoice overdue', tone: 'error' as const };
		if (hasUnsentContract(detail)) return { words: 'a Contract not sent', tone: 'warning' as const };
		if (isAdminish && (detail.requests?.waiting.length ?? 0) > 0) return { words: 'work waiting for a decision', tone: 'warning' as const };
		return;
	});
	const detailsState = $derived(
		detail && detail.portalInviteStatus === 'invited' && (isBlockedInvite(detail) || detail.portalInviteDelivery === 'bounced' || detail.portalInviteDelivery === 'dead_lettered')
			? { words: 'invite not delivered', tone: 'error' as const }
			: undefined
	);
	const activityState = $derived(activityLoad.error ? { words: 'could not be read', tone: 'error' as const } : undefined);
	const eraseState = $derived(eligibilityError ? { words: 'could not be read', tone: 'error' as const } : undefined);

	const zoneNote = $derived(practiceZoneNote(activity.items.some((entry) => hasClockTime(entry.at))));
</script>

{#snippet recordLead()}
	<Avatar size="xl" firstName={name} lastName={detail?.familyName ?? ''} personId={hasDoulaColumn ? undefined : clientId} />
{/snippet}

{#snippet underTitle()}
	<span class="under-title">{facts!.care.lines[0]}</span>
{/snippet}

{#snippet recordCard()}
	<RecordFacts arrangement="card" facts={cardFacts} />
{/snippet}

{#snippet startWork()}
	<Link href={newWorkHref} label="Start new work" variant="outline" icon="plus" />
{/snippet}

{#snippet actions()}
	{#if detail && !detail.erasedAt && canStartWork}
		{@render startWork()}
	{/if}
{/snippet}

{#snippet loadingActions()}
	<span class="action-room" aria-hidden="true"></span>
{/snippet}

{#snippet careSection()}
	<CareSection
		detail={detail!}
		{name}
		fullName={title}
		{zone}
		{practiceId}
		{staffId}
		canDecide={isAdminish}
		{canStartWork}
		showDoula={hasDoulaColumn}
		{newWorkHref}
		onWithdrawn={refresh}
	/>
{/snippet}

{#snippet detailsSection()}
	<DetailsSection
		detail={detail!}
		{name}
		{practiceId}
		{clientId}
		{isEditable}
		canActOnInvite={isAdminish && isEditable}
		canJoin={detail!.can?.join ?? false}
		hasCare={detail!.engagements.length > 0}
		{isInviteBusy}
		{inviteSent}
		{inviteError}
		runLabel={detailsLinkLabel(detail!)}
		saved={savedDetails}
		onInvite={sendInvite}
	/>
{/snippet}

{#snippet questionsSection()}
	<QuestionsSection
		detail={detail!}
		{name}
		{practiceName}
		{practiceId}
		{clientId}
		{isEditable}
		canAddQuestion={isAdminish}
		runLabel={detailsLinkLabel(detail!)}
		saved={savedQuestions}
	/>
{/snippet}

{#snippet notesSection()}
	<NotesSection {practiceId} {clientId} {zone} {staffId}canAdd={isLiveRecord} onChanged={loadActivity} />
{/snippet}

{#snippet consultationSection()}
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
		<HeldRecords {hold} {name} error={holdError} onFinish={handleFinish} />
	{/if}
{/snippet}

{#snippet eraseSection()}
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
{/snippet}

{#if isMissing}
	<FailedRead kind="notFound" />
{:else}
	<RecordDetail
		{title}
		tabTitle="Client record"
		outcome={saved ? undefined : outcome}
		lead={recordLead}
		{underTitle}
		{actions}
		{loadingActions}
		pendingUnderTitle="Birth, Active"
		sections={detail
			? [
					{ heading: 'Care', content: careSection, icon: 'hand-heart', state: careState, isHome: true },
					{ heading: 'Details', content: detailsSection, icon: 'identification-card', state: detailsState },
					{ heading: 'Practice questions', content: questionsSection, icon: 'list-checks' },
					{ heading: 'Notes', content: notesSection, icon: 'notebook', width: 'entries' as const },
					...(hasConsultationRequests
						? [{ heading: 'Consultation requests', content: consultationSection, icon: 'tray' as const }]
						: []),
					{ heading: 'Activity', content: activitySection, icon: 'clock-counter-clockwise', state: activityState, width: 'entries' as const, isHome: true },
					...(isEraseShown ? [{ heading: 'Erase data', content: eraseSection, icon: 'eraser' as const, state: eraseState }] : []),
					...(isHeldShown ? [{ heading: 'Held records', content: heldSection, icon: 'identification-card' as const }] : [])
				]
			: []}
		read={detailRead.frame('Loading the Client')}
		onRetry={loadRecord}
		recordPage={{
			picked,
			card: recordCard,
			cardLabel: 'Facts',
			backLabel: title,
			pendingFacts: 8,
			pendingHome: ['Care', 'Activity'],
			onPick: (id) => void goto(id ? `#${id}` : page.url.pathname + page.url.search, { reset: false })
		}}
	/>
{/if}

<style>
	@layer components {
		.under-title {
			display: inline-flex;
			align-items: center;
			min-block-size: var(--hit-target-min);
			color: var(--color-on-surface-variant);
			font-weight: var(--font-weight-normal);
		}

		.action-room {
			display: block;
			min-block-size: var(--hit-target-min);
			padding-block: var(--space-2);
			border-block: var(--border-thin) solid transparent;
		}

		.action-room::before {
			display: block;
			block-size: 1lh;
			content: '';
		}
	}
</style>
