<script lang="ts">
	/*
	 * Everything on file about a Client, and every act on it, in one drawer
	 * over the Client's page. It reads and says what a save did through the
	 * screen's one `record`.
	 */
	import { onMount, tick, untrack } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { detailsLinkLabel } from '#lib/clientDetailsJourney.js';
	import { isLive } from '#lib/clientStanding.js';
	import { hasClockTime } from '#lib/dates.js';
	import { practiceZoneNote } from '#lib/practiceZone.js';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import ActivitySection from './ActivitySection.svelte';
	import DetailsSection from './DetailsSection.svelte';
	import EraseSection from './EraseSection.svelte';
	import SealedReads from './SealedReads.svelte';
	import TelehealthConsent from './TelehealthConsent.svelte';
	import WrittenRecommendation from './WrittenRecommendation.svelte';
	import type { ClientRecordState } from './clientRecordState.svelte.js';
	import type { ArrivalOnRecord } from './arrivalOnRecord.js';

	interface Properties {
		record: ClientRecordState;
		open: boolean;
		zone: string;
		staffId: string;
		isOwner: boolean;
		isAdminish: boolean;
		hasSecondFactor: boolean;
		/**
		The care the page is open on, so a changed fact comes back to it.
		*/
		engagementId?: string;
		arrival: ArrivalOnRecord;
	}

	let { record, open = $bindable(), zone, staffId, isOwner, isAdminish, hasSecondFactor, engagementId, arrival }: Properties = $props();

	const detail = $derived(record.detail!);
	const { practiceId, clientId } = $derived(record);
	const isEditable = $derived(detail.can.changeDetails);
	const zoneNote = $derived(practiceZoneNote(record.activity.items.some((entry) => hasClockTime(entry.at))));

	const isEraseShown = $derived(isOwner && isLive(detail));
	$effect(() => {
		if (!open) return;
		untrack(() => {
			if (!record.activityLoad.hasSettled) void record.loadActivity();
			if (isEraseShown && !record.eligibility && !record.eligibilityError) void record.loadEligibility();
		});
	});

	const KEPT_RECORDS = new Set(['#telehealth-consent', '#written-recommendation']);

	onMount(async () => {
		const { hash } = page.url;
		// What a save said of the whole record is on the page, which an open drawer would cover.
		const isAsked = ['#details', '#erase-data', ...KEPT_RECORDS].includes(hash) && !arrival.outcome;
		if (isAsked || arrival.isAtDetails) open = true;
		await tick();
		if (KEPT_RECORDS.has(hash)) document.querySelector<HTMLElement>(hash)?.focus();
		await arrival.land(() => {
			if (open) document.querySelector<HTMLElement>('#client-details [role="status"][tabindex="-1"]')?.focus({ preventScroll: true });
		});
	});
</script>

<Drawer bind:open id="client-details" heading="Details" description={record.fullName}>
	<div class="drawer-body">
		<DetailsSection
			{detail}
			name={record.name}
			{practiceId}
			{clientId}
			{engagementId}
			{isEditable}
			canActOnInvite={isEditable}
			canOpenBlockedAddresses={isAdminish}
			canJoin={detail.can.join}
			hasCare={detail.engagements.length > 0}
			isInviteBusy={record.isInviteBusy}
			inviteSent={record.inviteSent}
			inviteLink={record.inviteLink}
			inviteError={record.inviteError}
			runLabel={detailsLinkLabel(detail)}
			saved={arrival.savedDetails}
			onInvite={record.invite}
		/>
		{#if detail.recommendation}
			<WrittenRecommendation asked={detail.recommendation} {zone} {practiceId} {clientId} canRecord={isEditable} onRecorded={record.refresh} />
		{/if}
		{#if detail.telehealthConsent}
			<TelehealthConsent asked={detail.telehealthConsent} name={record.name} {zone} {practiceId} {clientId} canRecord={isEditable} onRecorded={record.refresh} />
		{/if}
		{#if open}
			<div class="part" id="history">
				<Heading level={3} variant="card" text="History" />
				<ActivitySection
					entries={record.activity.items}
					isLoaded={record.activityLoad.hasSettled && !record.activityLoad.isBusy}
					error={record.activityLoad.error}
					hasMore={record.activity.hasMore}
					isLoadingMore={record.activity.isLoadingMore}
					loadMoreError={record.activity.loadMoreError}
					{zone}
					name={record.name}
					{staffId}
					mergedFrom={detail.mergedFrom ?? []}
					{zoneNote}
					onRetry={record.loadActivity}
					onLoadMore={() => record.activity.loadMore()}
				/>
			</div>
			{#if isOwner}
				<SealedReads {practiceId} {clientId} {zone} {staffId} />
			{/if}
		{/if}
		{#if isEraseShown && open}
			<div class="part" id="erase-data">
				<Heading level={3} variant="card" text="Erase data" />
				<EraseSection
					eligibility={record.eligibility}
					error={record.eligibilityError}
					name={record.name}
					{zone}
					{practiceId}
					{hasSecondFactor}
					returnTo={page.url.pathname}
					eraseError={record.eraseError}
					onRetry={record.loadEligibility}
					onErase={() => record.erase(() => (open = false))}
				/>
			</div>
		{/if}
	</div>
</Drawer>

<style>
	@layer components {
		.drawer-body {
			display: grid;
			gap: var(--space-section);
		}

		.part {
			display: grid;
			gap: var(--space-4);
		}
	}
</style>
