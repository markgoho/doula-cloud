<script lang="ts">
	/*
	 * One Suggestion beside the wording in use (ADR-0086). Nothing changes
	 * until a person who may change that wording saves it here: an Owner for
	 * the Contract terms, an Owner or an Admin for a plan's questions.
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import {
		assistantName,
		discardSuggestion,
		isSuggestionTarget,
		loadSuggestions,
		saveSuggestion,
		suggestionTargetLabel,
		type Suggestion
	} from '#lib/assistants.js';
	import { loadContractTemplate } from '#lib/contractTemplate.js';
	import { formatInstant } from '#lib/dates.js';
	import { gotoWithOutcome } from '#lib/outcome.js';
	import { LOADED_PAGE, PageRead } from '#lib/pageRead.svelte.js';
	import { onSavedInPanel } from '#lib/panelContext.js';
	import { loadTemplate } from '#lib/planTemplate.js';
	import { isOwner, isOwnerOrAdmin } from '#lib/roles.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';
	import ContractView from '#lib/components/molecules/ContractView.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import PracticeQuestionList, { type ListedQuestion } from '#lib/components/organisms/PracticeQuestionList.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import type { PracticeSession } from '../../../+layout.js';

	type Wording = { terms: string } | { questions: ListedQuestion[] };
	interface Review {
		suggestion: Suggestion;
		inUse: Wording;
	}

	const session = $derived((page.data as { session: PracticeSession }).session);
	const practiceId = $derived(page.params.practiceId!);
	const target = $derived(page.params.target);
	const isTerms = $derived(target === 'contract_terms');
	const label = $derived(isSuggestionTarget(target) ? suggestionTargetLabel(target) : 'Suggestion');
	const isReader = $derived(isOwnerOrAdmin(session));
	const canSave = $derived(isTerms ? isOwner(session) : isReader);
	const listHref = $derived(resolve('/practices/[practiceId]/settings/assistants', { practiceId }));

	const reviewRead = new PageRead<Review | undefined>();
	const onSaved = onSavedInPanel();
	let actError = $state('');
	let isSaving = $state(false);
	let isDiscardOpen = $state(false);

	async function readReview(): Promise<Review | undefined> {
		const waiting = await loadSuggestions(apiFetchWithSession, practiceId);
		const suggestion = waiting.find((each) => each.target === target);
		if (suggestion === undefined) return undefined;
		if (suggestion.target === 'contract_terms') {
			const { prose } = await loadContractTemplate(apiFetchWithSession, practiceId);
			return { suggestion, inUse: { terms: prose } };
		}
		const { fields } = await loadTemplate(apiFetchWithSession, practiceId, suggestion.target);
		return { suggestion, inUse: { questions: fields } };
	}

	onMount(async () => {
		if (isReader) await reviewRead.load(readReview, 'Failed to load this Suggestion');
	});

	const read = $derived(isReader ? reviewRead.frame('Loading this Suggestion') : LOADED_PAGE);
	const review = $derived(reviewRead.value);

	async function finish(run: () => Promise<void>, outcome: string) {
		actError = '';
		try {
			await run();
		} catch (error) {
			actError = (error as Error).message;
			throw error;
		}
		onSaved();
		await gotoWithOutcome(listHref, outcome);
	}

	async function save() {
		isSaving = true;
		try {
			await finish(() => saveSuggestion(apiFetchWithSession, practiceId, review!.suggestion), `${label} saved.`);
		} catch {
			// `finish` has put the reason on the page.
		} finally {
			isSaving = false;
		}
	}

	const discard = () =>
		finish(() => discardSuggestion(apiFetchWithSession, practiceId, review!.suggestion), 'Suggestion discarded.');

	const reach = $derived(
		isTerms ? "Contracts you've already written won't change" : "Plans you've already filled in won't change"
	);
</script>

{#snippet wording(shown: Wording)}
	{#if 'questions' in shown}
		<PracticeQuestionList questions={shown.questions} emptyMessage="No questions yet." isOptionsShown />
	{:else if shown.terms.trim() === ''}
		<Text text="Not written yet" />
	{:else}
		<ContractView prose={shown.terms} />
	{/if}
{/snippet}

{#snippet body()}
	{#if !isReader}
		<Notice variant="info" message="Only an Owner or Admin can read a Suggestion." />
	{:else if review === undefined}
		<EmptyState message="No Suggestion waiting" />
	{:else}
		{@const { suggestion, inUse } = review}
		{#if actError && !isDiscardOpen}
			<Notice variant="error" message={actError} />
		{/if}
		<Text
			tone="muted"
			text="From {assistantName(suggestion.assistant)}, connected by {suggestion.suggestedBy}, {formatInstant(suggestion.suggestedAt, session.timezone)}"
		/>
		<grid-l min="var(--door-min)" space="var(--space-6)">
			<section>
				<Heading level={2} variant="section" text="Suggested" />
				{@render wording(
					suggestion.questions ? { questions: suggestion.questions } : { terms: suggestion.terms ?? '' }
				)}
			</section>
			<section>
				<Heading level={2} variant="section" text="In use now" />
				{@render wording(inUse)}
			</section>
		</grid-l>
	{/if}
{/snippet}

{#snippet actions()}
	{#if review !== undefined}
		{#if canSave}
			<stack-l space="var(--space-related)">
				<Text text="Saving replaces what's in use now. {reach}." tone="muted" />
				<FormActions>
					<Button label="Save" loading={isSaving} onClick={save} />
					<Button
						label="Discard"
						variant="secondary"
						onClick={() => {
							actError = '';
							isDiscardOpen = true;
						}}
					/>
				</FormActions>
			</stack-l>
		{:else}
			<Notice variant="info" message="Only an Owner can save or discard this." />
		{/if}
	{/if}
{/snippet}

<FormPage
	title={isSuggestionTarget(target) ? `Suggested ${label}` : label}
	isWide
	backHref={listHref}
	backLabel="AI assistants"
	fieldsets={[{ content: body }]}
	{actions}
	{read}
/>

<ConfirmDialog
	bind:open={isDiscardOpen}
	title="Discard this Suggestion?"
	consequence="The suggested wording is deleted. What's in use now stays."
	confirmLabel="Discard"
	error={isDiscardOpen ? actError : undefined}
	onConfirm={discard}
/>

<style>
	@layer components {
		section {
			display: grid;
			grid-template-columns: minmax(0, 1fr);
			align-content: start;
			gap: var(--space-3);
		}
	}
</style>
