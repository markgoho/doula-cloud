<script lang="ts">
	import { apiFetchWithSession } from '#lib/api.js';
	import { formatCalendarDay, formatInstant } from '#lib/dates.js';
	import type { FormError } from '#lib/formSubmission.svelte.js';
	import { recordWrittenRecommendation, type RecommendationAsked } from '#lib/writtenRecommendation.js';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import KeptRecord from './KeptRecord.svelte';

	interface Properties {
		asked: RecommendationAsked;
		zone: string;
		practiceId: string;
		clientId: string;
		canRecord: boolean;
		onRecorded: () => void;
	}

	let { asked, zone, practiceId, clientId, canRecord, onRecorded }: Properties = $props();

	const fieldIds = {
		practitionerName: 'recommendation-practitioner',
		licenseNumber: 'recommendation-license',
		signedOn: 'recommendation-signed-on'
	};

	let practitionerName = $state('');
	let licenseNumber = $state('');
	let signedOn = $state('');

	const recorded = $derived(
		asked.onRecord
			? [
					{ label: 'Practitioner', value: asked.onRecord.practitionerName },
					{ label: 'License number', value: asked.onRecord.licenseNumber },
					{ label: 'Signed', value: formatCalendarDay(asked.onRecord.signedOn) },
					{ label: 'Recorded by', value: `${asked.onRecord.recordedByName}, ${formatInstant(asked.onRecord.recordedAt, zone)}` }
				]
			: [{ label: 'On record', value: 'None' }]
	);
	const order = $derived(
		asked.standingOrder
			? [{ label: 'Standing order', value: `${asked.standingOrder.coversToday ? 'Through' : 'Ended'} ${formatCalendarDay(asked.standingOrder.lastDay)}` }]
			: []
	);

	function fill() {
		practitionerName = asked.onRecord?.practitionerName ?? '';
		licenseNumber = asked.onRecord?.licenseNumber ?? '';
		signedOn = asked.onRecord?.signedOn ?? '';
	}

	function missing(): FormError[] {
		return [
			...(practitionerName.trim() ? [] : [{ message: "Enter the practitioner's first and last name", targetId: fieldIds.practitionerName }]),
			...(licenseNumber.trim() ? [] : [{ message: "Enter the practitioner's license number", targetId: fieldIds.licenseNumber }]),
			...(signedOn ? [] : [{ message: 'Enter the day it was signed', targetId: fieldIds.signedOn }])
		];
	}
</script>

<KeptRecord
	id="written-recommendation"
	title="Written recommendation"
	rows={[...recorded, ...order]}
	told={{ lead: `${asked.payerName} asks for these on the paper:`, items: asked.holds }}
	isOnRecord={asked.onRecord !== undefined}
	{canRecord}
	{fieldIds}
	{missing}
	onOpen={fill}
	onSave={() => recordWrittenRecommendation(apiFetchWithSession, practiceId, clientId, { practitionerName, licenseNumber, signedOn })}
	{onRecorded}
>
	{#snippet fields(errorFor)}
		<LabeledField id={fieldIds.practitionerName} label="Practitioner's first and last name" error={errorFor(fieldIds.practitionerName)}>
			{#snippet children(control)}
				<TextInput {...control} value={practitionerName} onInput={(value) => (practitionerName = value)} />
			{/snippet}
		</LabeledField>
		<LabeledField id={fieldIds.licenseNumber} label="Practitioner's license number" error={errorFor(fieldIds.licenseNumber)}>
			{#snippet children(control)}
				<TextInput {...control} value={licenseNumber} onInput={(value) => (licenseNumber = value)} />
			{/snippet}
		</LabeledField>
		<LabeledField id={fieldIds.signedOn} label="Day it was signed" error={errorFor(fieldIds.signedOn)}>
			{#snippet children(control)}
				<TextInput {...control} type="date" value={signedOn} onInput={(value) => (signedOn = value)} />
			{/snippet}
		</LabeledField>
	{/snippet}
</KeptRecord>
