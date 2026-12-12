<!--
/guides (#3255): the index of the guides, the search pages at a top-level
slug. Empty, it is noindexed; see SearchPageIndex.
-->
<script lang="ts">
	import SearchPageIndex from '#lib/components/SearchPageIndex.svelte';
	import { pagesIn, SEARCH_PAGE_SECTIONS } from '#lib/searchPage.js';
	import { searchPages } from '#lib/searchPages.js';
</script>

<SearchPageIndex
	pages={pagesIn('guides', searchPages)}
	title={SEARCH_PAGE_SECTIONS.guides.title}
	path={SEARCH_PAGE_SECTIONS.guides.path}
/>
