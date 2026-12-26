<script lang="ts">
	/*
	 * A Contract's price as one bar (#3299), each part as wide as its share.
	 * The bar is decoration: the line above it and the list under it say the
	 * same in words, so no part is told by its color alone.
	 */
	import { shortAmount } from '#lib/invoice.js';
	import type { FeePart } from '#lib/invoiceSteps.js';

	interface Properties {
		priceCents: number;
		parts: readonly FeePart[];
	}

	let { priceCents, parts }: Properties = $props();

	const paidCents = $derived(parts.find(({ kind }) => kind === 'paid')?.cents ?? 0);
</script>

<div class="fee">
	<p class="total"><strong>{shortAmount(paidCents)}</strong> paid of {shortAmount(priceCents)}</p>
	<div class="bar" aria-hidden="true">
		{#each parts as part (part.kind)}<span class={part.kind} style:flex-grow={part.cents}></span>{/each}
	</div>
	<ul>
		{#each parts as part (part.kind)}<li class={part.kind}>{part.words}</li>{/each}
	</ul>
</div>

<style>
	@layer components {
		.fee {
			display: grid;
			gap: var(--space-2);
			min-inline-size: 0;
		}

		p,
		ul {
			margin: 0;
			padding: 0;
		}

		.total {
			color: var(--color-on-surface-variant);
		}

		.total strong {
			font-size: var(--text-heading-lg-size);
			letter-spacing: var(--text-heading-lg-tracking);
			line-height: var(--text-heading-lg-leading);
			color: var(--color-on-surface);
			font-variant-numeric: tabular-nums;
		}

		.bar {
			display: flex;
			gap: var(--space-1);
			block-size: var(--space-3);
			border-radius: var(--radius-pill);
			overflow: clip;
		}

		.bar span {
			flex-basis: 0;
			min-inline-size: var(--space-2);
			background-color: var(--color-primary);
		}

		.bar .paid {
			background-color: var(--color-status);
		}

		.bar .late {
			background-color: var(--color-error);
		}

		.bar .refunded,
		.bar .written_off {
			background-color: var(--color-outline);
		}

		.bar .left {
			background-color: var(--color-surface-container-highest);
		}

		ul {
			list-style: none;
			display: flex;
			flex-wrap: wrap;
			gap: 0 var(--space-4);
			font-variant-numeric: tabular-nums;
		}

		li.late {
			color: var(--color-error);
		}

		@media (forced-colors: active) {
			.bar span {
				outline: var(--border-thin) solid CanvasText;
			}
		}
	}
</style>
