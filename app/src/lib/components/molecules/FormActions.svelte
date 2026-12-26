<script lang="ts">
	/*
	 * A form's closing row of acts (#3034): the submit and its Cancel side by
	 * side, wrapping where the container runs out. The Buttons fill a narrow
	 * container by themselves (Button's `fills-narrow`, #2145), so the row
	 * becomes one act to a line only where the container is narrow, and a
	 * wide one never stretches them.
	 *
	 * On a page of its own, Cancel goes to the screen the page was opened
	 * from (the founder, 2026-12-25). Going there is all it does, so it is a
	 * link, drawn as the secondary Button is.
	 */
	import type { Snippet } from 'svelte';
	import Link from '#lib/components/atoms/Link.svelte';

	interface Properties {
		/**
		 * The Buttons, the primary act first.
		 */
		children: Snippet;
		/**
		 * The screen the page was opened from, which draws a Cancel to it
		 * after the Buttons. A form that opens in place passes its own
		 * Cancel Button instead.
		 */
		cancelHref?: string;
	}

	let { children, cancelHref }: Properties = $props();
</script>

<cluster-l space="var(--space-related)" align={cancelHref ? 'end' : undefined}>
	{@render children()}
	{#if cancelHref}
		<div class="cancel"><Link href={cancelHref} label="Cancel" variant="outline" /></div>
	{/if}
</cluster-l>

<style>
	@layer components {
		/* Fills a narrow container, as the Button beside it does. */
		.cancel {
			display: grid;
			inline-size: 100%;
		}

		@container (min-width: 38rem) {
			.cancel {
				inline-size: auto;
			}
		}
	}
</style>
