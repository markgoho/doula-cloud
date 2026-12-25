<script lang="ts" module>
	import { checkboxFieldId } from '#lib/components/molecules/CheckboxGroup.types.js';
	import { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import type { Field as ClientField } from '#lib/clientFieldTemplate.js';
	import type { Field as PlanField } from '#lib/planTemplate.js';

	type AskedField = ClientField | PlanField;

	export function clientFieldTargetId(idPrefix: string, field: AskedField): string {
		const own = `${idPrefix}-${field.id}`;
		const first = field.options?.[0];
		if (first === undefined) return own;
		if (field.type === 'multi_select') return checkboxFieldId(own, first);
		return field.type === 'single_select' ? radioFieldId(own, first) : own;
	}
</script>

<script lang="ts">
	import { tick, type Snippet } from 'svelte';
	/*
	 * A Practice's own questions, asked (#466) -- the one renderer for a
	 * Practice-defined field, whoever is answering it.
	 *
	 * ## Why this is not `PracticeQuestionForm`
	 *
	 * That organism *defines* a Practice's fields, one per page (#2193) -- an Owner naming
	 * them, choosing types, adding options, reordering. This *collects*
	 * values against fields somebody else already defined. They share a
	 * type vocabulary and nothing else: one renders a label input beside
	 * a type picker, the other renders the control that type implies.
	 * #466 says so in as many words, and the Client edit route's
	 * carry-through of `fieldValues` as an opaque payload is the gap this
	 * fills.
	 *
	 * ## Two consumers, one renderer (#2014)
	 *
	 * The Client details sections ask a Practice's Client fields here,
	 * and `PlanInstanceForm` asks a Care Plan's and a Birth Plan's fields
	 * through this same component, one call per section. The two drew the
	 * same five field types two ways until #2014 found the Plan's version
	 * bulleted, boxed and run together; they change together now
	 * (ADR-0018's bar). So `fields` takes only what both kinds of field
	 * carry, and `values` takes whatever was stored, read by type below.
	 *
	 * ## An organism, by #424's rule
	 *
	 * A whole page section rather than a part of one: a Practice-named
	 * step is this component and nothing else.
	 *
	 * ## The five types, and the control each gets
	 *
	 * `section_header` never reaches here -- `intakeJourney.ts` and
	 * `PlanInstanceForm` both split on it rather than passing it through,
	 * because a heading is not a question. Of the five that do:
	 *
	 * - **short_text** a text input, **long_text** a textarea.
	 * - **single_select** a `RadioGroup`, however long the Practice's
	 *   list (#1253): a `Select` hides the choices. Not answered is no
	 *   radio checked, and since a radio cannot be unchecked, "Clear
	 *   answer" takes back one given by mistake.
	 * - **multi_select** a `CheckboxGroup`, which is GOV.UK's Checkboxes
	 *   pattern and the only control where "none of them" and "several of
	 *   them" are both sayable.
	 * - **checkbox** one checkbox, its label the question.
	 */
	import Button from '#lib/components/atoms/Button.svelte';
	import Textarea from '#lib/components/atoms/Textarea.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import CheckboxGroup from '#lib/components/molecules/CheckboxGroup.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import type { FieldValue } from '#lib/intakeDraft.svelte.js';

	/*
	A Client field or a Plan field: this reads only what the two share.
	*/

	interface Properties {
		fields: readonly AskedField[];
		values: Readonly<Record<string, unknown>>;
		onChange: (fieldId: string, value: FieldValue) => void;
		/**
		 * Prefixes each control's id, so an error summary entry can link to
		 * it and so two sections cannot collide on a field id.
		 */
		idPrefix: string;
		/**
		 * A refused answer's message, by field id, drawn under that field's
		 * label. Nothing is drawn for a field it does not name.
		 */
		errors?: Readonly<Record<string, string>>;
		beneath?: Snippet<[AskedField]>;
	}

	let { fields, values, onChange, idPrefix, errors = {}, beneath }: Properties = $props();

	function fieldId(field: AskedField): string {
		return `${idPrefix}-${field.id}`;
	}

	function textValue(field: AskedField): string {
		const value = values[field.id];
		return typeof value === 'string' ? value : '';
	}

	function listValue(field: AskedField): string[] {
		const value = values[field.id];
		return Array.isArray(value) ? value : [];
	}

	function isChecked(field: AskedField): boolean {
		return values[field.id] === true;
	}

	/*
	The offered option that was chosen; an answer the question no longer offers checks no radio.
	*/
	function chosenOption(field: AskedField): string | undefined {
		return field.options?.find((option) => option === values[field.id]);
	}

	/*
	"Clear answer" goes once it is pressed, so the question's first radio takes focus.
	*/
	async function clearAnswer(field: AskedField) {
		onChange(field.id, '');
		await tick();
		document.querySelector<HTMLElement>(`#${CSS.escape(clientFieldTargetId(idPrefix, field))}`)?.focus();
	}

	function choiceOptions(field: AskedField) {
		return (field.options ?? []).map((option) => ({ value: option, label: option }));
	}
</script>

<stack-l space="var(--space-6)">
	{#each fields as field (field.id)}
		<stack-l space="var(--space-2)">
		{#if field.type === 'checkbox'}
			<CheckboxGroup
				error={errors[field.id]}
				name={idPrefix}
				options={[{ value: field.id, label: field.label }]}
				value={isChecked(field) ? [field.id] : []}
				onChange={(chosen) => onChange(field.id, chosen.length > 0)}
				autocomplete="off"
			/>
		{:else if field.type === 'multi_select'}
			<CheckboxGroup
				legend={field.label}
				error={errors[field.id]}
				name={fieldId(field)}
				options={choiceOptions(field)}
				value={listValue(field)}
				onChange={(chosen) => onChange(field.id, chosen)}
				autocomplete="off"
			/>
		{:else if field.type === 'single_select'}
			<RadioGroup
				legend={field.label}
				error={errors[field.id]}
				name={fieldId(field)}
				options={choiceOptions(field)}
				value={chosenOption(field)}
				onChange={(chosen) => onChange(field.id, chosen)}
			/>
			{#if chosenOption(field) !== undefined}
				<cluster-l>
					<Button
						label="Clear answer"
						ariaLabel="Clear answer: {field.label}"
						variant="text"
						size="sm"
						onClick={() => clearAnswer(field)}
					/>
				</cluster-l>
			{/if}
		{:else if field.type === 'long_text'}
			<LabeledField id={fieldId(field)} label={field.label} error={errors[field.id]}>
				{#snippet children({ id, describedBy, invalid })}
					<Textarea
						{id}
						{describedBy}
						{invalid}
						value={textValue(field)}
						onInput={(value) => onChange(field.id, value)}
						autocomplete="off"
					/>
				{/snippet}
			</LabeledField>
		{:else}
			<LabeledField id={fieldId(field)} label={field.label} error={errors[field.id]}>
				{#snippet children({ id, describedBy, invalid })}
					<TextInput
						{id}
						{describedBy}
						{invalid}
						value={textValue(field)}
						onInput={(value) => onChange(field.id, value)}
						autocomplete="off"
					/>
				{/snippet}
			</LabeledField>
		{/if}
			{@render beneath?.(field)}
		</stack-l>
	{/each}
</stack-l>
