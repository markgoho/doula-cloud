<script lang="ts">
	import { issueBadge, kindLabel, pieceFacts, sentAt, type FeedbackPiece } from '../feedback.ts';
	import IconCircle from '$ui/atoms/IconCircle.svelte';
	import PanelHeader from '$ui/molecules/PanelHeader.svelte';
	import RecordFacts from '$ui/molecules/RecordFacts.svelte';

	let { piece }: { piece: FeedbackPiece } = $props();

	const paragraphs = $derived(piece.text.split('\n').filter((line) => line.trim() !== ''));
</script>

<stack-l space="var(--space-6)">
	<PanelHeader name={kindLabel(piece.kind)} line={sentAt(piece.sentAt)} badge={issueBadge(piece.issue)}>
		{#snippet lead()}
			<IconCircle icon="chat-circle" size="lg" />
		{/snippet}
	</PanelHeader>
	<div class="words">
		{#each paragraphs as paragraph, index (index)}
			<p>{paragraph}</p>
		{:else}
			<p>Nothing was written.</p>
		{/each}
	</div>
	<RecordFacts facts={pieceFacts(piece)} />
</stack-l>

<style>
	@layer components {
		.words {
			max-inline-size: var(--measure);
			overflow-wrap: anywhere;
		}
	}
</style>
