<script lang="ts">
	/*
	 * The one track a pick-one question is drawn in (#3670): its answers are
	 * the parts, and the chosen one is a raised pill. `RadioGroup` fills it
	 * with radios and `Link`'s `part` variant with links, so a question
	 * answered by a form field and a question answered by an address look the
	 * same.
	 *
	 * A part is any child with the `part` class; the chosen one is a part that
	 * holds a checked input or carries `aria-current`. It takes the page's
	 * surface and a 2px ring drawn inside it, so no part changes size when it
	 * is chosen and the ring is a shape as well as a color. A hairline
	 * separates the answers of a stack, and those of a row with nothing chosen
	 * yet, so the track is never one plain block.
	 */
	import type { Snippet } from 'svelte';

	interface Properties {
		/*
		 * Short answers sit in a row that wraps inside the track where it runs
		 * out of room; answers with a description, or long ones, stack.
		 */
		isRow?: boolean;
		invalid?: boolean;
		/*
		 * Names the track as a group where no fieldset already does.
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
			--joined-inset: var(--border-active);
			--joined-part-radius: calc(var(--hit-target-min) / 2);
			display: flex;
			flex-direction: column;
			inline-size: 100%;
			max-inline-size: calc(52 * var(--digit-width));
			min-inline-size: 0;
			/* The divider's own width and an inset on each side of it. */
			gap: calc(2 * var(--joined-inset) + var(--border-thin));
			padding: var(--joined-inset);
			/* Transparent until the answer is refused, or forced colors draw it. */
			border: var(--border-thin) solid transparent;
			border-radius: calc(var(--joined-part-radius) + var(--joined-inset) + var(--border-thin));
			background-color: var(--color-surface-container-high);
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
			border-radius: var(--joined-part-radius);
			color: var(--color-on-surface-variant);
			font-family: var(--font-family-base);
			font-weight: var(--font-weight-medium);
			text-decoration: none;
			cursor: pointer;
		}

		.joined > :global(.part[hidden]) {
			display: none;
		}

		.joined.row > :global(.part) {
			flex: none;
			padding-block: var(--space-1);
			max-inline-size: 100%;
			min-inline-size: 0;
			align-items: center;
			text-align: center;
		}

		/* In the gap before its part. Where a row wrapped, the one at the start
		   of a line falls outside the padding box, which clips it. */
		.joined:not(.row) > :global(.part:not(:has(:checked), [aria-current]) + .part:not(:has(:checked), [aria-current])::before),
		.joined.row:not(:has(> :global(.part:is(:has(:checked), [aria-current])))) > :global(.part + .part::before) {
			content: '';
			position: absolute;
		}

		.joined:not(.row) > :global(.part + .part::before) {
			inset-block-start: calc(-1 * (var(--joined-inset) + var(--border-thin)));
			inset-inline: var(--space-4);
			border-block-start: var(--border-thin) solid var(--color-outline);
		}

		.joined.row > :global(.part + .part::before) {
			inset-inline-start: calc(-1 * (var(--joined-inset) + var(--border-thin)));
			inset-block: var(--space-3);
			border-inline-start: var(--border-thin) solid var(--color-outline);
		}

		.joined > :global(.part:hover) {
			background-color: var(--color-surface-container-highest);
			color: var(--color-on-surface);
		}

		.joined > :global(.part:is(:has(:checked), [aria-current])) {
			background-color: var(--color-surface-bright);
			color: var(--color-on-surface);
			box-shadow: inset 0 0 0 var(--border-active) var(--color-primary);
		}

		/* The ring is inside the part, so the focus ring is too. */
		.joined > :global(.part:is(:has(:focus-visible), :focus-visible)) {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: calc(-2 * var(--focus-ring-width));
		}

		.joined > :global(.part:is(:has(:disabled), :has([aria-disabled='true']))) {
			background-color: transparent;
			color: var(--color-on-surface-muted);
			cursor: not-allowed;
		}

		/* The fill and the ring are painted backgrounds and shadows, which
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
