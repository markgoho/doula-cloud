<script module lang="ts">
	export const NONE_FITS = 'none';
</script>

<script lang="ts">
	import Text from '#lib/components/atoms/Text.svelte';
	import DateFields from '#lib/components/molecules/DateFields.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import RecordFacts from '#lib/components/molecules/RecordFacts.svelte';
	import { formatCalendarDay } from '#lib/dates.js';
	import type { DateField, DateParts } from '#lib/intakeDate.js';
	import { delayDaysWords, type ClaimLate } from '../claim.js';

	interface Properties {
		late: ClaimLate;
		chosen: string | undefined;
		onChoose: (code: string) => void;
		endedOn: DateParts;
		onEndedOn: (parts: DateParts) => void;
		reasonError?: string;
		dateError?: { message: string; fields?: DateField[] };
		isEndShown: boolean;
	}

	let { late, chosen, onChoose, endedOn, onEndedOn, reasonError, dateError, isEndShown }: Properties = $props();

	const options = $derived([
		...late.reasons.map((reason) => ({
			value: reason.code,
			label: reason.label,
			description: [`Proof: ${reason.show}`, ...delayDaysWords(reason)],
			conditional: reason.dateLabel ? endedFields : undefined
		})),
		{ value: NONE_FITS, label: 'None of these' }
	]);
	const dateLabel = $derived(late.reasons.find((reason) => reason.code === chosen)?.dateLabel);
	const isUnfit = $derived(late.reasons.length === 0 || chosen === NONE_FITS);
</script>

{#snippet endedFields()}
	<DateFields
		name="delay-ended"
		legend={dateLabel}
		parts={endedOn}
		onChange={onEndedOn}
		error={dateError?.message}
		invalidField={dateError?.fields}
	/>
{/snippet}

<div class="late">
	{#if isEndShown}
		<RecordFacts
			facts={[
				{
					label: 'Filing window',
					icon: 'clock',
					value: `${late.windowDays} days ended: ${formatCalendarDay(late.endedOn)}`,
					tone: 'attention'
				}
			]}
		/>
	{/if}
	{#if late.reasons.length > 0}
		<RadioGroup
			name="delay-reason"
			legend={late.forReview ? 'Delay reason on this Claim' : 'Why is this Claim late?'}
			hint="Keep the proof on file for {late.recordsYears} years"
			{options}
			value={chosen}
			onChange={onChoose}
			error={reasonError}
		/>
	{/if}
	{#if isUnfit}
		<div role="status">
			<Text text="Can't be sent: no delay reason fits" />
		</div>
	{/if}
</div>

<style>
	@layer components {
		.late {
			display: grid;
			gap: var(--space-3);
			min-inline-size: 0;
		}
	}
</style>
