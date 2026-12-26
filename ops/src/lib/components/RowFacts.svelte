<!-- What a list's row says under its name: short facts side by side, wrapping where they don't fit. -->
<script lang="ts">
	let { facts }: { facts: readonly string[] } = $props();
</script>

<span class="facts">
	{#each facts as fact (fact)}<span>{fact}</span>{/each}
</span>

<style>
	@layer components {
		.facts {
			display: flex;
			flex-wrap: wrap;
			column-gap: var(--space-6);
		}

		.facts > span {
			min-inline-size: 0;
		}
	}
</style>
