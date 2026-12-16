<script lang="ts">
	import type { Snippet } from 'svelte';
	import Badge from '#lib/components/atoms/Badge.svelte';

	/*
	 * One entry of a two-layer page's list (ADR-0077): a person's Avatar or a
	 * toned icon, a name, one short status and, at the right, an amount. The
	 * whole row is the link to the entry. The chosen one is white on the
	 * ground, `surface-bright`, with no border; its `aria-current` says it to
	 * a screen reader too. A row holds no sentence: a status is a few words.
	 */
	interface Properties {
		href: string;
		name: string;
		status?: string;
		amount?: string;
		/**
		An amount that is overdue money is red, in the same semibold.
		*/
		isAmountOverdue?: boolean;
		isCurrent?: boolean;
		/**
		An Avatar or an IconCircle.
		*/
		lead: Snippet;
		onClick?: (event: MouseEvent) => void;
		/**
		A state that asks someone to act, under the status. Orange or red, as
		Badge means them.
		*/
		badge?: { label: string; variant: 'success' | 'warning' | 'error' | 'neutral' | 'accent' };
	}

	let { href, name, status, amount, isAmountOverdue = false, isCurrent = false, lead, onClick, badge }: Properties = $props();
</script>

<a {href} aria-current={isCurrent ? 'true' : undefined} onclick={onClick} class:with-badge={badge !== undefined}>
	<span class="lead">{@render lead()}</span>
	<span class="name">{name}</span>
	{#if status}<span class="status">{status}</span>{/if}
	{#if badge}<span class="badge"><Badge label={badge.label} variant={badge.variant} /></span>{/if}
	{#if amount}<span class="amount" class:overdue={isAmountOverdue}>{amount}</span>{/if}
</a>

<style>
	@layer components {
		a {
			display: grid;
			grid-template-columns: auto minmax(0, 1fr) auto;
			grid-template-areas:
				'lead name amount'
				'lead status status';
			align-items: center;
			column-gap: var(--space-3);
			min-block-size: var(--hit-target-min);
			padding: var(--space-2) var(--space-3);
			border-radius: var(--radius-card);
			color: var(--color-on-surface);
			text-decoration: none;
		}

		a:hover {
			background-color: var(--color-surface-container-high);
		}

		a[aria-current='true'] {
			background-color: var(--color-surface-bright);
		}

		.lead {
			grid-area: lead;
			display: inline-flex;
		}

		.name {
			grid-area: name;
			font-weight: var(--font-weight-semibold);
			line-height: var(--text-label-leading);
			overflow-wrap: anywhere;
		}

		.status {
			grid-area: status;
			color: var(--color-on-surface-muted);
			line-height: var(--text-label-leading);
			overflow-wrap: anywhere;
		}

		.amount {
			grid-area: amount;
			font-weight: var(--font-weight-semibold);
			font-variant-numeric: tabular-nums;
			white-space: nowrap;
		}

		.overdue {
			color: var(--color-error);
		}

		.badge {
			grid-area: badge;
			justify-self: start;
			padding-block-start: var(--space-1);
		}

		a.with-badge {
			grid-template-areas:
				'lead name amount'
				'lead status status'
				'lead badge badge';
		}

		a:not(:has(.status)):not(.with-badge) {
			grid-template-areas: 'lead name amount';
		}

		a.with-badge:not(:has(.status)) {
			grid-template-areas:
				'lead name amount'
				'lead badge badge';
		}
	}
</style>
