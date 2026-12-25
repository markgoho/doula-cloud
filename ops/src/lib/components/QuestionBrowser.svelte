<script lang="ts">
	import { untrack } from 'svelte';
	import { sentAt } from '../feedback.ts';
	import type { QuestionList } from '../questionList.svelte.ts';
	import { filterOf, FILTERS, listHref, MARK_LABELS, outcomeLabel, questionHref, SHOW, spentLine } from '../questions.ts';
	import Button from '$ui/atoms/Button.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import Select from '$ui/atoms/Select.svelte';
	import EmptyState from '$ui/molecules/EmptyState.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import FilterRow from '$ui/molecules/FilterRow.svelte';
	import ListRow from '$ui/molecules/ListRow.svelte';
	import SearchField from '$ui/molecules/SearchField.svelte';

	let {
		questions,
		slug,
		returnedFrom,
		onfilter
	}: {
		questions: QuestionList;
		/**
		The filter in the address.
		*/
		slug?: string;
		/**
		The question just left, whose row takes the focus back.
		*/
		returnedFrom?: string;
		onfilter: (slug: string, isReplacing: boolean) => void;
	} = $props();

	let typed = $state(untrack(() => questions.words));
	let chosen = $derived(filterOf(slug) === 'all' ? '' : slug!);
	let rows = $state<HTMLUListElement>();

	$effect(() => {
		const next = slug;
		untrack(() => void questions.show(next, questions.words));
	});

	const isNoneAsked = $derived(
		questions.isLoaded && !questions.isReading && filterOf(slug) === 'all' && questions.words === '' && questions.items.length === 0
	);
	const count = $derived.by(() => {
		const { length } = questions.items;
		if (questions.hasMore) return `${length} or more questions`;
		return length === 1 ? '1 question' : `${length} questions`;
	});

	function search(words: string) {
		void questions.show(slug, words.trim());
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

{#snippet show()}
	<Select pill ariaLabel="Show" name={SHOW} options={FILTERS} bind:value={chosen} />
{/snippet}

<stack-l space="var(--space-group)">
	<stack-l>
		<Heading level={1} text="Questions" />
		{#if questions.spending}<p>Spent: {spentLine(questions.spending)}</p>{/if}
	</stack-l>
	{#if !isNoneAsked}
		<div class="narrowing">
			<div class="search">
				<SearchField
					label="Search questions and answers"
					size="page"
					value={typed}
					onInput={(next) => (typed = next)}
					onSubmit={submit}
					onClear={() => search('')}
				/>
			</div>
			<div class="filter">
				<FilterRow action={listHref()} label="Which questions" narrow={show} narrowControls={1} onChangeApply={({ replace }) => onfilter(chosen, replace)} />
			</div>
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
			flex-wrap: wrap;
			align-items: end;
			gap: var(--space-3) var(--space-6);
		}

		.search {
			flex: 0 1 auto;
			min-inline-size: 0;
		}

		.filter {
			flex: 1 1 20rem;
			min-inline-size: 0;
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
