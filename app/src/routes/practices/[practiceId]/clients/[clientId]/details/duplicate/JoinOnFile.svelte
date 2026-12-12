<script lang="ts">
	/*
	 * "Same person as another record?" (ADR-0040, #2754): the page a reader
	 * reaches from Find a Client's `?for=` door, with no save in front of
	 * it. Nothing is typed, so it joins the two records as they stand and
	 * lists, from the BFF's own plan, which record is kept, the value each
	 * fact will hold, what moves, and what is withdrawn -- before anything
	 * is done (ADR-0017's amendment).
	 *
	 * The join is drawn only for a reader the BFF lets do it: an Owner or an
	 * Admin, since the two records share no key. Anyone else reads what it
	 * would do, in the BFF's own sentence, and has no act.
	 */
	import { onMount, tick } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { mergeClient } from '#lib/client.js';
	import { loadClientDetail, type ClientDetail, type MergePreview } from '#lib/clientDetail.js';
	import { clientDetails } from '#lib/clientDetailsFlow.svelte.js';
	import { answersOnFile } from '#lib/clientDetailsJourney.js';
	import { loadMergePreview, movedWords } from '#lib/clientMergePreview.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import QuestionPage from '#lib/components/templates/QuestionPage.svelte';
	import { formatClientSince } from '#lib/dates.js';
	import { FormSubmission } from '#lib/formSubmission.svelte.js';
	import { gotoWithOutcome } from '#lib/outcome.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { fullName } from '#lib/personName.js';
	import { practiceTimeZone } from '#lib/practiceZone.js';
	import { isOwnerOrAdmin } from '#lib/roles.js';
	import { detailsQuestions } from '../details.js';
	import { answerPairs, DROPPED_ADVICE, joinResult, KEPT_STAYS } from './readableChanges.js';
	import { refusedJoin } from './refusedJoin.js';

	let { otherId }: { otherId: string } = $props();

	const JOIN = 'join';
	const KEEP = 'keep';
	const ANSWER_NAME = 'details-join-records';
	const NEEDS_OWNER_OR_ADMIN = 'Only an Owner or an Admin can join two records that share no name, email address, phone number or date of birth. Ask one of them to join these.';

	const practiceId = $derived(page.params.practiceId ?? '');
	const clientId = $derived(page.params.clientId ?? '');
	const canJoin = $derived(isOwnerOrAdmin(page.data.session));

	const preview = new PageRead<MergePreview>();
	const other = new PageRead<ClientDetail>();
	const open = $derived(clientDetails.record);

	function recordHref(id: string, hash = ''): string {
		return `${resolve('/practices/[practiceId]/clients/[clientId]', { practiceId, clientId: id })}${hash}`;
	}

	function read(): void {
		void preview.load(() => loadMergePreview(apiFetchWithSession, practiceId, clientId, otherId), 'We could not load what joining would do.');
		void other.load(() => loadClientDetail(apiFetchWithSession, practiceId, otherId), 'We could not load the other record.');
	}

	onMount(read);

	const sides = $derived.by(() => {
		const value = preview.value;
		if (!value || !open || !other.value) return;
		return value.openRecordIsKept ? { kept: open, closed: other.value } : { kept: other.value, closed: open };
	});
	const result = $derived(
		sides && preview.value
			? joinResult(sides.kept, sides.closed, {
					answers: answerPairs(preview.value.questions, sides.kept.resolvedFields, sides.closed.resolvedFields)
				})
			: undefined
	);

	function recordLine(record: ClientDetail | undefined): string {
		if (!record) return '';
		const since = record.createdAt ? `Client since ${formatClientSince(record.createdAt, practiceTimeZone())}` : '';
		const count = record.engagements.length;
		const care = count === 0 ? 'No care yet' : (count === 1 ? '1 piece of care' : `${count} pieces of care`);
		return [since, care].filter(Boolean).join(' · ');
	}

	let answer = $state('');
	let answerError = $state<string | undefined>();
	const submission = new FormSubmission();

	async function join() {
		await submission.run(async () => {
			const record = await mergeClient(apiFetchWithSession, practiceId, clientId, answersOnFile(open!), otherId);
			await gotoWithOutcome(recordHref(record.id, '#details'), 'The two records are joined.');
		}, refusedJoin('join the two records'));
	}

	async function handleContinue(event: SubmitEvent) {
		event.preventDefault();
		answerError = answer === '' ? 'Choose whether this is the same person' : undefined;
		if (answerError) {
			submission.errors = [{ message: answerError, targetId: `${ANSWER_NAME}-${JOIN}` }];
			return;
		}
		if (answer === KEEP) {
			await gotoWithOutcome(recordHref(clientId, '#details'), 'Both records are kept.');
			return;
		}
		await join();
	}

	const buttonLabel = $derived(answer === JOIN ? 'Join the two records' : (answer === KEEP ? 'Keep both records' : 'Continue'));

	const options = [
		{ value: JOIN, label: 'Yes, join the two records into one' },
		{ value: KEEP, label: 'No, these are different people', description: 'Keeps both records as they are.' }
	];

	let hasArrived = false;

	function focusQuestion(): void {
		if (hasArrived || document.activeElement !== document.body) return;
		hasArrived = true;
		const heading = document.querySelector('h1');
		heading?.setAttribute('tabindex', '-1');
		heading?.focus();
	}

	$effect(() => {
		if (preview.state.status === 'loading' || other.state.status === 'loading') return;
		void tick().then(focusQuestion);
	});
	const steps = [{ label: 'Same person', href: '', status: 'current' as const }];
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

