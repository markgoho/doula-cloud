<!--
@component
The index of the search pages (#3082): a heading and a link to each page
with its description, for a crawler and a reader who start from the footer.

With no pages it is noindexed, and the footer does not link it and the
sitemap does not list it; once there is one page it is indexable, listed
and linked.
-->
<script lang="ts">
	import ReadingPage from '#lib/components/ReadingPage.svelte';
	import { PRODUCT_NAME } from '#lib/product.js';
	import { SEARCH_PAGE_INDEX_PATH, searchPageUrl, type SearchPage } from '#lib/searchPage.js';

	interface Properties {
		pages: SearchPage[];
	}

	let { pages }: Properties = $props();

	const title = 'Resources';
	const documentTitle = `${title} | ${PRODUCT_NAME}`;
	const updated = $derived(pages.map((page) => page.updated).toSorted((a, b) => b.localeCompare(a))[0]);
</script>

<svelte:head>
	<title>{documentTitle}</title>
	<link rel="canonical" href={searchPageUrl(SEARCH_PAGE_INDEX_PATH)} />
	<meta name="robots" content={pages.length === 0 ? 'noindex, nofollow' : 'index, follow'} />
</svelte:head>

<ReadingPage {title} {updated} markLinksHome>
	<ul>
		{#each pages as page (page.path)}
			<li>
				<stack-l>
					<a href={page.path}>{page.title}</a>
					<p>{page.description}</p>
				</stack-l>
			</li>
		{/each}
	</ul>
</ReadingPage>

<style>
	ul {
		list-style: none;
		padding: 0;
		display: grid;
		gap: var(--space-6);
	}
</style>
