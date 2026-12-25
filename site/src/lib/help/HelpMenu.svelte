<!--
@component
A reader's menu of Help pages, in the order of that reader's own app menu.
-->
<script lang="ts">
	import type { LinkView } from './pages.js';

	let { links }: { links: LinkView[] } = $props();
</script>

<ul>
	{#each links as link (link.href)}
		<li class:under={link.isUnder}>
			<a href={link.href} aria-current={link.isCurrent ? 'page' : undefined}>{link.name}</a>
		</li>
	{/each}
</ul>

<style>
	ul {
		display: flex;
		flex-direction: column;
		padding: 0;
		list-style: none;
	}

	.under {
		padding-inline-start: var(--space-4);
	}

	a {
		display: flex;
		align-items: center;
		min-block-size: var(--hit-target-min);
		box-sizing: border-box;
		padding: var(--space-1) var(--space-4);
		line-height: 1.3;
		border-radius: var(--radius-pill);
		color: var(--color-on-surface);
		text-decoration: none;
	}

	a:hover {
		text-decoration: underline;
	}

	a:focus-visible {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: calc(-1 * var(--focus-ring-width));
	}

	[aria-current] {
		background: var(--color-primary-container);
		color: var(--color-on-primary-container);
		font-weight: var(--font-weight-semibold);
	}
</style>
