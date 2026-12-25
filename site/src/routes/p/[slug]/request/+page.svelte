<!--
A Practice's request page (#3178), at doula.cloud/p/<slug>/request: the
public form behind the link a Practice puts on its own website (ADR-0070).

Indexable and self-canonical, and in the sitemap, on the founder's ruling
of 2026-12-11: the link is the reason the feature exists, and a link that
points at a noindex page is likely to lose its value. The page and the
outcome pages after it are the only parts of the request link a family
sees. Copy: docs/copy/request-page.md.

`data-request-link-page` is what the app's probe (#3174) looks for. A
status code alone would not do, for the reason the Practice page's marker
gives. The same string is sitebuild.RequestPageMarker in
api/internal/sitebuild/http.go; it sits on <main>, near the top of the
document, because the probe reads only the first 64 KB.

Every value she typed is printed with `{...}`, never `{@html}`.
-->
<script lang="ts">
	import ReadingPage from '#lib/components/ReadingPage.svelte';
	import RequestForm from '#lib/components/RequestForm.svelte';
	import { PRODUCT_NAME, SITE_ORIGIN } from '#lib/product.js';
	import { requestPagePath, requestPageTitle } from '#lib/requestLink.js';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();
	const link = $derived(data.link);
	const title = $derived(requestPageTitle(link.name));
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content="Send {link.name} your name and an email address, and a message if you like." />
	<link rel="canonical" href="{SITE_ORIGIN}{requestPagePath(link.slug)}" />
</svelte:head>

<ReadingPage title="Request a consultation with {link.name}" mainAttributes={{ 'data-request-link-page': '' }}>
	<RequestForm slug={link.slug} name={link.name} navigate={(path) => location.assign(path)} />

	<p class="credit">
		Published with <a href="{SITE_ORIGIN}/?utm_source=request-page&utm_medium=credit">{PRODUCT_NAME}</a>.
	</p>
</ReadingPage>

<style>
	.credit {
		color: var(--color-on-surface-muted);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
		letter-spacing: var(--text-meta-tracking);
	}
</style>
