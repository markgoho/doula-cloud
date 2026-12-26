<script lang="ts">
	import { SOLD_BY_NAME, TERMS_FIELD_IDS, termsPriceCents, type SoldBy, type TermsDraft, type TermsOffer } from '#lib/contractTerms.js';
	import type { FormError } from '#lib/formErrors.js';
	import { formatAmount } from '#lib/invoice.js';
	import { dollarsToCents } from '#lib/money.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import AmountField from '#lib/components/molecules/AmountField.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';

	interface Properties {
		terms: TermsDraft;
		offer: TermsOffer;
		errors: FormError[];
		/**
		Whether the reader sets a rate or a price: an Owner or an Admin.
		*/
		canPrice: boolean;
		/**
		Whether the reader sees one: never a contractor (ADR-0008).
		*/
		canReadMoney: boolean;
		onChange: (change: Partial<TermsDraft>) => void;
	}

	let { terms, offer, errors, canPrice, canReadMoney, onChange }: Properties = $props();

	const errorFor = (id: string) => errors.find((error) => error.targetId === id)?.message;
	const focusFirstField = (element: Element) => element.querySelector('input')?.focus();
	const hoursPrice = $derived(termsPriceCents(terms, offer));
	const flatPrice = $derived(dollarsToCents(terms.price));
	const labels = $derived(
		offer.hasOvernight
			? { hours: 'Hours, daytime', rate: 'Daytime rate, per hour' }
			: { hours: 'Hours', rate: 'Hourly rate' }
	);
	const options = $derived(
		offer.soldBy.map((value) => ({
			value,
			label: value === 'price' ? 'One price' : 'By the hour',
			conditional: value === 'price' ? (canReadMoney ? onePrice : undefined) : byTheHour
		}))
	);
</script>

{#snippet priceShown(cents: number | undefined)}
	{#if canReadMoney}
		<p class="price" aria-live="polite">
			{#if cents !== undefined}<span>Price</span> <strong>{formatAmount(cents)}</strong>{/if}
		</p>
	{/if}
{/snippet}

{#snippet onePrice()}
	{#if offer.isAdded}
		<stack-l space="var(--space-4)">
			<LabeledField
				id={TERMS_FIELD_IDS.description}
				label="What are you adding?"
				hint="Such as 5 more visits"
				error={errorFor(TERMS_FIELD_IDS.description)}
			>
				{#snippet children({ id, describedBy, invalid })}
					<TextInput {id} {describedBy} {invalid} maxlength={200} value={terms.description ?? ''} onInput={(description) => onChange({ description })} />
				{/snippet}
			</LabeledField>
			{@render price()}
		</stack-l>
	{:else}
		{@render price()}
	{/if}
{/snippet}

{#snippet price()}
	{#if canPrice}
		<AmountField
			id={TERMS_FIELD_IDS.amountCents}
			label="Price"
			unit="dollars"
			value={terms.price}
			error={errorFor(TERMS_FIELD_IDS.amountCents)}
			onInput={(price) => onChange({ price })}
		/>
	{:else}
		{@render priceShown(flatPrice)}
	{/if}
{/snippet}

{#snippet byTheHour()}
	<stack-l space="var(--space-4)">
		<div class="pair">
			<AmountField
				id={TERMS_FIELD_IDS.minutes}
				label={labels.hours}
				unit="hours"
				value={terms.hours}
				error={errorFor(TERMS_FIELD_IDS.minutes)}
				onInput={(hours) => onChange({ hours })}
			/>
			{#if canPrice}
				<AmountField
					id={TERMS_FIELD_IDS.hourlyCents}
					label={labels.rate}
					unit="dollars"
					value={terms.hourlyRate}
					error={errorFor(TERMS_FIELD_IDS.hourlyCents)}
					onInput={(hourlyRate) => onChange({ hourlyRate })}
				/>
			{/if}
		</div>
		{#if offer.hasOvernight}
			<div class="pair" {@attach terms.isOvernightAdded && focusFirstField}>
				<AmountField
					id={TERMS_FIELD_IDS.overnightMinutes}
					label="Hours, overnight"
					unit="hours"
					value={terms.overnightHours}
					error={errorFor(TERMS_FIELD_IDS.overnightMinutes)}
					onInput={(overnightHours) => onChange({ overnightHours })}
				/>
				{#if canPrice}
					<AmountField
						id={TERMS_FIELD_IDS.overnightHourlyCents}
						label="Overnight rate, per hour"
						unit="dollars"
						value={terms.overnightRate}
						error={errorFor(TERMS_FIELD_IDS.overnightHourlyCents)}
						onInput={(overnightRate) => onChange({ overnightRate })}
					/>
				{/if}
			</div>
		{/if}
		{#if offer.canAddOvernight}
			<cluster-l space="var(--space-3)">
				<Button label="Add an overnight rate" icon="plus" variant="secondary" onClick={() => onChange({ isOvernightAdded: true })} />
			</cluster-l>
		{/if}
		{@render priceShown(hoursPrice)}
	</stack-l>
{/snippet}

{#if offer.hasIncluded}
	<AmountField
		id={TERMS_FIELD_IDS.includedHours}
		label="Postpartum hours included"
		unit="hours"
		value={terms.includedHours ?? ''}
		error={errorFor(TERMS_FIELD_IDS.includedHours)}
		onInput={(includedHours) => onChange({ includedHours })}
	/>
{:else if offer.soldBy.length > 1}
	<RadioGroup
		legend="How is this care sold?"
		name={SOLD_BY_NAME}
		{options}
		value={terms.soldBy}
		error={errorFor(TERMS_FIELD_IDS.soldBy)}
		onChange={(soldBy: SoldBy) => onChange({ soldBy })}
	/>
{:else if offer.soldBy[0] === 'hour'}
	{@render byTheHour()}
{:else if canPrice}
	{@render onePrice()}
{/if}

<style>
	@layer components {
		.pair {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-4) var(--space-6);
			align-items: flex-start;
		}

		/* One basis for both, so a refusal wraps in its own column and never pushes the rate down. */
		.pair > :global(*) {
			flex: 1 1 calc(20 * var(--digit-width));
			max-inline-size: calc(28 * var(--digit-width));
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
	}
</style>
