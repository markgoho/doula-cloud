<script lang="ts">
	import TextInput from '$ui/atoms/TextInput.svelte';
	import LabeledField from '$ui/molecules/LabeledField.svelte';
	import { PRACTICE_ID_FIELD } from '../flags.ts';

	let { value = $bindable(''), error }: { value?: string; error?: string } = $props();
</script>

<LabeledField
	id={PRACTICE_ID_FIELD}
	label="Practice ID"
	hint="The last part of the address when the Practice is open in ops."
	{error}
>
	{#snippet children({ id, describedBy, invalid })}
		<TextInput {id} {describedBy} {invalid} autocomplete="off" {value} onInput={(next) => (value = next)} />
	{/snippet}
</LabeledField>
