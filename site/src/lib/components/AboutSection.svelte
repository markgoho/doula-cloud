<!--
@component
What DoulaCloud is, on a page that is about something else: the post's intro
from docs/marketing/message.md, word for word, and the signup link.
-->
<script lang="ts">
	import PageSection from '#lib/components/PageSection.svelte';
	import StartLink from '#lib/components/StartLink.svelte';
	import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
	import { PRODUCT_NAME } from '#lib/product.js';

	const price = creditPriceForCopy(versionInForce(TERMS, new Date()));
</script>

<PageSection heading={`About ${PRODUCT_NAME}`}>
	<p>{`I'm Mark, and I built ${PRODUCT_NAME}, software for running a doula practice. ${price} for each birth you take on. Your first three are free. If you don't take on anyone in a month, you won't be charged.`}</p>
	<StartLink />
</PageSection>
