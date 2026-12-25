<!--
@component
Questions to press (#4427), each a link to /ask that carries its short name
and never its words.
-->
<script lang="ts">
	import type { PressQuestion } from '#lib/askCopy.js';

	let { questions }: { questions: PressQuestion[] } = $props();
</script>

<ul>
	{#each questions as question (question.name)}
		<li><a href={`/ask#${question.name}`}>{question.question}</a></li>
	{/each}
</ul>

<style>
	ul {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		padding: 0;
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
