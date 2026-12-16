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
	import Checkbox from '$ui/atoms/Checkbox.svelte';
	import TextInput from '$ui/atoms/TextInput.svelte';
	import LabeledField from '$ui/molecules/LabeledField.svelte';
	import RadioGroup from '$ui/molecules/RadioGroup.svelte';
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
	let texts = $state<Record<string, string>>({});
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
				<LabeledField
					id={`fee-${service.id}`}
					label={service.countLabel ?? `Include the ${service.unit}`}
					orientation="inline"
				>
					{#snippet children({ id, describedBy })}
						<Checkbox
							{id}
							{describedBy}
							checked={counts[service.id] === 1}
							onChange={(checked) => {
								typed[service.id] = checked ? 1 : 0;
							}}
						/>
					{/snippet}
				</LabeledField>
			{:else}
				<LabeledField id={`fee-${service.id}`} label={service.countLabel ?? service.label} hint={hintOf(service)} width={5}>
					{#snippet children({ id, describedBy, width })}
						<TextInput
							{id}
							{describedBy}
							{width}
							type="number"
							inputmode="numeric"
							min={0}
							max={service.max}
							step={1}
							value={texts[service.id] ?? '0'}
							onInput={(next) => {
								texts[service.id] = next;
								typed[service.id] = next.trim() === '' ? NaN : Number(next);
							}}
						/>
					{/snippet}
				</LabeledField>
				{#if isOverLimit(service)}
					<p class="hint">
						The schedule pays for up to {service.max}
						{service.units}, so I've counted {service.max}.
					</p>
				{/if}
			{/if}
		{/each}

		{#if overflow !== undefined}
			<p class="hint">{`The schedule pays for up to ${overflow.max} ${overflow.units} in all, so I've counted ${overflow.max}.`}</p>
		{/if}

		{#if hasRegions}
			<RadioGroup
				name="region"
				legend="Region"
				options={fees.regions.map((option) => ({ value: option.id, label: option.label }))}
				value={picked}
				onChange={(next) => (picked = next)}
			/>
		{/if}

		<output class="result stack-l" for={fieldIds}>
			{#if region === undefined}
				<p>Pick a region to see your total.</p>
			{:else}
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
			{/if}
		</output>
	</stack-l>
{/if}

<style>
	.hint {
		color: var(--color-on-surface-variant);
	}

	.result {
		padding: var(--space-4);
		border-radius: var(--radius-card);
		background-color: var(--color-surface-bright);
	}

	.total {
		font-weight: var(--text-label-weight);
	}
</style>
