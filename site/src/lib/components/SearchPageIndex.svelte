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
	import { formatPageTitle } from '#lib/product.js';
	import PageCards from '#lib/components/PageCards.svelte';
	import WaysIn from '#lib/components/WaysIn.svelte';
	import {
		pagesIn,
		SEARCH_PAGE_INDEX_PATH,
		SEARCH_PAGE_SECTION_KEYS,
		SEARCH_PAGE_SECTIONS,
		searchPageUrl,
		type SearchPage
	} from '#lib/searchPage.js';
	import { indexStructuredData, structuredDataTag } from '#lib/structuredData.js';

	interface Properties {
		pages: SearchPage[];
		title?: string;
		path?: string;
		// Under a heading per section (#3255), as /resources is.
		isGrouped?: boolean;
	}

	let { pages, title = 'Resources', path = SEARCH_PAGE_INDEX_PATH, isGrouped = false }: Properties = $props();

	const groups = $derived(
		SEARCH_PAGE_SECTION_KEYS.map((key) => ({ section: SEARCH_PAGE_SECTIONS[key], pages: pagesIn(key, pages) })).filter(
			(group) => group.pages.length > 0
		)
	);

	const updated = $derived(pages.map((page) => page.updated).toSorted((a, b) => b.localeCompare(a))[0]);
	const structuredData = $derived(structuredDataTag(indexStructuredData({ path, title, updated })));

	// In a template string, because Svelte gives a bare {tabTitle} a `?? ''` branch that no title reaches.
	const tabTitle = $derived(formatPageTitle(title));
</script>

<svelte:head>
	<title>{`${tabTitle}`}</title>
	<link rel="canonical" href={searchPageUrl(path)} />
	<meta name="robots" content={pages.length === 0 ? 'noindex, nofollow' : 'index, follow'} />
	{#if pages.length > 0}
		<!-- eslint-disable-next-line svelte/no-at-html-tags -- serializeForScript escapes every "<" -->
		{@html structuredData}
	{/if}
</svelte:head>

<ReadingPage {title} {updated}>
	{#if isGrouped}
		{#each groups as group (group.section.path)}
			<section class="stack-l">
				<h2><a href={group.section.path}>{group.section.name}</a></h2>
				<PageCards pages={group.pages} hasKind={false} />
			</section>
		{/each}
	{:else}
		<PageCards {pages} hasKind={false} />
	{/if}
	<WaysIn page={path} isPlain />
</ReadingPage>
