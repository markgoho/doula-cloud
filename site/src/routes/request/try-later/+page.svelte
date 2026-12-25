<!--
Where the BFF sends a form post it did not take (#3178): more requests than
a limit allows, or a failure of ours. The person goes back and tries again
later, and the browser restores what she typed. Unlisted: noindex, and left
out of sitemap.xml. Copy: docs/copy/request-page.md.
-->
<script lang="ts">
	import ReadingPage from '#lib/components/ReadingPage.svelte';
	import { formatPageTitle } from '#lib/product.js';

	const title = 'Try again later';
</script>

<svelte:head>
	<title>{formatPageTitle(title)}</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<ReadingPage {title}>
	<p>Your request wasn't sent.</p>
	<p>Go back to the page and send it again in an hour. What you typed will still be there.</p>
</ReadingPage>
