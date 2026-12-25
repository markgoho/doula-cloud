<!--
/ask (#4578, ADR-0085): the Q&A, for a doula deciding whether to use
DoulaCloud. Every word here is in docs/copy/ask-page.md. Until it opens,
nothing links here, it is noindexed, and sitemap.xml leaves it out.
-->
<script lang="ts">
	import Ask from '#lib/components/Ask.svelte';
	import LinkedWords from '#lib/components/LinkedWords.svelte';
	import ReadingPage from '#lib/components/ReadingPage.svelte';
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

<ReadingPage title={copy.page.heading}>
	<p>{copy.page.lead}</p>
	<p class="notice">{copy.page.notice} <a href="/privacy">{copy.page['notice-link']}</a></p>
	<noscript>
		<p><LinkedWords words={copy.lines['no-script']} pages={[]} /></p>
	</noscript>
	<Ask {copy} />
</ReadingPage>

<style>
	.notice {
		color: var(--color-on-surface-variant);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
	}
</style>
