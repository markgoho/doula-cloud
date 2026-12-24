<script lang="ts">
	/*
	 * A line of a Practice's terms with each detail a Contract fills in drawn
	 * as its name, never as the token it is stored as.
	 */
	import { termsParts } from '#lib/contractProse.js';

	let { text }: { text: string } = $props();
</script>

{#each termsParts(text) as part, index (index)}{#if 'text' in part}{part.text}{:else}<span class="detail">{part.label}</span>{/if}{/each}

<style>
	@layer components {
		.detail {
			display: inline-block;
			max-inline-size: 100%;
			padding-inline: var(--space-2);
			border-radius: var(--radius-pill);
			background-color: var(--color-primary-container);
			color: var(--color-on-primary-container);
			font-weight: var(--font-weight-medium);
		}
	}
</style>
