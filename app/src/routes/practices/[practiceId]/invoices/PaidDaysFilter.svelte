<script lang="ts">
	/*
	 * Which days the Invoices were paid on (#2895), counted by the day paid in
	 * the Practice's zone. The two days are drawn once asked for, and are
	 * refused in the words the payer payments screen uses.
	 */
	import Button from '#lib/components/atoms/Button.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import DateRangeFields from '#lib/components/molecules/DateRangeFields.svelte';
	import { isRefused, paidPeriodOf } from '#lib/claimPayments.js';
	import { rangeErrors, type RangeErrors } from '#lib/dayRange.js';
	import { periodPresets, type SentDays } from '#lib/sentPeriod.js';
	import { dayIn } from '#lib/zonedTime.js';

	let {
		days,
		timeZone,
		onChoose
	}: {
		days?: SentDays;
		timeZone: string;
		onChoose: (days: SentDays | undefined) => void;
	} = $props();

	const CHOSEN = 'chosen';

	const today = $derived(dayIn(new Date(), timeZone));
	const presets = $derived(periodPresets(today));
	const options = $derived([
		{ value: '', label: 'Any time' },
		...presets.map(({ value, label }) => ({ value, label: `Paid ${label}` })),
		{ value: CHOSEN, label: 'Paid between two days' }
	]);
	const named = $derived(presets.find((preset) => preset.days.from === days?.from && preset.days.to === days.to));
	let value = $derived(days ? (named?.value ?? CHOSEN) : '');
	let from = $derived(days?.from ?? '');
	let to = $derived(days?.to ?? '');
	let errors = $state<RangeErrors>({});

	function choose(chosen: string) {
		value = chosen;
		errors = {};
		if (chosen !== CHOSEN) onChoose(presets.find((preset) => preset.value === chosen)?.days);
	}

	function show(event: SubmitEvent) {
		event.preventDefault();
		errors = rangeErrors(from, to);
		if (!isRefused(errors)) onChoose(paidPeriodOf({ from, to }));
	}
</script>

<div role="group" aria-label="When paid">
	<Select pill ariaLabel="When paid" name="paid" {options} {value} onChange={choose} />
	{#if value === CHOSEN}
		<!-- typed-work:ignore: a filter, kept in the address. -->
		<!-- stacked-form:ignore: a filter of two dates and Show, as the payer payments screen's is -->
		<form novalidate onsubmit={show}>
			<DateRangeFields bind:from bind:to fromError={errors.from} toError={errors.to} hint="Both days are included." />
			<Button label="Show" type="submit" variant="secondary" />
		</form>
	{/if}
</div>

<style>
	@layer components {
		div {
			display: grid;
			justify-items: start;
			gap: var(--space-related);
		}

		form {
			display: flex;
			flex-wrap: wrap;
			align-items: flex-end;
			gap: var(--space-related);
		}
	}
</style>
