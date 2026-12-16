<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { IconName } from '#lib/components/atoms/Icon/manifest.js';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Link from '#lib/components/atoms/Link.svelte';

	/*
	 * A record read on its own, headed by its answer (#3035, #3037; DESIGN.md,
	 * "Status-headed card"): a tinted card, no edge, whose first line is a
	 * soft pill of an icon, the answer in semibold and its day, in the hue a
	 * Badge uses so color is never the only carrier; the name at subheading
	 * size; the figure at heading size with what it is about beside it; the
	 * record's own facts as children; and, only where the record is open to an
	 * act, a footer. Place it in a StatusCardList.
	 */
	interface Properties {
		hue: 'neutral' | 'accent' | 'success' | 'warning' | 'error';
		icon: IconName;
		status: string;
		day?: string;
		title?: string;
		href?: string;
		figure?: string;
		figureNote?: string;
		children?: Snippet;
		foot?: Snippet;
	}

	let { hue, icon, status, day, title, href, figure, figureNote, children, foot }: Properties = $props();
</script>

<li class="card {hue}">
	<p class="band">
		<Icon name={icon} size={20} weight="fill" />
		<span><strong>{status}</strong>{day ? ` ${day}` : ''}</span>
	</p>
	{#if title && href}
		<strong class="name"><Link {href} label={title} /></strong>
	{:else if title}
		<strong class="name">{title}</strong>
	{/if}
	{#if figure}
		<p class="figure-line">
			<span class="figure">{figure}</span>
			{#if figureNote}<span class="quiet">{figureNote}</span>{/if}
		</p>
	{/if}
	{@render children?.()}
	{#if foot}
		<div class="foot">{@render foot()}</div>
	{/if}
</li>

<style>
	@layer components {
		.card {
			display: grid;
			gap: var(--space-3);
			justify-items: start;
			padding: var(--space-5);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
			--ink: var(--color-on-surface-variant);
			--tint: var(--color-surface-container-high);
		}

		.card.accent {
			--ink: var(--color-on-primary-container);
			--tint: var(--color-primary-container);
		}

		.card.success {
			--ink: var(--color-status);
			--tint: var(--color-status-container);
		}

		.card.warning {
			--ink: var(--color-warning);
			--tint: var(--color-warning-container);
		}

		.card.error {
			--ink: var(--color-error);
			--tint: var(--color-error-container);
		}

		.card > :global(*:not(.band)) {
			justify-self: stretch;
		}

		.band {
			display: flex;
			gap: var(--space-2);
			align-items: center;
			margin: 0;
			padding: calc(var(--space-1) / 2) var(--space-3);
			border-radius: var(--radius-pill);
			color: var(--ink);
			background-color: var(--tint);
		}

		.name {
			font-size: var(--text-subheading-size);
			font-weight: var(--font-weight-semibold);
			line-height: 1.2;
			overflow-wrap: anywhere;
		}

		.figure-line {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-2) var(--space-3);
			align-items: baseline;
			margin: 0;
		}

		.figure {
			font-size: var(--text-heading-size);
			font-weight: var(--font-weight-semibold);
			line-height: 1.1;
			font-variant-numeric: tabular-nums;
		}

		.quiet {
			color: var(--color-on-surface-variant);
		}

		.foot {
			padding-block-start: var(--space-2);
		}
	}
</style>
