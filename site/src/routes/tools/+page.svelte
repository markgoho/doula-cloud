<!--
/tools (#3070): the index of the free tools, so a reader who trims a tool's
address back to /tools lands on a page. Empty, it is noindexed; see
SearchPageIndex.
-->
<script lang="ts">
	import SearchPageIndex from '#lib/components/SearchPageIndex.svelte';
	import { pagesIn, SEARCH_PAGE_SECTIONS } from '#lib/searchPage.js';
	import { searchPages } from '#lib/searchPages.js';
</script>

<SearchPageIndex
	pages={pagesIn('tools', searchPages)}
	title={SEARCH_PAGE_SECTIONS.tools.title}
	path={SEARCH_PAGE_SECTIONS.tools.path}
/>
