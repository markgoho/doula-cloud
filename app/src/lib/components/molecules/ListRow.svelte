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
		/**
		Where the row leads. Without it the row is a button that does `onClick`, a pick list in a Drawer, and with neither it is only read.
		*/
		href?: string;
		name: string;
		status?: string;
		/**
		A status that holds more than words, such as each Doula's circle and name. Drawn in place of `status`.
		*/
		detail?: Snippet;
		/**
		A status that asks someone to act is orange.
		*/
		isStatusAttention?: boolean;
		amount?: string;
		/**
		An amount that is overdue money is red, in the same semibold.
		*/
		isAmountOverdue?: boolean;
		isCurrent?: boolean;
		/**
		An Avatar or an IconCircle; left out where the name stands alone, as a Practice does.
		*/
		lead?: Snippet;
		onClick?: (event: MouseEvent) => void;
		/**
		A state that asks someone to act, under the status. Orange or red, as
		Badge means them.
		*/
		badge?: { label: string; variant: 'success' | 'warning' | 'error' | 'neutral' | 'accent' };
	}

	let { href, name, status, detail, isStatusAttention = false, amount, isAmountOverdue = false, isCurrent = false, lead, onClick, badge }: Properties = $props();
</script>

{#snippet parts()}
	{#if lead}<span class="lead">{@render lead()}</span>{/if}
	<span class="name">{name}</span>
	{#if detail}<span class="status">{@render detail()}</span>{:else if status}<span class="status" class:attention={isStatusAttention}>{status}</span>{/if}
	{#if badge}<span class="badge"><Badge label={badge.label} variant={badge.variant} /></span>{/if}
	{#if amount}<span class="amount" class:overdue={isAmountOverdue}>{amount}</span>{/if}
{/snippet}

{#if href === undefined && onClick === undefined}
	<div class="row" class:with-badge={badge !== undefined}>{@render parts()}</div>
{:else if href === undefined}
	<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a pick row is the row's own shape as a button; Button draws a pill, not an Avatar, a name and a status (#3631) -->
	<button type="button" class="row" onclick={onClick} class:with-badge={badge !== undefined}>{@render parts()}</button>
{:else}
	<a {href} class="row" aria-current={isCurrent ? 'true' : undefined} onclick={onClick} class:with-badge={badge !== undefined}>{@render parts()}</a>
{/if}

<style>
	@layer components {
		.row {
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

		button.row {
			inline-size: 100%;
			border: 0;
			background: none;
			font: inherit;
			text-align: start;
			cursor: pointer;
		}

		:is(a, button).row:hover {
			background-color: var(--color-surface-container-high);
		}

		.row[aria-current='true'] {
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

		.attention {
			color: var(--color-warning);
			font-weight: var(--font-weight-semibold);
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

		.row.with-badge {
			grid-template-areas:
				'lead name amount'
				'lead status status'
				'lead badge badge';
		}

		.row:not(:has(.status)):not(.with-badge) {
			grid-template-areas: 'lead name amount';
		}

		.row:not(:has(.lead)) {
			grid-template-columns: 0 minmax(0, 1fr) auto;
			column-gap: 0;
		}

		.row:not(:has(.lead)) .amount {
			margin-inline-start: var(--space-3);
		}

		.row.with-badge:not(:has(.status)) {
			grid-template-areas:
				'lead name amount'
				'lead badge badge';
		}
	}
</style>
