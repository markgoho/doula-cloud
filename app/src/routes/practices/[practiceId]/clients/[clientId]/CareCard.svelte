<script lang="ts">
	import type { Snippet } from 'svelte';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import type { IconName } from '#lib/components/atoms/Icon/manifest.js';
	import Link from '#lib/components/atoms/Link.svelte';
	import type { CareFact } from './clientSections.js';

	interface Properties {
		title: string;
		/**
		 * Opens the piece of care: the title becomes the link and is stretched
		 * over the card.
		 */
		href?: string;
		badge?: { label: string; variant: 'success' | 'warning' | 'error' | 'neutral' | 'accent' };
		line?: string;
		due?: { month: string; day: number; datetime: string };
		icon: IconName;
		facts?: readonly CareFact[];
		doors?: readonly { label: string; href: string; icon: IconName }[];
		children?: Snippet;
	}

	let { title, href, badge, line, due, icon, facts = [], doors = [], children }: Properties = $props();

	const uid = $props.id();
</script>

<article class="card" aria-labelledby="{uid}-title"><!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
<div class="body">
	<div class="head">
		{#if due}
			<time class="tile day" datetime={due.datetime} aria-hidden="true">
				<span class="month">{due.month}</span>
				<span class="number">{due.day}</span>
			</time>
		{:else}
			<span class="tile" aria-hidden="true"><Icon name={icon} size={28} /></span>
		{/if}
		<div class="name">
			<div class="title-line">
				<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- the title holds the link stretched over the card, which the Heading atom's text cannot -->
				<h3 id="{uid}-title">
					{#if href}
						<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- the card stretches its one link over itself with the anchor's own ::after, which the Link atom does not draw -->
						<a class="open" {href} aria-describedby={line ? `${uid}-line` : undefined}>{title}</a>
					{:else}
						{title}
					{/if}
				</h3>
				{#if badge}<Badge label={badge.label} variant={badge.variant} />{/if}
			</div>
			{#if line}<span class="line" id="{uid}-line">{line}</span>{/if}
		</div>
	</div>
	{#if facts.length > 0}
		<ul class="facts">
			{#each facts as fact (fact.label)}
				<li class:attention={fact.tone === 'attention'} class:overdue={fact.tone === 'overdue'}>
					<Icon name={fact.icon} size={20} weight={fact.tone ? 'fill' : 'regular'} />
					<span><span class="visually-hidden">{fact.label}: </span>{fact.value}</span>
				</li>
			{/each}
		</ul>
	{/if}
	{#if children}
		<div class="more">{@render children()}</div>
	{/if}
	{#if doors.length > 0}
		<ul class="doors">
			{#each doors as door (door.label)}
				<li>
					<Link href={door.href} label={door.label} icon={door.icon} variant="outline" ariaLabel="{door.label}, {title}" />
				</li>
			{/each}
		</ul>
	{/if}
</div>
</article>

<style>
	@layer components {
		.card {
			position: relative;
			display: grid;
			min-inline-size: 0;
			padding: var(--space-6);
			border-radius: var(--radius-panel);
			background-color: var(--color-surface-container);
			container: care-card / inline-size;
		}

		.body {
			display: grid;
			font-size: var(--text-body-size);
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: auto auto auto 1fr;
			gap: var(--space-5) var(--space-8);
		}

		/* A ring, not a deeper fill: the doors' own fill is the next step up,
		   and the icon's tile is the step below, so either would vanish. */
		.card:has(.open:hover) {
			box-shadow: inset 0 0 0 var(--border-active) var(--color-outline-variant);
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

		.day {
			justify-content: stretch;
			color: var(--color-on-surface);
			font-variant-numeric: tabular-nums;
		}

		.month {
			inline-size: 100%;
			background-color: var(--color-surface-container-highest);
			color: var(--color-on-surface-variant);
			font-weight: var(--font-weight-semibold);
			line-height: var(--text-label-leading);
			text-align: center;
		}

		.number {
			display: flex;
			flex: 1;
			align-items: center;
			font-size: var(--text-subheading-size);
			font-weight: var(--font-weight-semibold);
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

		h3 {
			margin: 0;
			font-size: var(--text-heading-size);
			font-weight: var(--font-weight-semibold);
			line-height: var(--text-heading-leading);
			letter-spacing: var(--text-heading-tracking);
			overflow-wrap: anywhere;
		}

		.open {
			color: inherit;
			text-decoration: none;
		}

		.open::after {
			position: absolute;
			inset: 0;
			border-radius: var(--radius-panel);
			content: '';
		}

		.open:focus-visible {
			outline: none;
		}

		.open:focus-visible::after {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.line {
			color: var(--color-on-surface-variant);
		}

		ul {
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.facts {
			display: grid;
			gap: var(--space-3);
		}

		.facts li {
			display: grid;
			grid-template-columns: auto minmax(0, 1fr);
			gap: var(--space-3);
			align-items: center;
			overflow-wrap: anywhere;
		}

		.facts li > :global(svg) {
			color: var(--color-on-surface-muted);
		}

		.facts .attention,
		.facts .overdue {
			font-weight: var(--font-weight-semibold);
		}

		.facts .attention,
		.facts .attention > :global(svg) {
			color: var(--color-warning);
		}

		.facts .overdue,
		.facts .overdue > :global(svg) {
			color: var(--color-error);
		}

		.more {
			position: relative;
			display: grid;
			gap: var(--space-3);
			justify-items: start;
		}

		.doors {
			position: relative;
			display: flex;
			flex-wrap: wrap;
			align-self: end;
			gap: var(--space-2);
		}

		@container care-card (min-width: 34rem) {
			.facts {
				grid-template-columns: repeat(2, minmax(0, 1fr));
				column-gap: var(--space-6);
			}
		}

		@container care-card (min-width: 56rem) {
			.body {
				grid-template-columns: repeat(2, minmax(0, max-content));
				grid-template-rows: auto;
			}

			.facts {
				grid-template-columns: repeat(2, minmax(0, max-content));
				align-self: center;
			}

			.more,
			.doors {
				grid-column: 1 / -1;
			}
		}
	}
</style>
