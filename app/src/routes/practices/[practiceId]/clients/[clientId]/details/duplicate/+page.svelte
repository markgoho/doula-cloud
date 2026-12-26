<script lang="ts">
	/*
	 * Gate two's question, on the edit path (ADR-0017's amendment, #814).
	 * Part of her details journey since #2048 retired the Edit form: the
	 * journey's save (`detailsSave`) comes here, from the check page or
	 * from a question a Change on her record opened, and this is the only
	 * door to combining two records.
	 *
	 * `edit.go` answers 409 with `substitution: false` when the collision
	 * predicate hits and it is not an exact name substitution -- a
	 * possible duplicate, asked rather than blocked. Modeled closely on
	 * `clients/new/duplicate/+page.svelte`'s two-state shape (a bare
	 * question, and a `?match=` reviewing state), with two differences
	 * that shape belongs to intake and not to editing an existing record:
	 *
	 * - **Direction is server-decided.** Intake's matched Client always
	 *   survives. Here `CollisionMatch.wouldSurvive` can go either way --
	 *   an unattached record being edited can itself survive when the
	 *   match it collided with is older -- so every string below names
	 *   whichever side actually survives rather than assuming it.
	 * - **Nothing is ever created.** Choosing "No, a different person"
	 *   on the create path makes a second record; on the edit path the
	 *   record being edited already exists, so the same answer here only
	 *   keeps it as its own record. The wording says so.
	 *
	 * #813 (ADR-0040) removed a page that said no merge was possible at
	 * all: a match is offered on every record, and attachment only decides
	 * which record survives.
	 *
	 * The kept record's values stay; the closed record's value fills only
	 * a fact the kept record leaves blank (the founder's decision of
	 * 2026-12-11). The review lists the result and names each value that
	 * is not kept.
	 */
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { portalEnd } from '#lib/portalEndConsent.svelte.js';
	import { onMount, tick, untrack } from 'svelte';
	import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { editClient, mergeClient, type CollisionMatch } from '#lib/client.js';
	import { fullName } from '#lib/personName.js';
	import { matchHistory } from '#lib/clientMatch.js';
	import { practiceTimeZone } from '#lib/practiceZone.js';
	import type { JourneyStep } from '#lib/components/organisms/StepRail.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import QuestionPage from '#lib/components/templates/QuestionPage.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import { FormSubmission } from '#lib/formSubmission.svelte.js';
	import { editMergeDraft } from '#lib/editMergeDraft.svelte.js';
	import { detailsSavedMessage } from '#lib/intakeJourney.js';
	// #1710: a save leaves this page, so her record says it happened.
	import { gotoWithOutcome } from '#lib/outcome.js';
	import { detailsQuestions } from '../details.js';
	import DetailsAfterJoin from './DetailsAfterJoin.svelte';
	import JoinOnFile from './JoinOnFile.svelte';
	import { matchedFacts } from './matchedFacts.js';
	import {
		DROPPED_ADVICE,
		identityOfDetail,
		identityOfMatch,
		joinResult,
		recordWords,
		type RecordIdentity
	} from './readableChanges.js';
	import { clientDetails } from '#lib/clientDetailsFlow.svelte.js';
	import { isOwnerOrAdmin } from '#lib/roles.js';
	import { refusedJoin } from './refusedJoin.js';

	const ID_PATTERN = /^[\w-]+$/;
	const NOTHING_TO_JOIN = 'Nothing was waiting to be joined. To join two records, choose Find the other record.';
	const NEEDS_OWNER_OR_ADMIN = 'Only an Owner or an Admin can join two records. Ask one of them.';
	const DIFFERENT_PERSON = 'different';
	// Named rather than generated, so the error summary can point an
	// entry at the first radio by id.
	const ANSWER_NAME = 'details-same-person';

	const practiceId = $derived(page.params.practiceId ?? '');
	const clientId = $derived(page.params.clientId ?? '');

	function detailHref(id: string): string {
		return resolve('/practices/[practiceId]/clients/[clientId]', { practiceId, clientId: id });
	}

	const base = $derived(`${detailsQuestions.basePath}/duplicate`);
	// One step, not a rail: this question is asked of the save, not as a
	// step of the journey, so the journey it names is the single question
	// in front of the reader, not a sequence of them.
	const steps = $derived<JourneyStep[]>([
		{ label: 'Possible duplicate', href: base, status: 'current' }
	]);

	const PENDING_PARAMETER = 'pending';
	const chosenId = $derived(page.url.searchParams.get('match') ?? '');
	const isPendingSave = $derived(page.url.searchParams.get(PENDING_PARAMETER) === '1');
	const reviewing = $derived<CollisionMatch | undefined>(
		isPendingSave ? editMergeDraft.matches.find((match) => match.id === chosenId) : undefined
	);

	function resultOf(match: CollisionMatch) {
		if (match.wouldSurvive) {
			return joinResult(match, editMergeDraft.fields, { dropped: (value) => `You typed ${value}. It isn't kept.` });
		}
		return joinResult(editMergeDraft.fields, match);
	}

	const reviewed = $derived(reviewing ? previewOf(reviewing) : undefined);
	const result = $derived(reviewed?.result);

	let answer = $state('');
	const submission = new FormSubmission();
	let answerError = $state<string | undefined>();

	/*
	 * A reload reads the draft back from this tab's mirror. A reader who
	 * reaches this page directly has none, and goes back to the record.
	 */
	untrack(() => editMergeDraft.restore(clientId));
	const hasNoDraft = untrack(() => editMergeDraft.matches.length === 0);
	let hasSaved = $state(false);
	const doorMatchId = $derived.by(() => {
		const value = page.url.searchParams.get('match') ?? '';
		return !reviewing && !hasSaved && ID_PATTERN.test(value) ? value : undefined;
	});

	beforeNavigate(({ willUnload, from, to }) => {
		if (willUnload || !to || to.route.id === from?.route.id) return;
		editMergeDraft.discard(clientId);
	});

	afterNavigate(async () => {
		await tick();
		const heading = document.querySelector('h1');
		heading?.setAttribute('tabindex', '-1');
		heading?.focus();
	});

	onMount(() => {
		if (!hasNoDraft || doorMatchId) return;
		const words = isOwnerOrAdmin(page.data.session) ? NOTHING_TO_JOIN : NEEDS_OWNER_OR_ADMIN;
		void gotoWithOutcome(detailHref(clientId), words);
	});

	/*
	 * #2143: the same line intake's "Is this the same person?" and Find a
	 * Client print for a record -- when it was added and when the Client
	 * was last cared for -- so one question reads the same on both paths.
	 *
	 * #2154: then which of the two records choosing it keeps, from the
	 * BFF's own `wouldSurvive` (the direction `MergeHandler` will take),
	 * so the reader is not left to work out which record has more
	 * history. Said by position, "this record" and "the record you are
	 * changing", never by name: the two usually share the full name, and
	 * that is why the question is asked. The words match the review
	 * step's hint ("is kept", "closed as a duplicate").
	 */
	function keptLine(match: CollisionMatch): string {
		if (match.wouldSurvive) {
			return "Keeps this record. The record you're changing is closed as a duplicate.";
		}
		return "Keeps the record you're changing. This record is closed as a duplicate.";
	}

	const options = $derived([
		...editMergeDraft.matches.map((match) => ({
			value: match.id,
			label: fullName(match),
			description: [matchHistory(match, practiceTimeZone()), ...matchedFacts(editMergeDraft.fields, match), keptLine(match)]
		})),
		{
			value: DIFFERENT_PERSON,
			label: 'No, a different person',
			description: 'Saves what you typed on this record, as its own record. Nothing is joined.'
		}
	]);

	const chosenMatch = $derived(editMergeDraft.matches.find((entry) => entry.id === answer));
	const previewMatch = $derived(chosenMatch ?? (editMergeDraft.matches.length === 1 ? editMergeDraft.matches[0] : undefined));
	const preview = $derived(answer !== DIFFERENT_PERSON && previewMatch ? previewOf(previewMatch) : undefined);
	const buttonLabel = $derived.by(() => {
		if (answer === DIFFERENT_PERSON) return 'Save without joining';
		if (!previewMatch) return 'Continue';
		return resultOf(previewMatch).isUnchanged ? 'Join the two records' : 'Continue to the join';
	});

	function openIdentity(): RecordIdentity {
		const stored = clientDetails.record;
		return stored ? identityOfDetail(stored) : { name: fullName(editMergeDraft.fields), kinds: [], doulaNames: [] };
	}

	function previewOf(match: CollisionMatch) {
		const kept = match.wouldSurvive ? identityOfMatch(match) : openIdentity();
		const closed = match.wouldSurvive ? openIdentity() : identityOfMatch(match);
		return {
			result: resultOf(match),
			kept: recordWords(kept, practiceTimeZone()),
			closed: recordWords(closed, practiceTimeZone())
		};
	}

	async function saveAsDifferentPerson() {
		await submission.run(async () => {
			const saved = await portalEnd.run((isEndConfirmed) =>
				editClient(apiFetchWithSession, practiceId, editMergeDraft.clientId, editMergeDraft.fields, true, isEndConfirmed)
			);
			if (!saved) return [];
			if (saved.conflict) {
				return [{ message: "We couldn't save this Client's record. Try again." }];
			}
			const id = editMergeDraft.clientId;
			const message = detailsSavedMessage(editMergeDraft.fields);
			hasSaved = true;
			editMergeDraft.clear();
			await gotoWithOutcome(detailHref(id), message);
		}, refusedJoin('save the changes'));
	}

	async function saveMerge(match: CollisionMatch) {
		await submission.run(async () => {
			const record = await portalEnd.run((isEndConfirmed) =>
				mergeClient(apiFetchWithSession, practiceId, editMergeDraft.clientId, editMergeDraft.fields, match.id, isEndConfirmed)
			);
			if (!record) return [];
			hasSaved = true;
			editMergeDraft.clear();
			await gotoWithOutcome(detailHref(record.id), detailsSavedMessage(record));
		}, refusedJoin('join the two records'));
	}

	async function handleContinue(event: SubmitEvent) {
		event.preventDefault();
		if (answer === '') {
			answerError = 'Choose whether this is the same person';
			submission.errors = [{ message: answerError, targetId: `${ANSWER_NAME}-${editMergeDraft.matches[0]?.id ?? DIFFERENT_PERSON}` }];
			return;
		}
		answerError = undefined;
		if (answer === DIFFERENT_PERSON) {
			await saveAsDifferentPerson();
			return;
		}
		// Nothing this merge would change, so there is nothing to confirm --
		// straight to the write, the same shortcut intake's own duplicate
		// page takes. The absorb still happens: this is a write even with
		// zero field changes, since it tombstones one of the two rows.
		if (chosenMatch && resultOf(chosenMatch).isUnchanged) {
			await saveMerge(chosenMatch);
			return;
		}
		await goto(`${base}?match=${encodeURIComponent(answer)}&${PENDING_PARAMETER}=1`);
	}

	async function handleSaveChanges() {
		if (!reviewing) return;
		await saveMerge(reviewing);
	}
