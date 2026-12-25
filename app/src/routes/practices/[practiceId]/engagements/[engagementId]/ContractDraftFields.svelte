<script lang="ts">
	import { mergeFieldLabel } from '#lib/contract.js';
	import { DATE_MERGE_FIELDS } from '#lib/contractTemplate.js';
	import { hasTermsToAsk, termsRows } from '#lib/contractTerms.js';
	import { formatCalendarDay } from '#lib/dates.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import ContractForm from '#lib/components/molecules/ContractForm.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import ContractTermsFields from './ContractTermsFields.svelte';
	import type { Properties } from './ContractPane.types.js';

	let { section }: Pick<Properties, 'section'> = $props();

	const NAMES = new Set(['practice_name', 'client_name']);

	// Care sold by the hour asks up to four things of its own, so its terms and the rest are open one at a time (#4759).
	let isChangingTerms = $state(false);
	let areNamesOpen = $state(false);
	let isPressed = $state(false);

	const hasFields = $derived(section.editableFields.length > 0);
	const isSplit = $derived(hasFields && section.termsOffer.soldBy.includes('hour'));
	const isRefused = $derived(section.formErrors.length > 0);
	const areTermsOpen = $derived(!isSplit || isChangingTerms || isRefused);
	const areFieldsOpen = $derived(!isSplit || !areTermsOpen);

	const termsLabel = $derived.by(() => {
		if (section.terms.soldBy === 'price') return 'Change price';
		return section.canDecide ? 'Change hours and rates' : 'Change hours';
	});

	const heldNames = $derived(section.editableFields.filter((key) => NAMES.has(key) && section.contract?.values[key]?.trim()));
	const asked = $derived(areNamesOpen ? section.editableFields : section.editableFields.filter((key) => !heldNames.includes(key)));

	const rowOf = (key: string) => {
		const value = section.draft[key]?.trim();
		return {
			label: mergeFieldLabel(key),
			value: value ? (DATE_MERGE_FIELDS.has(key) ? formatCalendarDay(value) : value) : 'None yet'
		};
	};

	const focusFirstField = (element: Element) => element.querySelector('input')?.focus();

	function openTerms() {
		isPressed = true;
		isChangingTerms = true;
	}

	function openFields() {
		isPressed = true;
		isChangingTerms = false;
	}

	function openNames() {
		isPressed = true;
		areNamesOpen = true;
	}

	// A refusal opens the terms, and an answer to it keeps them open once the refusal goes.
	function changeTerms(change: Parameters<typeof section.changeTerms>[0]) {
		isChangingTerms = true;
		section.changeTerms(change);
	}
</script>

{#snippet shown(rows: { label: string; value: string }[], label: string, onClick?: () => void)}
	<stack-l space="var(--space-3)">
		<SummaryList {rows} />
		{#if onClick}
			<cluster-l space="var(--space-3)">
				<Button {label} variant="secondary" {onClick} />
			</cluster-l>
		{/if}
	</stack-l>
{/snippet}

{#if hasTermsToAsk(section.termsOffer)}
	{#if areTermsOpen}
		<div {@attach isSplit && isPressed && focusFirstField}>
			<ContractTermsFields
				terms={section.terms}
				offer={section.termsOffer}
				errors={section.formErrors}
				canPrice={section.canDecide}
				canReadMoney={section.canReadMoney}
				onChange={changeTerms}
			/>
		</div>
	{:else}
		{@render shown(
			termsRows(section.terms, section.termsOffer, section.canReadMoney),
			termsLabel,
			openTerms
		)}
	{/if}
{/if}
{#if hasFields}
	{#if areFieldsOpen}
		{#if heldNames.length > 0 && !areNamesOpen}
			{@render shown(heldNames.map((key) => rowOf(key)), 'Change names', openNames)}
		{/if}
		{#if asked.length > 0}
			{#key areNamesOpen}
				<div {@attach isPressed && focusFirstField}>
					<ContractForm mergeFields={asked} values={section.draft} readOnly={false} onValueChange={section.changeValue} />
				</div>
			{/key}
		{/if}
	{:else}
		{@render shown(section.editableFields.map((key) => rowOf(key)), 'Change the other details', isRefused ? undefined : openFields)}
	{/if}
{/if}
