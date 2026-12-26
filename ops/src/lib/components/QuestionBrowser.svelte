<script lang="ts">
	import { untrack } from 'svelte';
	import { sentAt } from '../feedback.ts';
	import type { QuestionList } from '../questionList.svelte.ts';
	import { filtersOf, FILTERS, listHref, MARK_LABELS, outcomeLabel, questionHref, spentLine, withFilter, type QuestionSummary } from '../questions.ts';
	import Button from '$ui/atoms/Button.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import EmptyState from '$ui/molecules/EmptyState.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import FilterRow from '$ui/molecules/FilterRow.svelte';
	import ListRow from '$ui/molecules/ListRow.svelte';
	import SearchField from '$ui/molecules/SearchField.svelte';
	import RowFacts from './RowFacts.svelte';
	import RowList from './RowList.svelte';

	let {
		questions,
		filters,
		returnedFrom,
		onfilter
	}: {
		questions: QuestionList;
		/**
		The filters in the address.
		*/
		filters?: string;
		/**
		The question just left, whose row takes the focus back.
		*/
		returnedFrom?: string;
		onfilter: (filters: string) => void;
	} = $props();

	let typed = $state(untrack(() => questions.words));

	$effect(() => {
		const next = filters;
		untrack(() => void questions.show(next, questions.words));
	});

	const isNoneAsked = $derived(
		questions.isLoaded && !questions.isReading && filtersOf(filters).length === 0 && questions.words === '' && questions.items.length === 0
	);
	const count = $derived.by(() => {
		const { length } = questions.items;
		if (questions.hasMore) return `${length} or more questions`;
		return length === 1 ? '1 question' : `${length} questions`;
	});

	function search(words: string) {
		void questions.show(filters, words.trim());
	}

	function type(next: string) {
		typed = next;
		if (next === '') search('');
	}

	function isOn(filter: string): boolean {
		return (filters ?? '').split(',').includes(filter);
	}

	function toggle(event: MouseEvent, next: string) {
		event.preventDefault();
		onfilter(next);
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		search(typed);
	}

	function rowFacts(question: QuestionSummary): string[] {
		return [
			outcomeLabel(question),
			sentAt(question.askedAt),
			...(question.marks.length > 0 ? [`Marked: ${question.marks.map((mark) => MARK_LABELS[mark]).join(', ')}`] : []),
			...(question.previousQuestion ? [`After: ${question.previousQuestion}`] : [])
		];
	}
</script>

<stack-l space="var(--space-group)">
	<stack-l>
		<Heading level={1} text="Questions" />
		{#if questions.spending}<p>Spent: {spentLine(questions.spending)}</p>{/if}
	</stack-l>
	{#if !isNoneAsked}
		<div class="narrowing">
			<SearchField
				label="Search questions and answers"
				value={typed}
				onInput={type}
				onSubmit={submit}
			/>
			<FilterRow action={listHref()} label="Which questions">
				{#each FILTERS as { value, label } (value)}
					{@const next = withFilter(filters, value)}
					<Link href={listHref(next)} {label} variant="box" pressed={isOn(value)} onClick={(event) => toggle(event, next)} />
				{/each}
			</FilterRow>
		</div>
	{/if}
	<ErrorSummary errors={questions.errors} />
	{#if questions.isLoaded}
		<div role="status">
			{#if isNoneAsked}
				<EmptyState message="No question has been asked yet." />
			{:else if questions.items.length === 0}
				<EmptyState message="No questions found." />
			{:else}
				<p class="count">{count}</p>
			{/if}
		</div>
	{/if}
	{#if questions.items.length > 0}
		<RowList items={questions.items} isBusy={questions.isReading} returnedTo={returnedFrom && questionHref(returnedFrom)}>
			{#snippet row(question: QuestionSummary)}
				<ListRow href={questionHref(question.id)} name={question.question}>
					{#snippet detail()}<RowFacts facts={rowFacts(question)} />{/snippet}
				</ListRow>
			{/snippet}
		</RowList>
		{#if questions.hasMore}
			<Button label="Show more questions" loading={questions.isLoadingMore} onClick={() => questions.more()} />
		{/if}
	{/if}
</stack-l>

<style>
	@layer components {
		.narrowing {
			display: flex;
			flex-direction: column;
			gap: var(--space-3);
		}

		.count {
			margin: 0;
			color: var(--color-on-surface-muted);
		}
	}
</style>
