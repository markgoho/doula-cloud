<script lang="ts">
	/*
	 * One Invoice of a payment schedule (#3939): its amount, and its due day as
	 * a date or, on a birth Engagement with a due date, a week of pregnancy.
	 */
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import { MIN_INVOICE_WEEK, invoiceWeekHint } from '#lib/invoice.js';
	import { partFieldId, type SchedulePart } from '#lib/paymentSchedule.js';

	let {
		part = $bindable(),
		index,
		dueDate,
		errorFor,
		onRemove
	}: {
		part: SchedulePart;
		index: number;
		dueDate: string | undefined;
		errorFor: (fieldId: string) => string | undefined;
		onRemove?: () => void;
	} = $props();

	const name = $derived(`Invoice ${index + 1}`);
	const amountId = $derived(partFieldId(index, 'amount'));
	const dueOnId = $derived(partFieldId(index, 'due-on'));
	const weekId = $derived(partFieldId(index, 'week'));
</script>

{#snippet dateField()}
	<LabeledField id={dueOnId} label="Due on" error={errorFor(dueOnId)}>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput {id} {describedBy} {invalid} type="date" value={part.dueOn} onInput={(value) => (part.dueOn = value)} required />
		{/snippet}
	</LabeledField>
{/snippet}

{#snippet weekField()}
	<LabeledField id={weekId} label="Week of pregnancy" hint={invoiceWeekHint(part.week, dueDate!)} error={errorFor(weekId)} width={2}>
		{#snippet children({ id, describedBy, invalid, width })}
			<TextInput {id} {describedBy} {invalid} {width} type="number" min={MIN_INVOICE_WEEK} value={part.week} onInput={(value) => (part.week = value)} required />
		{/snippet}
	</LabeledField>
{/snippet}

<section class="part" aria-label={name}>
	<stack-l space="var(--space-4)">
		<div class="head">
			<Heading level={2} variant="card" text={name} />
			{#if onRemove}
				<Button label="Remove" ariaLabel="Remove {name}" variant="link" onClick={onRemove} />
			{/if}
		</div>
		<LabeledField id={amountId} label="Amount (USD)" error={errorFor(amountId)} width={10}>
			{#snippet children({ id, describedBy, invalid, width })}
				<TextInput
					{id}
					{describedBy}
					{invalid}
					{width}
					prefix="$"
					type="number"
					step={0.01}
					inputmode="decimal"
					value={part.amount}
					onInput={(value) => (part.amount = value)}
					required
				/>
			{/snippet}
		</LabeledField>
		{#if dueDate}
			<RadioGroup
				legend="When is it due?"
				name="invoice-{index + 1}-due-way"
				options={[
					{ value: 'date', label: 'On a date', conditional: dateField },
					{ value: 'week', label: 'At a week of pregnancy', conditional: weekField }
				]}
				value={part.dueWay}
				onChange={(value) => (part.dueWay = value)}
			/>
		{:else}
			{@render dateField()}
		{/if}
	</stack-l>
</section>

<style>
	@layer components {
		.part {
			padding: var(--space-4);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		.head {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			justify-content: space-between;
			gap: var(--space-2) var(--space-4);
		}
	}
</style>
