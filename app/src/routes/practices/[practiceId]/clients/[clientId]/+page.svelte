<script lang="ts">
	/*
	 * A Client before any care: what is asked for, what is on file. Once
	 * there is care the Client's page is the one that care is on
	 * (`engagements/[engagementId]`), which holds all of this and the tabs,
	 * so this address goes there.
	 */
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { holdChangeFocus } from '#lib/changeFocus.js';
	import { hasDoulaChoice, isOwnerOrAdmin } from '#lib/roles.js';
	import { formatAddress, formatPhoneNumber } from '#lib/contactDetails.js';
	import { formatInstant } from '#lib/dates.js';
	import { editMergeDraft } from '#lib/editMergeDraft.svelte.js';
	import { hasFailedDelivery } from '#lib/portalInvite.js';
	import { gotoWithOutcome, takeOutcome } from '#lib/outcome.js';
	import { practiceTimeZone } from '#lib/practiceZone.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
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
	import RecordDetail from '#lib/components/templates/RecordDetail.svelte';
	import FailedRead from '../../FailedRead.svelte';
	import AboutClient from './AboutClient.svelte';
	import CareSection from './CareSection.svelte';
	import ClientDetailsDrawer from './ClientDetailsDrawer.svelte';
	import HeldSection from './HeldSection.svelte';
	import { arrivalOnRecord } from './arrivalOnRecord.js';
	import { ClientRecordState } from './clientRecordState.svelte.js';
	import { callHrefOf, careToOpen, mailHref } from './clientSections.js';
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
	const zone = $derived(practiceTimeZone());

	const outcome = takeOutcome(page.url);
	const arrival = arrivalOnRecord(outcome);

	const record = new ClientRecordState({
		practiceId: () => practiceId,
		clientId: () => clientId,
		isOwner: () => isOwner,
		onChanged: () => void loadMoments()
	});
	const care = $derived(record.detail && careToOpen(record.detail.engagements));
	// Held as loading while the page it goes to is on its way.
	const detail = $derived(care ? undefined : record.detail);
	const name = $derived(record.name);
	const isEditable = $derived(detail?.can.changeDetails ?? false);
	const newWorkHref = $derived(`/practices/${practiceId}/clients/${clientId}/engagement-requests/new`);
	let isDetailsOpen = $state(false);

	const moments = new PageRead<ActivityEntry[]>({ hold: 'client-moments', holdSearch: [] });
	const loadMoments = () =>
		moments.load(() => loadClientMoments(apiFetchWithSession, practiceId, clientId), "We couldn't load the latest activity.");

	async function goToCare(engagementId: string) {
		const href = `${resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId })}${page.url.hash}`;
		if (arrival.slug) holdChangeFocus(arrival.slug);
		await (outcome ? gotoWithOutcome(href, outcome, { replace: true }) : goto(href, { replace: true }));
	}

	onMount(async () => {
		editMergeDraft.forgetStored(clientId);
		void loadMoments();
		await record.load();
		if (record.survivorId) {
			await goto(resolve('/practices/[practiceId]/clients/[clientId]', { practiceId, clientId: record.survivorId }));
			return;
		}
		if (care) await goToCare(care.engagementId);
	});

	const isUndelivered = $derived(detail ? hasFailedDelivery(detail) : false);
	const hasCare = $derived((detail?.requests.waiting.length ?? 0) > 0);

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

	const hasLatest = $derived(moments.state.status === 'failed' || (moments.value?.length ?? 0) > 0);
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
			<Skeleton variant="text" lines={3} />
		</stack-l>
		<stack-l space="var(--space-4)">
			<Heading level={3} variant="card" text="Notes" />
			<Skeleton variant="text" lines={4} />
		</stack-l>
	</stack-l>
{/snippet}

{#snippet startWork()}
	{#if !detail!.erasedAt && detail!.can.startWork}
		<Link href={newWorkHref} label="Add care" variant={hasCare ? 'outline' : 'pill'} icon="plus" />
	{/if}
{/snippet}

{#snippet careSection()}
	<CareSection
		detail={detail!}
		{zone}
		{practiceId}
		{staffId}
		canDecide={isAdminish}
		isDoulaShown={hasDoulaColumn}
		onWithdrawn={record.refresh}
	/>
{/snippet}

{#snippet aboutSection()}
	<AboutClient
		detail={detail!}
		{clientId}
		{practiceId}
		{zone}
		{staffId}
		canAddQuestion={isAdminish}
		saved={arrival.savedQuestions}
		onChanged={record.changed}
	/>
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
			entries={(moments.value ?? []).map((entry) => entryView(entry, { here: { practiceId, clientId }, zone, viewerId: staffId }))}
		/>
	{/if}
{/snippet}

{#snippet heldSection()}
	<HeldSection {record} {zone} />
{/snippet}

{#if record.isMissing}
	<FailedRead kind="notFound" />
{:else}
	<RecordDetail
		title={detail ? record.fullName : ''}
		tabTitle="Client record"
		backHref={resolve('/practices/[practiceId]/clients', { practiceId })}
		backLabel="All Clients"
		outcome={detail && arrival.outcome}
		lead={recordLead}
		summary={detail ? contact : undefined}
		actions={detail ? editActs : undefined}
		loadingActions={pendingEdit}
		pendingSummary={pendingContact}
		pendingSections={pendingRecord}
		sections={detail
			? [
					...(record.isHeldShown ? [{ heading: 'Held records', content: heldSection }] : []),
					{ heading: 'Care', content: careSection, aside: startWork },
					{ heading: `About ${name}`, content: aboutSection },
					...(hasLatest ? [{ heading: 'Latest', content: latestSection, aside: allActivity }] : [])
				]
			: []}
		read={care ? { status: 'loading', label: 'Loading the Client' } : record.read.frame('Loading the Client')}
		onRetry={record.load}
	/>
	{#if detail}
		<ClientDetailsDrawer {record} bind:open={isDetailsOpen} {zone} {staffId} {isOwner} {isAdminish} {hasSecondFactor} {arrival} />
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
	}
</style>
