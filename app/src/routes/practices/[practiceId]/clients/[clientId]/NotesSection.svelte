<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { actorWords } from '#lib/actorWords.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import {
		addClientNote,
		changeClientNote,
		loadClientNotes,
		NOTE_BODY_MAX_CHARS,
		removeClientNote,
		type ClientNote,
		type ClientNotesPage
	} from '#lib/clientNotes.js';
	import { formatInstant, formatInstantWithClock } from '#lib/dates.js';
	import { practiceZoneNote } from '#lib/practiceZone.js';
	import { PaginatedList } from '#lib/paginatedList.svelte.js';
	import { isOffline } from '#lib/readWords.js';
	import { SectionState } from '#lib/sectionState.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Textarea from '#lib/components/atoms/Textarea.svelte';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import {
		isNearNoteLimit,
		noteActionName,
		noteDraftWords,
		noteFailureWords,
		noteReadWords,
		noteWrittenBy,
		NOTES_EMPTY_CLOSED
	} from './noteWords.js';

	interface Properties {
		practiceId: string;
		clientId: string;
		zone: string;
		staffId?: string;
		canAdd?: boolean;
		onChanged?: () => void;
	}

	let { practiceId, clientId, zone, staffId, canAdd = true, onChanged }: Properties = $props();

	const authorWords = (note: ClientNote) => actorWords(note.authorName, note.authorId, staffId);

	const ADD_FIELD = 'note-add';
	const EDIT_FIELD = 'note-edit';

	const notes = new PaginatedList<ClientNote>({
		first: { items: [], hasMore: false },
		loadPage: async (cursor) => {
			try {
				return await loadClientNotes(apiFetchWithSession, practiceId, clientId, cursor);
			} catch (error) {
				if (isOffline(error)) throw new TypeError('No connection.', { cause: error });
				throw new Error("We couldn't load more notes.", { cause: error });
			}
		},
		failureMessage: "We couldn't load more notes."
	});

	const read = new SectionState<ClientNotesPage | undefined>(undefined);
	const isUnread = $derived(!read.hasSettled || (read.isBusy && notes.items.length === 0));

	async function load() {
		let drawn = 0;
		await read.load(
			async () => {
				try {
					return await loadClientNotes(apiFetchWithSession, practiceId, clientId);
				} catch (error) {
					if (isOffline(error)) throw new TypeError('No connection.', { cause: error });
					throw Object.assign(new Error(noteReadWords(error), { cause: error }), { status: (error as { status?: number }).status });
				}
			},
			'',
			{
				hold: 'client-notes',
				apply: (first) => {
					notes.reset(first);
					drawn = first.items.length;
				},
				canRedraw: () => !isFormOpen && !editingId && !removing && !notes.isLoadingMore && notes.items.length <= drawn
			}
		);
	}

	onMount(() => {
		void load();
	});

	let done = $state<{ message: string; isFocused: boolean } | undefined>();
	let returnTo = $state('');

	let addedId = $state('');
	let doneElement = $state<HTMLElement>();
	let listElement = $state<HTMLElement>();

	async function showAdded() {
		await tick();
		listElement?.querySelector<HTMLElement>(`[data-note="${CSS.escape(addedId)}"]`)?.scrollIntoView({ block: 'nearest' });
		doneElement!.scrollIntoView({ block: 'nearest' });
	}

	async function focusField(id: string) {
		await tick();
		document.querySelector<HTMLElement>(`#${id}`)?.focus();
	}

	let isFormOpen = $state(false);
	let isAddReturned = $state(false);

	function openForm() {
		isFormOpen = true;
		isAddReturned = false;
		done = undefined;
		void focusField(ADD_FIELD);
	}

	function closeForm(isFocusReturned = true) {
		isFormOpen = false;
		isAddReturned = isFocusReturned;
		draft = '';
		addError = '';
	}

	let draft = $state('');
	let addError = $state('');
	let isAddFaultInDraft = false;
	let isAdding = $state(false);

	function typeInAdd(value: string) {
		draft = value;
		if (addError) addError = isAddFaultInDraft ? (noteDraftWords(value) ?? '') : '';
	}

	async function add(event: SubmitEvent) {
		event.preventDefault();
		if (isAdding) return;
		done = undefined;
		addedId = '';
		addError = noteDraftWords(draft) ?? '';
		isAddFaultInDraft = addError !== '';
		if (addError) {
			void focusField(ADD_FIELD);
			return;
		}
		isAdding = true;
		try {
			const note = await addClientNote(apiFetchWithSession, practiceId, clientId, draft);
			notes.items = [note, ...notes.items];
			addedId = note.id;
			closeForm(false);
			done = { message: 'Note added.', isFocused: false };
			void showAdded();
			onChanged?.();
		} catch (error) {
			isAddFaultInDraft = false;
			addError = noteFailureWords(error, 'add');
			void focusField(ADD_FIELD);
		} finally {
			isAdding = false;
		}
	}

	let editingId = $state('');
	let editDraft = $state('');
	let editError = $state('');
	let isEditFaultInDraft = false;
	let isSaving = $state(false);

	function typeInEdit(value: string) {
		editDraft = value;
		if (editError) editError = isEditFaultInDraft ? (noteDraftWords(value) ?? '') : '';
	}

	function startChange(note: ClientNote) {
		editingId = note.id;
		editDraft = note.body;
		editError = '';
		returnTo = '';
		done = undefined;
		void focusField(EDIT_FIELD);
	}

	function cancelChange() {
		returnTo = editingId;
		editingId = '';
	}

	async function saveChange(event: SubmitEvent, note: ClientNote) {
		event.preventDefault();
		if (isSaving) return;
		editError = noteDraftWords(editDraft) ?? '';
		isEditFaultInDraft = editError !== '';
		if (editError) {
			void focusField(EDIT_FIELD);
			return;
		}
		if (editDraft.trim() === note.body.trim()) {
			cancelChange();
			return;
		}
		isSaving = true;
		try {
			const changed = await changeClientNote(apiFetchWithSession, practiceId, clientId, note.id, editDraft);
			notes.items = notes.items.map((item) => (item.id === changed.id ? changed : item));
			returnTo = note.id;
			editingId = '';
			done = { message: 'Note changed.', isFocused: false };
			onChanged?.();
		} catch (error) {
			isEditFaultInDraft = false;
			editError = noteFailureWords(error, 'change');
			void focusField(EDIT_FIELD);
		} finally {
			isSaving = false;
		}
	}

	let removing = $state<ClientNote>();
	let isRemoveOpen = $state(false);
	let removeError = $state('');

	function askToRemove(note: ClientNote) {
		removing = note;
		removeError = '';
		isRemoveOpen = true;
	}

	async function confirmRemove() {
		const note = removing!;
		removeError = '';
		try {
			await removeClientNote(apiFetchWithSession, practiceId, clientId, note.id);
		} catch (error) {
			removeError = noteFailureWords(error, 'remove');
			throw error;
		}
		notes.items = notes.items.filter((item) => item.id !== note.id);
		isRemoved = true;
		onChanged?.();
	}

	let isRemoved = $state(false);

	$effect(() => {
		if (!isRemoved || isRemoveOpen) return;
		isRemoved = false;
		done = { message: 'Note removed.', isFocused: true };
	});

	const zoneNote = $derived(practiceZoneNote(notes.items.length > 0));
