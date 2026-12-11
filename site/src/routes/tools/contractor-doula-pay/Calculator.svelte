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
	let typedFee = $state(0);
	let splitKind = $state<SplitKind>('percent');
	let typedPercent = $state(0);
	let typedFlat = $state(0);
	let typedClients = $state(1);

	onMount(() => {
		isReady = true;
	});

	const feeCents = $derived(dollarsToCents(typedFee));
	const split = $derived<Split>(
		splitKind === 'percent'
			? { kind: 'percent', value: percentToBasisPoints(typedPercent) }
			: { kind: 'flat', value: dollarsToCents(typedFlat) }
	);
	const pay = $derived(payPerMonth(feeCents, split, typedClients));
	const isOverLimit = $derived(Math.trunc(typedClients) > MAX_CLIENTS);
	const isFlatOver = $derived(isFlatOverFee(feeCents, split));
</script>

{#if !isReady}
	<p>The calculator needs JavaScript turned on. The example above shows the arithmetic.</p>
{:else}
	<stack-l>
		<div class="field">
			<label for="fee">Package fee for one client</label>
			<p id="fee-hint" class="hint">In dollars</p>
			<input
				id="fee"
				type="number"
				inputmode="decimal"
				min="0"
				step="0.01"
				value={typedFee}
				aria-describedby="fee-hint"
				oninput={(event) => {
					typedFee = event.currentTarget.valueAsNumber;
				}}
			/>
		</div>

		<fieldset>
			<legend>How the contractor is paid</legend>
			<stack-l>
				<div class="choice">
					<input id="split-percent" type="radio" name="split" value="percent" bind:group={splitKind} />
					<label for="split-percent">A percentage of the fee</label>
				</div>
				<div class="choice">
					<input id="split-flat" type="radio" name="split" value="flat" bind:group={splitKind} />
					<label for="split-flat">A flat amount for each client</label>
				</div>
			</stack-l>
		</fieldset>

		{#if splitKind === 'percent'}
			<div class="field">
				<label for="percent">Percentage to the contractor</label>
				<p id="percent-hint" class="hint">From 0 to 100</p>
				<input
					id="percent"
					type="number"
					inputmode="decimal"
					min="0"
					max="100"
					step="any"
					value={typedPercent}
					aria-describedby="percent-hint"
					oninput={(event) => {
						typedPercent = event.currentTarget.valueAsNumber;
					}}
				/>
			</div>
		{:else}
			<div class="field">
				<label for="flat">Flat amount to the contractor</label>
				<p id="flat-hint" class="hint">In dollars, for each client</p>
				<input
					id="flat"
					type="number"
					inputmode="decimal"
					min="0"
					step="0.01"
					value={typedFlat}
					aria-describedby="flat-hint"
					oninput={(event) => {
						typedFlat = event.currentTarget.valueAsNumber;
					}}
				/>
			</div>
		{/if}

		<div class="field">
			<label for="clients">Clients in a month</label>
			<p id="clients-hint" class="hint">A whole number</p>
			<input
				id="clients"
				type="number"
				inputmode="numeric"
				min="0"
				max={MAX_CLIENTS}
				step="1"
				value={typedClients}
				aria-describedby="clients-hint"
				oninput={(event) => {
					typedClients = event.currentTarget.valueAsNumber;
				}}
			/>
			{#if isOverLimit}
				<p class="hint">The most you can enter is {MAX_CLIENTS.toLocaleString('en-US')}.</p>
			{/if}
		</div>

		<output class="result" for="fee split-percent split-flat percent flat clients">
			{#if feeCents === 0}
				<p>Enter a package fee to see what you pay the contractor.</p>
			{:else}
				<stack-l>
					<p class="heading">For each client</p>
					<p>You pay the contractor {formatCents(pay.perClient.contractorCents)}</p>
					<p>You keep {formatCents(pay.perClient.agencyCents)}</p>
					<p class="heading">
						For {clampClients(typedClients)}
						{clampClients(typedClients) === 1 ? 'client' : 'clients'} in a month
					</p>
					<p class="total">You pay the contractor {formatCents(pay.contractorCents)}</p>
					<p class="total">You keep {formatCents(pay.agencyCents)}</p>
					{#if isFlatOver}
						<p class="hint">The flat amount is more than the fee, so you would pay out more than you take in.</p>
					{/if}
				</stack-l>
			{/if}
		</output>
	</stack-l>
{/if}

<style>
	.field {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	label,
	legend,
	.heading {
		font-weight: var(--text-label-weight);
	}

	.hint {
		color: var(--color-on-surface-variant);
	}

	input[type='number'] {
		inline-size: calc(var(--space-12) * 2);
		max-inline-size: 100%;
		padding: var(--space-3);
		border: var(--border-thin) solid var(--color-outline);
		border-radius: var(--radius);
		background-color: var(--color-surface);
		color: var(--color-on-surface);
		font: inherit;
	}

	.choice {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}

	.choice input {
		flex: none;
		inline-size: var(--space-5);
		block-size: var(--space-5);
		margin: 0;
		accent-color: var(--color-primary);
	}

	fieldset {
		min-inline-size: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	legend {
		padding: 0;
		margin-block-end: var(--space-2);
	}

	.result {
		display: block;
		padding: var(--space-4);
		border: var(--border-thin) solid var(--color-outline-variant);
		border-radius: var(--radius);
		background-color: var(--color-surface-bright);
		overflow-wrap: anywhere;
	}

	.total {
		font-variant-numeric: tabular-nums;
	}

	input:focus-visible {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}
</style>
