<!--
@component
The pages before and after this one, in the order of the menu beside it.
-->
<script lang="ts">
	import type { LinkView } from './pages.js';

	let { previous, next }: { previous?: LinkView; next?: LinkView } = $props();
</script>

{#if previous || next}
	<nav aria-label="Previous and next page">
		{#if previous}
			<a href={previous.href} rel="prev"><span class="way">Previous</span> <span>{previous.name}</span></a>
		{/if}
		{#if next}
			<a class="next" href={next.href} rel="next"><span class="way">Next</span> <span>{next.name}</span></a>
		{/if}
	</nav>
{/if}

<style>
	/* Side by side where both fit, and one over the other where they don't. */
	nav {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4);
		max-inline-size: 60rem; /* tokens:ignore -- the two ends still read as a pair on a wide window */
	}

	a {
		flex: 1 1 14rem; /* tokens:ignore -- a page's name on one line, or two */
		display: flex;
		flex-direction: column;
		box-sizing: border-box;
		min-inline-size: 0;
		padding: var(--space-3) var(--space-4);
		border: var(--border-thin) solid var(--color-outline-variant);
		border-radius: var(--radius-card);
		color: var(--color-primary);
		font-weight: var(--font-weight-semibold);
		overflow-wrap: anywhere;
		text-decoration: none;
	}

	a:hover {
		text-decoration: underline;
	}

	.way {
		color: var(--color-on-surface-variant);
		font-size: var(--text-meta-size);
		font-weight: var(--font-weight-normal);
	}

	.next {
		text-align: end;
	}
</style>
