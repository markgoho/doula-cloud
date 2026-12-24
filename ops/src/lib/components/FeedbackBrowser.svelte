<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { CheckRead } from '../checkRead.svelte.ts';
	import {
		ISSUE_TONES,
		issueBadge,
		kindLabel,
		readFeedback,
		readFeedbackPiece,
		sentAt,
		type FeedbackList,
		type FeedbackPiece as Piece,
		type FeedbackSummary
	} from '../feedback.ts';
	import { PagedList } from '../pagedList.svelte.ts';
	import Button from '$ui/atoms/Button.svelte';
	import IconCircle from '$ui/atoms/IconCircle.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import JoinedChoices from '$ui/molecules/JoinedChoices.svelte';
	import EmptyState from '$ui/molecules/EmptyState.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import ListRow from '$ui/molecules/ListRow.svelte';
	import TwoLayer from '$ui/templates/TwoLayer.svelte';
	import type { PageReadState } from '../../../../app/src/lib/pageRead.svelte.ts';
	import FeedbackPiece from './FeedbackPiece.svelte';

	let {
		list,
		selectedId,
		onsignedout,
		fetcher = fetch
	}: { list: FeedbackList; selectedId?: string; onsignedout: () => void; fetcher?: typeof fetch } = $props();

	const kind = untrack(() => list);

	const pieces = new PagedList<FeedbackSummary>((cursor) => readFeedback(kind, cursor, fetcher), () => onsignedout());
	const open = new CheckRead<Piece>(() => onsignedout());

	const items = $derived(pieces.state.status === 'loaded' ? pieces.state.items : []);

	onMount(() => pieces.load());

	// Opening a piece is a read the Operator log records, so it is made once for each address, here and not in a route's load.
	$effect(() => {
		const id = selectedId;
		if (id) untrack(() => void open.load(() => readFeedbackPiece(id, fetcher)));
	});

	const CHOICES = [
		{ label: 'All', kind: 'all', href: resolve('/feedback') },
		{ label: 'Not opened', kind: 'unopened', href: resolve('/feedback/unopened') }
	] as const;

	const isNoneSent = $derived(kind === 'all' && pieces.state.status === 'loaded' && items.length === 0);

	const listHref = CHOICES.find((choice) => choice.kind === kind)!.href;
	const listLabel = kind === 'all' ? 'All Feedback' : 'Not opened';

	function rowHref(piece: FeedbackSummary): string {
		if (kind === 'unopened') return resolve('/feedback/unopened/[feedbackId]', { feedbackId: piece.id });
		return resolve('/feedback/[feedbackId]', { feedbackId: piece.id });
	}

	const pageRead = $derived<PageReadState>(
		pieces.state.status === 'loading' ? { status: 'loading', label: 'Loading Feedback' } : { status: 'loaded' }
	);</script>

{#snippet entries()}
	<stack-l space="var(--space-group)">
		{#if !isNoneSent}
			<JoinedChoices isRow label="Which Feedback">
				{#each CHOICES as choice (choice.kind)}
					<Link href={choice.href} label={choice.label} variant="part" current={choice.kind === kind ? 'true' : false} />
				{/each}
			</JoinedChoices>
		{/if}
		<ErrorSummary errors={pieces.errors} />
		{#if items.length === 0}
			{#if pieces.state.status === 'loaded'}<EmptyState message={kind === 'unopened' ? 'Every issue has opened.' : 'No Feedback has been sent yet.'} />{/if}
		{:else}
			<ul>
				{#each items as piece (piece.id)}
					<li>
						<ListRow
							href={rowHref(piece)}
							name={kindLabel(piece.kind)}
							status={sentAt(piece.sentAt)}
							badge={issueBadge(piece.issue)}
							isCurrent={piece.id === selectedId}
						>
							{#snippet lead()}
								<IconCircle icon="chat-circle" tone={ISSUE_TONES[piece.issue.state] ?? 'neutral'} />
							{/snippet}
						</ListRow>
					</li>
				{/each}
			</ul>
			{#if pieces.state.status === 'loaded' && pieces.state.nextCursor}
				<Button label="Show more Feedback" loading={pieces.isLoadingMore} onClick={() => pieces.more()} />
			{/if}
		{/if}
	</stack-l>
{/snippet}

{#snippet detail()}
	{#if open.state.status === 'loaded'}
		{#key open.state.value.id}
			<FeedbackPiece piece={open.state.value} />
		{/key}
	{:else if open.state.status === 'failed'}
		<ErrorSummary errors={open.errors} />
	{/if}
{/snippet}

{#snippet nothingChosen()}
	<EmptyState message="Choose a piece of Feedback." />
{/snippet}

<TwoLayer
	title="Feedback"
	serviceName="DoulaCloud operations"
	list={entries}
	{detail}
	{nothingChosen}
	hasSelection={selectedId !== undefined}
	isEmpty={isNoneSent}
	{listHref}
	{listLabel}
	read={pageRead}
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
	}
</style>
