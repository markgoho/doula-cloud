<script lang="ts">
	/*
	 * The add form for a new Client (#1611, #3618, ADR-0017): the name, an
	 * email address and a phone number. Its one button saves the Client and
	 * opens the Start work form. The other details are added later from her
	 * record (#1610).
	 *
	 * A `legend` question -- inputs under one <fieldset>, whose <legend> is
	 * the page's <h1>. `QuestionPage` owns that markup, so each field
	 * carries its own label and hint through `LabeledField`.
	 *
	 * ## From a Consultation Request
	 *
	 * The email address and phone number are the request's own, and the
	 * save uses them (#3177). The page lists them read-only before the
	 * save, so nothing is saved that she cannot see. A name of two or more
	 * words carries into neither name field (#1716) and is shown above the
	 * fields (#1758).
	 *
	 * ## Why the <form> is outside the Template
	 *
	 * `QuestionPage` renders the controls and the actions as two separate
	 * regions of one column, so no <form> inside it could hold both. Round
	 * the outside, the submit button is inside the form that owns the
	 * inputs, which is what gives GOV.UK's implicit submission -- Enter,
	 * from any field, saves.
	 */
	import { onDestroy } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import QuestionPage from '#lib/components/templates/QuestionPage.svelte';
	import { formatPhoneNumber } from '#lib/contactDetails.js';
	import { FormSubmission, orServiceProblem } from '#lib/formSubmission.svelte.js';
	import { saveDraftIfWaiting, saveDraftSoon } from '#lib/clientDrafts.js';
	import { intakeDraft, type IntakeAnswers } from '#lib/intakeDraft.svelte.js';
	import {
		EMAIL_ID,
		GIVEN_NAME_ID,
		INTAKE_FIELD_IDS,
		JOURNEY,
		PHONE_ID,
		contactRefusals,
		exitHref,
		givenNameRefusal,
		intakeSteps,
		requestHref,
		saveIntake
	} from '../intake.js';

	const FAMILY_NAME_ID = 'intake-family-name';
	const PREFERRED_NAME_ID = 'intake-preferred-name';

	const practiceId = $derived(page.params.practiceId ?? '');

	const submission = new FormSubmission();

	// The request's keys that are saved with the name. A key the request
	// did not carry is not listed.
	const carriedAnswers = $derived(
		[
			{ label: 'Email address', value: intakeDraft.answers.email.trim() },
			{ label: 'Phone number', value: formatPhoneNumber(intakeDraft.answers.phone) }
		].filter((item) => item.value !== '')
	);

	function typeIn(changes: Partial<IntakeAnswers>) {
		intakeDraft.type(changes);
		saveDraftSoon();
	}

	const saveOnClosing = () => saveDraftIfWaiting(true);
	onDestroy(() => saveDraftIfWaiting());

	async function handleSave(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			const refusal = [...givenNameRefusal(), ...contactRefusals()];
			if (refusal.length > 0) return refusal;
			return await saveIntake(practiceId, false, INTAKE_FIELD_IDS);
		}, orServiceProblem);
	}
</script>

<svelte:window onpagehide={saveOnClosing} />
<svelte:document onvisibilitychange={() => document.visibilityState === 'hidden' && saveOnClosing()} />

<!-- Passed only while there is a refusal, never declared as a child of
     the Template: a declared snippet is always truthy, so the Template
     would title a first visit "Error: " (#1705). -->
{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

<!-- typed-work:ignore: `IntakeDraft` keeps every step, and the service its draft (#1715). -->
<!-- stacked-form:ignore: #1108 -- this form wraps a Template. `QuestionPage` renders the controls and the actions as two separate regions of one column and stacks each itself, so the `<form>` here exists to put the submit button inside the form that owns the inputs (see the note above), not to arrange anything. -->
<form onsubmit={handleSave} novalidate>
	<QuestionPage
		journey={JOURNEY}
		steps={intakeSteps(practiceId)}
		backHref={intakeDraft.requestId
			? requestHref(practiceId, intakeDraft.requestId)
			: exitHref(practiceId, intakeDraft.origin)}
		question={{ as: 'legend', text: 'Add a Client' }}
		hint="Only the given name is needed to save. The rest can be added at any time."
		errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
		isInFrame
	>
		{#snippet content()}
			<stack-l space="var(--space-5)">
				{#if intakeDraft.requestId && intakeDraft.searchedName}
					<Text text={`The request is from "${intakeDraft.searchedName}". Type the name into the fields below.`} />
				{/if}
				<LabeledField id={GIVEN_NAME_ID} label="Given name" error={submission.errorFor(GIVEN_NAME_ID)}>
					{#snippet children({ id, describedBy, invalid })}
						<TextInput
							{id}
							{describedBy}
							{invalid}
							value={intakeDraft.answers.givenName}
							onInput={(value) => typeIn({ givenName: value })}
							autocomplete="off"
						/>
					{/snippet}
				</LabeledField>
				<LabeledField id={FAMILY_NAME_ID} label="Family name (optional)">
					{#snippet children({ id, describedBy })}
						<TextInput
							{id}
							{describedBy}
							value={intakeDraft.answers.familyName}
							onInput={(value) => typeIn({ familyName: value })}
							autocomplete="off"
						/>
					{/snippet}
				</LabeledField>
				<LabeledField
					id={PREFERRED_NAME_ID}
					label="Preferred name (optional)"
					hint="What the Client is called day to day, if different"
				>
					{#snippet children({ id, describedBy })}
						<TextInput
							{id}
							{describedBy}
							value={intakeDraft.answers.preferredName}
							onInput={(value) => typeIn({ preferredName: value })}
							autocomplete="off"
						/>
					{/snippet}
				</LabeledField>
				{#if intakeDraft.requestId}
					{#if carriedAnswers.length > 0}
						<stack-l space="var(--space-2)">
							<Text text="From the request, also saved with the name:" />
							<SummaryList rows={carriedAnswers} />
						</stack-l>
					{/if}
				{:else}
					<LabeledField id={EMAIL_ID} label="Email address (optional)" error={submission.errorFor(EMAIL_ID)}>
						{#snippet children({ id, describedBy, invalid })}
							<TextInput
								{id}
								{describedBy}
								{invalid}
								type="email"
								value={intakeDraft.answers.email}
								onInput={(value) => typeIn({ email: value })}
								autocomplete="off"
							/>
						{/snippet}
					</LabeledField>
					<!-- GOV.UK's Telephone numbers width (#1216). -->
					<LabeledField
						id={PHONE_ID}
						label="Phone number (optional)"
						width={20}
						error={submission.errorFor(PHONE_ID)}
					>
						{#snippet children({ id, describedBy, invalid, width })}
							<TextInput
								{id}
								{describedBy}
								{invalid}
								{width}
								type="tel"
								value={intakeDraft.answers.phone}
								onInput={(value) => typeIn({ phone: value })}
								autocomplete="off"
							/>
						{/snippet}
					</LabeledField>
				{/if}
			</stack-l>
		{/snippet}

		{#snippet actions()}
			<Button type="submit" label="Save and continue" loading={submission.isSubmitting} />
			{#if intakeDraft.isSaved}
				<Text text="Draft kept on your Clients list" />
			{/if}
		{/snippet}
	</QuestionPage>
</form>
