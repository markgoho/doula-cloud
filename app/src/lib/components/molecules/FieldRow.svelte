<script lang="ts">
	/*
	 * Short fields on one line (#3034): a date beside a few inline answers,
	 * two numbers beside each other. Each field takes the room its own
	 * content needs and the row wraps between fields, so at a narrow width
	 * they stack in source order with no query. A field that is a sentence's
	 * worth of text or a Textarea is not one of these; it takes its own row
	 * in the form's stack.
	 */
	import type { Snippet } from 'svelte';

	interface Properties {
		/**
		 * The fields, each a `LabeledField` or a `RadioGroup`.
		 */
		children: Snippet;
	}

	let { children }: Properties = $props();
</script>

<div class="field-row">
	{@render children()}
</div>

<style>
	@layer components {
		.field-row {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-field) var(--space-6);
			align-items: flex-start;
		}

		.field-row > :global(*) {
			min-inline-size: 0;
		}
	}
</style>
