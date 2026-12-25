<!--
@component
The foot of every page on the site, and its one `contentinfo` landmark.
It is a tinted panel: the mark and the name on one side, the site's
sections beside them (#3255), each once it has a page, so a reader and a
crawler reach every search page from the home page. Under them, Pricing,
/ask (ADR-0085), Help (ADR-0087), the Terms of Service, the Privacy Policy, and /support, which Stripe reads (#390,
#358).

It lives in the root layout rather than in ReadingPage because the home
page is not a ReadingPage, and each indexed page has to reach both
documents from where the reader is (CalOPPA asks for a conspicuous
posting).

Each group is a row that wraps when the column is too narrow, so nothing
here needs a media query (ADR-0024).
-->
<script lang=ts>
	import SiteMark from '#lib/components/SiteMark.svelte';
	import { PRIVACY, TERMS } from '#lib/legal.js';
	import { PRODUCT_NAME } from '#lib/product.js';
	import { sectionsWithPages, type SearchPage } from '#lib/searchPage.js';
	import { searchPages } from '#lib/searchPages.js';

	interface Properties {
		pages?: SearchPage[];
	}

	let { pages = searchPages }: Properties = $props();

	const sections = $derived(sectionsWithPages(pages));
	const legal = [
		{ name: 'Pricing', path: '/pricing' },
		{ name: 'Ask a question', path: '/ask' },
		{ name: 'Help', path: '/help' },
		{ name: 'Support', path: '/support' },
		TERMS,
		PRIVACY,
		{ name: 'hello@doula.cloud', path: 'mailto:hello@doula.cloud' }
	];
</script>

<footer>
	<div class="panel">
		<div class="top">
			<a class="brand" href="/">
				<SiteMark height={32} />
				<span>{PRODUCT_NAME}</span>
			</a>
			{#if sections.length > 0}
				<nav aria-label=Sections>
					{#each sections as section (section.path)}
						<a href={section.path}>{section.name}</a>
					{/each}
				</nav>
			{/if}
		</div>
		<ul class="legal">
			{#each legal as link (link.path)}
				<li><a href={link.path}>{link.name}</a></li>
			{/each}
		</ul>
	</div>
</footer>

<style>
	footer {
		margin-block-start: var(--space-8);
		padding-block-end: var(--space-4);
		padding-inline: max(var(--page-gutter), (100% - var(--page-wide)) / 2);
	}

	.panel {
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
		padding: var(--space-7) var(--space-6);
		border-radius: var(--radius-panel);
		background-color: var(--color-surface-container-high);
	}

	.top {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-4) var(--space-8);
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
		gap: 0 var(--space-6);
	}

	nav a {
		color: var(--color-on-surface);
		font-weight: var(--font-weight-medium);
		text-decoration: none;
	}

	.legal {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--space-6);
		padding: 0;
		color: var(--color-on-surface-variant);
		list-style: none;
	}

	nav a,
	.legal a {
		display: inline-flex;
		align-items: center;
		min-block-size: var(--hit-target-min);
	}

	.legal a {
		color: inherit;
		text-decoration: none;
	}

	nav a:hover,
	.legal a:hover {
		color: var(--color-primary);
	}

	a:focus-visible {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}
</style>