<!-- stacked-form:ignore: #1108 -- this form wraps a Template. `QuestionPage` renders the controls and the actions as two separate regions of one column and stacks each itself, so the `<form>` here exists to put the submit button inside the form that owns the inputs, not to arrange anything. -->
<form onsubmit={handleContinue} novalidate>
	<QuestionPage
		journey={detailsQuestions.label}
		{steps}
		backHref={recordHref(clientId, '#details')}
		caption={detailsQuestions.caption}
		question={{ as: 'legend', text: `Is this the same person as ${open ? fullName(open) : 'this record'}?` }}
		hint="Nothing has been saved yet. Here is what joining the two records would do."
		errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
	>
		{#snippet content()}
			{#if preview.state.status === 'failed' || other.state.status === 'failed'}
				<stack-l space="var(--space-4)">
					<Notice variant="error" message="We could not load what joining would do." />
					<cluster-l space="var(--space-3)" align="center">
						<Button label="Try again" variant="secondary" onClick={read} />
					</cluster-l>
				</stack-l>
			{:else if preview.value && other.value && open && result}
				<stack-l space="var(--space-5)">
					<SummaryList
						rows={[
							{ label: 'This record', value: `${fullName(open)} · ${recordLine(open)}` },
							{ label: 'The other record', value: `${fullName(other.value)} · ${recordLine(other.value)}` },
							{ label: 'Record kept', value: `${result.name}'s record. The other is closed.` }
						]}
					/>
					<stack-l space="var(--space-3)">
						<Heading level={2} variant="section" text="Care, requests and notes that come across" />
						<Text tone="variant" text={movedWords(preview.value.moves)} />
					</stack-l>
					<stack-l space="var(--space-3)">
						<Heading level={2} variant="section" text={`${result.name}'s details after the join`} />
						<Text step="body-sm" tone="muted" text={KEPT_STAYS} />
						<SummaryList rows={result.rows} />
					</stack-l>
					{#if preview.value.waitingInviteRevoked}
						<Notice
							variant="info"
							message="A portal invite that has not been accepted is withdrawn. Send a new one after joining."
						/>
					{/if}
					<Notice
						variant="info"
						message="Each Activity entry stays labeled with the record it was written on. Any Credits already spent stay spent."
					/>
					{#if canJoin}
						<RadioGroup
							name={ANSWER_NAME}
							{options}
							value={answer}
							onChange={(chosen) => (answer = chosen)}
							error={answerError}
						/>
					{:else}
						<Text tone="variant" text={NEEDS_OWNER_OR_ADMIN} />
						<Link href={recordHref(clientId, '#details')} label="Back to the record" />
					{/if}
				</stack-l>
			{:else}
				<Text tone="variant" text="Loading what joining would do" />
			{/if}
		{/snippet}

		{#snippet actions()}
			{#if canJoin && preview.value && other.value}
				<stack-l space="var(--space-3)">
					{#if result?.hasDropped}
						<Text text={DROPPED_ADVICE} />
					{/if}
					{#if answer === JOIN}
						<Text text="This cannot be undone." />
					{/if}
					<Button type="submit" label={buttonLabel} loading={submission.isSubmitting} />
				</stack-l>
			{/if}
		{/snippet}
	</QuestionPage>
</form>
