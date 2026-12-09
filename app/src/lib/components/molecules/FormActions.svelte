<script lang="ts">
	/*
	 * A form's closing row of acts (#3034): the submit and its Cancel side by
	 * side, wrapping where the container runs out. The Buttons fill a narrow
	 * container by themselves (Button's `fills-narrow`, #2145), so the row
	 * becomes one act to a line only where the container is narrow, and a
	 * wide one never stretches them.
	 */
	import type { Snippet } from 'svelte';

	interface Properties {
		/**
		 * The Buttons, the primary act first.
		 */
		children: Snippet;
	}

	let { children }: Properties = $props();
</script>

<cluster-l space="var(--space-related)">
	{@render children()}
</cluster-l>
