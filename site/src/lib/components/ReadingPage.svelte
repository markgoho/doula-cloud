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
		// A long title's opening words, set large, with the rest of the
		// title under them at heading size, in the same `h1` (a bill's
		// number, then its title).
		titleLead?: string;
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

	let { title, titleLead, updated, markLinksHome = false, footnote, mainAttributes = {}, children }: Properties = $props();

	const titleRest = $derived(
		titleLead !== undefined && title.startsWith(`${titleLead}: `) ? title.slice(titleLead.length + 2) : undefined
	);

	const date = $derived(updated === undefined ? undefined : formatUpdated(updated));
</script>

<div class="page reading-page">
	<center-l class="column">
		<stack-l class="sections">
			<main {...mainAttributes}>
				<stack-l class="sections">
					<stack-l class="masthead">
						{#if markLinksHome}
							<a class="home" href="/" aria-label={PRODUCT_NAME}><SiteMark /></a>
						{/if}
						{#if titleRest === undefined}
							<h1>{title}</h1>
						{:else}
							<h1 aria-label={title}>
								<span class="title-lead">{titleLead}</span>
								<span class="title-rest">{titleRest}</span>
							</h1>
						{/if}
					</stack-l>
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

	.page {
		--page-measure: var(--measure);
		padding-block: var(--space-8) var(--space-12);
		padding-inline: var(--page-gutter);
	}

	.column {
		max-inline-size: var(--page-wide);
	}

	/* Prose stops at the measure, centered in the column. :where() keeps
	   these rules at no specificity, so a component that wants the
	   column's width, such as a grid of cards, says so with any rule of
	   its own. */
	/* A section's own blocks join them, whatever they are, such as a
	   tool's fields; one with a table in it sizes to the table instead. */
	:global(:where(.reading-page) :where(p, ul, ol, dl, blockquote, h1, h2, h3, details)),
	:global(:where(.reading-page main > stack-l, .reading-page section > stack-l) > :where(:not(section, table, :has(table)))) {
		box-sizing: border-box;
		inline-size: 100%;
		max-inline-size: var(--page-measure);
		margin-inline: auto;
	}

	:global(:where(.reading-page) :where(table)) {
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
		gap: var(--space-8);
	}

	.masthead {
		inline-size: 100%;
		max-inline-size: var(--page-measure);
		margin-inline: auto;
	}

	.home {
		align-self: start;
	}

	h1 {
		overflow-wrap: anywhere;
		font-size: var(--text-display-size);
		font-weight: var(--text-display-weight);
		line-height: var(--text-display-leading);
		letter-spacing: var(--text-display-tracking);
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
