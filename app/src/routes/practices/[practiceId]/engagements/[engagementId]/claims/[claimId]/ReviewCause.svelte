<script lang="ts">
	import DateFields from '#lib/components/molecules/DateFields.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import type { DateField, DateParts } from '#lib/intakeDate.js';
	import type { ClaimLateForReview } from '../claim.js';

	interface Properties {
		forReview: ClaimLateForReview;
		chosen: string | undefined;
		onChoose: (code: string) => void;
		causeOn: DateParts;
		onCauseOn: (parts: DateParts) => void;
		causeError?: string;
		dateError?: { message: string; fields?: DateField[] };
	}

	let { forReview, chosen, onChoose, causeOn, onCauseOn, causeError, dateError }: Properties = $props();

	const options = $derived(forReview.causes.map((cause) => ({ value: cause.code, label: cause.label, conditional: causeFields })));
	const dateLabel = $derived(forReview.causes.find((cause) => cause.code === chosen)?.dateLabel);
</script>

{#snippet causeFields()}
	<DateFields
		name="review-cause-on"
		legend={dateLabel}
		hint="{forReview.days} days ago at most"
		parts={causeOn}
		onChange={onCauseOn}
		error={dateError?.message}
		invalidField={dateError?.fields}
	/>
{/snippet}

<RadioGroup
	name="review-cause"
	legend="What caused the delay?"
	hint="The {forReview.review} takes only these"
	{options}
	value={chosen}
	onChange={onChoose}
	error={causeError}
/>
