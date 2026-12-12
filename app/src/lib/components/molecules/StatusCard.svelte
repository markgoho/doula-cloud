<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { IconName } from '#lib/components/atoms/Icon/manifest.js';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Link from '#lib/components/atoms/Link.svelte';

	/*
	 * A record read on its own, headed by its answer (#3035, #3037; DESIGN.md,
	 * "Status-headed card"): a strip with an icon, the answer in semibold and
	 * its day, tinted from the hue a Badge uses so color is never the only
	 * carrier; the name at subheading size; the figure at heading size with
	 * what it is about beside it; the record's own facts as children; and,
	 * only where the record is open to an act, a ruled footer. Place it in a
	 * StatusCardList.
	 */
	interface Properties {
		hue: 'neutral' | 'info' | 'success' | 'error';
		icon: IconName;
		status: string;
		day?: string;
		title: string;
		href?: string;
		figure?: string;
		figureNote?: string;
		children?: Snippet;
		foot?: Snippet;
	}

	let { hue, icon, status, day, title, href, figure, figureNote, children, foot }: Properties = $props();

	const isUnbroken = $derived(!/\s/.test(title));
</script>

<li class="card {hue}">
	<p class="band">
		<Icon name={icon} size={20} />
		<span><strong>{status}</strong>{day ? ` ${day}` : ''}</span>
	</p>
	<div class="body">
		{#if href}
			<strong class="name"><Link {href} label={title} /></strong>
		{:else}
			<strong class="name" class:unbroken={isUnbroken} title={isUnbroken ? title : undefined}>{title}</strong>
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
	</div>
</li>

<style>
	@layer components {
		.card {
			display: grid;
			overflow: hidden;
			border: var(--border-thin) solid var(--color-outline-variant);
			border-radius: var(--radius);
			--hue: var(--color-neutral);
		}

		.card.info {
			--hue: var(--color-info);
		}

		.card.success {
			--hue: var(--color-status);
		}

		.card.error {
			--hue: var(--color-error);
		}

		.band {
			display: flex;
			gap: var(--space-2);
			align-items: flex-start;
			margin: 0;
			padding: var(--space-2) var(--space-4);
			color: color-mix(in oklab, var(--hue) 78%, var(--color-on-surface));
			background-color: color-mix(in oklab, var(--hue) 20%, var(--color-surface-bright));
		}

		.body {
			display: grid;
			gap: var(--space-3);
			padding: var(--space-4);
		}

		.name {
			font-size: var(--text-subheading-size);
			font-weight: var(--font-weight-semibold);
			line-height: 1.2;
			overflow-wrap: anywhere;
		}

		.name.unbroken {
			overflow: hidden;
			white-space: nowrap;
			text-overflow: ellipsis;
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
			padding-block-start: var(--space-3);
			border-block-start: var(--border-thin) solid var(--color-outline-variant);
		}
	}
</style>
