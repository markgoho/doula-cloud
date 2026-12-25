<!--
The page a family lands on after a request is sent (#3178), at
doula.cloud/p/<slug>/request/sent. The BFF's 303 sends a post made with
JavaScript off here, and the form moves there after a post made with it
on. The person who sent the request has no screen to be returned to, so
this is the confirmation (ADR-0070). It promises no response time, because
the product cannot keep one for the Practice.

Unlisted: noindex, and left out of sitemap.xml. Copy: docs/copy/request-page.md.
-->
<script lang="ts">
	import ReadingPage from '#lib/components/ReadingPage.svelte';
	import { formatPageTitle, PRODUCT_NAME } from '#lib/product.js';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();
	const link = $derived(data.link);
	const title = 'Request sent';
</script>

<svelte:head>
	<title>{formatPageTitle(title, { serviceName: link.name })}</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<ReadingPage {title}>
	<p>{link.name} has your request.</p>
	<p>A person at the practice will reply by email, or by phone if you gave a number.</p>
	<p>{PRODUCT_NAME} hasn't sent you an email.</p>
	<p>If {link.name} doesn't add you as a client, your request is deleted 90 days from today.</p>
</ReadingPage>
