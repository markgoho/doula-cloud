<script lang="ts">
	import type { Snippet } from 'svelte';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import type { IconName } from '#lib/components/atoms/Icon/manifest.js';

	interface Properties {
		title: string;
		badge?: { label: string; variant: 'success' | 'warning' | 'error' | 'neutral' | 'accent' };
		line?: string;
		icon: IconName;
		children?: Snippet;
	}

	let { title, badge, line, icon, children }: Properties = $props();

	const uid = $props.id();
</script>

<article class="card" aria-labelledby="{uid}-title"><!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
<div class="body">
	<div class="head">
		<span class="tile" aria-hidden="true"><Icon name={icon} size={28} /></span>
		<div class="name">
			<div class="title-line">
				<Heading level={3} variant="card" text={title} id="{uid}-title" />
				{#if badge}<Badge label={badge.label} variant={badge.variant} />{/if}
			</div>
			{#if line}<span class="line">{line}</span>{/if}
		</div>
	</div>
	{#if children}
		<div class="more">{@render children()}</div>
	{/if}
</div>
</article>

<style>
	@layer components {
		.card {
			display: grid;
			min-inline-size: 0;
			padding: var(--space-6);
			border-radius: var(--radius-panel);
			background-color: var(--color-surface-container);
		}

		.body {
			display: grid;
			font-size: var(--text-body-size);
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-5) var(--space-8);
		}

		.head {
			display: grid;
			grid-template-columns: auto minmax(0, 1fr);
			gap: var(--space-4);
			align-items: center;
		}

		.tile {
			display: inline-flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			inline-size: var(--avatar-size-xl);
			block-size: var(--avatar-size-xl);
			overflow: hidden;
			border-radius: var(--radius-card);
			background-color: var(--color-surface-bright);
			color: var(--color-on-surface-variant);
		}

		.name {
			display: grid;
			gap: var(--space-1);
			min-inline-size: 0;
		}

		.title-line {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-1) var(--space-3);
		}

		.line {
			color: var(--color-on-surface-variant);
		}

		.more {
			display: grid;
			gap: var(--space-3);
			justify-items: start;
		}

	}
</style>
