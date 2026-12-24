<script lang="ts">
	/*
	 * How long something lasted, asked in two boxes, hours and minutes
	 * (#4627). One box needs one unit: in minutes a night is 600, and in
	 * hours a 40-minute Visit cannot be written.
	 */
	import TextInput from '../atoms/TextInput.svelte';
	import type { LengthParts } from '../../hours.js';
	import ChoiceGroup from './ChoiceGroup.svelte';
	import FieldRow from './FieldRow.svelte';
	import LabeledField from './LabeledField.svelte';

	interface Properties {
		/**
		 * Prefixes each box's id; a refusal links to `lengthFieldId(name)`.
		 */
		name: string;
		legend: string;
		parts: LengthParts;
		error?: string;
		onChange: (parts: LengthParts) => void;
	}

	let { name, legend, parts, error, onChange }: Properties = $props();
</script>

<ChoiceGroup {legend} {error} {name}>
	<FieldRow>
		<LabeledField id="{name}-hours" label="Hours" width={4}>
			{#snippet children({ id, width })}
				<TextInput {id} {width} invalid={Boolean(error)} inputmode="decimal" value={parts.hours} onInput={(hours) => onChange({ ...parts, hours })} />
			{/snippet}
		</LabeledField>
		<LabeledField id="{name}-minutes" label="Minutes" width={4}>
			{#snippet children({ id, width })}
				<TextInput {id} {width} invalid={Boolean(error)} inputmode="numeric" value={parts.minutes} onInput={(minutes) => onChange({ ...parts, minutes })} />
			{/snippet}
		</LabeledField>
	</FieldRow>
</ChoiceGroup>
