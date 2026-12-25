<!--
/ask (#4578, ADR-0085): the Q&A, for a doula deciding whether to use
DoulaCloud. Every word here is in docs/copy/ask-page.md. Until it opens,
nothing links here, it is noindexed, and sitemap.xml leaves it out.
-->
<script lang="ts">
	import Ask from '#lib/components/Ask.svelte';
	import { formatPageTitle } from '#lib/product.js';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();

	const copy = $derived(data.copy);
</script>

<svelte:head>
	<title>{formatPageTitle(copy.page.title)}</title>
	<meta name="description" content={copy.page.description} />
	<meta name="robots" content="noindex" />
</svelte:head>

<main>
	<Ask {copy} />
</main>

<style>
	/* The part of the window under the header, all of it. */
	main {
		flex: 1;
		min-block-size: 0;
	}
</style>
