<!--
@component
The head of every page on the site: the mark and the name, linking home,
and the site's sections beside them. The sections are the ones the footer
names, each once it has a page, so the two never disagree. The Q&A at
/ask comes after them, then Sign in and Start, which go to the app.

A Practice's own page (/p/<slug>) is that Practice's, so it carries the
name and no sections: a Client reading it is not here to browse guides.

The row wraps when the column is too narrow for both, so nothing here
needs a media query (ADR-0024).
-->
<script lang="ts">
	import { askCopy, pick } from '#lib/askWords.js';
	import SiteMark from '#lib/components/SiteMark.svelte';
	import { APP_ORIGIN, PRODUCT_NAME, SIGNUP_URL } from '#lib/product.js';
	import { sectionsWithPages, type SearchPage } from '#lib/searchPage.js';
	import { searchPages } from '#lib/searchPages.js';

	interface Properties {
		pages?: SearchPage[];
		// False on a Practice's own page.
		hasSections?: boolean;
	}

	let { pages = searchPages, hasSections = true }: Properties = $props();

	const signIn = `${APP_ORIGIN}/login`;
	const links = $derived(hasSections ? [{ name: 'Pricing', path: '/pricing' }, ...sectionsWithPages(pages), { name: pick(askCopy.page, ['menu-link'])['menu-link'], path: '/ask' }] : []);
</script>

<header>
	<a class="brand" href="/">
		<SiteMark height={32} />
		<span>{PRODUCT_NAME}</span>
	</a>
	{#if links.length > 0}
		<nav aria-label="Main">
			{#each links as link (link.path)}
				<a href={link.path}>{link.name}</a>
			{/each}
			<a href={signIn}>Sign in</a>
			<a class="start" href={SIGNUP_URL}>Start</a>
		</nav>
	{/if}
</header>

<style>
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		column-gap: var(--space-6);
		padding-block: var(--space-3);
		padding-inline: max(var(--page-gutter), (100% - var(--page-wide)) / 2);
	}

	.brand {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-block-size: var(--hit-target-min);
		color: var(--color-on-surface);
		font-size: var(--text-subheading-size);
		font-weight: var(--font-weight-semibold);
		letter-spacing: var(--text-subheading-tracking);
		text-decoration: none;
	}

	nav {
		display: flex;
		flex-wrap: wrap;
		margin-inline-start: calc(-1 * var(--space-2));
	}

	nav a {
		display: inline-flex;
		align-items: center;
		min-block-size: var(--hit-target-min);
		padding-inline: var(--space-2);
		border-radius: var(--radius-pill);
		color: var(--color-on-surface-variant);
		font-weight: var(--font-weight-medium);
		text-decoration: none;
	}

	nav a:hover {
		background-color: var(--color-primary-container);
		color: var(--color-on-primary-container);
	}

	nav a.start {
		margin-inline-start: var(--space-2);
		background-color: var(--color-primary);
		color: var(--color-on-primary);
	}

	nav a.start:hover {
		background-color: var(--color-primary-hover);
		color: var(--color-on-primary);
	}

	a:focus-visible {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}
</style>
