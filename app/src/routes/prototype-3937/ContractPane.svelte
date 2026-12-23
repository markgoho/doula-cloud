<script lang="ts">
	// PROTOTYPE (#3937): the Contract, as a draft being filled in and as it stands after.
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import ContractStatus from '#lib/components/molecules/ContractStatus.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import Field from '../prototype-shared/Field.svelte';
	import { cents, money, type Walk } from './walk.svelte.js';

	let { walk, phase, onSave }: { walk: Walk; phase: 'form' | 'draft' | 'signed' | 'raised'; onSave: () => void } = $props();

	let error = $state<string>();
	const isByHour = $derived(walk.soldBy !== 'price' || phase === 'signed' || phase === 'raised');
	const price = $derived(isByHour ? walk.hourPriceCents : cents(walk.flatPrice));
	const rows = $derived([
		{ label: 'Price', value: money(phase === 'raised' ? price + walk.addedCents : price) },
		...(isByHour
			? [
					{ label: walk.hasNight ? 'Day hours' : 'Hours', value: `${walk.dayHours} at ${money(cents(walk.rates.hourly))}` },
					...(walk.hasNight ? [{ label: 'Night hours', value: `${walk.nightHours} at ${money(cents(walk.rates.night))}` }] : [])
				]
			: []),
		...(phase === 'raised' ? [{ label: 'Hours added', value: `${walk.addedWords}, ${money(walk.addedCents)}. Agreed by Camille Boyd, Dec 23` }] : [])
	]);

	function save(event: SubmitEvent) {
		event.preventDefault();
		error = walk.soldBy === undefined ? 'Select how this care is sold' : undefined;
		if (!error) onSave();
	}
</script>

{#snippet onePrice()}
	<Field label="Price" hint="In dollars" kind="money" width={10} value={walk.flatPrice} onInput={(value) => (walk.price = value)} />
{/snippet}

{#snippet byHour()}
	<stack-l space="var(--space-4)">
		<div class="pair">
			<Field label={walk.hasNight ? 'Day hours' : 'Hours'} kind="number" width={4} value={walk.dayHours} onInput={(value) => (walk.dayHours = value)} />
			<Field label={walk.hasNight ? 'Day rate' : 'Hourly rate'} kind="money" width={5} value={walk.rates.hourly} onInput={(value) => (walk.rates.hourly = value)} />
		</div>
		{#if walk.hasNight}
			<div class="pair">
				<Field label="Night hours" kind="number" width={4} value={walk.nightHours} onInput={(value) => (walk.nightHours = value)} />
				<Field label="Night rate" kind="money" width={5} value={walk.rates.night} onInput={(value) => (walk.rates.night = value)} />
			</div>
		{/if}
		<p class="price" aria-live="polite"><span>Price</span> <strong>{money(walk.hourPriceCents)}</strong></p>
	</stack-l>
{/snippet}

{#snippet acts()}
	<Button label="Send Contract" icon="paper-plane-tilt" />
	<Button label="Change the Draft" variant="secondary" />
{/snippet}

{#snippet text()}
	<p>This Contract is between Rooted Birth Collective and Camille Boyd.</p>
{/snippet}

{#if phase === 'form'}
	<StackedForm onSubmit={save}>
		<Heading level={3} text="Change the Draft Contract" />
		{#if walk.offersBoth}
			<RadioGroup
				legend="How is this care sold?"
				options={[
					{ value: 'price', label: 'One price', conditional: onePrice },
					{ value: 'hour', label: 'By the hour', conditional: byHour }
				]}
				value={walk.chosen}
				onChange={(value) => {
					walk.chosen = value;
					error = undefined;
				}}
				{error}
			/>
		{:else if walk.soldBy === 'hour'}
			{@render byHour()}
		{:else}
			{@render onePrice()}
		{/if}
		<FormActions>
			<Button label="Save Contract" type="submit" />
			<Button label="Cancel" variant="secondary" />
		</FormActions>
	</StackedForm>
{:else}
	<ContractStatus
		status={phase === 'draft' ? 'draft' : 'signed'}
		timeZone="America/New_York"
		clientName="Camille Boyd"
		hasSignedPdf={phase !== 'draft'}
		{rows}
		drafted={{ at: '2026-12-01T15:00:00Z', by: 'Renata Alvarez' }}
		sent={phase === 'draft' ? undefined : { at: '2026-12-01T16:00:00Z', by: 'Renata Alvarez' }}
		signed={phase === 'draft' ? undefined : { at: '2026-12-02T18:30:00Z', by: 'Camille Boyd' }}
		amountChangedAt={phase === 'raised' ? '2026-12-23T16:20:00Z' : undefined}
		acts={phase === 'draft' ? acts : undefined}
		{text}
	/>
{/if}

<style>
	/* tokens:ignore -- a prototype's own size, on a branch that never merges. */
	.pair {
		display: grid;
		grid-template-columns: 6.5rem minmax(0, 1fr);
		gap: var(--space-4);
	}

	.price {
		display: flex;
		align-items: baseline;
		gap: var(--space-3);
		margin: 0;
	}

	.price strong {
		font-size: var(--text-subheading-size);
		font-variant-numeric: tabular-nums;
	}
</style>
