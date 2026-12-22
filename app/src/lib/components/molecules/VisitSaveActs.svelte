<script lang="ts">
	/*
	 * How a form that gives a Doula a Visit ends (#3935): what refused the
	 * save, the overlap it would make, and the save with its Cancel. While an
	 * overlap is named, the save is the one that allows it.
	 */
	import type { Snippet } from 'svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';

	interface Properties {
		label: string;
		/**
		The save's name while `overlapWarning` is shown: "Add anyway".
		*/
		anywayLabel: string;
		forbidden?: string;
		overlapWarning?: string;
		isSaving?: boolean;
		onCancel: () => void;
		/**
		A further act, after Cancel.
		*/
		children?: Snippet;
	}

	let { label, anywayLabel, forbidden, overlapWarning, isSaving = false, onCancel, children }: Properties = $props();
</script>

{#if forbidden}
	<Notice variant="error" message={forbidden} isFocusedOnAppear />
{/if}
{#if overlapWarning}
	<Notice variant="warning" message={overlapWarning} isFocusedOnAppear />
{/if}
<FormActions>
	<Button type="submit" label={overlapWarning ? anywayLabel : label} loading={isSaving} />
	<Button label="Cancel" variant="secondary" onClick={onCancel} />
	{@render children?.()}
</FormActions>
