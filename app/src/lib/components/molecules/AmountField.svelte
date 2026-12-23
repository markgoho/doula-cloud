<script lang="ts">
	import TextInput from '../atoms/TextInput.svelte';
	import LabeledField from './LabeledField.svelte';

	interface Properties {
		id: string;
		label: string;
		/**
		Dollars and cents after a "$", or hours to the nearest quarter.
		*/
		unit: 'dollars' | 'hours';
		value: string;
		error?: string;
		/**
		Says "in dollars" only to a screen reader, where the field stands beside one with no hint.
		*/
		isHintHidden?: boolean;
		onInput: (value: string) => void;
	}

	let { id, label, unit, value, error, isHintHidden = false, onInput }: Properties = $props();
</script>

{#if unit === 'dollars'}
	<LabeledField {id} {label} hint={isHintHidden ? undefined : 'In dollars'} {error} width={10}>
		{#snippet children({ id: fieldId, describedBy, invalid, width })}
			<TextInput
				id={fieldId}
				{describedBy}
				{invalid}
				{width}
				ariaLabel={isHintHidden ? `${label}, in dollars` : undefined}
				prefix="$"
				type="number"
				step={0.01}
				min={0.01}
				inputmode="decimal"
				{value}
				{onInput}
			/>
		{/snippet}
	</LabeledField>
{:else}
	<LabeledField {id} {label} {error} width={5}>
		{#snippet children({ id: fieldId, describedBy, invalid, width })}
			<TextInput id={fieldId} {describedBy} {invalid} {width} suffix="hours" type="number" step={0.25} min={0} inputmode="decimal" {value} {onInput} />
		{/snippet}
	</LabeledField>
{/if}
