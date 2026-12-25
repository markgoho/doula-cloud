<script lang="ts">
	import type { Snippet } from 'svelte';
	import { FormSubmission, orThrownErrors, type FormError } from '#lib/formSubmission.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';

	interface Properties {
		id: string;
		title: string;
		rows: { label: string; value: string }[];
		told: { lead: string; items: string[] };
		isOnRecord: boolean;
		canRecord: boolean;
		fieldIds: Record<string, string>;
		missing: () => FormError[];
		onOpen: () => void;
		onSave: () => Promise<unknown>;
		onRecorded: () => void;
		fields: Snippet<[errorFor: (fieldId: string) => string | undefined]>;
	}

	let { id, title, rows, told, isOnRecord, canRecord, fieldIds, missing, onOpen, onSave, onRecorded, fields }: Properties = $props();

	let isOpen = $state(false);
	let isReturned = $state(false);
	let isSaved = $state(false);
	const submission = new FormSubmission();
	const noun = $derived(`${title.charAt(0).toLowerCase()}${title.slice(1)}`);

	function open() {
		onOpen();
		submission.errors = [];
		isSaved = false;
		isOpen = true;
	}

	function cancel() {
		isOpen = false;
		isReturned = true;
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			const errors = missing();
			if (errors.length > 0) return errors;
			await onSave();
			isOpen = false;
			isSaved = true;
			onRecorded();
		}, orThrownErrors(fieldIds));
	}
</script>

<section {id} tabindex="-1" aria-labelledby="{id}-heading"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
	<Heading level={3} variant="card" text={title} id="{id}-heading" />
	{#if isSaved}
		<Notice variant="status" message="{title} saved." isFocusedOnAppear />
	{/if}
	{#if rows.length > 0}
		<SummaryList {rows} />
	{:else}
		<Text text="None on record" tone="muted" />
	{/if}
	{#if canRecord && isOpen}
		<div class="ask" tabindex="-1" {@attach (element) => element.focus()}>
			{#if submission.errors.length > 0}
				<ErrorSummary errors={submission.errors} />
			{/if}
			<StackedForm onSubmit={save} onCancel={cancel} keeps={id}>
				{#if told.items.length > 0}
					<div class="told">
						<p id="{id}-told">{told.lead}</p>
						<ul aria-labelledby="{id}-told"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
							{#each told.items as item (item)}
								<li>{item}</li>
							{/each}
						</ul>
					</div>
				{/if}
				{@render fields((fieldId) => submission.errorFor(fieldId))}
				<FormActions>
					<Button label="Save {noun}" type="submit" loading={submission.isSubmitting} />
					<Button label="Cancel" variant="secondary" onClick={cancel} />
				</FormActions>
			</StackedForm>
		</div>
	{:else if canRecord}
		<div>
			<Button label="{isOnRecord ? 'Change' : 'Add'} {noun}" variant="link" focusOnAppearing={isReturned} onClick={open} />
		</div>
	{/if}
</section>

<style>
	@layer components {
		section {
			display: grid;
			gap: var(--space-4);
			min-inline-size: 0;
			scroll-margin-block-start: var(--space-4);
		}

		.ask {
			display: grid;
			gap: var(--space-4);
			min-inline-size: 0;
		}

		.ask:focus {
			outline: none;
		}

		.told {
			display: grid;
			gap: var(--space-2);
			max-inline-size: var(--measure);
		}

		p,
		ul {
			margin: 0;
		}

		ul {
			display: grid;
			gap: var(--space-2);
			padding-inline-start: var(--space-5);
			list-style: disc;
		}
	}
</style>
