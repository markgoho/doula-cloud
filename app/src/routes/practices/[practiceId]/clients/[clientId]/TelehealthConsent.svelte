<script lang="ts">
	import { apiFetchWithSession } from '#lib/api.js';
	import { formatCalendarDay, formatInstant } from '#lib/dates.js';
	import type { FormError } from '#lib/formSubmission.svelte.js';
	import { recordTelehealthConsent, type ConsentGiven, type TelehealthConsentAsked } from '#lib/telehealthConsent.js';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup, { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import KeptRecord from './KeptRecord.svelte';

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
	const fieldIds = { given: radioFieldId(radioName, 'spoken'), agreedOn: 'telehealth-agreed-on', notedOn: 'telehealth-noted-on' };
	const options = (['spoken', 'written'] as const).map((value) => ({ value, label: givenWords[value] }));

	let given = $state<ConsentGiven>();
	let agreedOn = $state('');
	let notedOn = $state('');

	const rows = $derived(
		asked.onRecord
			? [
					{ label: 'Given', value: `${givenWords[asked.onRecord.given]}, ${formatCalendarDay(asked.onRecord.agreedOn)}` },
					{ label: 'First written down', value: formatCalendarDay(asked.onRecord.notedOn) },
					{ label: 'Recorded by', value: `${asked.onRecord.recordedByName}, ${formatInstant(asked.onRecord.recordedAt, zone)}` }
				]
			: []
	);

	function fill() {
		given = asked.onRecord?.given;
		agreedOn = asked.onRecord?.agreedOn ?? '';
		notedOn = asked.onRecord?.notedOn ?? '';
	}

	function missing(): FormError[] {
		return [
			...(given ? [] : [{ message: 'Choose how consent was given', targetId: fieldIds.given }]),
			...(agreedOn ? [] : [{ message: 'Enter the day consent was given', targetId: fieldIds.agreedOn }]),
			...(notedOn ? [] : [{ message: 'Enter the day it was first written down', targetId: fieldIds.notedOn }])
		];
	}
</script>

<KeptRecord
	id="telehealth-consent"
	title="Telehealth consent"
	{rows}
	told={{ lead: `${asked.payerName} asks that ${name} is told first:`, items: asked.tell }}
	isOnRecord={asked.onRecord !== undefined}
	{canRecord}
	{fieldIds}
	{missing}
	onOpen={fill}
	onSave={() => recordTelehealthConsent(apiFetchWithSession, practiceId, clientId, { agreedOn, notedOn, given: given! })}
	{onRecorded}
>
	{#snippet fields(errorFor)}
		<RadioGroup
			name={radioName}
			legend="How did {name} agree?"
			{options}
			value={given}
			onChange={(value) => (given = value)}
			error={errorFor(fieldIds.given)}
		/>
		<LabeledField id={fieldIds.agreedOn} label="Day {name} agreed" hint="This can be earlier than today." error={errorFor(fieldIds.agreedOn)}>
			{#snippet children(control)}
				<TextInput {...control} type="date" value={agreedOn} onInput={(value) => (agreedOn = value)} />
			{/snippet}
		</LabeledField>
		<LabeledField id={fieldIds.notedOn} label="Day it was first written down" hint="A note on paper counts." error={errorFor(fieldIds.notedOn)}>
			{#snippet children(control)}
				<TextInput {...control} type="date" value={notedOn} onInput={(value) => (notedOn = value)} />
			{/snippet}
		</LabeledField>
	{/snippet}
</KeptRecord>
