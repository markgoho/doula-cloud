<!--
@component
The four readers, each a link to that reader's version. `isTabs` is the row
across the top of a page, where the current one is marked; without it they
are the question a page asks when no reader is chosen.
-->
<script lang="ts">
	import type { ChoiceView } from './pages.js';

	let { choices, isTabs = false }: { choices: ChoiceView[]; isTabs?: boolean } = $props();
</script>

<ul class:tabs={isTabs}>
	{#each choices as choice (choice.href)}
		<li>
			<a href={choice.href} aria-current={choice.isCurrent ? 'true' : undefined}>
				<span class="name">{choice.name}</span>
				<span class="hint">{choice.hint}</span>
			</a>
		</li>
	{/each}
</ul>

<style>
	ul {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, max(15rem, 40%)), 1fr)); /* tokens:ignore -- the width two choices sit side by side from */
		gap: var(--space-2);
		padding: 0;
		list-style: none;
	}

	a {
		display: flex;
		flex-direction: column;
		block-size: 100%;
		box-sizing: border-box;
		padding: var(--space-2) var(--space-4);
		border-radius: var(--radius-card);
		background: var(--color-surface-bright);
		color: var(--color-on-surface);
		text-decoration: none;
	}

	ul:not(.tabs) a {
		padding: var(--space-5);
	}

	a:hover .name {
		text-decoration: underline;
	}

	a:focus-visible {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}

	.name {
		font-weight: var(--font-weight-semibold);
	}

	.hint {
		color: var(--color-on-surface-variant);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
	}

	[aria-current],
	[aria-current] .hint {
		background: var(--color-primary);
		color: var(--color-on-primary);
	}

	.tabs {
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}

	/* Where a quarter of the row no longer holds a name and its hint. */
	@container help (inline-size < 48rem) {
		.tabs {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.tabs a {
			align-items: center;
			justify-content: center;
			min-block-size: var(--hit-target-min);
			padding-inline: var(--space-1);
			text-align: center;
		}

		.tabs .hint {
			display: none;
		}
	}
</style>
