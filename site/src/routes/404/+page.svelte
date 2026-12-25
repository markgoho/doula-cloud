<!--
The site's own "Page not found" (#3070). Prerendered to 404.html, which
Firebase Hosting serves, with a 404 status, for any path with no file. It
is also a real route at /404, which is why it is noindexed and why
/404 is not in the sitemap. Copy: docs/copy/not-found-page.md.
-->
<script lang="ts">
	import ReadingPage from '#lib/components/ReadingPage.svelte';
	import { formatPageTitle } from '#lib/product.js';

	const title = 'Page not found';
</script>

<svelte:head>
	<title>{formatPageTitle(title)}</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<ReadingPage {title}>
	<p>You can go to the <a href="/">home page</a> or to <a href="/resources">resources</a>.</p>
	<p>You can also <a href="/ask">ask a question about DoulaCloud</a>, or email me at <a href="mailto:hello@doula.cloud">hello@doula.cloud</a>.</p>
</ReadingPage>
