<!--
@component
One headed section of a ReadingPage: an `h2` and the paragraphs under it,
spaced as a default stack so the heading sits closer to its own text
than to the section before it.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Properties {
		heading: string;
		// An address for an in-page link to the section.
		id?: string;
		children: Snippet;
	}

	let { heading, id, children }: Properties = $props();
</script>

<section {id} class="stack-l">
	<h2>{heading}</h2>
	{@render children()}
</section>

<style>
	h2 {
		font-size: var(--text-heading-size);
		font-weight: var(--text-heading-weight);
		line-height: var(--text-heading-leading);
		letter-spacing: var(--text-heading-tracking);
	}
</style>