</script>

<section class="notes-section" aria-labelledby="notes-heading"><!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
<div class="head" id="notes">
	<Heading level={3} variant="card" text="Notes" id="notes-heading" />
	{#if canAdd && !isFormOpen}
		<Button label="Add a note" variant="link" focusOnAppearing={isAddReturned} onClick={openForm} />
	{/if}
</div>

{#if canAdd && isFormOpen}
<StackedForm onSubmit={add} onCancel={() => closeForm()} keeps="client-note:{clientId}">
		<LabeledField
			id={ADD_FIELD}
			label="Add a note"
			hint="The Owner, Admins, employees and this Client's contractors read these, not Clients."
			error={addError}
		>
			{#snippet children({ id, describedBy, invalid })}
				<Textarea
					{id}
					value={draft}
					onInput={typeInAdd}
					{describedBy}
					{invalid}
					maxLength={isNearNoteLimit(draft) ? NOTE_BODY_MAX_CHARS : undefined}
				/>
			{/snippet}
		</LabeledField>
		<FormActions>
			<Button label="Add note" type="submit" loading={isAdding} />
			<Button label="Cancel" variant="secondary" onClick={() => closeForm()} />
		</FormActions>
</StackedForm>
{/if}

{#if done}
	{#key done}
		<div class="done" bind:this={doneElement}>
			<Notice variant="status" message={done.message} isFocusedOnAppear={done.isFocused} />
		</div>
	{/key}
{/if}

{#if isUnread}
	<Skeleton label="Loading the notes" />
{:else if read.errorInPlace}
	<Notice variant="error" message={read.errorInPlace} />
	<div><Button label="Try again" variant="secondary" onClick={load} /></div>
{:else if notes.items.length === 0}
	{#if !canAdd}
		<EmptyState message={NOTES_EMPTY_CLOSED} />
	{:else if !isFormOpen}
		<p class="quiet">No notes</p>
	{/if}
{:else}
	{#if zoneNote}
		<Text step="body-sm" tone="muted" text={zoneNote} />
	{/if}
	<ul class="notes" aria-label="Notes" bind:this={listElement}>
		{#each notes.items as note (note.id)}
			<li data-note={note.id}>
				{#if editingId === note.id}
					<StackedForm onSubmit={(event) => saveChange(event, note)} onCancel={cancelChange} keeps="change-note:{note.id}">
							<LabeledField id={EDIT_FIELD} label="Change note" error={editError}>
								{#snippet children({ id, describedBy, invalid })}
									<Textarea
										{id}
										value={editDraft}
										onInput={typeInEdit}
										{describedBy}
										{invalid}
										maxLength={isNearNoteLimit(editDraft) ? NOTE_BODY_MAX_CHARS : undefined}
									/>
								{/snippet}
							</LabeledField>
							<FormActions>
								<Button label="Save" type="submit" loading={isSaving} />
								<Button label="Cancel" variant="secondary" onClick={cancelChange} />
							</FormActions>
					</StackedForm>
				{:else}
					<p class="words">{note.body}</p>
					<p class="meta" id="note-{note.id}-meta">
						<span>{authorWords(note)}</span>
						<time datetime={note.createdAt}>{formatInstantWithClock(note.createdAt, zone)}</time>
						{#if note.changedAt}
							<time datetime={note.changedAt}>Changed {formatInstantWithClock(note.changedAt, zone)}</time>
						{/if}
					</p>
					{#if (canAdd && note.canChange) || note.canRemove}
						<cluster-l space="var(--space-4)">
							{#if canAdd && note.canChange}
								<Button
									label="Change"
									ariaLabel={noteActionName('Change', authorWords(note),formatInstant(note.createdAt, zone))}
									variant="link"
									describedBy="note-{note.id}-meta"
									focusOnAppearing={returnTo === note.id}
									onClick={() => startChange(note)}
								/>
							{/if}
							{#if note.canRemove}
								<Button
									label="Remove"
									ariaLabel={noteActionName('Remove', authorWords(note),formatInstant(note.createdAt, zone))}
									variant="link"
									describedBy="note-{note.id}-meta"
									onClick={() => askToRemove(note)}
								/>
							{/if}
						</cluster-l>
					{/if}
				{/if}
			</li>
		{/each}
	</ul>
	{#if notes.loadMoreError}
		<Notice variant="error" message={notes.loadMoreError} />
	{/if}
	{#if notes.hasMore}
		<div>
			<Button
				label={notes.loadMoreError ? 'Try again' : 'Show more notes'}
				variant="secondary"
				loading={notes.isLoadingMore}
				onClick={() => notes.loadMore()}
			/>
		</div>
	{/if}
{/if}
</section>

<ConfirmDialog
	bind:open={isRemoveOpen}
	title={removing
		? `Remove ${noteWrittenBy(authorWords(removing), formatInstant(removing.createdAt, zone))}?`
		: 'Remove this note?'}
	consequence="It can't be brought back."
	confirmLabel="Remove note"
	error={removeError}
	onConfirm={confirmRemove}
/>

<style>
	@layer components {
		.notes-section {
			display: grid;
			gap: var(--space-4);
			align-content: start;
			min-inline-size: 0;
		}

		.head {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-1) var(--space-4);
			min-block-size: var(--hit-target-min);
			scroll-margin-block-start: calc(var(--top-bar-height) + var(--space-4));
		}

		.notes {
			display: grid;
			gap: var(--space-6);
			margin: 0;
			padding: 0;
			list-style: none;
			max-inline-size: var(--measure);
		}

		.done,
		li {
			scroll-margin-block: calc(var(--top-bar-height) + var(--space-4)) var(--space-4);
		}

		li {
			display: grid;
			gap: var(--space-1);
			min-inline-size: 0;
		}

		p {
			margin: 0;
		}

		.quiet {
			color: var(--color-on-surface-variant);
		}

		.words {
			white-space: pre-wrap;
			overflow-wrap: anywhere;
			line-height: var(--text-body-leading);
		}

		.meta {
			display: flex;
			flex-wrap: wrap;
			gap: 0 var(--space-3);
			color: var(--color-on-surface-variant);
		}

		time {
			font-variant-numeric: tabular-nums;
		}
	}
</style>
