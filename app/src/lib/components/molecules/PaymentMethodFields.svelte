<script lang="ts">
	/*
	 * How money moved and a note about it: the two questions the Practice
	 * answers when it records a payment and when it returns one
	 * (`RecordPaymentForm`, `RefundPaymentForm`). The legend is each form's
	 * own words for the method question. The four answers are inline, and a
	 * short field the form asks first (`lead`, the date) shares their line
	 * where there is room (#3034); the note is its own row, two lines tall.
	 */
	import type { Snippet } from 'svelte';
	import { paymentMethodOptions, type PaymentMethod } from '#lib/invoice.js';
	import Textarea from '#lib/components/atoms/Textarea.svelte';
	import FieldRow from './FieldRow.svelte';
	import LabeledField from './LabeledField.svelte';
	import RadioGroup from './RadioGroup.svelte';

	interface Properties {
		legend: string;
		/**
		The stem of the method's radio ids.
		*/
		methodName: string;
		method: PaymentMethod | undefined;
		onMethodChange: (method: PaymentMethod) => void;
		methodError?: string;
		noteFieldId: string;
		note: string;
		onNoteInput: (note: string) => void;
		noteError?: string;
		/**
		A short field drawn on the method's line, before it.
		*/
		lead?: Snippet;
	}

	let {
		legend,
		methodName,
		method,
		onMethodChange,
		methodError,
		noteFieldId,
		note,
		onNoteInput,
		noteError,
		lead
	}: Properties = $props();
</script>

{#snippet methodQuestion()}
	<RadioGroup {legend} name={methodName} options={paymentMethodOptions} value={method} isInline onChange={onMethodChange} error={methodError} />
{/snippet}

{#if lead}
	<FieldRow>
		{@render lead()}
		{@render methodQuestion()}
	</FieldRow>
{:else}
	{@render methodQuestion()}
{/if}
<LabeledField id={noteFieldId} label="Note (optional)" error={noteError}>
	{#snippet children({ id, describedBy, invalid })}
		<Textarea {id} {describedBy} {invalid} value={note} onInput={onNoteInput} rows={2} />
	{/snippet}
</LabeledField>
