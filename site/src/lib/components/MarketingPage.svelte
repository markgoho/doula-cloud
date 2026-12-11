<!--
@component
The frame of the two marketing pages, / and /pricing: the header with the
mark, the name and the three links docs/copy/home-page.md fixes, and one
column that every section shares a left edge with.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import SiteMark from '#lib/components/SiteMark.svelte';
	import { APP_ORIGIN, PRODUCT_NAME } from '#lib/product.js';

	let { children }: { children: Snippet } = $props();

	const signIn = `${APP_ORIGIN}/login`;
	const signUp = `${APP_ORIGIN}/signup`;
</script>

<header>
	<div class="frame bar">
		<a class="home" href="/"><SiteMark /><span>{PRODUCT_NAME}</span></a>
		<nav aria-label="Site">
			<a href="/pricing">Pricing</a>
			<a href={signIn}>Sign in</a>
			<a class="start" href={signUp}>Start</a>
		</nav>
	</div>
</header>

<main class="page">
	<div class="frame sections">
		{@render children()}
	</div>
</main>

<style>
	header,
	.page {
		padding-inline: var(--page-gutter);
	}

	header {
		padding-block: var(--space-3);
	}

	.frame {
		max-inline-size: calc(var(--measure) * 2);
		margin-inline: auto;
	}

	.bar {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-6);
		align-items: center;
		justify-content: space-between;
	}

	.home {
		display: flex;
		gap: var(--space-3);
		align-items: center;
		min-block-size: var(--hit-target-min);
		color: var(--color-on-surface);
		font-size: var(--text-heading-size);
		font-weight: var(--text-heading-weight);
		letter-spacing: var(--text-heading-tracking);
		text-decoration: none;
	}

	nav {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-6);
		align-items: center;
	}

	nav a {
		display: inline-flex;
		align-items: center;
		min-block-size: var(--hit-target-min);
	}

	.page {
		padding-block: var(--space-8) var(--space-12);
	}

	.sections {
		display: flex;
		flex-direction: column;
		gap: var(--space-12);
	}

	.sections > :global(.entry + .entry) {
		margin-block-start: calc(var(--space-6) - var(--space-12));
	}

	.page :global(.first) {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-8) var(--space-12);
		align-items: flex-start;
	}

	.page :global(.first > .pitch) {
		flex: 1 1 24rem;
		gap: var(--space-5);
	}

	.page :global(.first > .bill) {
		flex: 1.15 1 26rem;
	}

	header a,
	.page :global(a) {
		color: var(--color-primary);
	}

	header a:hover,
	.page :global(a:hover) {
		color: var(--color-primary-hover);
	}

	header .home,
	header .home:hover {
		color: var(--color-on-surface);
	}

	header .start,
	.page :global(a.start) {
		display: inline-flex;
		align-items: center;
		align-self: flex-start;
		min-block-size: var(--hit-target-min);
		padding-inline: var(--space-5);
		border-radius: var(--radius);
		background: var(--color-primary);
		color: var(--color-on-primary);
		font-weight: var(--text-label-weight);
		text-decoration: none;
	}

	header .start:hover,
	.page :global(a.start:hover) {
		background: var(--color-primary-hover);
		color: var(--color-on-primary);
	}

	header a:focus-visible,
	.page :global(a:focus-visible) {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}

	.page :global(h1) {
		font-size: var(--text-display-size);
		font-weight: var(--text-display-weight);
		line-height: var(--text-display-leading);
		letter-spacing: var(--text-display-tracking);
		text-wrap: balance;
	}

	.page :global(.lead) {
		font-size: var(--text-subheading-size);
		line-height: var(--text-subheading-leading);
	}

	.page :global(p),
	.page :global(li) {
		max-inline-size: var(--measure);
	}
</style>
