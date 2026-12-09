<script lang="ts">
	/*
	 * The Care Plan as a briefing (#3032): every question on the page in the
	 * template's order, each answer changed on its own, in place. It is read
	 * far more than it is written, so nothing is folded or capped, and adding
	 * a line after a Visit is one press and a few words. The caller owns the
	 * save, so its error and its busy state arrive as props.
	 */
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import SwapEntry from '#lib/components/molecules/SwapEntry.svelte';
	import ClientFieldAnswers from '#lib/components/organisms/ClientFieldAnswers.svelte';
	import type { FieldValue } from '#lib/intakeDraft.svelte.js';
	import { answerWords, type Answers, type Field } from '#lib/planInstance.js';

	interface Properties {
		fields: Field[];
		answers: Answers;
		clientName: string;
		/**
		Who last changed the plan, or who started it, and when.
		*/
		changeLine: string;
		/**
		Saves one answer; an empty value clears it. True once it is saved.
		*/
		onSave: (field: Field, value: FieldValue) => Promise<boolean>;
		/**
		Called when a form opens or is canceled, so the caller drops a failed save's error.
		*/
		onDismiss: () => void;
		error: string;
		isBusy: boolean;
	}

	let { fields, answers, clientName, changeLine, onSave, onDismiss, error, isBusy }: Properties = $props();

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
	let draft = $state<FieldValue>('');
	let refocusedId = $state<string>();
	let savedMessage = $state('');

	function open(field: Field) {
		onDismiss();
		savedMessage = '';
		refocusedId = undefined;
		draft = (answers[field.id] as FieldValue | undefined) ?? (field.type === 'multi_select' ? [] : '');
		openFieldId = field.id;
	}

	function cancel(field: Field) {
		onDismiss();
		openFieldId = undefined;
		refocusedId = field.id;
	}

	async function save(event: SubmitEvent, field: Field) {
		event.preventDefault();
		if (!(await onSave(field, draft))) return;
		openFieldId = undefined;
		refocusedId = field.id;
		savedMessage = `Saved: ${field.label}`;
	}

	// The opener is gone once the form is drawn, so focus goes to the field.
	function focusFirstControl(form: HTMLFormElement) {
		form.querySelector<HTMLElement>('input, textarea, select')?.focus();
	}

	function cancelOnEscape(event: KeyboardEvent, field: Field) {
		if (event.key === 'Escape') cancel(field);
	}
</script>

<stack-l space="var(--space-4)">
	<Text text="Only Staff see this; {clientName} never does. {changeLine}" tone="muted" />
	<p class="visually-hidden" role="status">{savedMessage}</p>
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
								<Button
									label="Add"
									variant="secondary"
									size="sm"
									describedBy={nameId}
									focusOnAppearing={refocusedId === field.id}
									onClick={() => open(field)}
								/>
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
						{/snippet}
						{#snippet form()}
							<!-- stacked-form:ignore: #3032 -- one question's own control in a SwapEntry row, which sets its own gap -->
							<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
							<form
								class="change"
								onsubmit={(event) => save(event, field)}
								onkeydown={(event) => cancelOnEscape(event, field)}
								{@attach focusFirstControl}
							>
								{#if error}
									<Notice variant="error" message={error} />
								{/if}
								<ClientFieldAnswers
									fields={[field]}
									values={{ [field.id]: draft }}
									onChange={(_id, value) => (draft = value)}
									{idPrefix}
								/>
								<cluster-l space="var(--space-2)">
									<Button label="Save" type="submit" size="sm" loading={isBusy} />
									<Button label="Cancel" variant="secondary" size="sm" onClick={() => cancel(field)} />
								</cluster-l>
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
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.question {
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
			max-inline-size: var(--measure);
			white-space: pre-wrap;
			overflow-wrap: anywhere;
		}

		.change {
			display: grid;
			gap: var(--space-3);
		}
	}
</style>
