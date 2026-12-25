<script lang="ts">
	/*
	 * The Care Plan as a briefing (#3032): every question on the page in the
	 * template's order, each answer changed on its own, in place. It is read
	 * far more than it is written, so nothing is folded or capped, and adding
	 * a line after a Visit is one press and a few words. The caller owns the
	 * save, so its error and its busy state arrive as props.
	 */
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { actStatus } from '#lib/actStatus.svelte.js';
	import { cancelOnEscape } from '#lib/components/cancelOnEscape.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import SwapEntry from '#lib/components/molecules/SwapEntry.svelte';
	import ClientFieldAnswers from '#lib/components/organisms/ClientFieldAnswers.svelte';
	import { clientFieldTargetId } from '#lib/components/organisms/ClientFieldAnswers.types.js';
	import { RefusalError } from '#lib/formErrors.js';
	import type { FieldValue } from '#lib/intakeDraft.svelte.js';
	import { answerWords, type Answers, type Field } from '#lib/planInstance.js';
	import { refusalView, type RefusalView } from '#lib/refusalView.js';
	import type { AnswerConflict } from './planSection.svelte.js';
	import SavedAnswer, { conflictView } from './SavedAnswer.svelte';

	interface Properties {
		fields: Field[];
		answers: Answers;
		clientName: string;
		/**
		Who last changed the plan, or who started it, and when.
		*/
		changeLine: string;
		/**
		The answers as the open question's form holds them.
		*/
		draft: Answers;
		/**
		The answers a colleague saved after they were opened, which refused the save.
		*/
		conflicts: AnswerConflict[];
		onOpen: () => void;
		onChange: (fieldId: string, value: FieldValue) => void;
		onUseSaved: (fieldId: string) => void;
		/**
		Saves the open answer; an empty value clears it. True once it is saved;
		false for a conflict, or a refusal whose words are in `error`; or the
		`RefusalError` itself, which carries the status and the fields the BFF named.
		*/
		onSave: () => Promise<boolean | RefusalError>;
		/**
		Called when a form is canceled, so the caller drops a refused save.
		*/
		onDismiss: () => void;
		error: string;
		isBusy: boolean;
	}

	let {
		fields,
		answers,
		clientName,
		changeLine,
		draft,
		conflicts,
		onOpen,
		onChange,
		onUseSaved,
		onSave,
		onDismiss,
		error,
		isBusy
	}: Properties = $props();

	const idPrefix = $props.id();

	interface Part {
		key: string;
		name: string | undefined;
		questions: Field[];
	}

	const parts = $derived.by(() => {
		const grouped: Part[] = [{ key: '', name: undefined, questions: [] }];
		for (const field of fields) {
			if (field.type === 'section_header') grouped.push({ key: field.id, name: field.label, questions: [] });
			else grouped.at(-1)!.questions.push(field);
		}
		return grouped.filter((part) => part.name !== undefined || part.questions.length > 0);
	});

	let openFieldId = $state<string>();
	let refocusedId = $state<string>();
	let savedFieldId = $state<string>();
	const answerSaved = actStatus();
	let refusal = $state<RefusalError>();
	let isSaving = false;

	// A refused save keeps what was typed and says what was refused, aimed at
	// the one question the form asks (design call item 18).
	const refused = $derived.by(() => {
		const none: RefusalView & { fieldErrors: Record<string, string> } = { errors: [], fieldErrors: {} };
		const field = fields.find((candidate) => candidate.id === openFieldId);
		if (!field) return none;
		if (!refusal && !error) return { ...none, ...conflictView(conflicts, idPrefix) };
		const targetId = clientFieldTargetId(idPrefix, field);
		const view: RefusalView = refusal
			? refusalView(refusal, Object.fromEntries([...Object.keys(refusal.details ?? {}), 'answer'].map((key) => [key, targetId])))
			: { errors: [{ message: error, targetId }] };
		return { ...view, fieldErrors: view.errors[0] ? { [field.id]: view.errors[0].message } : {} };
	});

	// A save still out keeps its form, so its refusal has somewhere to land.
	function open(field: Field) {
		if (isSaving) return;
		onOpen();
		refusal = undefined;
		answerSaved.clear();
		refocusedId = undefined;
		openFieldId = field.id;
	}

	function cancel(field: Field) {
		onDismiss();
		refusal = undefined;
		openFieldId = undefined;
		refocusedId = field.id;
	}

	async function save(event: SubmitEvent, field: Field) {
		event.preventDefault();
		refusal = undefined;
		isSaving = true;
		const result = await onSave();
		isSaving = false;
		if (result instanceof RefusalError) refusal = result;
		if (result !== true) return;
		openFieldId = undefined;
		savedFieldId = field.id;
		answerSaved.say('Saved.');
	}

	// The opener is gone once the form is drawn, so focus goes to the field.
	function focusFirstControl(form: HTMLFormElement) {
		form.querySelector<HTMLElement>('input, textarea, select')?.focus();
	}
