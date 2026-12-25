<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { actorWords } from '#lib/actorWords.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { formatInstantWithClock } from '#lib/dates.js';
	import type { EngagementReference } from '#lib/engagementDetail.js';
	import {
		addHandoffNote,
		handoffDraftWords,
		handoffFailureWords,
		loadHandoffNotes,
		type HandoffNote
	} from '#lib/handoffNotes.js';
	import { PaginatedList } from '#lib/paginatedList.svelte.js';
	import { unreadWords, readAgainWithSignal } from '#lib/signalState.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Textarea from '#lib/components/atoms/Textarea.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import WrittenNote from './WrittenNote.svelte';

	interface Properties {
		reference: EngagementReference;
		timeZone: string;
		staffId?: string;
		canAdd: boolean;
	}

	let { reference, timeZone, staffId, canAdd }: Properties = $props();

	const FIELD = 'handoff-note';
	const UNREAD = 'We could not load the handoff notes.';

	const notes = new PaginatedList<HandoffNote>({
		first: { items: [], hasMore: false },
		loadPage: (cursor) => loadHandoffNotes(apiFetchWithSession, reference, cursor),
		failureMessage: UNREAD
	});
	const latest = $derived(notes.items[0]);
	const earlier = $derived(notes.items.slice(1));

	let read = $state<'loading' | 'loaded' | 'failed'>('loading');

	async function load() {
		if (read !== 'loaded') read = 'loading';
		try {
			notes.reset(await loadHandoffNotes(apiFetchWithSession, reference));
			read = 'loaded';
		} catch {
			read = 'failed';
		} finally {
			readAgainWithSignal(notes, () => void load());
		}
	}

	onMount(load);

	let isFormOpen = $state(false);
	let isAddReturned = $state(false);
	let draft = $state('');
	let addError = $state('');
	let isAdding = $state(false);
	let isAdded = $state(false);

	async function focusField() {
		await tick();
		document.querySelector<HTMLElement>(`#${FIELD}`)?.focus();
	}

	function openForm() {
		isFormOpen = true;
		isAdded = false;
		void focusField();
	}

	function closeForm() {
		isFormOpen = false;
		isAddReturned = true;
		draft = '';
		addError = '';
	}

	async function add(event: SubmitEvent) {
		event.preventDefault();
		if (isAdding) return;
		addError = handoffDraftWords(draft) ?? '';
		if (addError) {
			void focusField();
			return;
		}
		isAdding = true;
		try {
			const note = await addHandoffNote(apiFetchWithSession, reference, draft);
			notes.items = [note, ...notes.items];
			closeForm();
			isAdded = true;
		} catch (error) {
			addError = handoffFailureWords(error);
			void focusField();
		} finally {
			isAdding = false;
		}
	}
</script>

{#snippet written(note: HandoffNote)}
	<WrittenNote
		words={note.body}
		who={actorWords(note.authorName, note.authorId, staffId)}
		at={note.createdAt}
		when={formatInstantWithClock(note.createdAt, timeZone)}
	/>
{/snippet}

<section aria-labelledby="handoff-notes"><!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
	<div class="head">
		<Heading level={2} text="Handoff notes" id="handoff-notes" />
		{#if canAdd && !isFormOpen}
			<Button label="Add a note" variant="link" focusOnAppearing={isAddReturned} onClick={openForm} />
		{/if}
	</div>

	{#if isFormOpen}
		<StackedForm onSubmit={add} keeps="handoff-note:{reference.engagementId}">
			<LabeledField id={FIELD} label="Add a note" hint="Staff read these, not the Client." error={addError}>
				{#snippet children({ id, describedBy, invalid })}
					<Textarea {id} value={draft} onInput={(value) => (draft = value)} {describedBy} {invalid} />
				{/snippet}
			</LabeledField>
			<FormActions>
				<Button label="Add note" type="submit" loading={isAdding} />
				<Button label="Cancel" variant="secondary" onClick={closeForm} />
			</FormActions>
		</StackedForm>
	{/if}

	{#if isAdded}
		<Notice variant="status" message="Note added." />
	{/if}

	{#if read === 'loading'}
		<Skeleton label="Loading the handoff notes" />
	{:else if read === 'failed'}
		<Notice variant="error" message={unreadWords(UNREAD)} />
		<div><Button label="Try again" variant="secondary" onClick={load} /></div>
	{:else if latest}
		{@render written(latest)}
		{#if earlier.length > 0}
			<details>
				<summary>Earlier notes ({earlier.length}{notes.hasMore ? '+' : ''})</summary>
				<ul>
					{#each earlier as note (note.id)}
						<li>{@render written(note)}</li>
					{/each}
				</ul>
				{#if notes.loadMoreError}
					<Notice variant="error" message={notes.loadMoreError} />
				{/if}
				{#if notes.hasMore}
					<Button label="Show more notes" variant="secondary" loading={notes.isLoadingMore} onClick={() => notes.loadMore()} />
				{/if}
			</details>
		{/if}
	{:else if !isFormOpen}
		<Text text="No notes" tone="muted" />
	{/if}
</section>

<style>
	@layer components {
		section {
			display: grid;
			gap: var(--space-3);
			min-inline-size: 0;
		}

		.head {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-1) var(--space-4);
			min-block-size: var(--hit-target-min);
		}

		summary {
			display: list-item;
			align-content: center;
			min-block-size: var(--hit-target-min);
			cursor: pointer;
		}

		summary:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		ul {
			display: grid;
			gap: var(--space-5);
			margin: 0;
			padding: 0 0 var(--space-4);
			list-style: none;
		}
	}
</style>
