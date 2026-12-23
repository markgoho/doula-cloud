<script lang="ts">
	// PROTOTYPE (#3937): hours left, large, over a bar of what is used.
	import { amountOf } from './walk.svelte.js';

	export interface Bucket {
		label: string;
		bought: number;
		usedMinutes: number;
	}
	let { buckets, boughtWord = 'bought', leftWord = 'left' }: { buckets: readonly Bucket[]; boughtWord?: string; leftWord?: string } = $props();
</script>

<ul class="cards">
	{#each buckets as bucket (bucket.label)}
		{@const left = bucket.bought * 60 - bucket.usedMinutes}
		<li>
			<span class="label">{bucket.label}</span>
			<span class="left" class:over={left < 0}><strong>{amountOf(Math.abs(left))}</strong> {left < 0 ? 'over' : leftWord}</span>
			<span class="track" aria-hidden="true"><span class="fill" style:inline-size="{Math.min(100, (bucket.usedMinutes / (bucket.bought * 60 || 1)) * 100)}%"></span></span>
			<span class="sums"><span>{amountOf(bucket.usedMinutes)} used</span> <span>{bucket.bought} {boughtWord}</span></span>
		</li>
	{/each}
</ul>

<style>
	/* tokens:ignore -- a prototype's own size, on a branch that never merges. */
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
		gap: var(--space-4);
		max-inline-size: 36rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-4) var(--space-5);
		border-radius: var(--radius-card);
		background-color: var(--color-surface-container);
	}

	.label {
		font-weight: var(--font-weight-semibold);
	}

	.left strong {
		font-size: var(--text-heading-size);
		line-height: 1.1;
		font-variant-numeric: tabular-nums;
	}

	.over {
		color: var(--color-error);
	}

	/* tokens:ignore -- a prototype's own size, on a branch that never merges. */
	.track {
		block-size: 0.5rem;
		border-radius: var(--radius-pill);
		background-color: var(--color-surface-container-highest);
		overflow: hidden;
	}

	.fill {
		display: block;
		block-size: 100%;
		border-radius: inherit;
		background-color: var(--color-primary);
	}

	.sums {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--space-4);
		color: var(--color-on-surface-variant);
		font-variant-numeric: tabular-nums;
	}
</style>
