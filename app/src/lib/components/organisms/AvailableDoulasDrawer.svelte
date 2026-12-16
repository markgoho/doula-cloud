<script lang="ts">
	import { untrack } from 'svelte';
	import {
		coverWords,
		feeCentsOf,
		loadAvailableDoulas,
		putOnCall,
		sendOffer,
		type AvailableDoula,
		type HoleTarget
	} from '#lib/availableDoulas.js';
	import type { Fetcher } from '#lib/fetcher.js';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import { spanWords } from '#lib/onCallBar.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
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
		onDone?: () => void | Promise<void>;
	}

	let { open = $bindable(false), hole, fetcher, description, onDone }: Properties = $props();

	type Reading = { state: 'reading' } | { state: 'failed' } | { state: 'landed'; doulas: AvailableDoula[] };
	let reading = $state<Reading>({ state: 'reading' });
	let offering = $state<AvailableDoula>();
	let busyId = $state('');
	let refusal = $state('');
	let fee = $state('');
	let area = $state('');
	let feeError = $state('');
	let areaError = $state('');

	const span = $derived(spanWords(hole!.start, hole!.end));

	async function readDoulas(asked: HoleTarget, key: number) {
		try {
			const doulas = await loadAvailableDoulas(fetcher, asked);
			if (key === readKey) reading = { state: 'landed', doulas };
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
			offering = undefined;
			refusal = '';
			busyId = '';
		});
		void readDoulas(asked, key);
	});

	async function finish() {
		open = false;
		await onDone?.();
	}

	async function put(doula: AvailableDoula) {
		busyId = doula.staffId;
		refusal = '';
		try {
			await putOnCall(fetcher, hole!, doula.staffId);
			await finish();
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

	async function submitOffer(event: SubmitEvent) {
		event.preventDefault();
		const feeCents = feeCentsOf(fee);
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
			await sendOffer(fetcher, hole!, { staffId: offering!.staffId }, { feeCents, area: area.trim(), words: coverWords(span) });
			await finish();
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
			<StackedForm onSubmit={submitOffer}>
				<LabeledField label="Fee for the days" error={feeError} width={10}>
					{#snippet children({ id, describedBy, invalid, width })}
						<TextInput
							{id}
							{describedBy}
							{invalid}
							{width}
							prefix="$"
							type="number"
							step={0.01}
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
					<Button label="Send the Offer" type="submit" loading={busyId !== ''} />
					<Button label="Cancel" variant="text" onClick={() => (offering = undefined)} />
				</div>
			</StackedForm>
		{:else}
			<div class="heading">
				<Heading level={3} text="Available" />
				<span class="days">{span}</span>
			</div>
			{#if reading.state === 'reading'}
				<Skeleton variant="row" lines={4} label="Loading who is available" />
			{:else if reading.state === 'failed'}
				<Notice message="Who is available did not load." variant="error" />
			{:else if reading.doulas.length === 0}
				<Text text="No Doula is available for these days." tone="muted" />
			{:else}
				<ul class="people">
					{#each reading.doulas as doula, index (doula.staffId)}
						<li>
							<Avatar firstName={doula.name.split(' ', 1)[0]!} lastName={doula.name.split(' ').slice(1).join(' ')} personId={doula.staffId} size="md" />
							<span class="who">
								<span class="name">{doula.name}</span>
								<span class="fact">{doula.why}</span>
							</span>
							{#if doula.isContractor}
								<Button label="Send an Offer" variant="secondary" size="sm" ariaLabel="Send an Offer, {doula.name}" onClick={() => startOffer(doula)} />
							{:else}
								<Button
									label="Put on call"
									variant={index === 0 ? 'primary' : 'secondary'}
									size="sm"
									ariaLabel="Put on call, {doula.name}"
									loading={busyId === doula.staffId}
									disabled={busyId !== '' && busyId !== doula.staffId}
									onClick={() => put(doula)}
								/>
							{/if}
						</li>
					{/each}
				</ul>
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
			justify-content: space-between;
			gap: var(--space-1) var(--space-3);
		}

		.days {
			color: var(--color-warning);
			font-weight: var(--font-weight-semibold);
		}

		/* jscpd:ignore-start -- the drawer demo page draws the same pick list rows (ADR-0077) */
		.people {
			display: grid;
			gap: var(--space-3);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.people li {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-3);
		}

		.who {
			display: grid;
			flex: 1 1 7rem;
			min-inline-size: 0;
			overflow-wrap: break-word;
		}

		.name {
			font-weight: var(--font-weight-semibold);
		}
		/* jscpd:ignore-end */

		.fact {
			color: var(--color-on-surface-variant);
		}

		.actions {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-3);
		}
	}
</style>
