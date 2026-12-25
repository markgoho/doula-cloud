<!--
@component
One page on the site: a titled column, and a closing line that says when
the page last changed. The column is --page-wide; the prose in it, its
paragraphs, lists and headings, stops at --measure and is centered
in the column, so a wider table or grid of cards shares its center line
(ADR-0072).

Every page on the site is this today -- /support and each Practice
page at /p/<slug> -- which is what the Hugo site's two layouts each
wrote out in full.

The page is one box, its `main`: a stack from app/'s own layout primitives (ADR-0003),
capped at --page-wide and centered by its own padding, which is never
less than the gutter. Pure
CSS, so a page that ships no JavaScript needs none. No media query
anywhere: the cap is what makes it a column on a wide screen and the
gutter is what makes it fit a 320px one (ADR-0024).

The closing line is a `p`, not a `footer`: the root layout's site footer
is the page's one `contentinfo` landmark (#1556), and a second one would
make each of them ambiguous to a screen reader.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { formatUpdated } from '#lib/practicePage.js';

	interface Properties {
		// The page's one `h1`.
		title: string;
		// A long title's opening words, set large, with the rest of the
		// title under them at heading size, in the same `h1` (a bill's
		// number, then its title).
		titleLead?: string;
		// When the page last changed, RFC 3339 or a bare date. Without it
		// there is no closing line (an index with nothing to list yet).
		updated?: string;
		// Printed after the date, inside the same closing line.
		footnote?: Snippet;
		// Extra attributes on `<main>`, such as the #443 probe marker.
		mainAttributes?: Record<string, string>;
		children: Snippet;
	}

	let { title, titleLead, updated, footnote, mainAttributes = {}, children }: Properties = $props();

	const titleRest = $derived(
		titleLead !== undefined && title.startsWith(`${titleLead}: `) ? title.slice(titleLead.length + 2) : undefined
	);

	const date = $derived(updated === undefined ? undefined : formatUpdated(updated));
</script>

{#snippet heading()}
	{#if titleRest === undefined}
		<h1>{title}</h1>
	{:else}
		<h1 aria-label={title}>
			<span class="title-lead">{titleLead}</span>
			<span class="title-rest">{titleRest}</span>
		</h1>
	{/if}
{/snippet}

<main class="page reading-page stack-l sections" {...mainAttributes}>
	{@render heading()}
	{@render children()}

{#if date}
	<p class="updated">
		Last updated <time datetime={date.datetime}>{date.text}</time>.
		{#if footnote}{@render footnote()}{/if}
	</p>
{/if}
</main>

<style>
	/* --measure is in ch, which each element reads in its own font, so a
	   heading's cap would be wider than its paragraph's. Registered as a
	   length, the measure is worked out once here, in the body font, and
	   every element in the page inherits that one width. Without the
	   token it is none, no cap, rather than zero. */
	@property --page-measure {
		syntax: '<length> | none';
		inherits: true;
		initial-value: none;
	}

	/* A word longer than the column breaks rather than widening the page:
	   what a Practice typed, a pasted address. `anywhere` and not the
	   reset's `break-word`, which leaves the word's whole length in the
	   least width a flex item asks for. A table takes the reset's back, or
	   its columns would squeeze ordinary words apart. */
	.page {
		--page-measure: var(--measure);
		overflow-wrap: anywhere;
		padding-block: var(--space-10) var(--space-12);
		padding-inline: max(var(--page-gutter), (100% - var(--page-wide)) / 2);
	}

	/* Prose stops at the measure, centered in the column. :where() keeps
	   these rules at no specificity, so a component that wants the
	   column's width, such as a grid of cards, says so with any rule of
	   its own. */
	/* A section's own blocks join them, whatever they are, such as a
	   tool's fields; a table, or the box one scrolls in, sizes to the table
	   instead. */
	:global(:where(.reading-page) :where(p, ul, ol, dl, blockquote, h1, h2, h3, details)),
	:global(:where(.reading-page, .reading-page section) > :where(:not(section, table, :has(table)))) {
		box-sizing: border-box;
		inline-size: 100%;
		max-inline-size: var(--page-measure);
		margin-inline: auto;
	}

	:global(:where(.reading-page) :where(p, h1, h2, h3)) {
		overflow-wrap: inherit;
	}

	:global(:where(.reading-page) :where(table)) {
		overflow-wrap: break-word;
		margin-inline: auto;
	}

	/* Inside an element that is already capped, the cap is spent: a list
	   in a disclosure keeps the disclosure's left edge. */
	:global(:where(.reading-page) :where(p, ul, ol, dl, blockquote, details, form, .card) :where(p, ul, ol, dl, h2, h3)) {
		inline-size: auto;
		max-inline-size: none;
		margin-inline: 0;
	}

	/* Between the page's sections: wider than the default stack gap, which
	   stays between the paragraphs inside one section. */
	.sections {
		gap: var(--space-10);
	}

	h1 {
		overflow-wrap: anywhere;
		/* tokens:ignore -- a page title's own size, one step past the
		   display step, for the site's pages alone: the app keeps its
		   display step, and a title here has the room to lead. */
		font-size: clamp(2.44140625rem, 1.9rem + 2.2cqi, 3.5rem);
		font-weight: var(--text-display-weight);
		line-height: 1.1;
		letter-spacing: -0.035em;
	}

	.title-lead,
	.title-rest {
		display: block;
	}

	.title-rest {
		margin-block-start: var(--space-3);
		font-size: var(--text-heading-size);
		font-weight: var(--text-heading-weight);
		line-height: var(--text-heading-leading);
		letter-spacing: var(--text-heading-tracking);
	}

	/* A prose list's items get room between them, as paragraphs do. */
	:global(:where(.reading-page) :where(ul.prose-list, ol.prose-list) > li + li) {
		margin-block-start: var(--space-2);
	}

	.updated {
		inline-size: 100%;
		max-inline-size: var(--page-measure);
		margin-inline: auto;
		padding-block-start: var(--space-4);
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
