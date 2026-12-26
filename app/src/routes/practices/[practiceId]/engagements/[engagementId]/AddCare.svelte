<script lang="ts">
	import { agreedHours } from '#lib/addedHours.js';
	import { addedCareStart, askedTerms, termsPriceCents, TERMS_FIELD_IDS } from '#lib/contractTerms.js';
	import { isFormErrors, type FormError } from '#lib/formErrors.js';
	import { formatAmount } from '#lib/invoice.js';
	import { dollarsToCents } from '#lib/money.js';
	import AddToContract from './AddToContract.svelte';
	import type { AddingProperties } from './AddToContract.types.js';
	import ContractTermsFields from './ContractTermsFields.svelte';
	import type { ContractSection } from './contractSection.svelte.js';

	/*
	 * Care added to a signed Contract that is not sold by the hour (ADR-0090):
	 * a postpartum package after a birth, or hours at a rate. It is more care
	 * for the one birth, so it uses no Credit.
	 */
	interface Properties extends AddingProperties {
		section: AddingProperties['section'] & Pick<ContractSection, 'startAddedCare'>;
		/**
		The care the Contract already sells is postpartum, so what is added is more of it.
		*/
		isPostpartum: boolean;
	}

	let properties: Properties = $props();

	let start = $state.raw(addedCareStart());
	let terms = $state(addedCareStart().draft);

	const contract = $derived(properties.section.contract);
	const isMore = $derived(properties.isPostpartum || agreedHours(contract).length > 0);
	const priceNow = $derived(contract?.amountCents ?? 0);
	const asked = $derived.by(() => {
		const answer = askedTerms(terms, start.offer, true);
		if (isFormErrors(answer)) return answer;
		const { soldBy: _soldBy, ...care } = answer;
		return care;
	});
	const added = $derived(terms.soldBy === 'hour' ? termsPriceCents(terms, start.offer) : dollarsToCents(terms.price));
</script>

{#snippet fields(errors: FormError[])}
	<ContractTermsFields {terms} offer={start.offer} {errors} canPrice canReadMoney onChange={(change) => (terms = { ...terms, ...change })} />
{/snippet}

<AddToContract
	{...properties}
	isHere
	label={isMore ? 'Add more care' : 'Add postpartum care'}
	heading={isMore ? 'Add more care' : 'Add postpartum care'}
	keeps="add-care"
	withdrawnWords="Added care withdrawn"
	{asked}
	fieldIds={TERMS_FIELD_IDS}
	{fields}
	rows={[
		{ label: 'Contract price now', value: formatAmount(priceNow) },
		...(added === undefined ? [] : [{ label: 'New Contract price', value: formatAmount(priceNow + added) }])
	]}
	onOpen={async () => {
		start = await properties.section.startAddedCare();
		terms = start.draft;
	}}
/>
