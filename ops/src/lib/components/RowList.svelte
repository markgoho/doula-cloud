<!-- A full-width list of rows. On the way back from one, that row takes the focus. -->
<script lang="ts" generics="Item extends { id: string }">
	import type { Snippet } from 'svelte';
	import { returnFocusTo } from '../returnFocus.ts';

	let {
		items,
		row,
		returnedTo,
		isBusy = false
	}: {
		items: readonly Item[];
		row: Snippet<[Item]>;
		/**
		The address of the row just left.
		*/
		returnedTo?: string;
		isBusy?: boolean;
	} = $props();
</script>

<ul aria-busy={isBusy} {@attach returnFocusTo(returnedTo)}>
	{#each items as item (item.id)}
		<li>{@render row(item)}</li>
	{/each}
</ul>

<style>
	@layer components {
		ul {
			display: flex;
			flex-direction: column;
			gap: var(--space-1);
			/* A row's own padding, so its words line up with the title. */
			margin: 0 calc(-1 * var(--space-3));
			padding: 0;
			list-style: none;
		}
	}
</style>
