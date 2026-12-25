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
	 * The heading holds one action's height, or the shell's first row where the
	 * shell sets one (`--first-row-block-size`), and sits at the row's start,
	 * so it stands at the same y whether the page has an action, none, or
	 * actions stacked taller than the heading. The action wraps under the
	 * heading when the line runs out (ADR-0024).
	 */
	interface Properties {
		title: string;
		actions?: Snippet;
	}

	let { title, actions }: Properties = $props();

	const isInsidePanel = isInPanel();
</script>

<cluster-l space="var(--space-group)" align="start">
	<div class="title">
		<Heading level={isInsidePanel ? 2 : 1} variant={isInsidePanel ? 'section' : 'page'} text={title} />
	</div>
	{#if actions}
		<div class="actions">{@render actions()}</div>
	{/if}
</cluster-l>

<style>
	@layer components {
		.title {
			display: flex;
			align-items: center;
			min-block-size: var(--first-row-block-size, var(--start-button-block-size));
			min-inline-size: 0;
		}

		/* A shell with a taller first row centers the action in it too. */
		.actions {
			align-content: center;
			min-block-size: var(--first-row-block-size, 0);
		}
	}
</style>
