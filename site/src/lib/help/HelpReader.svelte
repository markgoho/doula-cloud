<!--
@component
The reader a page of Help is written for, in one line. It opens to the other
three, each a link to the same page in that reader's version.
-->
<script lang="ts">
	import type { ChoiceView } from './pages.js';

	let { choices }: { choices: ChoiceView[] } = $props();

	const chosen = $derived(choices.filter((choice) => choice.isCurrent));
	const others = $derived(choices.filter((choice) => !choice.isCurrent));
</script>

<details>
	<summary>{#each chosen as choice (choice.href)}{choice.name}{/each} <span class="change">Change</span></summary>
	<ul>
		{#each others as choice (choice.href)}
			<li>
				<a href={choice.href}>
					<span class="name">{choice.name}</span>
					<span class="hint">{choice.hint}</span>
				</a>
			</li>
		{/each}
	</ul>
</details>

<style>
	/* "Change" says that it opens, so it needs no arrow and stays on the name's line. */
	details > summary {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		list-style: none;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	.change {
		color: var(--color-primary);
		font-size: var(--text-meta-size);
		font-weight: var(--font-weight-normal);
		text-decoration: underline;
	}

	ul {
		padding: 0;
		list-style: none;
	}

	a {
		display: flex;
		flex-direction: column;
		justify-content: center;
		min-block-size: var(--hit-target-min);
		box-sizing: border-box;
		padding: var(--space-1) var(--space-4);
		border-radius: var(--radius-card);
		color: var(--color-on-surface);
		text-decoration: none;
	}

	a:hover .name {
		text-decoration: underline;
	}

	a:focus-visible {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: calc(-1 * var(--focus-ring-width));
	}

	.hint {
		color: var(--color-on-surface-variant);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
	}
</style>
