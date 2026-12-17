<script module lang="ts">
	export interface LinkRow {
		label: string;
		value: string;
		/**
		 * Where the row goes. A row without one is a fact, not a link.
		 */
		href?: string;
	}
</script>

<script lang="ts" generics="Row extends LinkRow">
	/*
	 * A short list of things, each one row of a tinted card (ADR-0077): its
	 * name, and its value where that is short, the whole row the link that
	 * opens it. It stands where GOV.UK's Summary list with a "Change" on
	 * each row stood, so there is no word at the row's end to repeat: the
	 * row's name and value are its link's name, and the row is the target.
	 * `value` draws a row's value in place of its text, for one that loads.
	 */
	import type { Snippet } from 'svelte';

	interface Properties {
		rows: readonly Row[];
		value?: Snippet<[Row]>;
		/**
		 * Rows on the page's own ground, with no card: a list read as one
		 * column of a panel, such as a plan's questions under their headings.
		 */
		isPlain?: boolean;
	}

	let { rows, value, isPlain = false }: Properties = $props();
</script>

<ul class:plain={isPlain}>
	{#each rows as row, index (index)}
		<li>
			{#if row.href}
				<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- the Link atom draws a label only; this row is a link whose name and value are both its content, and the anchor keeps the native link for keyboard, focus and screen reader -->
				<a class="row" href={row.href}>
					<span class="name">{row.label}</span>
					<span class="value">{#if value}{@render value(row)}{:else}{row.value}{/if}</span>
				</a>
			{:else}
				<div class="row">
					<span class="name">{row.label}</span>
					<span class="value">{#if value}{@render value(row)}{:else}{row.value}{/if}</span>
				</div>
			{/if}
		</li>
	{/each}
</ul>

<style>
	@layer components {
		ul {
			display: flex;
			flex-direction: column;
			margin: 0;
			padding: var(--space-2);
			list-style: none;
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		ul.plain {
			padding: 0;
			background-color: transparent;
		}

		/* The text lines up with the page's; the hover tint reaches past it
		   on both sides as a shadow, which takes no room. */
		.plain .row {
			padding: var(--space-2) 0;
		}

		.plain a.row:hover {
			box-shadow:
				calc(-1 * var(--space-3)) 0 0 0 var(--color-surface-container-high),
				var(--space-3) 0 0 0 var(--color-surface-container-high);
		}

		.row {
			display: flex;
			flex-direction: column;
			gap: var(--space-1);
			min-block-size: var(--hit-target-min);
			padding: var(--space-3) var(--space-4);
			border-radius: var(--radius-field);
			color: var(--color-on-surface);
			text-decoration: none;
		}

		a.row:hover {
			background-color: var(--color-surface-container-high);
		}

		.name {
			min-inline-size: 0;
			font-weight: var(--font-weight-medium);
			overflow-wrap: anywhere;
		}

		.value {
			min-inline-size: 0;
			color: var(--color-on-surface-variant);
			overflow-wrap: anywhere;
			text-align: start;
		}
	}
</style>
