<!--
The hub before the first weekly snapshot exists (#3242), as in a pull
request's build: it says so and is noindexed.
-->
<script lang="ts">
	import ReadingPage from '#lib/components/ReadingPage.svelte';
	import { PRODUCT_NAME } from '#lib/product.js';

	let { title }: { title: string } = $props();
</script>

<svelte:head>
	<title>{`${title} | ${PRODUCT_NAME}`}</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<ReadingPage {title} markLinksHome>
	<p>The first weekly check hasn't run yet, so there are no bills to show.</p>
</ReadingPage>
