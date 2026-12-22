<!--
The two sections that close a place's page and a bill's page (#3242,
#3256): where the data comes from, and what DoulaCloud is.
-->
<script lang="ts">
	import AboutSection from '#lib/components/AboutSection.svelte';
	import PageSection from '#lib/components/PageSection.svelte';
	import type { Snapshot } from '#lib/legislation.js';
	import Credit from './Credit.svelte';

	let { source }: { source: Snapshot['source'] } = $props();
</script>

<PageSection heading="Where this comes from">
	<p>
		The last action comes from the legislature's own record. If something here disagrees with the
		legislature's page, the legislature's page is right. Please
		<a href="mailto:hello@doula.cloud">email me</a> when you see that.
	</p>
	<Credit {source} />
</PageSection>

<AboutSection />
