<!--
@component
Questions to press (#4427), each a link to /ask that carries its short name
and never its words. On /ask itself, `onPress` asks it in place; before that
page's script has run, the link still works.
-->
<script lang="ts">
	import type { PressQuestion } from '#lib/askCopy.js';

	interface Properties {
		questions: PressQuestion[];
		onPress?: (question: PressQuestion) => void;
	}

	let { questions, onPress }: Properties = $props();

	function press(event: MouseEvent, question: PressQuestion) {
		// A press that opens a new tab is the browser's.
		if (onPress === undefined || event.metaKey || event.ctrlKey || event.shiftKey) return;
		event.preventDefault();
		onPress(question);
	}
</script>

<ul>
	{#each questions as question (question.name)}
		<li><a href={`/ask#${question.name}`} onclick={(event) => press(event, question)}>{question.question}</a></li>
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
