<!--
@component
Every page of Help (ADR-0087): the question at /help, a reader's list, a
section in one reader's version, the same section with no reader chosen, the
short page for a section a reader doesn't have, and the pages that are the
same for everyone. What it says is worked out in pages.ts, links included.

The reader is chosen by the tabs across the top, and stays because it is in
the address. The menu folds under "Help pages", and stands open beside the
page where there is room. No script.
-->
<script lang="ts">
	import { formatPageTitle, SITE_ORIGIN } from '#lib/product.js';
	import { helpStructuredData, structuredDataTag } from '#lib/structuredData.js';
	import HelpChoices from './HelpChoices.svelte';
	import HelpList from './HelpList.svelte';
	import HelpMenu from './HelpMenu.svelte';
	import HelpSectionBody from './HelpSectionBody.svelte';
	import type { HelpPage } from './pages.js';
	import Runs from './Runs.svelte';

	let { page }: { page: HelpPage } = $props();

	const isOneReaders = $derived(page.tabs.length > 0);
	const heading = $derived(page.heading === 'Help' ? page.title : `${page.title}, Help`);
	const tabTitle = $derived(formatPageTitle(heading));
	const structuredData = $derived(
		structuredDataTag(helpStructuredData({ path: page.canonicalPath, title: page.heading, description: page.description }, page.parents))
	);
</script>

<svelte:head>
	<title>{`${tabTitle}`}</title>
	<meta name="description" content={page.description} />
	<meta name="robots" content={page.isIndexed ? 'index, follow' : 'noindex, follow'} />
	{#if page.isIndexed}
		<link rel="canonical" href={`${SITE_ORIGIN}${page.canonicalPath}`} />
		<!-- eslint-disable-next-line svelte/no-at-html-tags -- serializeForScript escapes every "<" -->
		{@html structuredData}
	{/if}
</svelte:head>

<div class="help">
	{#if isOneReaders}
		<nav class="readers column" aria-labelledby="how-i-work"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
			<p id="how-i-work">Show me Help for how I work</p>
			<HelpChoices choices={page.tabs} isTabs />
		</nav>
	{/if}
	<div class="column body" class:has-menu={page.menu.length > 0}>
		{#if page.menu.length > 0}
			<nav class="menu" aria-label="Help pages">
				<details>
					<summary>Help pages</summary>
					<HelpMenu links={page.menu} />
				</details>
			</nav>
		{/if}
		<main>
			<h1>{page.heading}</h1>
			{#if page.purpose.length > 0}<p class="purpose"><Runs runs={page.purpose} /></p>{/if}
			{#if page.body.kind === 'section'}
				<HelpSectionBody body={page.body} />
			{:else if page.body.kind === 'choice'}
				<h2>How do you work?</h2>
				<HelpChoices choices={page.body.choices} />
				{#if page.body.others.length > 0}
					<h2>The same for everyone</h2>
					<HelpList links={page.body.others} />
				{/if}
			{:else if page.body.kind === 'list'}
				<HelpList links={page.body.pages} />
			{:else}
				{#each page.body.words as line, index (index)}<p class="purpose"><Runs runs={line} /></p>{/each}
			{/if}
			<p class="stuck">Still stuck? Write to <a href="mailto:hello@doula.cloud">hello@doula.cloud</a> and I'll help.</p>
		</main>
	</div>
</div>

<style>
	.help {
		container: help / inline-size;
	}

	/* On the children: a container's own cqi is measured against the one outside it. */
	.help > * {
		font-size: var(--text-body-size);
	}

	.column {
		padding-inline: max(var(--page-gutter), (100% - var(--page-wide)) / 2);
	}

	.readers {
		position: sticky;
		z-index: 1;
		inset-block-start: 0;
		padding-block: var(--space-3);
		background: var(--color-surface-container-high);
	}

	#how-i-work {
		margin-block-end: var(--space-2);
		color: var(--color-on-surface-variant);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
	}

	.body {
		--marker-size: 1.9rem; /* tokens:ignore -- a marker's drawn size, on the screen and beside its part */
		--marker-size-sm: 1.5rem; /* tokens:ignore -- the same over a phone's narrower picture */
		/* What the tabs take while they stay at the top, so a part a marker opens isn't under them. */
		--help-tabs-room: 9rem; /* tokens:ignore -- the height of the tabs under their label */
		padding-block: var(--space-8) var(--space-12);
	}

	.has-menu {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		padding-block-start: var(--space-4);
		gap: var(--space-6);
	}

	.menu {
		border-radius: var(--radius-card);
		background: var(--color-surface-bright);
	}

	.menu details[open] {
		padding-block-end: var(--space-2);
	}

	summary {
		display: list-item;
		align-content: center;
		min-block-size: var(--hit-target-min);
		padding-inline: var(--space-4);
		font-weight: var(--font-weight-semibold);
		cursor: pointer;
	}

	summary:focus-visible,
	main :global(a:focus-visible) {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}

	main {
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
		min-inline-size: 0;
	}

	.stuck a {
		color: var(--color-primary);
	}

	h1 {
		overflow-wrap: anywhere;
		/* tokens:ignore -- the site's page title size, the same as ReadingPage's. */
		font-size: clamp(2.44140625rem, 1.9rem + 2.2cqi, 3.5rem);
		font-weight: var(--text-display-weight);
		line-height: 1.1;
		letter-spacing: -0.035em;
	}

	h2 {
		font-size: var(--text-heading-size);
		font-weight: var(--text-heading-weight);
		line-height: var(--text-heading-leading);
		letter-spacing: var(--text-heading-tracking);
	}

	.purpose {
		max-inline-size: var(--measure);
		font-size: var(--text-subheading-size);
		line-height: 1.5;
	}

	.stuck {
		padding-block-start: var(--space-4);
		color: var(--color-on-surface-variant);
	}

	/* From where the menu's longest name and a part of a screen at its own size sit
	   side by side. The menu is then always open, so it has nothing to fold it
	   with. A browser that can't show a closed one's links keeps it folded. */
	@container help (inline-size >= 64rem) {
		@supports selector(::details-content) {
			.has-menu {
				grid-template-columns: 12rem minmax(0, 1fr); /* tokens:ignore -- the longest name on the menu */
				gap: var(--space-10);
				padding-block-start: var(--space-8);
			}

			.menu {
				position: sticky;
				inset-block-start: var(--help-tabs-room);
				align-self: start;
				max-block-size: calc(100dvh - var(--help-tabs-room));
				overflow-y: auto;
				border-radius: 0;
				background: none;
			}

			.menu details::details-content {
				content-visibility: visible;
			}

			.menu summary {
				display: none;
			}
		}
	}

	/* Where the four tabs take two rows, which is too much of a small window to hold on to. */
	@container help (inline-size < 48rem) {
		.body {
			--help-tabs-room: var(--space-4);
		}

		.readers {
			position: static;
		}
	}
</style>
