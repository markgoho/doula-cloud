<!--
@component
The close of a free tool's page: the offer and the button, with no form. The
heading names DoulaCloud, because "it" on a tool's page is the tool.
-->
<script lang="ts">
	import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
	import PageSection from '#lib/components/PageSection.svelte';
	import StartLink from '#lib/components/StartLink.svelte';
	import { PRODUCT_NAME } from '#lib/product.js';

	const price = creditPriceForCopy(versionInForce(TERMS, new Date()));
</script>

<PageSection heading={`Try ${PRODUCT_NAME} on your next three births`}>
	<p>{`You can set up your practice without a credit card. After your first three births, it's ${price} a birth.`}</p>
	<StartLink />
</PageSection>
