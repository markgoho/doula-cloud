<script lang="ts">
	import { unreadWords } from '#lib/signalState.svelte.js';
	import { untrack } from 'svelte';
	import { apiFetchWithSession } from '#lib/api.js';
	import { coverGap, gapDoulas, holeTarget, loadAvailableDoulas, type AvailableDoula } from '#lib/availableDoulas.js';
	import type { EngagementOnCall } from '#lib/onCall.js';
	import { onCallClockOf } from '#lib/onCallClock.js';
	import { isOwnerOrAdmin } from '#lib/roles.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import AvailableDoulaRows from '#lib/components/molecules/AvailableDoulaRows.svelte';
	import AvailableDoulasDrawer from '#lib/components/organisms/AvailableDoulasDrawer.svelte';
	import type { GapCover } from '#lib/onCallGap.js';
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

	const rows = $derived(gapDoulas(onCall, cover, reading.state === 'landed' ? reading.doulas : []));

	let busyId = $state('');
	const SHOWN_ROWS = 3;
	let refusal = $state('');
	let offerTo = $state<AvailableDoula>();
	let isOfferOpen = $state(false);

	async function put(doula: AvailableDoula) {
		busyId = doula.staffId;
		refusal = '';
		try {
			await onDone(await coverGap(apiFetchWithSession, hole, cover, doula));
		} catch (error) {
			refusal = error instanceof Error ? error.message : "We couldn't put the Doula on call. Try again.";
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
		<Notice variant="error" message={unreadWords("Who is available didn't load.")} />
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
		{onDone}
	/>
{:else if cover.gaps.length > 0}
	<Text text="Every Owner and Admin has been told." tone="muted" />
{/if}

<style>
	.flush {
		margin-inline-start: calc(-1 * var(--space-4));
	}
</style>