</script>

{#snippet savedNow({ id }: { id: string })}
	{@const conflict = conflicts.find(({ field }) => field.id === id)}
	{#if conflict}
		<SavedAnswer {conflict} {idPrefix} onUse={onUseSaved} />
	{/if}
{/snippet}

<stack-l space="var(--space-4)">
	<Text text="Only Staff see this; {clientName} never does. {changeLine}" tone="muted" />
	{#each parts as part (part.key)}
		<stack-l space="var(--space-2)">
			{#if part.name !== undefined}
				<Heading level={3} variant="card" text={part.name} />
			{/if}
			<ul class="questions">
				{#each part.questions as field (field.id)}
					{@const nameId = `${idPrefix}-q-${field.id}`}
					{@const words = answerWords(field, answers)}
					<SwapEntry isOpen={openFieldId === field.id}>
						{#snippet facts()}
							<span class="question" id={nameId}>{field.label}</span>
						{/snippet}
						{#snippet body()}
							{#if words === undefined}
								<div class="add">
									<Button
										label="Add"
										ariaLabel="Add: {field.label}"
										variant="secondary"
										size="sm"
										describedBy={nameId}
										focusOnAppearing={refocusedId === field.id}
										onClick={() => open(field)}
									/>
								</div>
							{:else}
								<div class="answer">
									<p>{words}</p>
									<Button
										label="Change: {field.label}"
										icon="pencil-simple"
										iconOnly
										variant="bare"
										focusOnAppearing={refocusedId === field.id}
										onClick={() => open(field)}
									/>
								</div>
							{/if}
							{#if savedFieldId === field.id && answerSaved.message}
								<Notice variant="status" message={answerSaved.message} isFocusedOnAppear />
							{/if}
						{/snippet}
						{#snippet form()}
							<!-- stacked-form:ignore: #3032 -- one question's own control in a SwapEntry row, which sets its own gap -->
							<form
								class="change"
								onsubmit={(event) => save(event, field)}
								{@attach focusFirstControl}
								{@attach cancelOnEscape(() => cancel(field))}
							 {@attach keepsTyped(() => `care-plan:${field.id}`)}>
								{#if refused.errors.length > 0}
									<ErrorSummary errors={refused.errors} />
								{/if}
								<ClientFieldAnswers
									fields={[field]}
									values={draft}
									{onChange}
									errors={refused.fieldErrors}
									{idPrefix}
									beneath={savedNow}
								/>
								{#if refused.forbidden}
									<Notice variant="error" message={refused.forbidden} isFocusedOnAppear />
								{/if}
								<FormActions>
									<Button label="Save" type="submit" size="sm" loading={isBusy} />
									<Button label="Cancel" variant="secondary" size="sm" onClick={() => cancel(field)} />
								</FormActions>
							</form>
						{/snippet}
					</SwapEntry>
				{/each}
			</ul>
		</stack-l>
	{/each}
</stack-l>

<style>
	@layer components {
		.questions {
			display: grid;
			gap: var(--space-2);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.questions :global(.entry) {
			padding-block: var(--space-3);
		}

		.question {
			padding-block-start: var(--first-line-inset);
			color: var(--color-on-surface-variant);
			overflow-wrap: anywhere;
		}

		.answer {
			display: flex;
			align-items: start;
			gap: var(--space-2);
			inline-size: 100%;
		}

		.answer p {
			flex: 1 1 auto;
			margin: 0;
			padding-block-start: var(--first-line-inset);
			max-inline-size: var(--measure);
			white-space: pre-wrap;
			overflow-wrap: anywhere;
		}

		.questions {
			--first-line-inset: calc((var(--hit-target-min) - 1lh) / 2);
		}

		.answer :global(button),
		.add :global(button) {
			min-block-size: var(--hit-target-min);
		}

		.answer :global(button.icon-only) {
			min-inline-size: var(--hit-target-min);
		}

		.change {
			display: grid;
			gap: var(--space-3);
		}
	}
</style>
