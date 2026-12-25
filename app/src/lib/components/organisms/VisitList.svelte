<script lang="ts">
	/*
	 * The list a Client and a Doula keep for the next Visit (#3934), drawn the
	 * same on both sides. The caller says which acts each item takes and
	 * brings the list up to date before an act resolves; this holds the one
	 * open form, what was typed in it, and where focus goes afterwards.
	 */
	import { tick } from 'svelte';
	import { errorsFromCause } from '#lib/formErrors.js';
	import { FormSubmission, orThrownErrors } from '#lib/formSubmission.svelte.js';
	import { LONG_ITEM_TEXT, ListMovedOn, MAX_ITEM_TEXT, NO_ITEM_TEXT, type ListedItem } from '#lib/visitList.js';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import InPlaceConfirm from '#lib/components/molecules/InPlaceConfirm.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';

	interface Properties {
		items: readonly ListedItem[];
		level: 3 | 4;
		/**
		One short line under the heading.
		*/
		note?: string;
		canAdd: boolean;
		/**
		False leaves an item the reader added removable and not changeable.
		*/
		canChange?: boolean;
		onAdd?: (text: string) => Promise<void>;
		onChange?: (itemId: string, words: { text: string; was: string }) => Promise<void>;
		onRemove?: (itemId: string) => Promise<void>;
		onMarkDone?: (itemId: string) => Promise<void>;
		/**
		Reads the list again after an act found it had moved on.
		*/
		onMovedOn: () => Promise<void>;
		/**
		Which form this is, for `keepsTyped`; left out where nothing typed is kept on the device.
		*/
		keeps?: string;
	}

	let { items, level, note, canAdd, canChange = true, onAdd, onChange, onRemove, onMarkDone, onMovedOn, keeps }: Properties = $props();

	const uid = $props.id();
	const headingId = `${uid}-heading`;
	const fieldId = `${uid}-text`;

	const ADDING = 'add';
	let openForm = $state('');
	let draft = $state('');
	let was = $state('');
	let hasNewerWords = $state(false);
	let refocused = $state('');
	let confirming = $state('');
	let busyItem = $state('');
	let said = $state('');
	let problem = $state('');
	let list = $state<HTMLElement>();
	const submission = new FormSubmission();

	function open(form = '', text = '') {
		openForm = form;
		draft = text;
		was = text;
		hasNewerWords = false;
		refocused = '';
		confirming = '';
		said = '';
		problem = '';
		submission.errors = [];
	}

	function close() {
		const closing = openForm;
		open();
		refocused = closing;
	}

	const removerOf = (itemId: string) => `${itemId}:remove`;

	function askToRemove(itemId: string) {
		open();
		confirming = itemId;
	}

	function keepItem(itemId: string) {
		open();
		refocused = removerOf(itemId);
	}

	function takeFocus(field: HTMLElement) {
		field.querySelector('input')?.focus();
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		const form = openForm;
		const text = draft.trim();
		said = '';
		let isSaved = false;
		await submission.run(async () => {
			if (!text) return [{ message: NO_ITEM_TEXT, targetId: fieldId }];
			if ([...text].length > MAX_ITEM_TEXT) return [{ message: LONG_ITEM_TEXT, targetId: fieldId }];
			try {
				await (form === ADDING ? onAdd?.(text) : onChange?.(form, { text, was }));
				isSaved = true;
			} catch (error_) {
				if (!(error_ instanceof ListMovedOn)) throw error_;
				await onMovedOn();
				const now = items.find((item) => item.id === form && item.canChange);
				if (form !== ADDING && !now) {
					open();
					problem = error_.message;
					await tick();
					list?.focus();
					return;
				}
				if (now) {
					was = now.text;
					hasNewerWords = true;
				}
				return [{ message: error_.message, targetId: fieldId }];
			}
		}, orThrownErrors({ text: fieldId }));
		if (!isSaved) return;
		close();
		said = form === ADDING ? 'Added' : 'Saved';
	}

	async function act(itemId: string, run: ((itemId: string) => Promise<void>) | undefined, done: string) {
		busyItem = itemId;
		said = '';
		problem = '';
		try {
			await run?.(itemId);
			said = done;
		} catch (error_) {
			problem = errorsFromCause(error_)[0].message;
			if (!(error_ instanceof ListMovedOn)) return;
			await onMovedOn();
		} finally {
			busyItem = '';
		}
		confirming = '';
		await tick();
		list?.focus();
	}
