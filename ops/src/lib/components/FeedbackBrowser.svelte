<script lang="ts">
	import { untrack } from 'svelte';
	import { feedbackHref, issueBadge, kindLabel, pieceHref, pieceRowFacts, type FeedbackList, type FeedbackSummary } from '../feedback.ts';
	import type { FeedbackLists } from '../feedbackLists.ts';
	import Button from '$ui/atoms/Button.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import EmptyState from '$ui/molecules/EmptyState.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import FilterRow from '$ui/molecules/FilterRow.svelte';
	import ListRow from '$ui/molecules/ListRow.svelte';
	import RowFacts from './RowFacts.svelte';
	import RowList from './RowList.svelte';

	let {
		lists,
		shown,
		returnedFrom,
		onshow
	}: {
		lists: FeedbackLists;
		/**
		The list in the address.
		*/
		shown: FeedbackList;
		/**
		The piece just left, whose row takes the focus back.
		*/
		returnedFrom?: string;
		onshow: (list: FeedbackList) => void;
	} = $props();

	const list = $derived(lists[shown]);
	const isUnopened = $derived(shown === 'unopened');
	const other = $derived<FeedbackList>(isUnopened ? 'all' : 'unopened');
	const isNone = $derived(list.state.status === 'loaded' && list.items.length === 0);

	$effect(() => {
		lists.shown = shown;
		const opening = list;
		untrack(() => void opening.open());
	});

	function toggle(event: MouseEvent) {
		event.preventDefault();
		onshow(other);
	}
</script>

<stack-l space="var(--space-group)">
	<Heading level={1} text="Feedback" />
	{#if isUnopened || !isNone}
		<FilterRow action={feedbackHref('all')} label="Which Feedback">
			<Link href={feedbackHref(other)} label="No GitHub issue yet" variant="box" pressed={isUnopened} onClick={toggle} />
		</FilterRow>
	{/if}
	<ErrorSummary errors={list.errors} />
	{#if isNone}
		<EmptyState message={isUnopened ? 'Every piece has its GitHub issue.' : 'No Feedback has been sent yet.'} />
	{:else if list.items.length > 0}
		<RowList items={list.items} returnedTo={returnedFrom && pieceHref(returnedFrom)}>
			{#snippet row(piece: FeedbackSummary)}
				<ListRow href={pieceHref(piece.id)} name={kindLabel(piece.kind)} badge={issueBadge(piece.issue)}>
					{#snippet detail()}<RowFacts facts={pieceRowFacts(piece)} />{/snippet}
				</ListRow>
			{/snippet}
		</RowList>
		{#if list.hasMore}
			<Button label="Show more Feedback" loading={list.isLoadingMore} onClick={() => list.more()} />
		{/if}
	{/if}
</stack-l>
