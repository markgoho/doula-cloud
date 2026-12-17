<script lang="ts">
	/*
	 * The one outlined box a pick-one question is drawn in (#3670): its
	 * answers are the parts, divided by a hairline. `RadioGroup` fills it with
	 * radios and `Link`'s `part` variant with links, so a question answered by
	 * a form field and a question answered by an address look the same.
	 *
	 * A part is any child with the `part` class; the chosen one is a part that
	 * holds a checked input or carries `aria-current`. It takes the tint and a
	 * 2px ring drawn inside it, so no part changes size when it is chosen and
	 * the ring is a shape as well as a color.
	 */
	import type { Snippet } from 'svelte';

	interface Properties {
		/*
		 * Short answers sit in a row that wraps inside the box where it runs
		 * out of room; answers with a description, or long ones, stack.
		 */
		isRow?: boolean;
		invalid?: boolean;
		/*
		 * Names the box as a group where no fieldset already does.
		 */
		label?: string;
		children: Snippet;
	}

	let { isRow = false, invalid = false, label, children }: Properties = $props();
</script>

<div class="joined" class:row={isRow} class:invalid role={label === undefined ? undefined : 'group'} aria-label={label}>
	{@render children()}
</div>

<style>
	@layer components {
		.joined {
			display: flex;
			flex-direction: column;
			inline-size: 100%;
			max-inline-size: calc(52 * var(--digit-width));
			min-inline-size: 0;
			gap: var(--border-thin);
			border: var(--border-thin) solid var(--color-outline);
			border-radius: var(--radius-field);
			background-color: var(--color-outline);
			overflow: clip;
		}

		.joined.row {
			flex-direction: row;
			flex-wrap: wrap;
			inline-size: fit-content;
			max-inline-size: 100%;
		}

		.joined.invalid {
			border-color: var(--color-error);
		}

		.joined > :global(.part) {
			position: relative;
			display: flex;
			flex-direction: column;
			justify-content: center;
			min-block-size: var(--hit-target-min);
			padding: var(--space-2) var(--space-4);
			background-color: var(--color-surface-bright);
			color: var(--color-on-surface);
			font-family: var(--font-family-base);
			font-weight: var(--font-weight-medium);
			text-decoration: none;
			cursor: pointer;
		}

		.joined.row > :global(.part) {
			flex: 1 0 auto;
			max-inline-size: 100%;
			min-inline-size: 0;
			align-items: center;
			text-align: center;
		}

		.joined > :global(.part:hover) {
			background-color: var(--color-surface-container);
		}

		.joined > :global(.part:is(:has(:checked), [aria-current])) {
			background-color: var(--color-primary-container);
			color: var(--color-on-primary-container);
			box-shadow: inset 0 0 0 var(--border-active) var(--color-primary);
		}

		/* The ring is inside the part, so the focus ring is too. */
		.joined > :global(.part:is(:has(:focus-visible), :focus-visible)) {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: calc(-2 * var(--focus-ring-width));
		}

		.joined > :global(.part:is(:has(:disabled), :has([aria-disabled='true']))) {
			background-color: var(--color-surface-container);
			color: var(--color-on-surface-muted);
			cursor: not-allowed;
		}

		/* The tint and the ring are painted backgrounds and shadows, which
		   this mode drops: a system outline is not. */
		@media (forced-colors: active) {
			.joined > :global(.part:is(:has(:checked), [aria-current])) {
				outline: var(--border-active) solid Highlight;
				outline-offset: calc(-1 * var(--border-active));
				forced-color-adjust: none;
				background-color: Highlight;
				color: HighlightText;
			}
		}
	}
</style>
