<!--
@component
An index of search pages (#3082): a heading and a link to each page with
its description, for a crawler and a reader who start from the footer. It
is /resources by default; /tools and /compare (#3070) give it their own
title, path and pages.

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
		title?: string;
		path?: string;
	}

	let { pages, title = 'Resources', path = SEARCH_PAGE_INDEX_PATH }: Properties = $props();

	const updated = $derived(pages.map((page) => page.updated).toSorted((a, b) => b.localeCompare(a))[0]);
</script>

<svelte:head>
	<title>{`${title} | ${PRODUCT_NAME}`}</title>
	<link rel="canonical" href={searchPageUrl(path)} />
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
