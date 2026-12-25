<!--
@component
Help pages by name, each with the one line that says what it is for.
-->
<script lang="ts">
	import type { ListedView } from './pages.js';
	import Runs from './Runs.svelte';

	let { links }: { links: ListedView[] } = $props();
</script>

<ul>
	{#each links as link (link.href)}
		<li class:under={link.isUnder}>
			<a href={link.href}>{link.name}</a>
			<p><Runs runs={link.purpose} /></p>
		</li>
	{/each}
</ul>

<style>
	ul {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		padding: 0;
		list-style: none;
	}

	a {
		display: inline-flex;
		align-items: center;
		min-block-size: var(--hit-target-min);
		color: var(--color-primary);
		font-size: var(--text-subheading-size);
		font-weight: var(--text-subheading-weight);
	}

	.under {
		padding-inline-start: var(--space-6);
	}
</style>
