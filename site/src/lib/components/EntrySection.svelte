<!--
@component
One headed entry on a marketing page: a rule, the `h2` in the left track
and its text in the right, as a line on a bill has its label and its
amount. The two tracks stack where the column cannot hold both.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Properties {
		heading: string;
		children: Snippet;
	}

	let { heading, children }: Properties = $props();
</script>

<section class="entry">
	<h2>{heading}</h2>
	<stack-l class="body">
		{@render children()}
	</stack-l>
</section>

<style>
	section {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3) var(--space-12);
		padding-block-start: var(--space-6);
		border-block-start: var(--border-thin) solid var(--color-outline-variant);
	}

	h2 {
		flex: 1 1 24rem;
		font-size: var(--text-subheading-size);
		font-weight: var(--text-subheading-weight);
		line-height: var(--text-subheading-leading);
		letter-spacing: var(--text-subheading-tracking);
		text-wrap: balance;
	}

	.body {
		flex: 1.15 1 26rem;
	}
</style>
