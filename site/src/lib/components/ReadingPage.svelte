<!--
@component
One page on the site: a titled column, and a closing line that says when
the page last changed. The column is --page-wide; the prose in it, its
paragraphs, lists and headings, stops at --measure, left-aligned, while a
table or a grid of cards takes the column's width (ADR-0072).

Every page on the site is this today -- /support and each Practice
page at /p/<slug> -- which is what the Hugo site's two layouts each
wrote out in full.

The column is `center-l` and `stack-l` from app/'s own layout primitives
(ADR-0003): pure CSS, so a page that ships no JavaScript needs none. No
media query anywhere: the cap is what makes it a column on a wide screen
and the gutter is what makes it fit a 320px one (ADR-0024).

The closing line is a `div`, not a `footer`: the root layout's site footer
is the page's one `contentinfo` landmark (#1556), and a second one would
make each of them ambiguous to a screen reader.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import SiteMark from '#lib/components/SiteMark.svelte';
	import { formatUpdated } from '#lib/practicePage.js';
	import { PRODUCT_NAME } from '#lib/product.js';

	interface Properties {
		// The page's one `h1`.
		title: string;
		// When the page last changed, RFC 3339 or a bare date. Without it
		// there is no closing line (an index with nothing to list yet).
		updated?: string;
		// The site mark above the title, linking home (#3082).
		markLinksHome?: boolean;
		// Printed after the date, inside the same closing line.
		footnote?: Snippet;
		// Extra attributes on `<main>`, such as the #443 probe marker.
		mainAttributes?: Record<string, string>;
		children: Snippet;
	}

	let { title, updated, markLinksHome = false, footnote, mainAttributes = {}, children }: Properties = $props();

	const date = $derived(updated === undefined ? undefined : formatUpdated(updated));
</script>

<div class="page reading-page">
	<center-l class="column">
		<stack-l class="sections">
			<main {...mainAttributes}>
				<stack-l class="sections">
					{#if markLinksHome}
						<a class="home" href="/" aria-label={PRODUCT_NAME}><SiteMark /></a>
					{/if}
					<h1>{title}</h1>
					{@render children()}
				</stack-l>
			</main>

			{#if date}
				<div class="updated">
					<p>
						Last updated <time datetime={date.datetime}>{date.text}</time>.
						{#if footnote}{@render footnote()}{/if}
					</p>
				</div>
			{/if}
		</stack-l>
	</center-l>
</div>

<style>
	.page {
		padding-block: var(--space-8) var(--space-12);
		padding-inline: var(--page-gutter);
	}

	.column {
		max-inline-size: var(--page-wide);
	}

	/* Prose stops at the measure. :where() keeps this rule at no
	   specificity, so a component that wants the column's width, such as
	   a grid of cards, says so with any rule of its own. */
	:global(:where(.reading-page) :where(p, ul, ol, dl, blockquote, h1, h2, h3)) {
		max-inline-size: var(--measure);
	}

	/* Between the page's sections: wider than the default stack gap, which
	   stays between the paragraphs inside one section. */
	.sections {
		gap: var(--space-8);
	}

	.home {
		display: inline-block;
		justify-self: start;
	}

	h1 {
		overflow-wrap: anywhere;
		font-size: var(--text-display-size);
		font-weight: var(--text-display-weight);
		line-height: var(--text-display-leading);
		letter-spacing: var(--text-display-tracking);
	}

	.updated {
		padding-block-start: var(--space-4);
		border-block-start: var(--border-thin) solid var(--color-outline-variant);
		color: var(--color-on-surface-muted);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
		letter-spacing: var(--text-meta-tracking);
	}

	.page :global(a) {
		color: var(--color-primary);
	}

	.page :global(a:focus-visible) {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}
</style>
