<script lang="ts">
	/*
	 * One Client field in its drawer over the list (#2193, #3617), on the
	 * controller the Plan Templates' question shares (`PracticeQuestion`).
	 * `new` is a field not yet saved; its kind of answer is chosen in the
	 * same form, or arrives chosen as `?kind=`.
	 *
	 * What a Client field does that a Plan Template field does not stays
	 * here. Removing one archives it, behind a confirmation, because a
	 * Client's values are read live against this list (GLOSSARY.md) and an
	 * archived field keeps what was recorded. A saved field keeps its kind
	 * of answer, since the Go BFF refuses a type change once values are read
	 * against it. And a question restating a structural fact is refused
	 * here before the boundary refuses it (`structuralFieldRefusal`).
	 *
	 * The template's write replaces the whole list
	 * (`PUT .../client-field-template`), so this reads the list as it
	 * stands, puts this one field into it, and sends it back; the BFF records
	 * each real change, before and after, in the Practice's activity. Its
	 * save lands on the list, which says what changed (#1710).
	 * Write is Owner or Admin; anyone else reads who may change it.
	 */
	import { onMount } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { gotoWithOutcome } from '#lib/outcome.js';
	import { onSavedInPanel } from '#lib/panelContext.js';
	import { PracticeQuestion } from '#lib/practiceQuestion.svelte.js';
	import { isOwnerOrAdmin } from '#lib/roles.js';
	import {
		archiveField,
		loadTemplate,
		saveTemplate,
		structuralFieldRefusal,
		type Field
	} from '#lib/clientFieldTemplate.js';
	import { clientFieldsArchivedMessage, clientFieldsHref, clientFieldsSavedMessage } from '../clientFieldPages.js';
	import QuestionDrawer from '../../QuestionDrawer.svelte';
	import type { PracticeSession } from '../../../+layout.js';

	const session = $derived((page.data as { session: PracticeSession }).session);
	const practiceId = $derived(page.params.practiceId!);
	const listHref = $derived(clientFieldsHref(practiceId));
	const saved = onSavedInPanel();

	async function load() {
		const template = await loadTemplate(apiFetchWithSession, practiceId);
		return template.fields;
	}

	async function send(fields: Field[], message: string) {
		await saveTemplate(apiFetchWithSession, practiceId, fields);
		saved();
		await gotoWithOutcome(listHref, message);
	}

	const question = new PracticeQuestion<Field>({
		name: 'client-question',
		get questionId() {
			return page.params.questionId!;
		},
		get kind() {
			return page.url.searchParams.get('kind') ?? undefined;
		},
		load,
		loadFailure: 'Failed to load Client Field Template',
		notOnList: 'This question is not on the Practice questions any more.',
		isEditable: (field) => !field.archived,
		locksKind: true,
		refuseLabel: structuralFieldRefusal,
		toField: (draft) => ({ ...draft, order: 0, archived: false }),
		onSave: (fields) => send(fields, clientFieldsSavedMessage),
		retire: {
			verb: 'Archive',
			consequence:
				"A Client who already answered this keeps that answer, read-only on the Client's record. New Clients will not be asked this question, and you can collect it again later from the archived questions.",
			apply: archiveField,
			onDone: (fields, label) => send(fields, clientFieldsArchivedMessage(label))
		}
	});

	onMount(() => {
		if (isOwnerOrAdmin(session)) {
			void question.load();
		}
	});
</script>

<QuestionDrawer
	{question}
	{listHref}
	readOnly={isOwnerOrAdmin(session) ? undefined : 'Only an Owner or Admin can change the Practice questions'}
/>
