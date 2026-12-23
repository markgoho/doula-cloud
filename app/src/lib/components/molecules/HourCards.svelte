<script lang="ts">
	import { balanceWords, hoursKindLabel, lengthWords, type HoursBalance } from '#lib/hours.js';

	/*
	 * Hours left on an Engagement, large, over a bar of what is used (#4283):
	 * one card where there is one rate, and one each for daytime and overnight
	 * where there are two. Hours past what was bought read "over".
	 */
	interface Properties {
		balances: readonly HoursBalance[];
		/**
		What the whole is called to this reader: "bought", "included", "in your contract".
		*/
		boughtWord: string;
		leftWord?: 'left' | 'unused';
	}

	let { balances, boughtWord, leftWord = 'left' }: Properties = $props();

	const share = (balance: HoursBalance) => Math.min(100, (balance.usedMinutes / Math.max(balance.boughtMinutes, 1)) * 100);
</script>

<ul>
	{#each balances as balance (balance.kind)}
		{@const { amount, word } = balanceWords(balance, leftWord)}
		<li>
			{#if balance.kind !== 'any'}<span class="label">{hoursKindLabel(balance.kind)}</span>{/if}
			<span class={{ over: balance.overMinutes > 0 }}><strong>{amount}</strong> {word}</span>
			<span class="track" aria-hidden="true"><span class="fill" style:--share="{share(balance)}%"></span></span>
			<span class="sums">
				<span>{lengthWords(balance.usedMinutes)} used</span>
				<span>{lengthWords(balance.boughtMinutes)} {boughtWord}</span>
			</span>
		</li>
	{/each}
</ul>

<style>
	@layer components {
		ul {
			display: grid;
			/* tokens:ignore -- a card's least width, so its number and its word stay on one line. */
			grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
			gap: var(--space-4);
			/* tokens:ignore -- two cards side by side, before a bar gets too long to compare. */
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
			font-variant-numeric: tabular-nums;
		}

		.label {
			font-weight: var(--font-weight-semibold);
		}

		strong {
			font-size: var(--text-heading-size);
			line-height: 1.1;
		}

		.over {
			color: var(--color-error);
		}

		.track {
			block-size: var(--space-2);
			border-radius: var(--radius-pill);
			background-color: var(--color-surface-container-highest);
			overflow: hidden;
		}

		.fill {
			display: block;
			inline-size: var(--share);
			block-size: 100%;
			border-radius: inherit;
			background-color: var(--color-primary);
		}

		.over ~ .track .fill {
			background-color: var(--color-error);
		}

		.sums {
			display: flex;
			flex-wrap: wrap;
			gap: 0 var(--space-4);
			color: var(--color-on-surface-variant);
		}
	}
</style>
