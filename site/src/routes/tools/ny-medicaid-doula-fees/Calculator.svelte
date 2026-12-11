<!--
@component
The fee calculator (#3086), added on top of the page's plain rate table.
The form renders only once the script is running. Until then, and for
good if the script never loads, a visitor sees a one-line note and no form
that does nothing.

The rates and limits are fees.ts, the same module the table reads. There
is no form to submit: the answer is an `output` that updates as the
visitor changes a field, and nothing leaves the page.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import {
		birthCents,
		clampVisits,
		formatCents,
		MAX_PERINATAL_VISITS,
		perinatalCents,
		RATES_IN_CENTS,
		REGIONS,
		totalCents,
		type Region
	} from './fees.js';

	let isReady = $state(false);
	let typedVisits = $state(0);
	let wasAtBirth = $state(false);
	let region = $state<Region | undefined>();

	onMount(() => {
		isReady = true;
	});

	const visits = $derived(clampVisits(typedVisits));
	const isOverLimit = $derived(Math.trunc(typedVisits) > MAX_PERINATAL_VISITS);
</script>

{#if !isReady}
	<p>The calculator needs scripts turned on. The table above has every rate.</p>
{:else}
	<stack-l>
		<div class="field">
			<label for="visits">Perinatal visits</label>
			<p id="visits-hint" class="hint">Prenatal or postpartum, from 0 to {MAX_PERINATAL_VISITS}</p>
			<input
				id="visits"
				type="number"
				inputmode="numeric"
				min="0"
				max={MAX_PERINATAL_VISITS}
				step="1"
				value={typedVisits}
				aria-describedby="visits-hint"
				oninput={(event) => {
					typedVisits = event.currentTarget.valueAsNumber;
				}}
			/>
			{#if isOverLimit}
				<p class="hint">
					The schedule pays for up to {MAX_PERINATAL_VISITS} visits, so I've counted {MAX_PERINATAL_VISITS}.
				</p>
			{/if}
		</div>

		<div class="choice">
			<input id="birth" type="checkbox" bind:checked={wasAtBirth} />
			<label for="birth">Include the birth</label>
		</div>

		<fieldset>
			<legend>Region</legend>
			<stack-l>
				{#each REGIONS as option (option.id)}
					<div class="choice">
						<input id={`region-${option.id}`} type="radio" name="region" value={option.id} bind:group={region} />
						<label for={`region-${option.id}`}>{option.label}</label>
					</div>
				{/each}
			</stack-l>
		</fieldset>

		<output class="result" for="visits birth region-nyc region-rest-of-state">
			{#if region === undefined}
				<p>Pick a region to see your total.</p>
			{:else}
				<stack-l>
					<p>
						{visits}
						{visits === 1 ? 'visit' : 'visits'} × {formatCents(RATES_IN_CENTS[region].perinatalVisit)} = {formatCents(
							perinatalCents(region, visits)
						)}
					</p>
					{#if wasAtBirth}
						<p>The birth is {formatCents(birthCents(region, wasAtBirth))}</p>
					{/if}
					<p class="total">Your total at fee-for-service rates is {formatCents(totalCents(region, visits, wasAtBirth))}</p>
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
	legend {
		font-weight: var(--text-label-weight);
	}

	.hint {
		color: var(--color-on-surface-variant);
	}

	input[type='number'] {
		inline-size: calc(var(--space-12) * 2);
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
	}

	.total {
		font-weight: var(--text-label-weight);
	}

	input:focus-visible {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}
</style>
