<script lang="ts">
	/*
	 * The end of her details run: what will be saved, with a way back to
	 * each question, and the one Save (#1610, GOV.UK's Check answers
	 * pattern).
	 *
	 * ## What the rows show
	 *
	 * Each question the run asked and the person answered
	 * (`runAnswerSections`). A question passed over with a blank is not
	 * listed, and nothing already on file is: the run changes nothing that
	 * has a value (#2754).
	 *
	 * ## How it saves
	 *
	 * Through `detailsSave`, the journey's one save, which a Change on her
	 * record also uses: the full-record `PUT` and ADR-0017's amendment's
	 * two gates. Gate one's dialog is the layout's; gate two's question is
	 * the journey's `duplicate` page, with Back to this page.
	 */
	import { onMount } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '#lib/appState.svelte.js';
	import { clientDetails } from '#lib/clientDetailsFlow.svelte.js';
	import { runAnswerSections } from '#lib/clientDetailsJourney.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import CheckAnswers from '#lib/components/templates/CheckAnswers.svelte';
	import { FormSubmission, orThrownErrors } from '#lib/formSubmission.svelte.js';
	import { journeySteps } from '#lib/intakeJourney.js';
	import { detailsQuestions, knownAs } from '../details.js';

	const base = $derived(detailsQuestions.basePath);
	const steps = $derived(
		journeySteps(detailsQuestions.steps, base, undefined, clientDetails.draft.visitedSteps)
	);
	// The layout renders no step until the record is read, so it is here.
	const sections = $derived(
		runAnswerSections(clientDetails.record!, clientDetails.draft.answers, detailsQuestions.sections, base)
	);
	const lastStep = $derived(detailsQuestions.steps.at(-1));
	const hasAnswers = $derived(sections.length > 0);

	const isRunInProgress = $derived(clientDetails.draft.visitedSteps.length > 0);

	function focusHeading() {
		const heading = document.querySelector('h1');
		heading?.setAttribute('tabindex', '-1');
		heading?.focus();
	}

	onMount(() => {
		if (isRunInProgress) focusHeading();
		else void goto(detailsQuestions.exitHref, { replaceState: true });
	});
	afterNavigate(focusHeading);

	const submission = new FormSubmission();

	async function handleSave() {
		await submission.run(() => detailsQuestions.save(page.url.pathname), orThrownErrors({}));
	}
</script>

<!-- Passed only while there is a refusal, never declared as a child of
     the Template: a declared snippet is always truthy, so the Template
     would title the page "Error: " before any save (#1705). -->
{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#if isRunInProgress}
<CheckAnswers
	journey={detailsQuestions.label}
	caption={detailsQuestions.caption}
	{steps}
	backHref={lastStep ? `${base}/${lastStep.slug}` : detailsQuestions.exitHref}
	title="Check {knownAs()}'s details before saving"
	{sections}
	errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
>
	{#snippet actions()}
		{#if hasAnswers}
			<Button label="Save" loading={submission.isSubmitting} onClick={handleSave} />
		{:else}
			<Link href={detailsQuestions.exitHref} label="Nothing was added. Back to {knownAs()}'s record" />
		{/if}
	{/snippet}
</CheckAnswers>
{/if}
