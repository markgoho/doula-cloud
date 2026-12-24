<!-- PROTOTYPE (#4427): ready-made questions, each asked with one press. -->
<script lang="ts">
	import { ask } from './ask.svelte.js';

	let { questions }: { questions: string[] } = $props();
</script>

<ul>
	{#each questions as question (question)}
		<li><a href="/ask" onclick={(event) => { event.preventDefault(); ask.ask(question); }}>{question}</a></li>
	{/each}
</ul>

<style>
	ul {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		padding: 0;
		margin: 0;
		list-style: none;
	}

	a {
		display: inline-flex;
		align-items: center;
		min-block-size: var(--hit-target-min);
		padding: var(--space-1) var(--space-4);
		border-radius: var(--radius-card);
		background-color: var(--color-surface-container-high);
		color: var(--color-on-surface);
		text-decoration: none;
	}

	a:hover {
		background-color: var(--color-primary-container);
		text-decoration: underline;
	}

	a:focus-visible {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}
</style>
