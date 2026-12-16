<script lang="ts">
	import { apiFetchWithSession } from '#lib/api.js';
	import { holeTarget, loadAvailableDoulas, putOnCall, type AvailableDoula } from '#lib/availableDoulas.js';
	import { saveGap, type CoverageGap } from '#lib/onCall.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import AvailableDoulaRows from '#lib/components/molecules/AvailableDoulaRows.svelte';
	import AvailableDoulasDrawer from '#lib/components/organisms/AvailableDoulasDrawer.svelte';

	/*
	 * The Doulas who could take a birth's days nobody holds, as the record
	 * draws them (ADR-0077): a few tinted rows with the act, and the rest in
	 * the drawer. Only an Owner or an Admin can put a Doula on call, so the
	 * caller draws this for no one else. A Doula already on the birth is put
	 * on call for these days; a contractor is sent an Offer.
	 */
	interface Properties {
		practiceId: string;
		timeZone: string;
		engagementId: string;
		clientName: string;
		dueDate?: string | null;
		start: string;
		end: string;
		gapIds: string[];
		/**
		The recorded times nobody covers, and the Doulas already on the birth who could be named to cover them.
		*/
		gaps: CoverageGap[];
		onBirth: { staffId: string; name: string }[];
		/**
		The weeks along and the due day, under the Client's name in the drawer.
		*/
		description?: string;
		onDone: (message: string) => void | Promise<void>;
	}

	let { practiceId, timeZone, engagementId, clientName, dueDate, start, end, gapIds, gaps, onBirth, description, onDone }: Properties = $props();

	const hole = $derived(holeTarget(practiceId, timeZone, { engagementId, clientName, dueDate }, { kind: 'nobody', start, end, gapIds }));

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

	$effect(() => {
		void `${hole.engagementId}${hole.start}${hole.end}`;
		void read();
	});

	const onBirthRows = $derived(
		gaps.length === 0
			? []
			: onBirth.map((doula): AvailableDoula => ({ ...doula, why: 'On this birth already', isContractor: false }))
	);
	const attached = $derived(new Set(onBirth.map((doula) => doula.staffId)));
	const rows = $derived([
		...onBirthRows,
		...(reading.state === 'landed' ? reading.doulas.filter((doula) => !attached.has(doula.staffId) || doula.isContractor) : [])
	]);

	const SHOWN_ROWS = 3;
	let busyId = $state('');
	let refusal = $state('');
	let offerTo = $state<AvailableDoula>();
	let isDrawerOpen = $state(false);

	async function put(doula: AvailableDoula) {
		busyId = doula.staffId;
		refusal = '';
		try {
			if (onBirthRows.some((each) => each.staffId === doula.staffId)) {
				for (const gap of gaps) {
					await saveGap(
						apiFetchWithSession,
						practiceId,
						engagementId,
						{ staffId: gap.staffId, startsAt: gap.startsAt, endsAt: gap.endsAt, reason: gap.reason, coveringStaffId: doula.staffId },
						gap.id
					);
				}
			} else {
				await putOnCall(apiFetchWithSession, hole, doula.staffId);
			}
			await onDone(`${doula.name} is on call for ${clientName}`);
		} catch (error) {
			refusal = error instanceof Error ? error.message : 'We could not put the Doula on call.';
		} finally {
			busyId = '';
		}
	}

	function openDrawer(doula?: AvailableDoula) {
		offerTo = doula;
		isDrawerOpen = true;
	}
</script>

{#if reading.state === 'reading' && rows.length === 0}
	<Skeleton variant="row" lines={2} label="Loading who is available" />
{:else if rows.length > 0}
	<AvailableDoulaRows doulas={rows.slice(0, SHOWN_ROWS)} isTinted {busyId} onPut={put} onOffer={openDrawer} />
	{#if rows.length > SHOWN_ROWS}
		<div><Button label="More Doulas" variant="text" onClick={() => openDrawer()} /></div>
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
	bind:open={isDrawerOpen}
	{hole}
	fetcher={apiFetchWithSession}
	{description}
	{offerTo}
	onDone={() => onDone(offerTo ? `Offer sent to ${offerTo.name}` : `Doula put on call for ${clientName}`)}
/>
