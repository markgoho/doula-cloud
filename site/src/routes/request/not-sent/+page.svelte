<!--
Where the BFF sends a form post it refused for what was in it (#3178): a
field left out or over its length, or a body it could not read. The person
goes back, and the browser restores what she typed. Unlisted: noindex, and
left out of sitemap.xml. Copy: docs/copy/request-page.md.
-->
<script lang="ts">
	import ReadingPage from '#lib/components/ReadingPage.svelte';
	import { formatPageTitle } from '#lib/product.js';

	const title = "Your request wasn't sent";
</script>

<svelte:head>
	<title>{formatPageTitle(title)}</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<ReadingPage {title}>
	<p>Go back to the page and check that you gave your name and an email address in the right format.</p>
	<p>Your message can be up to 1,000 characters. What you typed will still be there.</p>
</ReadingPage>
