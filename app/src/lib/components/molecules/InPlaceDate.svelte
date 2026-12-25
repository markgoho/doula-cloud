<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import { refusalView } from '#lib/refusalView.js';

	/*
	 * One date asked for where it is shown: the press swaps the control for
	 * this field with Save and Cancel, and the field takes focus. The caller
	 * returns focus to its opener with `Button`'s `focusOnAppearing`.
	 */
	interface Properties {
		label: string;
		value?: string;
		/**
		 * The refusal for a blank field. Left out, a blank field is saved, which clears the date.
		 */
		blankError?: string;
		onSave: (day: string) => Promise<void>;
		onCancel: () => void;
	}

	let { label, value = '', blankError, onSave, onCancel }: Properties = $props();

	const id = $props.id();
	// svelte-ignore state_referenced_locally
	let typed = $state(value);
	let error = $state<string>();
	let isSaving = $state(false);

	async function save(event: SubmitEvent) {
		event.preventDefault();
		error = typed === '' ? blankError : undefined;
		if (error) return;
		isSaving = true;
		try {
			await onSave(typed);
		} catch (error_) {
			const refused = refusalView(error_, {});
			error = refused.forbidden ?? refused.errors[0]?.message;
		} finally {
			isSaving = false;
		}
	}

	function focusField(element: HTMLElement) {
		element.querySelector('input')?.focus();
	}
</script>

<div {@attach focusField}>
	<StackedForm onSubmit={save} {onCancel} keeps="date:{label}">
		<LabeledField {id} {label} {error}>
			{#snippet children({ id: fieldId, describedBy, invalid })}
				<TextInput id={fieldId} {describedBy} {invalid} type="date" value={typed} onInput={(next) => (typed = next)} />
			{/snippet}
		</LabeledField>
		<FormActions>
			<Button label="Save" type="submit" loading={isSaving} />
			<Button label="Cancel" variant="secondary" onClick={onCancel} />
		</FormActions>
	</StackedForm>
</div>
