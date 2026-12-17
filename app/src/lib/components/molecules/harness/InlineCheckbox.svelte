<script lang="ts">
	import Checkbox from '#lib/components/atoms/Checkbox.svelte';
	import LabeledField from '../LabeledField.svelte';

	let { label }: { label: string } = $props();
	let isChecked = $state(false);
</script>

<LabeledField {label} orientation="inline">
	{#snippet children(control)}
		<Checkbox checked={isChecked} onChange={(value) => (isChecked = value)} {...control} />
	{/snippet}
</LabeledField>
