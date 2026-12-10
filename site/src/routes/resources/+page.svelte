<!--
/resources (#3082): the index of the search pages, found from the footer
once there is a page to list. Empty, it is noindexed; see SearchPageIndex.
-->
<script lang="ts">
	import SearchPageIndex from '#lib/components/SearchPageIndex.svelte';
	import { searchPages } from '#lib/searchPages.js';
</script>

<SearchPageIndex pages={searchPages} />