</script>

<!-- Passed only while there is a refusal, never declared as a child of
     the Template: a declared snippet is always truthy, so the Template
     would title a first visit "Error: " (#1705). Both questions below
     read the one submission, so they share it. -->
{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#if doorMatchId}
	<JoinOnFile otherId={doorMatchId} />
{:else if result}
	<QuestionPage
		journey={detailsQuestions.label}
		{steps}
		cancelHref={base}
		question={{ as: 'legend', text: 'Join the two records into one?' }}
		hint="Nothing has been saved yet. The other record is closed as a duplicate. No new record is created."
		errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
	>
		{#snippet content()}
			<stack-l space="var(--space-5)">
				<DetailsAfterJoin name={result.name} rows={result.rows} kept={reviewed?.kept} closed={reviewed?.closed} />
				<Text
					step="body-sm"
					tone="muted"
					text="The kept record also gets everything on the closed record: its pieces of care, with their Contracts, Invoices, Visits and Messages, its requests and notes, and its portal sign-in. An invitation to sign in that hasn't been accepted is withdrawn. Each Activity entry stays labeled with the record it was written on."
				/>
			</stack-l>
		{/snippet}

		{#snippet actions()}
			<stack-l space="var(--space-3)">
				{#if result.hasDropped}
					<Text text={DROPPED_ADVICE} />
				{/if}
				<Text text="This can't be undone." />
				<Button label="Join the two records" loading={submission.isSubmitting} onClick={handleSaveChanges} />
			</stack-l>
		{/snippet}
	</QuestionPage>
{:else if editMergeDraft.matches.length > 0}
	<!-- stacked-form:ignore: #1108 -- this form wraps a Template. `QuestionPage` renders the controls and the actions as two separate regions of one column and stacks each itself, so the `<form>` here exists to put the submit button inside the form that owns the inputs, not to arrange anything. -->
	<form onsubmit={handleContinue} novalidate {@attach keepsTyped(() => `details-duplicate:${clientId}`)}>
		<QuestionPage
			journey={detailsQuestions.label}
			{steps}
			cancelHref={detailHref(clientId)}
			question={{ as: 'legend', text: 'Is this the same person?' }}
			hint="Nothing has been saved yet. What was typed matches a Client this Practice already has."
			errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
		>
			{#snippet content()}
				<stack-l space="var(--space-5)">
					<RadioGroup
						name={ANSWER_NAME}
						{options}
						value={answer}
						onChange={(chosen) => (answer = chosen)}
						error={answerError}
					/>
					{#if editMergeDraft.backHref}
						<Link href={editMergeDraft.backHref} label="Change what you typed" variant="secondary" />
					{/if}
					{#if preview}
						<DetailsAfterJoin name={preview.result.name} rows={preview.result.rows} kept={preview.kept} closed={preview.closed} />
					{:else if answer === ''}
						<Text step="body-sm" tone="muted" text="Choose a record to see what joining would do." />
					{/if}
					{#if answer !== DIFFERENT_PERSON}
						<Text
							step="body-sm"
							tone="muted"
							text="Choosing an existing Client joins the two records into one. Care, requests, notes and portal sign-in move to the kept record, and the other record stops appearing anywhere. The kept record's details stay. The other record only fills in what the kept record leaves blank."
						/>
						<Notice
							variant="info"
							message="Joining can't be undone. Each Activity entry stays labeled with the record it was written on. Any Credits already spent stay spent."
						/>
					{/if}
				</stack-l>
			{/snippet}

			{#snippet actions()}
				<Button type="submit" label={buttonLabel} loading={submission.isSubmitting} />
			{/snippet}
		</QuestionPage>
	</form>
{/if}
