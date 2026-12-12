<!--
/resources (#3082): every search page, grouped by section (#3255). Empty, it is noindexed; see SearchPageIndex.
-->
<script lang="ts">
	import SearchPageIndex from '#lib/components/SearchPageIndex.svelte';
	import { searchPages } from '#lib/searchPages.js';
</script>

<SearchPageIndex pages={searchPages} isGrouped />
