<script lang="ts">
	import { tick } from 'svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import Checkbox from '#lib/components/atoms/Checkbox.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import { FormSubmission, orThrownMessage } from '#lib/formSubmission.svelte.js';
	import type { FormError } from '#lib/formErrors.js';
	import { SIGN_CONSENT_LABEL } from '#lib/clientRegister.js';

	let {
		version,
		thing = 'this contract',
		consentLabel = SIGN_CONSENT_LABEL,
		consentError = 'Confirm that you have read the contract and are signing it electronically',
		signLabel = 'Sign',
		onSign
	}: {
		/** Which version of the contract is on the page. The consent is for
		 * that one: a new version clears the checkbox and keeps the name. */
		version: string;
		/**
		What is signed, in the disclosure's sentences.
		*/
		thing?: string;
		consentLabel?: string;
		consentError?: string;
		signLabel?: string;
		onSign: (fullLegalName: string, isAttestation: boolean) => Promise<void>;
	} = $props();

	let isDisclosureAffirmed = $state(false);
	let fullLegalName = $state('');
	let attestedVersion = $state<string>();
	const isAttestation = $derived(attestedVersion === version);

	// #1228: both controls carried `required`, the only refusal this form
	// had -- StackedForm's `novalidate` (ADR-0021) takes that away, so the
	// same two checks that used to gate the Sign button (`canSubmit`) move
	// here instead. Refusing on submit rather than disabling the button
	// keeps the same pattern every other form in the app uses: a control
	// that is always reachable, and a summary that says why it refused.
	const fullLegalNameFieldId = 'sign-contract-full-legal-name';
	const attestationFieldId = 'sign-contract-attestation';

	const signSubmission = new FormSubmission();

	// The pressed button leaves the page, so focus would fall to the top of it.
	async function affirmDisclosure() {
		isDisclosureAffirmed = true;
		await tick();
		document.querySelector<HTMLElement>(`#${fullLegalNameFieldId}`)?.focus();
	}

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		await signSubmission.run(async () => {
			const errors: FormError[] = [];
			if (fullLegalName.trim() === '') {
				errors.push({ message: 'Enter your full legal name', targetId: fullLegalNameFieldId });
			}
			if (!isAttestation) {
				errors.push({
					message: consentError,
					targetId: attestationFieldId
				});
			}
			if (errors.length > 0) return errors;

			await onSign(fullLegalName.trim(), isAttestation);
		}, orThrownMessage);
	}
</script>

{#if !isDisclosureAffirmed}
	<!--
		#2037: the heading over its paragraphs, the paragraphs one intro
		(`--space-related`), and the agree button in an action row of its
		own, a field step below the last line -- the gap a form puts between
		its last field and its submit (`StackedForm`'s `--space-field`).
	-->
	<section aria-labelledby="esign-disclosure-heading"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
		<stack-l space="var(--space-field)">
			<Heading level={2} id="esign-disclosure-heading" text="Electronic signature disclosure" />
			<stack-l space="var(--space-related)">
				<Text text="By choosing to sign electronically, you consent to sign {thing} using an electronic signature." />
				<Text text="You have the right to receive a paper copy of {thing} instead. Contact your Practice if you'd like one." />
				<Text text="You may withdraw your consent to sign electronically at any time before you sign, with no penalty." />
			</stack-l>
			<cluster-l space="var(--space-3)">
				<Button label="I agree to sign electronically" onClick={affirmDisclosure} />
			</cluster-l>
		</stack-l>
	</section>
{:else}
	<!-- typed-work:ignore: only the portal draws it, where nothing typed is kept on the device. -->
	<StackedForm onSubmit={handleSubmit}>
		{#if signSubmission.errors.length > 0}
			<ErrorSummary errors={signSubmission.errors} />
		{/if}
		<LabeledField
			id={fullLegalNameFieldId}
			label="Full legal name"
			error={signSubmission.errorFor(fullLegalNameFieldId)}
		>
			{#snippet children(control)}
				<TextInput
					value={fullLegalName}
					onInput={(value) => (fullLegalName = value)}
					required
					{...control}
				/>
			{/snippet}
		</LabeledField>
		<LabeledField
			id={attestationFieldId}
			label={consentLabel}
			orientation="inline"
			error={signSubmission.errorFor(attestationFieldId)}
		>
			{#snippet children(control)}
				<Checkbox checked={isAttestation} onChange={(checked) => (attestedVersion = checked ? version : undefined)} required {...control} />
			{/snippet}
		</LabeledField>
		<FormActions>
			<Button label={signLabel} type="submit" loading={signSubmission.isSubmitting} />
		</FormActions>
	</StackedForm>
{/if}
