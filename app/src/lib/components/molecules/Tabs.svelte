<script lang="ts">
	/*
	 * The parts of one page, one shown at a time: a row of names on a
	 * hairline, the shown one underlined. Each is a link with its own
	 * address, so it can be copied, opened in a new tab and gone Back to,
	 * and the row is a `nav`, never `role="tablist"`. A question a form asks
	 * is `RadioGroup`, whose track looks different on purpose.
	 */
	import Link from '#lib/components/atoms/Link.svelte';
	import type { Properties } from './Tabs.types.js';

	let { label, tabs }: Properties = $props();
</script>

<nav aria-label={label}>
	<ul>
		{#each tabs as tab (tab.href)}
			<li><Link href={tab.href} label={tab.label} variant="tab" current={tab.current} onClick={tab.onClick} /></li>
		{/each}
	</ul>
</nav>

<style>
	@layer components {
		/* Names that run out of room take a second line: a row that scrolls
		   sideways hides the ones past its edge. */
		ul {
			display: flex;
			flex-wrap: wrap;
			gap: 0 var(--space-5);
			margin: 0;
			padding: 0;
			border-block-end: var(--border-thin) solid var(--color-outline-variant);
			list-style: none;
		}

		/* Pulled down so the mark sits on the hairline, not above it. */
		li {
			display: flex;
			min-inline-size: 0;
			margin-block-end: calc(-1 * var(--border-thin));
		}
	}
</style>
