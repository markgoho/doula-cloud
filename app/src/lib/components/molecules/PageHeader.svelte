<script lang="ts">
	import type { Snippet } from 'svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import { isInPanel } from '#lib/panelContext.js';

	/*
	 * The row a Staff nav page starts with (ADR-0077): the page's <h1> and,
	 * beside it, the one action the page is for. Every page the nav points to
	 * draws this row from the same place, so the heading does not move as a
	 * person goes from one nav item to the next.
	 *
	 * The heading holds one action's height and sits at the row's start,
	 * so it stands at the same y whether the page has an action, none, or
	 * actions stacked taller than the heading. The action wraps under the
	 * heading when the line runs out (ADR-0024).
	 */
	interface Properties {
		title: string;
		actions?: Snippet;
		/**
		 * What sits at the line's far end, such as a list's search; it wraps
		 * under the title when the line runs out.
		 */
		trailing?: Snippet;
	}

	let { title, actions, trailing }: Properties = $props();

	const isInsidePanel = isInPanel();
</script>

<cluster-l space="var(--space-group)" align="start">
	<div class="title">
		<Heading level={isInsidePanel ? 2 : 1} variant={isInsidePanel ? 'section' : 'page'} text={title} />
	</div>
	{#if actions}
		<div class="actions">{@render actions()}</div>
	{/if}
	{#if trailing}
		<div class="trailing">{@render trailing()}</div>
	{/if}
</cluster-l>

<style>
	@layer components {
		.trailing {
			flex: 1 1 calc(14 * var(--digit-width));
			max-inline-size: max(calc(26 * var(--digit-width)), calc((52 * var(--digit-width) - 100%) * 999));
			margin-inline-start: auto;
			min-inline-size: 0;
		}

		.trailing:not(:has(*)) {
			display: none;
		}

		.title {
			display: flex;
			align-items: center;
			min-block-size: var(--start-button-block-size);
			min-inline-size: 0;
		}
	}
</style>
