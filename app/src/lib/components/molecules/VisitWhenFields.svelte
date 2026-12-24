<script lang="ts">
	/*
	 * A Visit's day, its time and its planned end, side by side, in the Practice's zone
	 * (ADR-0036): the add and the move steps of the Schedule (#3631). A day
	 * and a clock, not one date-and-time, so a day pressed on the month arrives
	 * filled and only the time is asked.
	 *
	 * Answering a Visit request (#3687) gives the days the Client asked for as
	 * one joined choice, with "Another day" opening the date box, and says the
	 * time of day she asked for beside Time.
	 */
	import { untrack } from 'svelte';
	import { endAfterMove, isEndNextDay } from '#lib/visitWhen.js';
	import { dayLabel } from '#lib/visitRequest.js';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import FieldRow from '#lib/components/molecules/FieldRow.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';

	interface Properties {
		dayId: string;
		timeId: string;
		endId: string;
		day: string;
		time: string;
		/**
		The planned end's clock, or `''` for none (#3935). One at or before Time is the next day's.
		*/
		endTime: string;
		dayError?: string;
		timeError?: string;
		endError?: string;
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
		The day in words, and the day it ends when that is the next one, said under the fields. Pass `''` before there is one: the line keeps its place, so nothing moves when it arrives. Beside the days a Client asked for it is said only for an end the next day.
		*/
		dayInWords?: string;
	}

	let {
		dayId,
		timeId,
		endId,
		day = $bindable(),
		time = $bindable(),
		endTime = $bindable(),
		dayError,
		timeError,
		endError,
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
	let lastTime = '';

	function setTime(value: string) {
		const from = time || lastTime;
		if (from && value && endTime) endTime = endAfterMove(from, value, endTime);
		lastTime = from;
		time = value;
	}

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
	<div class="when">
		<FieldRow>
			<LabeledField id={timeId} label="Time" hint={timeHint} error={timeError}>
				{#snippet children({ id, describedBy, invalid })}
					<TextInput {id} {describedBy} {invalid} type="time" value={time} onInput={setTime} />
				{/snippet}
			</LabeledField>
			{@render end()}
		</FieldRow>
		<p class="day-in-words" role="status">{isEndNextDay(time, endTime) ? dayInWords : ''}</p>
	</div>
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
			<div class="times">
				<LabeledField id={timeId} label="Time" hint={zoneHint} error={timeError}>
					{#snippet children({ id, describedBy, invalid })}
						<TextInput {id} describedBy={describedWithPair(describedBy)} {invalid} type="time" value={time} onInput={setTime} />
					{/snippet}
				</LabeledField>
				{@render end()}
			</div>
		</FieldRow>
		{#if dayInWords !== undefined}
			<p class="day-in-words" role="status">{dayInWords}</p>
		{/if}
	</div>
{/if}

{#snippet end()}
	<LabeledField id={endId} label="End time (optional)" error={endError}>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput {id} {describedBy} {invalid} type="time" value={endTime} onInput={(value) => (endTime = value)} />
		{/snippet}
	</LabeledField>
{/snippet}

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

		.times {
			display: flex;
			flex-wrap: wrap;
			align-items: flex-end;
			gap: var(--space-field) var(--space-3);
		}

		.times > :global(*) {
			flex: 1 1 0;
			min-inline-size: 13ch;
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
