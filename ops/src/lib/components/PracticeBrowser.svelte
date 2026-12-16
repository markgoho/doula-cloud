<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { PagedList } from '../pagedList.svelte.ts';
	import { readPracticeListings, type PracticeListing, type PracticeListKind } from '../practices.ts';
	import Avatar from '$ui/atoms/Avatar.svelte';
	import Button from '$ui/atoms/Button.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import EmptyState from '$ui/molecules/EmptyState.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import ListRow from '$ui/molecules/ListRow.svelte';
	import PanelHeader from '$ui/molecules/PanelHeader.svelte';
	import RecordFacts from '$ui/molecules/RecordFacts.svelte';
	import TwoLayer from '$ui/templates/TwoLayer.svelte';
	import type { PageReadState } from '../../../../app/src/lib/pageRead.svelte.ts';

	let {
		list,
		selectedId,
		onsignedout,
		fetcher = fetch
	}: { list: PracticeListKind; selectedId?: string; onsignedout: () => void; fetcher?: typeof fetch } = $props();

	const kind = untrack(() => list);

	const practices = new PagedList<PracticeListing>((cursor) => readPracticeListings(kind, cursor, fetcher), () => onsignedout());

	const items = $derived(practices.state.status === 'loaded' ? practices.state.items : []);
	const nextCursor = $derived(practices.state.status === 'loaded' ? practices.state.nextCursor : undefined);
	const selected = $derived(items.find((practice) => practice.id === selectedId));

	onMount(() => practices.load());

	$effect(() => {
		if (selectedId && !selected && nextCursor && !practices.isLoadingMore) void practices.more();
	});

	const TITLES = { live: 'Practices', dormant: 'Dormant Practices', deleted: 'Deleted Practices' } as const;
	const EMPTY = {
		live: 'No Practice has signed up yet.',
		dormant: 'No Practice holds Credits that nobody has used in two years.',
		deleted: 'No Practice has been deleted.'
	} as const;
	const CHOICES = [
		{ label: 'Active', kind: 'live', href: resolve('/practices/(browse)') },
		{ label: 'Dormant', kind: 'dormant', href: resolve('/practices/(browse)/dormant') },
		{ label: 'Deleted', kind: 'deleted', href: resolve('/practices/(browse)/deleted') }
	] as const;

	function rowHref(practice: PracticeListing): string {
		if (kind === 'dormant') return resolve('/practices/(browse)/dormant/[practiceId]', { practiceId: practice.id });
		if (kind === 'deleted') return resolve('/practices/(browse)/deleted/[practiceId]', { practiceId: practice.id });
		return resolve('/practices/(browse)/[practiceId]', { practiceId: practice.id });
	}

	const listHref = CHOICES.find((choice) => choice.kind === kind)!.href;
	const listLabel = { live: 'Active', dormant: 'Dormant', deleted: 'Deleted' }[kind];

	const pageRead = $derived<PageReadState>(
		practices.state.status === 'loading' ? { status: 'loading', label: 'Loading Practices' } : { status: 'loaded' }
	);
	const names = (name: string) => ({ first: name.split(' ', 1).join(''), last: name.split(' ').slice(1).join(' ') });
</script>

{#snippet avatar(name: string, id: string, size: 'md' | 'xl')}
	{@const parts = names(name)}
	<Avatar firstName={parts.first} lastName={parts.last} {size} personId={id} />
{/snippet}

{#snippet entries()}
	<stack-l space="var(--space-group)">
		<div class="choices" role="group" aria-label="Which Practices">
			{#each CHOICES as choice (choice.kind)}
				<Link href={choice.href} label={choice.label} variant="chip" current={choice.kind === kind ? 'true' : false} />
			{/each}
		</div>
		<ErrorSummary errors={practices.errors} />
		{#if items.length === 0}
			{#if practices.state.status === 'loaded'}<EmptyState message={EMPTY[kind]} />{/if}
		{:else}
			<ul>
				{#each items as practice (practice.id)}
					<li>
						<ListRow
							href={rowHref(practice)}
							name={practice.name}
							status={practice.status}
							badge={practice.badge}
							isCurrent={practice.id === selectedId}
						>
							{#snippet lead()}
								{@render avatar(practice.name, practice.id, 'md')}
							{/snippet}
						</ListRow>
					</li>
				{/each}
			</ul>
			{#if nextCursor}
				<Button label="Show more Practices" loading={practices.isLoadingMore} onClick={() => practices.more()} />
			{/if}
		{/if}
	</stack-l>
{/snippet}

{#snippet detail()}
	{#if selected}
		{#key selected.id}
			<stack-l space="var(--space-6)">
				<PanelHeader name={selected.name} line={selected.status} badge={selected.badge}>
					{#snippet lead()}
						{@render avatar(selected.name, selected.id, 'xl')}
					{/snippet}
				</PanelHeader>
				<RecordFacts facts={selected.facts} isPacked />
				{#if selected.live}
					{@const practice = selected.live}
					<ul class="acts">
						<li>
							<Link href={resolve('/practices/[practiceId]/refund', { practiceId: practice.id })} label="Refund Credits" variant="pill" />
						</li>
						{#if !practice.foundingGrant}
							<li>
								<Link
									href={resolve('/practices/[practiceId]/founding-grant', { practiceId: practice.id })}
									label="Give a founding grant"
									variant="pill"
								/>
							</li>
						{/if}
						<li>
							<Link
								href={resolve('/practices/[practiceId]/for-testing', { practiceId: practice.id })}
								label={practice.forTesting ? 'Unmark for testing' : 'Mark for testing'}
								variant="pill"
							/>
						</li>
						{#if practice.forTesting && practice.deletion === null}
							<li>
								<Link href={resolve('/practices/[practiceId]/deletion', { practiceId: practice.id })} label="Delete" variant="error" />
							</li>
						{/if}
					</ul>
				{:else if kind === 'dormant'}
					<ul class="acts">
						<li>
							<Link href={resolve('/practices/(browse)/[practiceId]', { practiceId: selected.id })} label="Open Practice" variant="pill" />
						</li>
					</ul>
				{/if}
			</stack-l>
		{/key}
	{:else if !nextCursor && !practices.isLoadingMore}
		<EmptyState message="No such Practice." />
	{/if}
{/snippet}

{#snippet nothingChosen()}
	<EmptyState message="Choose a Practice." />
{/snippet}

<TwoLayer
	title={TITLES[kind]}
	serviceName="DoulaCloud operations"
	list={entries}
	{detail}
	{nothingChosen}
	hasSelection={selectedId !== undefined}
	{listHref}
	{listLabel}
	read={pageRead}
/>

<style>
	@layer components {
		.choices {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-2);
		}

		ul {
			display: flex;
			flex-direction: column;
			gap: var(--space-1);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.acts {
			flex-direction: row;
			flex-wrap: wrap;
			gap: var(--space-2) var(--space-3);
		}
	}
</style>
