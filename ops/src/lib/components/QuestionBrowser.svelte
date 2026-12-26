<script lang="ts">
	import { untrack } from 'svelte';
	import { sentAt } from '../feedback.ts';
	import type { QuestionList } from '../questionList.svelte.ts';
	import { filtersOf, FILTERS, listHref, MARK_LABELS, outcomeLabel, questionHref, spentLine, withFilter } from '../questions.ts';
	import Button from '$ui/atoms/Button.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import EmptyState from '$ui/molecules/EmptyState.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import FilterRow from '$ui/molecules/FilterRow.svelte';
	import ListRow from '$ui/molecules/ListRow.svelte';
	import SearchField from '$ui/molecules/SearchField.svelte';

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
	let rows = $state<HTMLUListElement>();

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

	$effect(() => {
		if (!returnedFrom) return;
		const row = rows?.querySelector<HTMLElement>(`a[href="${CSS.escape(questionHref(returnedFrom))}"]`);
		row?.focus({ preventScroll: true });
		row?.scrollIntoView({ block: 'nearest' });
	});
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
		<ul bind:this={rows} aria-busy={questions.isReading}>
			{#each questions.items as question (question.id)}
				<li>
					<ListRow href={questionHref(question.id)} name={question.question}>
						{#snippet detail()}
							<span class="facts">
								<span>{outcomeLabel(question)}</span>
								<span>{sentAt(question.askedAt)}</span>
								{#if question.marks.length > 0}
									<span>Marked: {question.marks.map((mark) => MARK_LABELS[mark]).join(', ')}</span>
								{/if}
								{#if question.previousQuestion}<span>After: {question.previousQuestion}</span>{/if}
							</span>
						{/snippet}
					</ListRow>
				</li>
			{/each}
		</ul>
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

		ul {
			display: flex;
			flex-direction: column;
			gap: var(--space-1);
			/* A row's own padding, so its words line up with the title. */
			margin: 0 calc(-1 * var(--space-3));
			padding: 0;
			list-style: none;
		}

		.facts {
			display: flex;
			flex-wrap: wrap;
			column-gap: var(--space-6);
		}

		.facts > span {
			min-inline-size: 0;
		}
	}
</style>
