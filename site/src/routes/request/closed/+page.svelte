<!--
Where the BFF sends a form post it refused because the link is gone
(#3178): an unknown slug, a link its Practice turned off, or a Practice in
its deletion window. It is at the site root because an unknown slug has no
/p/<slug>/ page to hold it. Nothing was stored. Unlisted: noindex, and left
out of sitemap.xml. Copy: docs/copy/request-page.md.
-->
<script lang="ts">
	import ReadingPage from '#lib/components/ReadingPage.svelte';
	import { formatPageTitle } from '#lib/product.js';

	const title = "This page isn't taking requests";
</script>

<svelte:head>
	<title>{formatPageTitle(title)}</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<ReadingPage {title}>
	<p>Your request wasn't sent, and nothing you typed was kept.</p>
	<p>To reach the practice, use the contact details on its own website.</p>
</ReadingPage>
