<script lang="ts">
	import { onMount } from 'svelte';
	import { CheckRead } from '../checkRead.svelte.ts';
	import { issueBadge, kindLabel, pieceGroups, readFeedbackPiece, sentAt, type FeedbackPiece } from '../feedback.ts';
	import Badge from '$ui/atoms/Badge.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import BackLink from '$ui/molecules/BackLink.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import FactGroups from './FactGroups.svelte';

	let {
		feedbackId,
		backHref,
		onsignedout,
		fetcher = fetch
	}: { feedbackId: string; backHref: string; onsignedout: () => void; fetcher?: typeof fetch } = $props();

	const read = new CheckRead<FeedbackPiece>(() => onsignedout());

	// Opening a piece is a read the Operator log records, so it is made once, here and not in a route's load.
	onMount(() => read.load(() => readFeedbackPiece(feedbackId, fetcher)));
</script>

<BackLink href={backHref} label="Back to Feedback" />
{#if read.state.status === 'failed'}
	<ErrorSummary errors={read.errors} />
	<Heading level={1} text="Feedback" />
{:else if read.state.status === 'loaded'}
	{@const piece = read.state.value}
	{@const badge = issueBadge(piece.issue)}
	<div class="opened">
		<stack-l space="var(--space-6)">
			<stack-l space="var(--space-2)">
				<Heading level={1} variant="section" text={kindLabel(piece.kind)} focusOnAppearing />
				<div class="state">
					<span>{sentAt(piece.sentAt)}</span>
					{#if badge}<Badge label={badge.label} variant={badge.variant} />{/if}
				</div>
			</stack-l>
			<p class="words">{piece.text.trim() || 'Nothing was written.'}</p>
		</stack-l>
		<stack-l space="var(--space-6)"><FactGroups groups={pieceGroups(piece)} /></stack-l>
	</div>
{/if}

<style>
	@layer components {
		/* The facts sit beside the words where both columns fit, and under them where they don't. */
		.opened {
			display: grid;
			grid-template-columns: repeat(auto-fit, minmax(min(100%, 24rem), 1fr));
			align-items: start;
			gap: var(--space-8) var(--space-12);
		}

		.opened > * {
			min-inline-size: 0;
		}

		.state {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-1) var(--space-3);
			color: var(--color-on-surface-muted);
		}

		.words {
			max-inline-size: var(--measure);
			margin: 0;
			font-size: var(--text-subheading-size);
			line-height: 1.5;
			overflow-wrap: anywhere;
			white-space: pre-wrap;
		}
	}
</style>
