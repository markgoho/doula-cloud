<!--
@component
The frame every search page sits in (#3082, ADR-0069): a ReadingPage with
the site mark linking home above it, the page's own canonical address, an
explicit `index, follow`, and, when the page states a fact from outside, a
sources block that says where each was read and on what day.

It takes the page's definition (`defineSearchPage`, in the `search.ts`
beside the page), so the title, description, canonical and "last updated"
are the same ones the sitemap lists.

A page that explains or sells DoulaCloud passes `pitch`, and is drawn as
/pricing is (ADR-0072): a tinted first panel, then its sections as cards
(`EntrySection`). Without it the page is a ReadingPage.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import EntrySection from '#lib/components/EntrySection.svelte';
	import MarketingPage from '#lib/components/MarketingPage.svelte';
	import PageCards from '#lib/components/PageCards.svelte';
	import ReadingPage from '#lib/components/ReadingPage.svelte';
	import { formatUpdated } from '#lib/practicePage.js';
	import { formatPageTitle } from '#lib/product.js';
	import { searchPageUrl, sectionOf, type SearchPage } from '#lib/searchPage.js';
	import { searchPages } from '#lib/searchPages.js';
	import { searchPageStructuredData, structuredDataTag } from '#lib/structuredData.js';

	interface Properties {
		page: SearchPage;
		// False for a page that is built but kept out of search, such as a
		// place whose bills only mention doulas in passing (#3242).
		isIndexed?: boolean;
		children: Snippet;
		// The opening text, beside the title in the tinted first panel.
		pitch?: Snippet;
		// What stands beside the pitch in that panel, such as the receipt.
		aside?: Snippet;
		// The site's search pages, which a related path is looked up in.
		pages?: SearchPage[];
		// The pages between this one's section and itself, for its
		// breadcrumb data (#4336).
		parents?: SearchPage[];
	}

	let { page, isIndexed = true, children, pitch, aside, pages = searchPages, parents = [] }: Properties = $props();

	const related = $derived(
		(page.related ?? []).flatMap((path) => pages.filter((candidate) => candidate.path === path))
	);

	// A comparison page sends no referrer to a page it cites (#4247, ADR-0069).
	const sourceLinkType = $derived(sectionOf(page.path) === 'compare' ? 'noreferrer' : undefined);
	const structuredData = $derived(structuredDataTag(searchPageStructuredData(page, parents)));
	const updated = $derived(formatUpdated(page.updated));
	const description = $derived(page.description.trim());
	const sources = $derived(
		(page.sources ?? []).map((source) => {
			const url = new URL(source.url);
			const name = `${source.title} (${url.host})`;
			return { href: source.url, name, date: formatUpdated(source.checked) };
		})
	);

	// In a template string, because Svelte gives a bare {tabTitle} a `?? ''` branch that no title reaches.
	const tabTitle = $derived(formatPageTitle(page.title));
</script>

<svelte:head>
	<title>{`${tabTitle}`}</title>
	<meta name="description" content={description} />
	<meta name="robots" content={isIndexed ? 'index, follow' : 'noindex, follow'} />
	<link rel="canonical" href={searchPageUrl(page.path)} />
	{#if isIndexed}
		<!-- eslint-disable-next-line svelte/no-at-html-tags -- serializeForScript escapes every "<" -->
		{@html structuredData}
	{/if}
</svelte:head>

{#snippet sourceList()}
	<ul>
		{#each sources as source (source.href)}
			<li>
				<a href={source.href} rel={sourceLinkType}>{source.name}</a>
				Checked on <time datetime={source.date.datetime}>{source.date.text}</time>.
			</li>
		{/each}
	</ul>
{/snippet}

{#snippet readNext()}
	{#if related.length > 0}
		<section class="stack-l" class:is-wide={pitch}>
			<h2>Read next</h2>
			<PageCards pages={related} />
		</section>
	{/if}
{/snippet}

{#if pitch}
	<MarketingPage>
		<section class="first">
			<stack-l class="pitch">
				<h1>{page.headline ?? page.title}</h1>
				{@render pitch()}
			</stack-l>
			{#if aside}
				<div class="bill">{@render aside()}</div>
			{/if}
		</section>
		{@render children()}
		{#if sources.length > 0}
			<EntrySection heading="Sources">{@render sourceList()}</EntrySection>
		{/if}
		{@render readNext()}
		<p class="updated">Last updated <time datetime={updated.datetime}>{updated.text}</time>.</p>
	</MarketingPage>
{:else}
	<ReadingPage title={page.title} titleLead={page.titleLead} updated={page.updated}>
		{@render children()}
		{#if sources.length > 0}
			<section class="stack-l">
				<h2>Sources</h2>
				{@render sourceList()}
			</section>
		{/if}
		{@render readNext()}
	</ReadingPage>
{/if}

<style>
	h2 {
		font-size: var(--text-heading-size);
		font-weight: var(--text-heading-weight);
		line-height: var(--text-heading-leading);
		letter-spacing: var(--text-heading-tracking);
	}

	ul {
		list-style: none;
		padding: 0;
	}

	li {
		overflow-wrap: anywhere;
	}

	/* The cards share the panels' two edges. */
	.is-wide {
		--page-measure: none;
	}

	.updated {
		color: var(--color-on-surface-muted);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
		letter-spacing: var(--text-meta-tracking);
	}
</style>
