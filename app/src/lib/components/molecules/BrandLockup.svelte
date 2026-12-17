<script lang="ts">
	import CloudMark from '#lib/components/atoms/CloudMark.svelte';

	/*
	 * The product's name, drawn once. Every bar that says who we are renders
	 * this rather than its own mark-and-words pair. The name is one word,
	 * capital D and capital C (ADR-0050).
	 */
	interface Properties {
		size?: 'sm' | 'md' | 'lg';
		/**
		The mark alone, the name kept for assistive technology (the folded Staff nav, #3612).
		*/
		isMarkOnly?: boolean;
	}

	let { size = 'sm', isMarkOnly = false }: Properties = $props();

	const WORDMARK = 'DoulaCloud';
	// Built here rather than interpolated in the attribute, the way Heading
	// and Text already do it: Svelte compiles `class="lockup size-{size}"`
	// into a nullish check whose second arm a defaulted prop can never
	// reach, which the coverage gate then reports forever.
	const classes = $derived(`lockup size-${size}`);
</script>

<span class={classes} class:mark-only={isMarkOnly}>
	<CloudMark {size} />
	<span class="wordmark">{WORDMARK}</span>
</span>

<style>
	@layer components {
		.lockup {
			display: inline-flex;
			align-items: center;
			gap: var(--space-3);
			color: var(--color-on-surface);
			font-family: var(--font-family-base);
			font-weight: var(--font-weight-semibold);
			/* The mark is optically centered on the wordmark's x-height, not
			   its box, so the pair does not need a baseline nudge. */
			line-height: 1.3;
		}

		/* The name is drawn as one unit, like the mark beside it (#1747).
		   Free to wrap, it broke onto two lines whenever the row holding
		   the lockup was short of room, so the nav's floor was once measured
		   with a two-line name in the bar. Kept on one line, the lockup's
		   whole width is its min-content width, and a row that cannot hold
		   it overflows where the floor check can see it. */
		.wordmark {
			white-space: nowrap;
		}

		/* The one size whose mark and name together are wider than the
		   320px commitment: 120px of mark, the gap, and about 200px of name
		   at the display step. Where the row cannot hold both, the name
		   goes under the mark, whole, rather than either one shrinking.
		   Only `lg`: `sm` and `md` fit at 320px, and a bar holding `sm`
		   must overflow where it is short, not grow a second line the
		   floor check cannot see. Measured again at the 16px type floors
		   (ADR-0060, #1945), in a 320px window's 286px column: `sm` is
		   157px wide with its 20px name and `md` 202px with its 25px name,
		   each on one row. */
		.size-lg {
			flex-wrap: wrap;
		}

		/* The mark alone: the name keeps its height and loses its width, so
		   it stays in the accessibility tree and the lockup does not change
		   height (#3612). */
		.mark-only {
			gap: 0;
		}

		.mark-only .wordmark {
			inline-size: 0;
			overflow: hidden;
		}

		/* The canvas drew 17px, which is between two steps of the brief's
		   scale. The scale wins, the way the page frame's token won over
		   the drawing's 1360px on #424 -- an off-scale size is fine-tuning,
		   and the point of a closed type scale is that it does not grow one
		   step per drawing. */
		.size-sm .wordmark {
			font-size: var(--text-subheading-size);
			letter-spacing: var(--text-subheading-tracking);
		}

		.size-md .wordmark {
			font-size: var(--text-heading-size);
			letter-spacing: var(--text-heading-tracking);
		}

		.size-lg .wordmark {
			font-size: var(--text-display-size);
			letter-spacing: var(--text-display-tracking);
		}
	}
</style>
