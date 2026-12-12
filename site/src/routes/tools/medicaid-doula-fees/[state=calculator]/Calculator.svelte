<!--
@component
The fee calculator (#3086, #3326), added on top of a state page's plain rate
table. The form renders only once the script is running. Until then, and
for good if the script never loads, a visitor sees a one-line note and no
form that does nothing.

It reads the same state figures as the table: one field for each service,
a checkbox for a service paid once in a pregnancy, and a region choice
when the state prices by region. There is no form to submit: the answer is
an `output` that updates as the visitor changes a field, and nothing leaves
the page.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import {
		clampCounts,
		countedServices,
		formatCents,
		lineCents,
		overflowingPool,
		totalCents,
		type FeeService,
		type StateFees
	} from '#lib/medicaidFees.js';

	interface Properties {
		fees: StateFees;
	}

	let { fees }: Properties = $props();

	let isReady = $state(false);
	let typed = $state<Record<string, number>>({});
	let picked = $state<string | undefined>();

	onMount(() => {
		isReady = true;
	});

	const hasRegions = $derived(fees.regions.length > 1);
	const region = $derived(hasRegions ? picked : fees.regions[0]?.id);
	const services = $derived(countedServices(fees));
	const counts = $derived(clampCounts(fees, typed));
	const overflow = $derived(overflowingPool(fees, typed));
	const fieldIds = $derived(
		[...services.map((service) => `fee-${service.id}`), ...(hasRegions ? fees.regions.map((option) => `region-${option.id}`) : [])].join(' ')
	);

	function isOnce(service: FeeService): boolean {
		return service.max === 1;
	}

	function hintOf(service: FeeService): string {
		const range = service.max === undefined ? 'as many as you bill' : `from 0 to ${service.max}`;
		return service.countHint === undefined ? range.charAt(0).toUpperCase() + range.slice(1) : `${service.countHint}, ${range}`;
	}

	function isOverLimit(service: FeeService): boolean {
		return service.max !== undefined && Math.trunc(typed[service.id] ?? 0) > service.max;
	}
</script>

{#if !isReady}
	<p>The calculator needs scripts turned on. The table above has every rate.</p>
{:else}
	<stack-l>
		{#each services as service (service.id)}
			{#if isOnce(service)}
				<div class="choice">
					<input
						id={`fee-${service.id}`}
						type="checkbox"
						checked={counts[service.id] === 1}
						onchange={(event) => {
							typed[service.id] = event.currentTarget.checked ? 1 : 0;
						}}
					/>
					<label for={`fee-${service.id}`}>{service.countLabel ?? `Include the ${service.unit}`}</label>
				</div>
			{:else}
				<div class="field">
					<label for={`fee-${service.id}`}>{service.countLabel ?? service.label}</label>
					<p id={`fee-${service.id}-hint`} class="hint">{hintOf(service)}</p>
					<input
						id={`fee-${service.id}`}
						type="number"
						inputmode="numeric"
						min="0"
						max={service.max}
						step="1"
						value={typed[service.id] ?? 0}
						aria-describedby={`fee-${service.id}-hint`}
						oninput={(event) => {
							typed[service.id] = event.currentTarget.valueAsNumber;
						}}
					/>
					{#if isOverLimit(service)}
						<p class="hint">
							The schedule pays for up to {service.max}
							{service.units}, so I've counted {service.max}.
						</p>
					{/if}
				</div>
			{/if}
		{/each}

		{#if overflow !== undefined}
			<p class="hint">{`The schedule pays for up to ${overflow.max} ${overflow.units} in all, so I've counted ${overflow.max}.`}</p>
		{/if}

		{#if hasRegions}
			<fieldset>
				<legend>Region</legend>
				<stack-l>
					{#each fees.regions as option (option.id)}
						<div class="choice">
							<input id={`region-${option.id}`} type="radio" name="region" value={option.id} bind:group={picked} />
							<label for={`region-${option.id}`}>{option.label}</label>
						</div>
					{/each}
				</stack-l>
			</fieldset>
		{/if}

		<output class="result" for={fieldIds}>
			{#if region === undefined}
				<p>Pick a region to see your total.</p>
			{:else}
				<stack-l>
					{#each services as service (service.id)}
						{#if isOnce(service)}
							{#if counts[service.id] === 1}
								<p>The {service.unit} is {formatCents(lineCents(service, region, 1))}</p>
							{/if}
						{:else}
							<p>
								{counts[service.id]}
								{counts[service.id] === 1 ? service.unit : service.units} × {formatCents(service.cents[region] ?? 0)} = {formatCents(
									lineCents(service, region, counts[service.id] ?? 0)
								)}
							</p>
						{/if}
					{/each}
					<p class="total">Your total at fee-for-service rates is {formatCents(totalCents(fees, region, counts))}</p>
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
