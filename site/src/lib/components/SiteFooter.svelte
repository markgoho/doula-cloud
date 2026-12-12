<!--
@component
The foot of every page on the site, and its one `contentinfo` landmark.
Its first row names the site's sections (#3255), each once it has a page,
so a reader and a crawler reach every search page from the home page. Its
second row links the Terms of Service and the Privacy Policy (#1556), and
/support, which Stripe reads (#390, #358).

It lives in the root layout rather than in ReadingPage because the home
page is not a ReadingPage, and each indexed page has to reach both
documents from where the reader is (CalOPPA asks for a conspicuous
posting).

Each row wraps in a `cluster-l` when the column is too narrow, so nothing
here needs a media query (ADR-0024).
-->
<script lang=ts>
	import { PRIVACY, TERMS } from '#lib/legal.js';
	import { pagesIn, SEARCH_PAGE_SECTION_KEYS, SEARCH_PAGE_SECTIONS, type SearchPage } from '#lib/searchPage.js';
	import { searchPages } from '#lib/searchPages.js';

	interface Properties {
		pages?: SearchPage[];
	}

	let { pages = searchPages }: Properties = $props();

	const sections = $derived(
		SEARCH_PAGE_SECTION_KEYS.filter((key) => pagesIn(key, pages).length > 0).map((key) => SEARCH_PAGE_SECTIONS[key])
	);
	const legal = [TERMS, PRIVACY, { name: 'Support', path: '/support' }];
</script>

<footer>
	<center-l>
		<stack-l>
			{#if sections.length > 0}
				<nav aria-label=Sections>
					<cluster-l>
						{#each sections as section (section.path)}
							<a href={section.path}>{section.name}</a>
						{/each}
					</cluster-l>
				</nav>
			{/if}
			<cluster-l>
				{#each legal as link (link.path)}
					<a href={link.path}>{link.name}</a>
				{/each}
			</cluster-l>
		</stack-l>
	</center-l>
</footer>

<style>
	footer {
		padding-block: var(--space-6) var(--space-8);
		padding-inline: var(--page-gutter);
		border-block-start: var(--border-thin) solid var(--color-outline-variant);
	}

	/* Centered, because the pages above do not share one column: a
	   ReadingPage is a measure wide and the teaser is a letter beside a
	   card, so a left edge that matched one would miss the other. */
	cluster-l {
		justify-content: center;
		column-gap: var(--space-6);
		color: var(--color-on-surface-muted);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
		letter-spacing: var(--text-meta-tracking);
	}

	a {
		color: var(--color-primary);
	}

	nav a {
		font-size: var(--text-body-size);
	}

	a:focus-visible {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}
</style>
