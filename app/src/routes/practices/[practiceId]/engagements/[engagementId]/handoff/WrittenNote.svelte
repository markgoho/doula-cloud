<script lang="ts">
	interface Properties {
		words: string;
		who: string;
		at?: string;
		when: string;
	}

	let { words, who, at, when }: Properties = $props();
</script>

<div>
	<p class="words">{words}</p>
	<p class="meta"><span>{who}</span> <time datetime={at}>{when}</time></p>
</div>

<style>
	@layer components {
		div {
			display: grid;
			gap: var(--space-1);
			min-inline-size: 0;
			max-inline-size: var(--measure);
		}

		p {
			margin: 0;
		}

		.words {
			white-space: pre-wrap;
			overflow-wrap: anywhere;
			line-height: var(--text-body-leading);
		}

		.meta {
			display: flex;
			flex-wrap: wrap;
			gap: 0 var(--space-3);
			color: var(--color-on-surface-variant);
			font-variant-numeric: tabular-nums;
		}
	}
</style>
