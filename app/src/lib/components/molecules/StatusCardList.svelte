<script lang="ts">
	import type { Snippet } from 'svelte';

	/*
	 * The grid a record's StatusCards stand in (DESIGN.md, "Status-headed
	 * card"): as many columns as the pane holds at the card's least width,
	 * one on a phone.
	 */
	let { children }: { children: Snippet } = $props();
</script>

<ul class="cards">
	{@render children()}
</ul>

<style>
	@layer components {
		.cards {
			display: grid;
			/* tokens:ignore -- the card's least width, so an email address stays on one line. */
			grid-template-columns: repeat(auto-fill, minmax(min(21rem, 100%), 1fr));
			gap: var(--space-4);
			align-items: start;
			margin: 0;
			padding: 0;
			list-style: none;
		}
	}
</style>
