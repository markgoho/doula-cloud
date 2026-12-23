<!--
@component
The frame of every page that explains or sells DoulaCloud: /, /pricing, and
the search pages that pass SearchPageFrame a `pitch`. One `main` and a wide
column that every section shares a left edge with. The header and the
footer are the layout's.

The first screen is a tinted panel with the pitch beside the receipt
(`.first`, `.pitch` and `.bill`, which the page fills in). Prose is held to
the measure inside the wide column (ADR-0072).
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	let { children }: { children: Snippet } = $props();
</script>

<main class="page">
	<div class="frame sections">
		{@render children()}
	</div>
</main>

<style>
	.page {
		padding-block: var(--space-4) var(--space-8);
		padding-inline: var(--page-gutter);
	}

	.frame {
		max-inline-size: var(--page-wide);
		margin-inline: auto;
	}

	.sections {
		display: flex;
		flex-direction: column;
		gap: var(--space-12);
	}

	.page :global(.first) {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-10) var(--space-12);
		align-items: center;
		padding: var(--space-12) clamp(var(--space-3), 4cqi, var(--space-12));
		border-radius: var(--radius-panel);
		background-color: var(--color-primary-container);
	}

	.page :global(.first > .pitch) {
		flex: 1.1 1 24rem;
		gap: var(--space-5);
	}

	.page :global(.first > .bill) {
		flex: 1 1 22rem;
	}

	.page :global(a) {
		color: var(--color-primary);
	}

	.page :global(.first a:not(.start)) {
		color: var(--color-on-primary-container);
	}

	.page :global(a:hover) {
		color: var(--color-primary-hover);
	}

	.page :global(a.start) {
		display: inline-flex;
		align-items: center;
		align-self: flex-start;
		min-block-size: var(--control-height-lg);
		padding-inline: var(--space-7);
		border-radius: var(--radius-pill);
		background: var(--color-primary);
		color: var(--color-on-primary);
		font-size: var(--text-subheading-size);
		font-weight: var(--font-weight-semibold);
		text-decoration: none;
	}

	.page :global(a.start:hover) {
		background: var(--color-primary-hover);
		color: var(--color-on-primary);
	}

	.page :global(a:focus-visible) {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}

	.page :global(h1) {
		/* tokens:ignore -- the pitch's own size, past the display step, for
		   the marketing pages alone. */
		font-size: clamp(2.44140625rem, 1.5rem + 3.6cqi, 4rem);
		font-weight: var(--text-display-weight);
		line-height: 1.08;
		letter-spacing: -0.035em;
		text-wrap: balance;
		overflow-wrap: anywhere;
	}

	.page :global(.lead) {
		font-size: var(--text-subheading-size);
		line-height: var(--text-subheading-leading);
	}

	:global(:where(.page .prose-list) > li + li) {
		margin-block-start: var(--space-2);
	}

	.page :global(p),
	.page :global(li) {
		max-inline-size: var(--measure);
	}
</style>
