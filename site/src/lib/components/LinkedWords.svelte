<!--
@component
Words with hello@ and any page they name by its title as links (#4578). The
rest is plain text, whatever a model wrote.
-->
<script lang="ts">
	import { piecesOf, type AnswerPage } from '#lib/ask.js';

	let { words, pages }: { words: string; pages: AnswerPage[] } = $props();
</script>

{#each piecesOf(words, pages) as piece, at (at)}{#if piece.href}<a href={piece.href}>{piece.text}</a>{:else}{piece.text}{/if}{/each}

<style>
	a {
		color: var(--color-primary);
	}

	a:focus-visible {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}
</style>
