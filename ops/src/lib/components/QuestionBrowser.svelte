<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { CheckRead } from '../checkRead.svelte.ts';
	import { sentAt } from '../feedback.ts';
	import { PagedList } from '../pagedList.svelte.ts';
	import {
		filterOf,
		FILTERS,
		MARK_LABELS,
		outcomeLabel,
		readQuestion,
		searchQuestions,
		spentLine,
		withMarks,
		type QuestionPage,
		type QuestionSummary,
		type QuestionView
	} from '../questions.ts';
	import Button from '$ui/atoms/Button.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import EmptyState from '$ui/molecules/EmptyState.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import JoinedChoices from '$ui/molecules/JoinedChoices.svelte';
	import ListRow from '$ui/molecules/ListRow.svelte';
	import SearchField from '$ui/molecules/SearchField.svelte';
	import TwoLayer from '$ui/templates/TwoLayer.svelte';
	import QuestionPanel from './QuestionPanel.svelte';

	let {
		slug,
		selectedId,
		words = $bindable(''),
		onsignedout,
		fetcher = fetch
	}: {
		slug?: string;
		selectedId?: string;
		/**
		What was last searched for, kept as the filter changes and never in the address.
		*/
		words?: string;
		onsignedout: () => void;
		fetcher?: typeof fetch;
	} = $props();

	const filter = untrack(() => filterOf(slug));

	let typed = $state(untrack(() => words));
	let spending = $state.raw<Pick<QuestionPage, 'spentNanoUsd' | 'limitNanoUsd'>>();

	// Each search has a list of its own, so a slow answer to the one before can't replace it.
	function listFor(searched: string) {
		return new PagedList<QuestionSummary>(
			async (cursor) => {
				const page = await searchQuestions(filter, searched, cursor, fetcher);
				if (page.kind === 'ok') spending = page.value;
				return page;
			},
			() => onsignedout()
		);
	}

	let questions = $state.raw(untrack(() => listFor(words)));
	const open = new CheckRead<QuestionView>(() => onsignedout());

	const items = $derived(questions.state.status === 'loaded' ? questions.state.items : []);
	const hasMore = $derived(questions.state.status === 'loaded' && questions.state.nextCursor !== undefined);
	const found = $derived.by(() => {
		if (words === '' || questions.state.status !== 'loaded') return '';
		if (items.length === 0) return 'No questions';
		return `${items.length}${hasMore ? ' or more' : ''} ${!hasMore && items.length === 1 ? 'question' : 'questions'}`;
	});
	const isNoneAsked = $derived(filter === 'all' && words === '' && items.length === 0 && questions.state.status === 'loaded');

	onMount(() => questions.load());

	$effect(() => {
		const id = selectedId;
		if (id) untrack(() => void open.load(() => readQuestion(id, fetcher)));
	});

	function search(next: string) {
		words = next.trim();
		questions = listFor(words);
		void questions.load();
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		search(typed);
	}

	function marked(question: QuestionView) {
		open.set(question);
		if (questions.state.status === 'loaded') questions.state.items = questions.state.items.map((row) => withMarks(row, question));
	}

	const listHref = resolve('/questions/(browse)/[[filter=questionFilter]]', { filter: untrack(() => slug) });
	const listLabel = FILTERS.find((choice) => choice.slug === untrack(() => slug))!.label;

	function rowHref(questionId: string): string {
		return resolve('/questions/(browse)/[[filter=questionFilter]]/[questionId]', { filter: slug, questionId });
	}
</script>

{#snippet intro()}
	{#if spending}<p>Spent: {spentLine(spending)}</p>{/if}
{/snippet}

{#snippet entries()}
	<stack-l space="var(--space-group)">
		{#if !isNoneAsked}
			<JoinedChoices isRow label="Which questions">
				{#each FILTERS as choice (choice.label)}
					<Link
						href={resolve('/questions/(browse)/[[filter=questionFilter]]', { filter: choice.slug })}
						label={choice.label}
						variant="part"
						current={choice.slug === slug ? 'true' : false}
					/>
				{/each}
			</JoinedChoices>
			<SearchField
				label="Search questions and answers"
				size="page"
				value={typed}
				onInput={(next) => (typed = next)}
				onSubmit={submit}
				onClear={() => search('')}
				result={found}
			/>
		{/if}
		<ErrorSummary errors={questions.errors} />
		{#if questions.state.status === 'loaded' && items.length === 0}
			<EmptyState message={isNoneAsked ? 'No question has been asked yet.' : 'No questions found.'} />
		{:else if items.length > 0}
			<ul>
				{#each items as question (question.id)}
					<li>
						<ListRow href={rowHref(question.id)} name={question.question} isCurrent={question.id === selectedId}>
							{#snippet detail()}
								<span class="line">{outcomeLabel(question)}</span>
								<span class="line">{sentAt(question.askedAt)}</span>
								{#if question.previousQuestion}<span class="line">After: {question.previousQuestion}</span>{/if}
								{#if question.marks.length > 0}
									<span class="line">Marked: {question.marks.map((mark) => MARK_LABELS[mark]).join(', ')}</span>
								{/if}
							{/snippet}
						</ListRow>
					</li>
				{/each}
			</ul>
			{#if hasMore}
				<Button label="Show more questions" loading={questions.isLoadingMore} onClick={() => questions.more()} />
			{/if}
		{/if}
	</stack-l>
{/snippet}

{#snippet detail()}
	{#if open.state.status === 'loaded'}
		{#key open.state.value.id}
			<QuestionPanel question={open.state.value} {rowHref} onmarked={marked} {onsignedout} {fetcher} />
		{/key}
	{:else if open.state.status === 'failed'}
		<ErrorSummary errors={open.errors} />
	{/if}
{/snippet}

{#snippet nothingChosen()}
	<EmptyState message="Choose a question." />
{/snippet}

<TwoLayer
	title="Questions"
	serviceName="DoulaCloud operations"
	{intro}
	list={entries}
	{detail}
	{nothingChosen}
	hasSelection={selectedId !== undefined}
	isEmpty={isNoneAsked && selectedId === undefined}
	{listHref}
	{listLabel}
/>

<style>
	@layer components {
		ul {
			display: flex;
			flex-direction: column;
			gap: var(--space-1);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.line {
			display: block;
		}
	}
</style>
