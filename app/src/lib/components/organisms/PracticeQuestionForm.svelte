<script module lang="ts">
	import { practiceQuestionIds } from './practiceQuestionIds.js';
	export { practiceQuestionIds } from './practiceQuestionIds.js';
</script>

<script lang="ts">
	/*
	 * One of a Practice's own questions, on its own page (#2193): its words,
	 * its kind of answer, the answers to choose from on a choice question,
	 * and its place in the list. The Plan Templates and the Client Fields
	 * question drawers both draw it (#3617), under the drawer's heading;
	 * what saving does, and removing, stay with
	 * each page.
	 *
	 * Reordering is the "Place in the list" number (#2193): one more question
	 * about this question, rather than a Move up and Move down pair on every
	 * row of the list. A new question is added at the end, so it has no place
	 * until it is saved. A section heading is no kind of answer, so it is
	 * started from its own link and stays a heading (ADR-0089).
	 */
	import { ANSWER_KIND_OPTIONS, FIELD_TYPE_NAMES, isSelectType, type FieldType } from '#lib/planTemplate.js';
	import Textarea from '../atoms/Textarea.svelte';
	import TextInput from '../atoms/TextInput.svelte';
	import LabeledField from '../molecules/LabeledField.svelte';
	import RadioGroup from '../molecules/RadioGroup.svelte';
	import RecordFacts from '../molecules/RecordFacts.svelte';
	import type { Properties } from './PracticeQuestionForm.types.js';

	let {
		name,
		type,
		label,
		optionsText,
		position,
		positionCount = 0,
		isKindLocked = false,
		errorFor,
		onLabelInput,
		onTypeChange,
		onOptionsInput,
		onPositionChange
	}: Properties = $props();

	const ids = $derived(practiceQuestionIds(name));
	const isAsking = $derived(type !== 'section_header');
	let placeTyped = $derived(String(position));

	/*
	 * A place past the end is the last one, and one that is no number changes nothing.
	 */
	function place(words: string) {
		placeTyped = words;
		const asked = Math.trunc(Number(words));
		if (asked >= 1) onPositionChange?.(Math.min(asked, positionCount));
	}
</script>

<stack-l space="var(--space-field)">
	<LabeledField id={ids.label} label={type === 'section_header' ? 'Heading' : 'Question'} error={errorFor?.(ids.label)}>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput {id} {describedBy} {invalid} value={label} onInput={onLabelInput} />
		{/snippet}
	</LabeledField>
	{#if isKindLocked && isAsking}
		<RecordFacts facts={[{ label: 'Kind of answer', value: FIELD_TYPE_NAMES[type!].name }]} />
	{:else if isAsking}
		<RadioGroup
			legend="Kind of answer"
			fieldId={ids.type}
			options={ANSWER_KIND_OPTIONS}
			value={type}
			onChange={onTypeChange}
			error={errorFor?.(ids.type)}
		/>
	{/if}
	{#if type !== undefined && isSelectType(type)}
		<LabeledField
			id={ids.options}
			label="Answers to choose from"
			hint="Put each answer on its own line"
			error={errorFor?.(ids.options)}
		>
			{#snippet children({ id, describedBy, invalid })}
				<Textarea {id} {describedBy} {invalid} value={optionsText} onInput={onOptionsInput} rows={4} />
			{/snippet}
		</LabeledField>
	{/if}
	{#if position !== undefined && positionCount > 1}
		<LabeledField id={ids.position} label="Place in the list" hint="From 1 at the top to {positionCount}." width={3}>
			{#snippet children({ id, describedBy, invalid, width })}
				<TextInput {id} {describedBy} {invalid} {width} inputmode="numeric" value={placeTyped} onInput={place} />
			{/snippet}
		</LabeledField>
	{/if}
</stack-l>
