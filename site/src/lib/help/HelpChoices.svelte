<!--
@component
The four readers, each a link to that reader's version: the question a page
asks when no reader is chosen.
-->
<script lang="ts">
	import type { ChoiceView } from './pages.js';

	let { choices }: { choices: ChoiceView[] } = $props();
</script>

<ul>
	{#each choices as choice (choice.href)}
		<li>
			<a href={choice.href}>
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

	/* All four in one row, never three and one. */
	@container help (inline-size >= 90rem) {
		ul {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}

	a {
		display: flex;
		flex-direction: column;
		block-size: 100%;
		box-sizing: border-box;
		padding: var(--space-5);
		border-radius: var(--radius-card);
		background: var(--color-surface-bright);
		color: var(--color-on-surface);
		text-decoration: none;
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
</style>
