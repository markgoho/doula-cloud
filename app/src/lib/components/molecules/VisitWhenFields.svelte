<script lang="ts">
	/*
	 * A Visit's day and its time, side by side, in the Practice's zone
	 * (ADR-0036): the add and the move steps of the Schedule (#3631). Two
	 * fields, not one date-and-time, so a day pressed on the month arrives
	 * filled and only the time is asked.
	 */
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import FieldRow from '#lib/components/molecules/FieldRow.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';

	interface Properties {
		dayId: string;
		timeId: string;
		day: string;
		time: string;
		dayError?: string;
		timeError?: string;
		/**
		The zone the times are in, for a reader whose own zone is another.
		*/
		zoneHint?: string;
		/**
		Both may be left empty: a Visit with no day yet.
		*/
		isOptional?: boolean;
	}

	let { dayId, timeId, day = $bindable(), time = $bindable(), dayError, timeError, zoneHint, isOptional = false }: Properties = $props();
</script>

<FieldRow>
	<LabeledField id={dayId} label={isOptional ? 'Day (optional)' : 'Day'} error={dayError}>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput {id} {describedBy} {invalid} type="date" value={day} onInput={(value) => (day = value)} />
		{/snippet}
	</LabeledField>
	<LabeledField id={timeId} label={isOptional ? 'Time (optional)' : 'Time'} hint={zoneHint} error={timeError}>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput {id} {describedBy} {invalid} type="time" value={time} onInput={(value) => (time = value)} />
		{/snippet}
	</LabeledField>
</FieldRow>
