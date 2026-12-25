<script lang="ts">
	/**
	 * What stands in Create Invoice's place on an Engagement with a Medicaid
	 * Payer (#3478): the refusal in plain words for everyone, and for an
	 * Owner or an Admin the one way past it, a statement that the Invoice is for a
	 * service the program does not cover, chosen from the program's list or
	 * written in. A Doula is told who can say it.
	 */
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import { MEDICAID_REFUSAL, MEDICAID_OVERRIDE_REFUSED, type MedicaidBlock } from '#lib/invoice.js';

	const OTHER = '__other__';
	const selectFieldId = 'medicaid-service';
	const writeFieldId = 'medicaid-service-written';

	let {
		block,
		raiseVerb = 'Send',
		emailLine,
		onOverride
	}: {
		block: MedicaidBlock;
		/**
		What raising does and who is emailed (`raiseInvoiceWords`, #4758).
		*/
		raiseVerb?: 'Send' | 'Create';
		emailLine?: string;
		/**
		Raises the Invoice with the statement; rejects with the refusal's words.
		*/
		onOverride: (service: string) => Promise<void>;
	} = $props();

	let chosen = $state('');
	let written = $state('');
	let fieldError = $state('');
	let submitError = $state('');
	let isRaising = $state(false);

	const options = $derived([...block.notCovered, { value: OTHER, label: 'Another service, written in' }]);
	const isWriting = $derived(chosen === OTHER);
	const errors = $derived(
		[
			fieldError ? { message: fieldError, targetId: isWriting ? writeFieldId : selectFieldId } : undefined,
			submitError ? { message: submitError } : undefined
		].filter((entry) => entry !== undefined)
	);

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		fieldError = '';
		submitError = '';
		const service = isWriting ? written.trim() : chosen;
		if (service === '') {
			fieldError = isWriting ? 'Write the service this Invoice is for' : 'Choose the service this Invoice is for';
			return;
		}
		isRaising = true;
		try {
			await onOverride(service);
			chosen = '';
			written = '';
		} catch (error_) {
			submitError = error_ instanceof Error ? error_.message : "We couldn't create the Invoice. Try again.";
		} finally {
			isRaising = false;
		}
	}
</script>

<Notice variant="info" message={MEDICAID_REFUSAL} />
{#if block.canOverride}
	<StackedForm onSubmit={handleSubmit} keeps="not-covered-invoice">
		<Heading level={3} text="An Invoice for a service Medicaid doesn't cover" />
		<Text text="Only an Owner or Admin can say this. It's recorded with your name and the service." />
		{#if errors.length > 0}
			<ErrorSummary {errors} />
		{/if}
		<LabeledField id={selectFieldId} label="Service" error={fieldError && !isWriting ? fieldError : undefined}>
			{#snippet children({ id, describedBy, invalid })}
				<Select
					{id}
					{describedBy}
					{invalid}
					value={chosen}
					{options}
					placeholder="Choose a service"
					onChange={(value) => (chosen = value)}
				/>
			{/snippet}
		</LabeledField>
		{#if isWriting}
			<LabeledField id={writeFieldId} label="Service this Invoice is for" error={fieldError || undefined}>
				{#snippet children({ id, describedBy, invalid })}
					<TextInput {id} {describedBy} {invalid} value={written} onInput={(value) => (written = value)} />
				{/snippet}
			</LabeledField>
		{/if}
		{#if emailLine}<Text text={emailLine} />{/if}
		<FormActions>
			<Button label="{raiseVerb} Invoice for this service" type="submit" variant="secondary" loading={isRaising} />
		</FormActions>
	</StackedForm>
{:else}
	<Text text={MEDICAID_OVERRIDE_REFUSED} />
{/if}
