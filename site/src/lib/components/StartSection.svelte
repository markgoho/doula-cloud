<!--
@component
The close of a search page: the home page's last section, word for word.
-->
<script lang="ts">
	import PageSection from '#lib/components/PageSection.svelte';
	import StartLink from '#lib/components/StartLink.svelte';
	import { PRODUCT_NAME } from '#lib/product.js';
</script>

<PageSection heading="Set up your practice">
	<p>{`You don't need a card, and your first three clients are free. ${PRODUCT_NAME} is for practices in the United States.`}</p>
	<StartLink />
</PageSection>
