<script lang="ts">
	import TextInput from '$ui/atoms/TextInput.svelte';
	import LabeledField from '$ui/molecules/LabeledField.svelte';
	import { SEGMENT_NAME_FIELD } from '../flags.ts';

	let { value = $bindable(''), error }: { value?: string; error?: string } = $props();
</script>

<LabeledField id={SEGMENT_NAME_FIELD} label="Segment name" {error} width={30}>
	{#snippet children({ id, describedBy, invalid, width })}
		<TextInput {id} {describedBy} {invalid} {width} autocomplete="off" {value} onInput={(next) => (value = next)} />
	{/snippet}
</LabeledField>
