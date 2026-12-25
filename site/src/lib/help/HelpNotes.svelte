<!--
@component
What may be missing from the reader's screen: a question, in the words of what
the reader sees, and its answer.
-->
<script lang="ts">
	import type { NoteView } from './pages.js';
	import Runs from './Runs.svelte';

	let { notes }: { notes: NoteView[] } = $props();
</script>

<div>
	{#each notes as note, index (index)}
		<p><strong><Runs runs={note.question} /></strong> <Runs runs={note.answer} /></p>
	{/each}
</div>

<style>
	div {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-4) var(--space-5);
		border-radius: var(--radius-card);
		background: var(--color-primary-container);
		color: var(--color-on-surface);
	}
</style>
