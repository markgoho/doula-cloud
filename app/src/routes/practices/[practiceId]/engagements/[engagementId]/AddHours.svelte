<script lang="ts">
	import { ADDED_HOURS_FIELD_IDS, addedPriceCents, agreedHours, askedHours, leftWithThese } from '#lib/addedHours.js';
	import { isFormErrors, type FormError } from '#lib/formErrors.js';
	import type { HoursBalance } from '#lib/hours.js';
	import { formatAmount } from '#lib/invoice.js';
	import AmountField from '#lib/components/molecules/AmountField.svelte';
	import FieldRow from '#lib/components/molecules/FieldRow.svelte';
	import AddToContract from './AddToContract.svelte';
	import type { AddingProperties } from './AddToContract.types.js';

	/*
	 * Hours added to a Contract sold by the hour (#4284), at its own rates,
	 * around the hours left.
	 */
	interface Properties extends AddingProperties {
		balances: readonly HoursBalance[];
	}

	let { balances, ...adding }: Properties = $props();

	let typed = $state({ hours: '', overnightHours: '' });

	const contract = $derived(adding.section.contract);
	const terms = $derived(contract?.status === 'signed' && contract.postpartumHours?.included === false ? contract.postpartumHours : undefined);
	const hasOvernight = $derived(terms?.overnightHourlyCents !== undefined);
	const priceNow = $derived(contract?.amountCents ?? 0);
	const asked = $derived(askedHours(typed, hasOvernight));
	const priceOfThese = $derived(contract && !isFormErrors(asked) ? addedPriceCents(asked, contract, [...balances]) : undefined);
	const left = $derived(isFormErrors(asked) ? '' : leftWithThese(asked, balances));
	const fieldIds = ADDED_HOURS_FIELD_IDS;
	const errorIn = (errors: FormError[], id: string) => errors.find((error) => error.targetId === id)?.message;
</script>

{#snippet fields(errors: FormError[])}
	<FieldRow>
		<AmountField
			id={fieldIds.minutes}
			label={hasOvernight ? 'Hours, daytime' : 'Hours'}
			unit="hours"
			value={typed.hours}
			error={errorIn(errors, fieldIds.minutes)}
			onInput={(hours) => (typed.hours = hours)}
		/>
		{#if hasOvernight}
			<AmountField
				id={fieldIds.overnightMinutes}
				label="Hours, overnight"
				unit="hours"
				value={typed.overnightHours}
				error={errorIn(errors, fieldIds.overnightMinutes)}
				onInput={(overnightHours) => (typed.overnightHours = overnightHours)}
			/>
		{/if}
	</FieldRow>
{/snippet}

<AddToContract
	{...adding}
	isHere={terms !== undefined}
	label={agreedHours(contract).length > 0 ? 'Add more hours' : 'Add hours'}
	heading="Add hours"
	keeps="add-hours"
	withdrawnWords="Hours withdrawn"
	{asked}
	{fieldIds}
	{fields}
	rows={[
		{ label: hasOvernight ? 'Daytime rate, per hour' : 'Hourly rate', value: formatAmount(terms?.hourlyCents ?? 0) },
		...(hasOvernight ? [{ label: 'Overnight rate, per hour', value: formatAmount(terms!.overnightHourlyCents!) }] : []),
		{ label: 'Contract price now', value: formatAmount(priceNow) },
		...(priceOfThese === undefined
			? []
			: [
					{ label: 'These hours', value: formatAmount(priceOfThese) },
					{ label: 'New Contract price', value: formatAmount(priceNow + priceOfThese) },
					...(left ? [{ label: 'With these hours', value: left }] : [])
				])
	]}
	onOpen={() => {
		typed = { hours: '', overnightHours: '' };
	}}
/>
