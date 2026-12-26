<script lang="ts">
	/*
	 * When care is expected to end (ADR-0090), and an Owner's or an Admin's way
	 * to change it for this Client. The Practice's usual length stands until
	 * then. Nothing ends by it.
	 */
	import { apiFetchWithSession } from '#lib/api.js';
	import { careUntilWords, saveEngagementCareLength, typedWeeks, CARE_WEEKS_RANGE } from '#lib/careLength.js';
	import { FormSubmission, orThrownErrors } from '#lib/formSubmission.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import Dialog from '#lib/components/molecules/Dialog.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';

	interface Properties {
		reference: { practiceId: string; engagementId: string };
		careWeeks: number;
		birthOutcome?: string;
		pregnancyEndedOn?: string;
		canChange: boolean;
		timeZone: string;
		onSaved: (careWeeks: number) => void;
	}

	let { reference, careWeeks, birthOutcome, pregnancyEndedOn, canChange, timeZone, onSaved }: Properties = $props();

	const weeksId = 'care-weeks';
	const untilId = 'care-until';

	const words = $derived(careUntilWords({ careWeeks, birthOutcome, pregnancyEndedOn }, timeZone));

	let isOpen = $state(false);
	let weeks = $state('');
	const submission = new FormSubmission();

	function open() {
		weeks = String(careWeeks);
		submission.errors = [];
		isOpen = true;
	}

	function close() {
		isOpen = false;
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			const typed = typedWeeks(weeks);
			if (typed === undefined) return [{ message: CARE_WEEKS_RANGE, targetId: weeksId }];
			await saveEngagementCareLength(apiFetchWithSession, reference, typed);
			close();
			onSaved(typed);
		}, orThrownErrors({ careWeeks: weeksId }));
	}
</script>

{#if words}
	<cluster-l space="var(--space-related)" align="center">
		<Text text={words} id={untilId} />
		{#if canChange}
			<Button label="Change length of care" icon="pencil-simple" iconOnly variant="text" describedBy={untilId} onClick={open} />
		{/if}
	</cluster-l>
	<Dialog bind:open={isOpen} label="Change length of care">
		{#if isOpen}
			<stack-l space="var(--space-4)">
				<Heading level={2} text="Change length of care" />
				<StackedForm onSubmit={save} onCancel={close} keeps="care-length:{reference.engagementId}">
					{#if submission.errors.length > 0}
						<ErrorSummary errors={submission.errors} />
					{/if}
					<LabeledField id={weeksId} label="Care after the birth" error={submission.errorFor(weeksId)} width={2}>
						{#snippet children({ id, describedBy, invalid, width })}
							<TextInput {id} {describedBy} {invalid} {width} suffix="weeks" type="text" inputmode="numeric" value={weeks} onInput={(value) => (weeks = value)} />
						{/snippet}
					</LabeledField>
					<FormActions>
						<Button label="Save" type="submit" size="sm" loading={submission.isSubmitting} />
						<Button label="Cancel" type="button" size="sm" variant="secondary" onClick={close} />
					</FormActions>
				</StackedForm>
			</stack-l>
		{/if}
	</Dialog>
{/if}