</script>

{#snippet itemForm(label: string, action: string, hint?: string)}
	<StackedForm onSubmit={save} onCancel={close} keeps={keeps && `${keeps}:${openForm}`}>
		<div {@attach takeFocus}>
			<LabeledField id={fieldId} {label} {hint} error={submission.errorFor(fieldId)}>
				{#snippet children({ id, describedBy, invalid })}
					<TextInput {id} {describedBy} {invalid} value={draft} onInput={(value) => (draft = value)} required />
				{/snippet}
			</LabeledField>
		</div>
		{#each submission.errors.filter((entry) => !entry.targetId) as entry (entry.message)}
			<Notice variant="error" message={entry.message} />
		{/each}
		<FormActions>
			<Button label={action} type="submit" loading={submission.isSubmitting} />
			<Button label="Cancel" variant="secondary" onClick={close} />
		</FormActions>
	</StackedForm>
{/snippet}

<div class="list" role="group" aria-labelledby={headingId} tabindex="-1" bind:this={list}> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
	<Heading {level} id={headingId} text="To go over" />
	{#if note}
		<Text text={note} tone="muted" />
	{/if}
	{#if items.length > 0}
		<ul>
			{#each items as item (item.id)}
				<li>
					{#if openForm === item.id}
						{@render itemForm('Change the item', 'Save', hasNewerWords ? `Now: ${was}` : undefined)}
					{:else}
						<span class="words">{item.text}</span>
						{#if item.isDone}
							<Badge label="Done" variant="success" />
						{/if}
						{#each item.facts as fact (fact)}
							<span class="fact">{fact}</span>
						{/each}
						{#if confirming === item.id}
							<div class="confirm">
								<InPlaceConfirm
									heading="Remove this item?"
									headingLevel={4}
									consequence="You can't undo this."
									confirmLabel="Remove"
									onConfirm={() => act(item.id, onRemove, 'Removed')}
									onCancel={() => keepItem(item.id)}
									error={problem}
								/>
							</div>
						{:else if item.canChange || item.canMarkDone}
							<div class="acts">
								{#if item.canChange && canChange}
									<Button
										label="Change"
										ariaLabel="Change: {item.text}"
										variant="link"
										onClick={() => open(item.id, item.text)}
										focusOnAppearing={refocused === item.id}
									/>
								{/if}
								{#if item.canChange}
									<Button
										label="Remove"
										ariaLabel="Remove: {item.text}"
										variant="link"
										onClick={() => askToRemove(item.id)}
										focusOnAppearing={refocused === removerOf(item.id)}
									/>
								{/if}
								{#if item.canMarkDone}
									<Button
										label="Mark done"
										ariaLabel="Mark done: {item.text}"
										variant="link"
										loading={busyItem === item.id}
										onClick={() => act(item.id, onMarkDone, 'Marked done')}
									/>
								{/if}
							</div>
						{/if}
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
	{#if said}
		<Notice variant="status" message={said} />
	{/if}
	{#if problem && !confirming}
		<Notice variant="error" message={problem} />
	{/if}
	{#if openForm === ADDING}
		{@render itemForm('Add to the list', 'Add')}
	{:else if canAdd}
		<div>
			<Button
				label="Add to the list"
				variant="secondary"
				onClick={() => open(ADDING)}
				focusOnAppearing={refocused === ADDING}
			/>
		</div>
	{/if}
</div>

<style>
	@layer components {
		.list {
			display: grid;
			gap: var(--space-3);
			min-inline-size: 0;
		}

		.list:focus:not(:focus-visible) {
			outline: none;
		}

		ul {
			display: grid;
			gap: var(--space-4);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		li {
			display: grid;
			justify-items: start;
			gap: var(--space-1);
			min-inline-size: 0;
		}

		li > :global(form) {
			inline-size: 100%;
		}

		.words {
			max-inline-size: var(--measure);
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.fact {
			color: var(--color-on-surface-variant);
			overflow-wrap: anywhere;
		}

		.confirm {
			inline-size: 100%;
			padding-block-start: var(--space-3);
		}

		.acts {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-1) var(--space-4);
		}
	}
</style>
