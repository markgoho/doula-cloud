<script lang="ts">
	// PROTOTYPE (#3937, #3940): LabeledField and TextInput together.
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import type { InputWidth } from '#lib/components/atoms/TextInput.types.js';

	interface Properties {
		label: string;
		value: string;
		onInput: (value: string) => void;
		kind?: 'money' | 'number' | 'date' | 'text';
		hint?: string;
		error?: string;
		width?: InputWidth;
		suffix?: string;
	}
	let { label, value, onInput, kind = 'text', hint, error, width, suffix }: Properties = $props();
</script>

<LabeledField {label} {hint} {error} {width}>
	{#snippet children(control)}
		<TextInput
			{...control}
			{value}
			{onInput}
			{suffix}
			type={kind === 'date' ? 'date' : 'text'}
			prefix={kind === 'money' ? '$' : undefined}
			inputmode={kind === 'money' ? 'decimal' : (kind === 'number' ? 'numeric' : undefined)}
		/>
	{/snippet}
</LabeledField>
