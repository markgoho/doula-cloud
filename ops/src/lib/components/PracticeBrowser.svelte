<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { dormantRowFacts } from '../dormantPractices.ts';
	import type { PracticeLists } from '../practiceLists.ts';
	import { practiceBadge, practiceHref, practiceRowFacts, practicesHref, type PracticeListKind } from '../practices.ts';
	import Button from '$ui/atoms/Button.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import EmptyState from '$ui/molecules/EmptyState.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import JoinedChoices from '$ui/molecules/JoinedChoices.svelte';
	import ListRow from '$ui/molecules/ListRow.svelte';
	import RowFacts from './RowFacts.svelte';
	import RowList from './RowList.svelte';

	let {
		lists,
		shown,
		returnedFrom,
		onshow
	}: {
		lists: PracticeLists;
		/**
		The list in the address.
		*/
		shown: PracticeListKind;
		/**
		The Practice just left, whose row takes the focus back.
		*/
		returnedFrom?: string;
		onshow: (kind: PracticeListKind) => void;
	} = $props();

	const EMPTY = {
		live: 'No Practice has signed up yet.',
		dormant: 'No Practice holds Credits that nobody has used in two years.',
		deleted: 'No Practice has been deleted.'
	} as const;
	const CHOICES = [
		{ label: 'Active', kind: 'live' },
		{ label: 'Dormant', kind: 'dormant' },
		{ label: 'Deleted', kind: 'deleted' }
	] as const;

	const list = $derived(lists[shown]);
	const rows = $derived(
		shown === 'dormant'
			? lists.dormant.items.map(({ id, name, ...row }) => ({ id, name, facts: dormantRowFacts({ id, name, ...row }), badge: undefined }))
			: lists[shown].items.map((row) => ({ id: row.id, name: row.name, facts: practiceRowFacts(row), badge: practiceBadge(row) }))
	);

	$effect(() => {
		lists.shown = shown;
		const opening = list;
		untrack(() => void opening.open());
	});

	function show(event: MouseEvent, kind: PracticeListKind) {
		event.preventDefault();
		onshow(kind);
	}
</script>

<stack-l space="var(--space-group)">
	<div class="head">
		<Heading level={1} text="Practices" />
		<Link href={resolve('/staff')} label="Reset two-factor authentication" variant="pill" />
	</div>
	<JoinedChoices isRow label="Which Practices">
		{#each CHOICES as { label, kind } (kind)}
			<Link href={practicesHref(kind)} {label} variant="part" current={kind === shown ? 'true' : false} onClick={(event) => show(event, kind)} />
		{/each}
	</JoinedChoices>
	<ErrorSummary errors={list.errors} />
	{#if rows.length > 0}
		<RowList items={rows} returnedTo={returnedFrom && practiceHref(returnedFrom)}>
			{#snippet row({ id, name, facts, badge })}
				<ListRow href={practiceHref(id)} {name} {badge}>
					{#snippet detail()}<RowFacts {facts} />{/snippet}
				</ListRow>
			{/snippet}
		</RowList>
		{#if list.hasMore}
			<Button label="Show more Practices" loading={list.isLoadingMore} onClick={() => list.more()} />
		{/if}
	{:else if list.state.status === 'loaded'}
		<EmptyState message={EMPTY[shown]} />
	{/if}
</stack-l>

<style>
	@layer components {
		.head {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			justify-content: space-between;
			gap: var(--space-3) var(--space-6);
		}
	}
</style>
