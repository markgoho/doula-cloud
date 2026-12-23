<!--
@component
The pay calculator (#3091), added on top of the page's plain worked example.
The form renders only once the script is running. Until then, and for good
if the script never loads, a visitor sees a one-line note and no form that
does nothing.

The arithmetic is pay.ts, the same module the worked example reads. There is
no form to submit: the answer is an `output` that updates as the visitor
changes a field, and nothing leaves the page.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import TextInput from '$ui/atoms/TextInput.svelte';
	import LabeledField from '$ui/molecules/LabeledField.svelte';
	import RadioGroup from '$ui/molecules/RadioGroup.svelte';
	import {
		clampClients,
		dollarsToCents,
		formatCents,
		isFlatOverFee,
		MAX_CLIENTS,
		payPerMonth,
		percentToBasisPoints,
		type Split,
		type SplitKind
	} from './pay.js';

	let isReady = $state(false);
	let typedFee = $state('0');
	let splitKind = $state<SplitKind>('percent');
	let typedPercent = $state('0');
	let typedFlat = $state('0');
	let typedClients = $state('1');

	onMount(() => {
		isReady = true;
	});

	// An empty box is not a zero: `valueAsNumber` read it as NaN, and the
	// arithmetic in pay.ts already answers NaN.
	const numberOf = (text: string) => (text.trim() === '' ? NaN : Number(text));

	const clients = $derived(numberOf(typedClients));
	const feeCents = $derived(dollarsToCents(numberOf(typedFee)));
	const split = $derived<Split>(
		splitKind === 'percent'
			? { kind: 'percent', value: percentToBasisPoints(numberOf(typedPercent)) }
			: { kind: 'flat', value: dollarsToCents(numberOf(typedFlat)) }
	);
	const pay = $derived(payPerMonth(feeCents, split, clients));
	const isOverLimit = $derived(Math.trunc(clients) > MAX_CLIENTS);
	const isFlatOver = $derived(isFlatOverFee(feeCents, split));
</script>

{#if !isReady}
	<p>The calculator needs JavaScript turned on. The example above shows the arithmetic.</p>
{:else}
	<stack-l>
		<LabeledField id="fee" label="Package fee for one client" hint="In dollars" width={10}>
			{#snippet children({ id, describedBy, width })}
				<TextInput
					{id}
					{describedBy}
					{width}
					type="number"
					inputmode="decimal"
					min={0}
					step={0.01}
					value={typedFee}
					onInput={(next) => (typedFee = next)}
				/>
			{/snippet}
		</LabeledField>

		<RadioGroup
			name="split"
			legend="How the contractor is paid"
			isInline
			options={[
				{ value: 'percent', label: 'A percentage of the fee' },
				{ value: 'flat', label: 'A flat amount for each client' }
			]}
			value={splitKind}
			onChange={(next) => (splitKind = next)}
		/>

		{#if splitKind === 'percent'}
			<LabeledField id="percent" label="Percentage to the contractor" hint="From 0 to 100" width={10}>
				{#snippet children({ id, describedBy, width })}
					<TextInput
						{id}
						{describedBy}
						{width}
						type="number"
						inputmode="decimal"
						min={0}
						max={100}
						value={typedPercent}
						onInput={(next) => (typedPercent = next)}
					/>
				{/snippet}
			</LabeledField>
		{:else}
			<LabeledField id="flat" label="Flat amount to the contractor" hint="In dollars, for each client" width={10}>
				{#snippet children({ id, describedBy, width })}
					<TextInput
						{id}
						{describedBy}
						{width}
						type="number"
						inputmode="decimal"
						min={0}
						step={0.01}
						value={typedFlat}
						onInput={(next) => (typedFlat = next)}
					/>
				{/snippet}
			</LabeledField>
		{/if}

		<LabeledField id="clients" label="Clients in a month" hint="A whole number" width={10}>
			{#snippet children({ id, describedBy, width })}
				<TextInput
					{id}
					{describedBy}
					{width}
					type="number"
					inputmode="numeric"
					min={0}
					max={MAX_CLIENTS}
					step={1}
					value={typedClients}
					onInput={(next) => (typedClients = next)}
				/>
			{/snippet}
		</LabeledField>
		{#if isOverLimit}
			<p class="hint">The most you can enter is {MAX_CLIENTS.toLocaleString('en-US')}.</p>
		{/if}

		<output class="result stack-l" for="fee split-percent split-flat percent flat clients">
			{#if feeCents === 0}
				<p>Enter a package fee to see what you pay the contractor.</p>
			{:else}
				<p class="heading">For each client</p>
				<p>You pay the contractor {formatCents(pay.perClient.contractorCents)}</p>
				<p>You keep {formatCents(pay.perClient.agencyCents)}</p>
				<p class="heading">
					For {clampClients(clients)}
					{clampClients(clients) === 1 ? 'client' : 'clients'} in a month
				</p>
				<p class="total">You pay the contractor {formatCents(pay.contractorCents)}</p>
				<p class="total">You keep {formatCents(pay.agencyCents)}</p>
				{#if isFlatOver}
					<p class="hint">The flat amount is more than the fee, so you would pay out more than you take in.</p>
				{/if}
			{/if}
		</output>
	</stack-l>
{/if}

<style>
	.hint {
		color: var(--color-on-surface-variant);
	}

	.heading {
		font-weight: var(--text-label-weight);
	}

	.result {
		padding: var(--space-4);
		border-radius: var(--radius-card);
		background-color: var(--color-surface-bright);
		overflow-wrap: anywhere;
	}

	.total {
		font-variant-numeric: tabular-nums;
	}
</style>
