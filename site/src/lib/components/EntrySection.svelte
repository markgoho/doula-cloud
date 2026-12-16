<!--
@component
One headed entry on a marketing page: the `h2` in the left track and its
text in the right, as a line on a bill has its label and its amount. The
two tracks stack where the column cannot hold both.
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
		padding: var(--space-6) clamp(var(--space-4), 4cqi, var(--space-10));
		border-radius: var(--radius-card);
		background-color: var(--color-surface-bright);
	}

	h2 {
		flex: 1 1 20rem;
		font-size: var(--text-heading-size);
		font-weight: var(--text-heading-weight);
		line-height: var(--text-heading-leading);
		letter-spacing: var(--text-heading-tracking);
		text-wrap: balance;
	}

	.body {
		flex: 1.4 1 26rem;
	}
</style>
