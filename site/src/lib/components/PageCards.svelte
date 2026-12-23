<!--
@component
Search pages as cards (#3255): the section's kind above the title, the
description under it, the whole card one link. The grid takes as many
columns as fit at a card's minimum, so it needs no media query (ADR-0024).
-->
<script lang="ts">
	import { SEARCH_PAGE_SECTIONS, sectionOf, type SearchPage } from '#lib/searchPage.js';

	interface Properties {
		pages: SearchPage[];
		// Off under a section's own heading, where it would repeat it.
		hasKind?: boolean;
	}

	let { pages, hasKind = true }: Properties = $props();
</script>

<ul>
	{#each pages as page (page.path)}
		<li>
			<a href={page.path}>
				{#if hasKind}
					<span class="kind">{SEARCH_PAGE_SECTIONS[sectionOf(page.path)].kind}</span>
				{/if}
				<span class="title">{page.title}</span>
				<span class="description">{page.description}</span>
			</a>
		</li>
	{/each}
</ul>

<style>
	ul {
		list-style: none;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, calc(30 * var(--digit-width))), 1fr));
		max-inline-size: none;
		gap: var(--space-4);
	}

	/* One or two cards, such as "Read next", sit in the prose column and
	   share its edges; three or more take the page's width. */
	ul:not(:has(> li:nth-child(3))) {
		max-inline-size: var(--page-measure, var(--measure));
	}

	/* Two cards fill the row, whatever its width. */
	ul:has(> li:nth-child(2)):not(:has(> li:nth-child(3))) {
		grid-template-columns: repeat(auto-fit, minmax(min(100%, calc(30 * var(--digit-width))), 1fr));
	}

	a {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		block-size: 100%;
		box-sizing: border-box;
		padding: var(--space-5);
		border-radius: var(--radius-card);
		background: var(--color-surface-bright);
		color: var(--color-on-surface-variant);
		text-decoration: none;
	}

	a:hover {
		background-color: var(--color-primary-container);
	}

	a:hover .title {
		text-decoration: underline;
	}

	.kind {
		color: var(--color-on-surface-muted);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
	}

	.title {
		color: var(--color-primary);
		font-size: var(--text-subheading-size);
		font-weight: var(--text-subheading-weight);
		line-height: var(--text-subheading-leading);
		letter-spacing: var(--text-subheading-tracking);
	}

	.description {
		color: var(--color-on-surface-variant);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
	}
</style>
