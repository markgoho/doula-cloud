<!--
/compare (#3070): the index of the comparison pages, so a reader who trims
a comparison's address back to /compare lands on a page. Empty, it is
noindexed; see SearchPageIndex.
-->
<script lang="ts">
	import SearchPageIndex from '#lib/components/SearchPageIndex.svelte';
	import { pagesUnder, SEARCH_PAGE_SECTIONS } from '#lib/searchPage.js';
	import { searchPages } from '#lib/searchPages.js';
</script>

<SearchPageIndex
	pages={pagesUnder(SEARCH_PAGE_SECTIONS.compare.path, searchPages)}
	title={SEARCH_PAGE_SECTIONS.compare.title}
	path={SEARCH_PAGE_SECTIONS.compare.path}
/>
