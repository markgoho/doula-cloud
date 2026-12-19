<script lang="ts">
	import { on } from 'svelte/events';
	import Icon from './Icon.svelte';
	import type { IconName } from './Icon/manifest.js';

	/*
	 * A place in the Staff shell's own navigation (ADR-0077): a row of the
	 * left nav, a slot of the phone's bottom bar, or a row of its More
	 * sheet. The place a person is in is a tint behind the row and a filled
	 * icon, and `aria-current="page"` says it to a screen reader, so color
	 * is never the only signal.
	 *
	 * Without an `href` it is the one slot that is not a place, the bottom
	 * bar's More, drawn the same way and a button because it opens the sheet.
	 */
	interface Properties {
		label: string;
		icon: IconName;
		href?: string;
		variant?: 'side' | 'tab' | 'sheet';
		current?: boolean;
		/**
		A number that belongs to the place, drawn at the row's end. The Staff
		shell draws one only where its layout already holds the number.
		*/
		count?: number;
		/**
		The button form's own: whether the sheet it opens is open.
		*/
		expanded?: boolean;
		onClick?: () => void;
		/**
		The side form with its words folded away (#3612): the icon alone, the
		name kept for assistive technology and shown in a tip on hover and
		keyboard focus, the count kept at the icon's corner.
		*/
		folded?: boolean;
	}

	let {
		label,
		icon,
		href,
		variant = 'side',
		current = false,
		count,
		expanded,
		onClick,
		folded = false
	}: Properties = $props();

	let tip: HTMLElement | undefined = $state();

	let stopListeningForEscape: (() => void) | undefined;

	function dismissOnEscape(event: KeyboardEvent): void {
		if (event.key === 'Escape') hideTip();
	}

	function hideTip(): void {
		stopListeningForEscape?.();
		stopListeningForEscape = undefined;
		if (tip?.matches(':popover-open')) tip.hidePopover();
	}

	function showTip(event: Event): void {
		if (!folded || !tip || tip.matches(':popover-open')) return;
		if (event instanceof PointerEvent && event.pointerType === 'touch') return;
		const row = (event.currentTarget as HTMLElement).getBoundingClientRect();
		tip.showPopover();
		tip.style.insetBlockStart = `${row.top + row.height / 2}px`;
		tip.style.insetInlineStart = `${row.right + 8}px`;
		stopListeningForEscape?.();
		stopListeningForEscape = on(document, 'keydown', dismissOnEscape);
	}

	const tipHandlers = {
		onpointerenter: showTip,
		onpointerleave: hideTip,
		onfocus: showTip,
		onblur: hideTip
	};

	const iconSize = $derived(variant === 'tab' ? 24 : 20);
	const classes = $derived(`nav-link ${variant}`);
	const weight = $derived(current ? 'fill' : 'regular');
</script>

{#snippet inner()}
	<Icon name={icon} size={iconSize} {weight} />
	<span class="label" class:visually-hidden={folded}>{label}</span>
	{#if count !== undefined}<span class="count">{count}</span>{/if}
	{#if folded}<span class="tip" popover="manual" bind:this={tip} aria-hidden="true">{label}</span>{/if}
{/snippet}

{#if href !== undefined}
	<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- the nav row is the Link atom's shape with a leading icon, a filled current state and a trailing count, none of which Link carries (#3505) -->
	<a {href} class={classes} class:folded aria-current={current ? 'page' : undefined} {...tipHandlers}>{@render inner()}</a>
{:else}
	<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- More is a nav row that opens a drawer; Button has no row variant (#3505) -->
	<button
		type="button"
		class={classes}
		class:current
		class:folded
		aria-expanded={expanded}
		{...tipHandlers}
		onclick={() => {
			hideTip();
			onClick?.();
		}}
	>
		{@render inner()}
	</button>
{/if}

<style>
	@layer components {
		a,
		button {
			display: flex;
			align-items: center;
			gap: var(--space-3);
			min-block-size: var(--hit-target-min);
			padding-block: 0;
			padding-inline: var(--space-3);
			border: 0;
			border-radius: var(--radius-pill);
			background-color: transparent;
			color: var(--color-on-surface-variant);
			font-family: var(--font-family-base);
			font-size: var(--text-body-size);
			font-weight: var(--font-weight-medium);
			text-align: start;
			text-decoration: none;
		}

		button {
			inline-size: 100%;
		}

		a:hover,
		button:hover {
			background-color: var(--color-surface-container-high);
			color: var(--color-on-surface);
		}

		/* The side form sits on the nav's own tint, one step deeper than a
		   hover on the ground. */
		.side:hover:not([aria-current='page'], .current) {
			background-color: var(--color-surface-container-highest);
		}

		a:focus-visible,
		button:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		a[aria-current='page'],
		button.current {
			background-color: var(--color-primary-container);
			color: var(--color-on-primary-container);
			font-weight: var(--font-weight-semibold);
		}

		.label {
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.count {
			margin-inline-start: auto;
			font-variant-numeric: tabular-nums;
		}

		/* Folded: a pill the width of its icon, the count at the icon's
		   corner, the name in a tip drawn in the top layer so the nav's own
		   clipping cannot cut it. */
		.folded {
			position: relative;
		}

		.folded .count {
			position: absolute;
			inset-block-start: 0;
			inset-inline-end: 0;
			margin: 0;
			padding-inline: var(--space-1);
			border-radius: var(--radius-pill);
			background-color: var(--color-primary);
			color: var(--color-on-primary);
			font-weight: var(--font-weight-semibold);
			line-height: 1.25;
		}

		.tip {
			position: fixed;
			inset: auto;
			margin: 0;
			padding: var(--space-2) var(--space-3);
			border: 0;
			border-radius: var(--radius-field);
			background-color: var(--color-on-surface);
			color: var(--color-surface-bright);
			font-family: var(--font-family-base);
			font-size: var(--text-body-size);
			font-weight: var(--font-weight-medium);
			white-space: nowrap;
			overflow: visible;
			translate: 0 -50%;
		}

		/* Bridges the gap between the row and the tip, so the pointer
		   crosses to the tip without leaving the row (WCAG 1.4.13). */
		.tip::before {
			content: '';
			position: absolute;
			inset-block: 0;
			inset-inline-end: 100%;
			inline-size: var(--space-2);
		}

		.sheet {
			border-radius: var(--radius-field);
		}

		/* The phone's bottom bar: an icon over its word, nothing tinted, the
		   place a person is in carried by the accent and a filled icon. The
		   words stay at the 16px floor, so a slot is as wide as its word and
		   no wider: the bar shares its width out by what each slot needs. */
		.tab {
			flex-direction: column;
			justify-content: center;
			gap: var(--space-1);
			padding-inline: 0;
			border-radius: var(--radius-card);
			line-height: 1.2;
		}

		.tab .label {
			min-inline-size: auto;
			overflow-wrap: normal;
		}

		.tab:hover {
			background-color: transparent;
		}

		a.tab[aria-current='page'],
		button.tab.current {
			background-color: transparent;
			color: var(--color-primary);
		}
	}
</style>
