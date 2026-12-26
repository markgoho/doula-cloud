<!--
@component
The close of a page drawn as cards: the tinted panel again, with the ask on
one side and the button on the other. The words are the same on every page
(docs/copy/home-page.md, "The panel at the foot of a page"); `children` is
what one page adds under them.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import StartLink from '#lib/components/StartLink.svelte';

	interface Properties {
		// What the reader sets up: a practice, or on the agency page an agency.
		business?: 'practice' | 'agency';
		// The postpartum page names families, since its reader may take on no births.
		heading?: string;
		children?: Snippet;
	}

	let { business = 'practice', heading = 'Try it on your next three births', children }: Properties = $props();
</script>

<section class="first">
	<stack-l class="pitch">
		<h2>{heading}</h2>
		<p class="lead">
			{`You can set up your ${business} without a credit card. Then add your next client.`}
		</p>
		{@render children?.()}
	</stack-l>
	<StartLink />
</section>

<style>
	h2 {
		font-size: var(--text-heading-size);
		font-weight: var(--text-heading-weight);
		line-height: var(--text-heading-leading);
		letter-spacing: var(--text-heading-tracking);
	}
</style>
