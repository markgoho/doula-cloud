<script lang="ts">
	/*
	 * A Visit's day and its time, side by side, in the Practice's zone
	 * (ADR-0036): the add and the move steps of the Schedule (#3631). Two
	 * fields, not one date-and-time, so a day pressed on the month arrives
	 * filled and only the time is asked.
	 *
	 * Answering a Visit request (#3687) gives the days the Client asked for as
	 * one joined choice, with "Another day" opening the date box, and says the
	 * time of day she asked for beside Time.
	 */
	import { untrack } from 'svelte';
	import { dayLabel } from '#lib/visitRequest.js';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import FieldRow from '#lib/components/molecules/FieldRow.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';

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
		Both may be left empty together: a Visit with no day yet. One without the other is refused.
		*/
		isOptional?: boolean;
		/**
		The days a Client asked for that are still ahead: offered as the choice, with "Another day" after them.
		*/
		askedDays?: readonly string[];
		/**
		What the Client asked for in the time of day, said beside Time.
		*/
		askedTime?: string;
		/**
		The day in words, said under the pair. Pass `''` before there is one: the line keeps its place, so nothing moves when it arrives.
		*/
		dayInWords?: string;
	}

	let {
		dayId,
		timeId,
		day = $bindable(),
		time = $bindable(),
		dayError,
		timeError,
		zoneHint,
		isOptional = false,
		askedDays,
		askedTime,
		dayInWords
	}: Properties = $props();

	const OTHER = 'other';
	const hintId = $derived(`${dayId}-pair-hint`);
	const describedWithPair = (describedBy: string | undefined) =>
		[isOptional ? hintId : undefined, describedBy].filter(Boolean).join(' ') || undefined;
	let isOther = $state(untrack(() => askedDays !== undefined && !askedDays.includes(day)));
	const timeHint = $derived([askedTime, zoneHint].filter(Boolean).join('. ') || undefined);
</script>

{#if askedDays}
	<RadioGroup
		legend="Day"
		name="{dayId}-choice"
		options={[
			...askedDays.map((asked) => ({ value: asked, label: dayLabel(asked) })),
			{ value: OTHER, label: 'Another day', conditional: anotherDay }
		]}
		value={isOther ? OTHER : day}
		onChange={(chosen) => {
			isOther = chosen === OTHER;
			day = isOther ? '' : chosen;
		}}
		error={dayError}
	/>
	<LabeledField id={timeId} label="Time" hint={timeHint} error={timeError}>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput {id} {describedBy} {invalid} type="time" value={time} onInput={(value) => (time = value)} />
		{/snippet}
	</LabeledField>
{:else}
	<div class="when">
		{#if isOptional}
			<p id={hintId} class="hint">Enter a day and a time, or leave both empty.</p>
		{/if}
		<FieldRow>
			<LabeledField id={dayId} label="Day" error={dayError}>
				{#snippet children({ id, describedBy, invalid })}
					<TextInput {id} describedBy={describedWithPair(describedBy)} {invalid} type="date" value={day} onInput={(value) => (day = value)} />
				{/snippet}
			</LabeledField>
			<LabeledField id={timeId} label="Time" hint={zoneHint} error={timeError}>
				{#snippet children({ id, describedBy, invalid })}
					<TextInput {id} describedBy={describedWithPair(describedBy)} {invalid} type="time" value={time} onInput={(value) => (time = value)} />
				{/snippet}
			</LabeledField>
		</FieldRow>
		{#if dayInWords !== undefined}
			<p class="day-in-words" role="status">{dayInWords}</p>
		{/if}
	</div>
{/if}

{#snippet anotherDay()}
	<LabeledField id={dayId} label="Day" isLabelHidden>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput {id} {describedBy} {invalid} type="date" value={day} onInput={(value) => (day = value)} />
		{/snippet}
	</LabeledField>
{/snippet}

<style>
	@layer components {
		.when {
			display: flex;
			flex-direction: column;
			gap: var(--space-related);
		}

		.hint {
			margin: 0;
			color: var(--color-on-surface-muted);
			font-size: var(--text-body-sm-size);
		}

		.day-in-words {
			min-block-size: 1lh;
			margin: 0;
			color: var(--color-on-surface-variant);
		}
	}
</style>
