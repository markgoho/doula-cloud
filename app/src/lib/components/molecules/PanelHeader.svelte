<script lang="ts">
	import type { Snippet } from 'svelte';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import type { IconName } from '#lib/components/atoms/Icon/manifest.js';

	/*
	 * What heads a two-layer page's panel (ADR-0077): an Avatar or a toned
	 * icon, the name as the heading, one muted line under it, a Badge beside
	 * the name where the item has a state, and the actions that belong to the
	 * header. The heading is level 2: the page's own heading is the Template's
	 * level 1. The line is a fact, never a sentence.
	 */
	interface Properties {
		name: string;
		line?: string;
		badge?: { label: string; variant: 'success' | 'warning' | 'error' | 'neutral' | 'accent'; icon?: IconName };
		/**
		An Avatar or an IconCircle, large; left out where the name stands alone, as a Practice does.
		*/
		lead?: Snippet;
		actions?: Snippet;
		/**
		Takes focus as the panel shows a new item, so a keyboard or screen reader
		user is told the choice changed.
		*/
		isFocusedOnAppear?: boolean;
	}

	let { name, line, badge, lead, actions, isFocusedOnAppear = false }: Properties = $props();
</script>

<div class="header">
	{#if lead}<div class="lead">{@render lead()}</div>{/if}
	<div class="who">
		<div class="name">
			<Heading level={2} variant="section" text={name} focusOnAppearing={isFocusedOnAppear} />
			{#if badge}<Badge label={badge.label} variant={badge.variant} icon={badge.icon} />{/if}
		</div>
		{#if line}<p class="line">{line}</p>{/if}
	</div>
	{#if actions}<div class="actions">{@render actions()}</div>{/if}
</div>

<style>
	@layer components {
		.header {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-3) var(--space-4);
		}

		.lead {
			display: inline-flex;
			flex: none;
		}

		/* As tall as the shell's first row, so the name lines up with the page's
		   heading and the logo beside it, with or without a lead or actions. */
		.who {
			align-content: center;
			min-block-size: var(--first-row-block-size, 0);
			min-inline-size: 0;
		}

		.name {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-1) var(--space-3);
		}

		.line {
			margin: 0;
			color: var(--color-on-surface-muted);
			line-height: var(--text-label-leading);
		}

		.actions {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-2);
		}
	}
</style>
