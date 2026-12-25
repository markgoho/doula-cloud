<!--
/ask (#4578, ADR-0085): the Q&A, for a doula deciding whether to use
DoulaCloud. Every word here is in docs/copy/ask-page.md.
-->
<script lang="ts">
	import Ask from '#lib/components/Ask.svelte';
	import { formatPageTitle, SITE_ORIGIN } from '#lib/product.js';
	import { plainPageStructuredData, structuredDataTag } from '#lib/structuredData.js';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();

	const copy = $derived(data.copy);
	const structuredData = $derived(
		structuredDataTag(plainPageStructuredData({ path: '/ask', title: copy.page.title, description: copy.page.description }))
	);
</script>

<svelte:head>
	<title>{formatPageTitle(copy.page.title)}</title>
	<meta name="description" content={copy.page.description} />
	<link rel="canonical" href="{SITE_ORIGIN}/ask" />
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- serializeForScript escapes every "<" -->
	{@html structuredData}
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
