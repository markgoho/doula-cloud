<script lang="ts">
	import { apiFetchWithSession } from '#lib/api.js';
	import { formatCalendarDay, formatInstant } from '#lib/dates.js';
	import { FormSubmission, orThrownErrors, type FormError } from '#lib/formSubmission.svelte.js';
	import { recordTelehealthConsent, type ConsentGiven, type TelehealthConsentAsked } from '#lib/telehealthConsent.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup, { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';

	interface Properties {
		asked: TelehealthConsentAsked;
		name: string;
		zone: string;
		practiceId: string;
		clientId: string;
		canRecord: boolean;
		onRecorded: () => void;
	}

	let { asked, name, zone, practiceId, clientId, canRecord, onRecorded }: Properties = $props();

	const givenWords: Record<ConsentGiven, string> = { spoken: 'Spoken', written: 'In writing' };
	const radioName = 'telehealth-given';
	const fieldIds = { given: radioFieldId(radioName, 'spoken'), agreedOn: 'telehealth-agreed-on' };
	const options = (['spoken', 'written'] as const).map((value) => ({ value, label: givenWords[value] }));

	let isOpen = $state(false);
	let isReturned = $state(false);
	let isSaved = $state(false);
	let given = $state<ConsentGiven>();
	let agreedOn = $state('');
	const submission = new FormSubmission();

	const actLabel = $derived(asked.onRecord ? 'Change telehealth consent' : 'Add telehealth consent');
	const rows = $derived(
		asked.onRecord
			? [
					{ label: 'Given', value: `${givenWords[asked.onRecord.given]}, ${formatCalendarDay(asked.onRecord.agreedOn)}` },
					{ label: 'Recorded by', value: `${asked.onRecord.recordedByName}, ${formatInstant(asked.onRecord.recordedAt, zone)}` }
				]
			: []
	);

	function open() {
		given = asked.onRecord?.given;
		agreedOn = asked.onRecord?.agreedOn ?? '';
		submission.errors = [];
		isSaved = false;
		isOpen = true;
	}

	function cancel() {
		isOpen = false;
		isReturned = true;
	}

	function missing(): FormError[] {
		return [
			...(given ? [] : [{ message: 'Choose how consent was given', targetId: fieldIds.given }]),
			...(agreedOn ? [] : [{ message: 'Enter the day consent was given', targetId: fieldIds.agreedOn }])
		];
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			const errors = missing();
			if (!given || errors.length > 0) return errors;
			await recordTelehealthConsent(apiFetchWithSession, practiceId, clientId, { agreedOn, given });
			isOpen = false;
			isSaved = true;
			onRecorded();
		}, orThrownErrors(fieldIds));
	}
</script>

<section id="telehealth-consent" tabindex="-1" aria-labelledby="telehealth-consent-heading"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
	<Heading level={3} variant="card" text="Telehealth consent" id="telehealth-consent-heading" />
	{#if isSaved}
		<Notice variant="status" message="Telehealth consent saved." isFocusedOnAppear />
	{/if}
	{#if rows.length > 0}
		<SummaryList {rows} />
	{:else}
		<Text text="None on record" tone="muted" />
	{/if}
	{#if canRecord && isOpen}
		<div class="ask" tabindex="-1" {@attach (element) => element.focus()}>
			{#if submission.errors.length > 0}
				<ErrorSummary errors={submission.errors} />
			{/if}
			<StackedForm onSubmit={save}>
				{#if asked.tell.length > 0}
					<div class="tell">
						<p id="telehealth-tell">{asked.payerName} asks that {name} is told first:</p>
						<ul aria-labelledby="telehealth-tell"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
							{#each asked.tell as item (item)}
								<li>{item}</li>
							{/each}
						</ul>
					</div>
				{/if}
				<RadioGroup
					name={radioName}
					legend="How did {name} agree?"
					{options}
					value={given}
					onChange={(value) => (given = value)}
					error={submission.errorFor(fieldIds.given)}
				/>
				<LabeledField id={fieldIds.agreedOn} label="Day {name} agreed" hint="This can be earlier than today." error={submission.errorFor(fieldIds.agreedOn)}>
					{#snippet children(control)}
						<TextInput {...control} type="date" value={agreedOn} onInput={(value) => (agreedOn = value)} />
					{/snippet}
				</LabeledField>
				<FormActions>
					<Button label="Save telehealth consent" type="submit" loading={submission.isSubmitting} />
					<Button label="Cancel" variant="secondary" onClick={cancel} />
				</FormActions>
			</StackedForm>
		</div>
	{:else if canRecord}
		<div>
			<Button label={actLabel} variant="link" focusOnAppearing={isReturned} onClick={open} />
		</div>
	{/if}
</section>

<style>
	@layer components {
		section {
			display: grid;
			gap: var(--space-4);
			min-inline-size: 0;
			scroll-margin-block-start: var(--space-4);
		}

		.ask {
			display: grid;
			gap: var(--space-4);
			min-inline-size: 0;
		}

		.ask:focus {
			outline: none;
		}

		.tell {
			display: grid;
			gap: var(--space-2);
			max-inline-size: var(--measure);
		}

		p,
		ul {
			margin: 0;
		}

		ul {
			display: grid;
			gap: var(--space-2);
			padding-inline-start: var(--space-5);
			list-style: disc;
		}
	}
</style>
