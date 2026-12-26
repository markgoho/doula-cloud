<script lang="ts">
	/*
	 * How each form over Your account ends.
	 */
	import Button from '#lib/components/atoms/Button.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';

	let { isSaving, onCancel }: { isSaving: boolean; onCancel: () => void } = $props();
</script>

<FormActions>
	<Button type="submit" label="Save" loading={isSaving} />
	<Button label="Cancel" variant="secondary" onClick={onCancel} />
</FormActions>
