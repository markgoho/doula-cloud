<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import StatusCard from '#lib/components/molecules/StatusCard.svelte';
	import { formatPlannedVisit } from '#lib/dates.js';
	import { DURATION_MINUTES_ERROR, parseDurationMinutes } from '#lib/engagementDetail.js';
	import { FormSubmission, orThrownMessage, type FormError } from '#lib/formSubmission.svelte.js';
	import type { EngagementHours } from '#lib/hours.js';

	interface Properties {
		visit: EngagementHours['missing'][number];
		timeZone: string;
		canRecord: boolean;
		onRecord: (visitId: string, minutes: number) => Promise<void>;
	}

	let { visit, timeZone, canRecord, onRecord }: Properties = $props();

	const submission = new FormSubmission();
	let typed = $state('');

	const when = $derived(formatPlannedVisit({ scheduledAt: visit.at, scheduledEndAt: visit.plannedEnd }, timeZone));

	async function record(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async (): Promise<FormError[] | void> => {
			const { minutes } = parseDurationMinutes(typed);
			if (minutes === undefined) return [{ message: DURATION_MINUTES_ERROR }];
			await onRecord(visit.visitId, minutes);
		}, orThrownMessage);
		if (submission.errors.length > 0) document.querySelector<HTMLElement>(`#${CSS.escape(`length-${visit.visitId}`)}`)?.focus();
	}
</script>

{#snippet length()}
	<!-- stacked-form:ignore: one field and its Save on one line. -->
	<form onsubmit={record} novalidate>
		<LabeledField id="length-{visit.visitId}" label="How long it lasted" error={submission.errors[0]?.message} width={4}>
			{#snippet children({ id, describedBy, invalid, width })}
				<TextInput {id} {describedBy} {invalid} {width} inputmode="numeric" suffix="minutes" value={typed} onInput={(value) => (typed = value)} />
			{/snippet}
		</LabeledField>
		<Button label="Save" ariaLabel="Save the length, {when}" type="submit" loading={submission.isSubmitting} />
	</form>
{/snippet}

<StatusCard hue="warning" icon="clock" status="No length recorded" title={when} foot={canRecord ? length : undefined}>
	<span>{visit.name}</span>
</StatusCard>

<style>
	form {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--space-3);
	}
</style>
