<!--
/ask (#4578, ADR-0085): the Q&A, for a doula deciding whether to use
DoulaCloud. Every word here is in docs/copy/ask-page.md. Until it opens,
nothing links here, it is noindexed, and sitemap.xml leaves it out.
-->
<script lang="ts">
	import Ask from '#lib/components/Ask.svelte';
	import ReadingPage from '#lib/components/ReadingPage.svelte';
	import { piecesOf } from '#lib/ask.js';
	import { PRODUCT_NAME } from '#lib/product.js';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();

	const copy = $derived(data.copy);
</script>

<svelte:head>
	<title>{copy.page.title} | {PRODUCT_NAME}</title>
	<meta name="description" content={copy.page.description} />
	<meta name="robots" content="noindex" />
</svelte:head>

<ReadingPage title={copy.page.heading}>
	<p>{copy.page.lead}</p>
	<p class="notice">{copy.page.notice} <a href="/privacy">{copy.page['notice-link']}</a></p>
	<noscript>
		<p>{#each piecesOf(copy.lines['no-script'], []) as piece (piece.text)}{#if piece.href}<a href={piece.href}>{piece.text}</a>{:else}{piece.text}{/if}{/each}</p>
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
