<script lang="ts">
	import { unreadWords } from '#lib/signalState.svelte.js';
	import { untrack } from 'svelte';
	import {
		coverGap,
		coverWords,
		gapDoulas,
		loadAvailableDoulas,
		sendOffer,
		type AvailableDoula,
		type HoleTarget
	} from '#lib/availableDoulas.js';
	import type { Fetcher } from '#lib/fetcher.js';
	import { dollarsToCents } from '#lib/money.js';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import { loadEngagementOnCall } from '#lib/onCall.js';
	import { spanWords } from '#lib/onCallBar.js';
	import { gapCover, type GapCover } from '#lib/onCallGap.js';
	import AvailableDoulaRows from '#lib/components/molecules/AvailableDoulaRows.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import MoneyInput from '#lib/components/atoms/MoneyInput.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';

	/*
	 * The Doulas who could take the days nobody is on call for, each with the
	 * one fact that decides it: free, or how many other births. An employee is
	 * put on call, a contractor is sent an Offer. Reads its own facts, so a
	 * screen that opens it needs a birth, its days and a way to fetch, and
	 * says what to read again once it has done something.
	 *
	 * A press on a second gap while it is open retargets it: the list is read
	 * again for the new days, never stacked beside the old.
	 */
	interface Properties {
		open?: boolean;
		hole?: HoleTarget;
		fetcher: Fetcher;
		/**
		One short line under the Client's name: the weeks along, and the due date.
		*/
		description?: string;
		/**
		Opens on this contractor's Offer form, where a record has already picked her.
		*/
		offerTo?: AvailableDoula;
		/**
		Told what was done, to say it on the screen underneath.
		*/
		onDone?: (message: string) => void | Promise<void>;
	}

	let { open = $bindable(false), hole, fetcher, description, offerTo, onDone }: Properties = $props();

	type Reading =
		| { state: 'reading' }
		| { state: 'failed' }
		| { state: 'landed'; doulas: AvailableDoula[]; cover: GapCover; target: HoleTarget };
	let reading = $state<Reading>({ state: 'reading' });
	let offering = $state<AvailableDoula>();
	let refocusedId = $state<string>();
	let busyId = $state('');
	let refusal = $state('');
	let fee = $state('');
	let area = $state('');
	let feeError = $state('');
	let areaError = $state('');

	const target = $derived(reading.state === 'landed' ? reading.target : hole!);
	const span = $derived(spanWords(target.start, target.end));

	async function readDoulas(asked: HoleTarget, key: number) {
		try {
			const onCall = await loadEngagementOnCall(fetcher, asked.practiceId, asked.engagementId);
			// The gap as the birth's page reads it, whose days can run past the ones pressed.
			const cover = gapCover(onCall, asked.clock, new Date(), asked) ?? { when: spanWords(asked.start, asked.end), start: asked.start, end: asked.end, gapIds: asked.gapIds, gaps: [] };
			const covered = { ...asked, start: cover.start, end: cover.end, gapIds: cover.gapIds };
			const doulas = gapDoulas(onCall, cover, await loadAvailableDoulas(fetcher, covered));
			if (key === readKey) reading = { state: 'landed', doulas, cover, target: covered };
		} catch {
			if (key === readKey) reading = { state: 'failed' };
		}
	}

	let readKey = 0;
	$effect(() => {
		if (!open || !hole) return;
		const asked = hole;
		const key = ++readKey;
		untrack(() => {
			reading = { state: 'reading' };
			offering = offerTo;
			refocusedId = undefined;
			refusal = '';
			busyId = '';
		});
		void readDoulas(asked, key);
	});

	async function finish(message: string) {
		open = false;
		await onDone?.(message);
	}

	async function put(doula: AvailableDoula) {
		busyId = doula.staffId;
		refusal = '';
		try {
			const { target: at, cover } = reading as Extract<Reading, { state: 'landed' }>;
			await finish(await coverGap(fetcher, at, cover, doula));
		} catch (error) {
			refusal = (error as Error).message;
		} finally {
			busyId = '';
		}
	}

	function startOffer(doula: AvailableDoula) {
		offering = doula;
		fee = '';
		area = '';
		areaError = '';
		feeError = '';
		refusal = '';
	}

	function cancelOffer() {
		refocusedId = offering?.staffId;
		offering = undefined;
	}

	async function submitOffer(event: SubmitEvent) {
		event.preventDefault();
		const feeCents = dollarsToCents(fee);
		if (feeCents === undefined) {
			feeError = fee.trim() === '' ? 'Enter a fee' : 'Enter a fee greater than zero';
			return;
		}
		feeError = '';
		if (area.trim() === '') {
			areaError = 'Enter an area';
			return;
		}
		areaError = '';
		busyId = offering!.staffId;
		refusal = '';
		try {
			const { name } = offering!;
			await sendOffer(fetcher, target, { staffId: offering!.staffId }, { feeCents, area: area.trim(), words: coverWords(span) });
			await finish(`Offer sent to ${name}.`);
		} catch (error) {
			refusal = (error as Error).message;
		} finally {
			busyId = '';
		}
	}
</script>

{#if hole}
	<Drawer
		bind:open
		heading={offering ? 'Send an Offer' : hole.clientName}
		description={offering ? `${offering.name}, ${span}` : description}
		initialFocus={offering ? 'first-field' : 'panel'}
	>
		{#if offering}
			<StackedForm onSubmit={submitOffer} onCancel={cancelOffer} keeps="offer-days:{offering.staffId}">
				<LabeledField label="Fee for the days" error={feeError} width={10}>
					{#snippet children({ id, describedBy, invalid, width })}
						<MoneyInput
							{id}
							{describedBy}
							{invalid}
							{width}
							value={fee}
							onInput={(value) => (fee = value)}
						/>
					{/snippet}
				</LabeledField>
				<LabeledField label="Area" error={areaError} hint="Shown before accepting: first initial, area, due date, fee">
					{#snippet children({ id, describedBy, invalid })}
						<TextInput {id} {describedBy} {invalid} value={area} onInput={(value) => (area = value)} />
					{/snippet}
				</LabeledField>
				{#if refusal}
					<Notice message={refusal} variant="error" />
				{/if}
				<div class="actions">
					<Button label="Send Offer" type="submit" loading={busyId !== ''} />
					<Button label="Cancel" variant="text" onClick={cancelOffer} />
				</div>
			</StackedForm>
		{:else}
			<div class="heading">
				<Heading level={3} text="Available" />
				<span class="days">{reading.state === 'landed' ? reading.cover.when : span}</span>
			</div>
			{#if reading.state === 'reading'}
				<Skeleton variant="row" lines={4} label="Loading who is available" />
			{:else if reading.state === 'failed'}
				<Notice message={unreadWords('Who is available did not load.')} variant="error" />
			{:else if reading.doulas.length === 0}
				<Text text="No Doula is available for these days." tone="muted" />
			{:else}
				<AvailableDoulaRows doulas={reading.doulas} {busyId} {refocusedId} onPut={put} onOffer={startOffer} />
				{#if refusal}
					<Notice message={refusal} variant="error" />
				{/if}
			{/if}
		{/if}
	</Drawer>
{/if}

<style>
	@layer components {
		.heading {
			display: flex;
			flex-wrap: wrap;
			align-items: baseline;
			gap: var(--space-1) var(--space-3);
		}

		.days {
			color: var(--color-warning);
			font-weight: var(--font-weight-semibold);
		}

		.actions {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-3);
		}
	}
</style>
