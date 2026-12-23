<script lang="ts">
	import { untrack } from 'svelte';
	import { apiFetchWithSession } from '#lib/api.js';
	import { holeTarget, loadAvailableDoulas, putOnCall, type AvailableDoula } from '#lib/availableDoulas.js';
	import { saveGap, type EngagementOnCall } from '#lib/onCall.js';
	import { onCallClockOf } from '#lib/onCallClock.js';
	import { isOwnerOrAdmin } from '#lib/roles.js';
	import { formatScheduledVisit } from '#lib/dates.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import AvailableDoulaRows from '#lib/components/molecules/AvailableDoulaRows.svelte';
	import AvailableDoulasDrawer from '#lib/components/organisms/AvailableDoulasDrawer.svelte';
	import type { GapCover } from './onCallGap.js';
	import type { PageData } from './$types';

	/*
	 * The gap in cover, as the record leads with it (ADR-0077): one tinted row
	 * for each Doula who could take it, with the act. Only an Owner or an
	 * Admin is offered them, since only they can put a Doula on call; any
	 * other reader is told who has been. A Doula already on this birth is
	 * named as the cover on the recorded time; one who is not is put on the
	 * birth for these days, and a contractor is sent an Offer in the drawer.
	 */
	interface Properties {
		session: PageData['session'];
		reference: { practiceId: string; engagementId: string };
		clientName: string;
		dueDate?: string;
		description: string;
		onCall: EngagementOnCall;
		cover: GapCover;
		now: Date;
		onDone: (message: string) => void | Promise<void>;
	}

	let { session, reference, clientName, dueDate, description, onCall, cover, now, onDone }: Properties = $props();

	const isOwnerOrAdminReader = $derived(isOwnerOrAdmin(session));
	const hole = $derived(
		holeTarget(
			reference.practiceId,
			onCallClockOf(session),
			{ engagementId: reference.engagementId, clientName, dueDate },
			{ kind: 'nobody', start: cover.start, end: cover.end, gapIds: cover.gapIds }
		)
	);

	type Reading = { state: 'reading' } | { state: 'failed' } | { state: 'landed'; doulas: AvailableDoula[] };
	let reading = $state<Reading>({ state: 'reading' });
	let readKey = 0;

	async function read() {
		const key = ++readKey;
		reading = { state: 'reading' };
		try {
			const doulas = await loadAvailableDoulas(apiFetchWithSession, hole);
			if (key === readKey) reading = { state: 'landed', doulas };
		} catch {
			if (key === readKey) reading = { state: 'failed' };
		}
	}

	const answered = $derived(onCall);
	const holeKey = $derived([hole.engagementId, hole.start, hole.end, ...hole.gapIds].join(' '));

	$effect(() => {
		if (!isOwnerOrAdminReader) return;
		void holeKey;
		void answered;
		untrack(() => void read());
	});

	const outIds = $derived(new Set(cover.gaps.map((gap) => gap.staffId)));
	const onBirth = $derived(
		cover.gaps.length === 0
			? []
			: onCall.doulas
					.filter((doula) => !outIds.has(doula.staffId))
					.toSorted((a, b) => a.otherBirthsTonight - b.otherBirthsTonight)
					.map(
						(doula): AvailableDoula => ({
							staffId: doula.staffId,
							name: doula.name,
							why: doula.otherBirthsTonight === 0 ? 'On this birth already' : `On this birth, ${doula.otherBirthsTonight} other ${doula.otherBirthsTonight === 1 ? 'birth' : 'births'} today`,
							isContractor: false
						})
					)
	);
	const attached = $derived(new Set(onCall.doulas.map((doula) => doula.staffId)));
	const rows = $derived([
		...onBirth,
		...(reading.state === 'landed' ? reading.doulas.filter((doula) => !attached.has(doula.staffId) || doula.isContractor) : [])
	]);

	let busyId = $state('');
	const SHOWN_ROWS = 3;
	let refusal = $state('');
	let offerTo = $state<AvailableDoula>();
	let isOfferOpen = $state(false);

	async function put(doula: AvailableDoula) {
		busyId = doula.staffId;
		refusal = '';
		try {
			if (onBirth.some((each) => each.staffId === doula.staffId)) {
				for (const gap of cover.gaps) {
					await saveGap(
						apiFetchWithSession,
						reference.practiceId,
						reference.engagementId,
						{ staffId: gap.staffId, startsAt: gap.startsAt, endsAt: gap.endsAt, reason: gap.reason, coveringStaffId: doula.staffId },
						gap.id
					);
				}
				const last = cover.gaps.at(-1)!;
				await onDone(`${doula.name} covers for ${last.staffName} until ${formatScheduledVisit(last.endsAt, session.timezone, now)}.`);
			} else {
				await putOnCall(apiFetchWithSession, hole, doula.staffId);
				await onDone(`${doula.name} is on call.`);
			}
		} catch (error) {
			refusal = error instanceof Error ? error.message : 'We could not put the Doula on call.';
		} finally {
			busyId = '';
		}
	}

	function offer(doula?: AvailableDoula) {
		offerTo = doula;
		isOfferOpen = true;
	}
</script>

{#if isOwnerOrAdminReader}
	{#if reading.state === 'reading' && rows.length === 0}
		<Skeleton variant="row" lines={2} label="Loading who is available" />
	{:else if rows.length > 0}
		<AvailableDoulaRows doulas={rows.slice(0, SHOWN_ROWS)} isTinted {busyId} onPut={put} onOffer={offer} />
		{#if rows.length > SHOWN_ROWS}
			<div class="flush"><Button label="More Doulas" variant="text" onClick={() => offer()} /></div>
		{/if}
	{:else if reading.state === 'failed'}
		<Notice variant="error" message="Who is available did not load." />
		<div><Button label="Try again" variant="secondary" onClick={read} /></div>
	{:else}
		<Text text="No Doula is available for these days." tone="muted" />
	{/if}
	{#if refusal}
		<Notice variant="error" message={refusal} />
	{/if}
	<AvailableDoulasDrawer
		bind:open={isOfferOpen}
		{hole}
		fetcher={apiFetchWithSession}
		{description}
		{offerTo}
		onDone={() => onDone(offerTo ? `Offer sent to ${offerTo.name}.` : 'Doula put on call.')}
	/>
{:else if cover.gaps.length > 0}
	<Text text="Every Owner and Admin has been told." tone="muted" />
{/if}

<style>
	.flush {
		margin-inline-start: calc(-1 * var(--space-4));
	}
</style>
