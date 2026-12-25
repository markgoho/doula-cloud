<!--
@component
One line of Help: plain words, a button or label in bold, and links.
-->
<script lang="ts">
	import type { RunView } from './pages.js';

	let { runs }: { runs: RunView[] } = $props();
</script>

{#each runs as run, index (index)}{#if run.href}<a href={run.href}>{run.text}</a>{:else if run.isLabel}<strong>{run.text}</strong>{:else}{run.text}{/if}{/each}

<style>
	a {
		color: var(--color-primary);
	}
</style>
