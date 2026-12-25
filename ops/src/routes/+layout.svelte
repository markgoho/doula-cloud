<script lang="ts">
	import '../../../app/src/lib/styles/app.css';
	import { beforeNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page, updated } from '$app/state';
	import { registerLayoutPrimitives } from '../../../app/src/lib/primitives/index.js';
	import { skewReloadHref } from '../../../app/src/lib/versionSkew.js';
	import ServiceNavigation from '#lib/components/ServiceNavigation.svelte';
	import type { Operator } from '#lib/session.js';

	let { children } = $props();

	// Before the page is drawn, never in onMount: a child's mount runs first, and
	// a page that measures itself there would read the frame's default width (#4661).
	registerLayoutPrimitives();

	beforeNavigate((navigation) => {
		const href = skewReloadHref(updated.current, navigation);
		if (href) location.assign(href);
	});

	const operator = $derived(page.data.operator as Operator | undefined);
</script>

<div class="shell"><div class="frame" class:signed-out={!operator}>
	<div class="chrome">
		<ServiceNavigation {operator} pathname={page.url.pathname} onsignedout={() => goto(resolve('/signed-out'))} />
	</div>
	<main id="main" tabindex="-1">
		<div class="panel">
			<stack-l>
				{@render children()}
			</stack-l>
		</div>
	</main>
</div></div>

<style>
	@layer base {
		:global(a) {
			color: var(--color-primary);
		}

		:global(a:hover) {
			color: var(--color-primary-hover);
		}
	}

	.shell {
		container: shell / inline-size;
	}

	.frame {
		display: grid;
		grid-template-columns: var(--shell-nav-width) minmax(0, 1fr);
		min-block-size: 100dvh;
		background-color: var(--color-surface);
	}

	.shell > * {
		font-size: var(--text-body-size);
	}

	.frame.signed-out {
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: auto 1fr;
	}

	.chrome {
		position: sticky;
		inset-block-start: 0;
		display: flex;
		flex-direction: column;
		block-size: 100dvh;
		overflow-y: auto;
	}

	.signed-out .chrome {
		position: static;
		block-size: auto;
	}

	.chrome > :global(header) {
		flex: 1;
	}

	main {
		min-inline-size: 0;
		padding: var(--shell-ground) var(--shell-ground) var(--shell-ground) 0;
		--page-gutter: var(--panel-inset);
		--page-top: var(--panel-top);
		--stage-block-size: calc(100dvh - 2 * var(--shell-ground));
	}

	main:focus-visible {
		outline-offset: calc(-1 * var(--focus-ring-width));
	}

	.panel {
		min-block-size: 100%;
		box-sizing: border-box;
		padding: var(--page-top) var(--page-gutter) var(--space-12);
		border-radius: var(--radius-panel);
		background-color: var(--color-surface-bright);
	}

	main:has(:global([data-two-layer])) .panel {
		padding: 0;
		border-radius: 0;
		background-color: transparent;
	}

	.signed-out main {
		padding-inline: var(--space-3);
	}

	.signed-out .panel {
		max-inline-size: 40rem;
		min-block-size: 0;
	}

	main :global(p) {
		max-inline-size: var(--measure);
	}

	main :global(h1),
	main :global(h2),
	main :global(h3) {
		margin: 0;
	}

	main :global(.page-head) {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2) var(--space-6);
	}

	main :global(.page-head > .actions) {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-3);
	}

	main :global(.sub) {
		margin: 0;
		color: var(--color-on-surface-muted);
	}

	main :global(a.pill) {
		display: inline-flex;
		align-items: center;
		min-block-size: var(--hit-target-min);
		padding: var(--space-1) var(--space-4);
		border-radius: var(--radius-pill);
		color: var(--color-on-surface);
		background-color: var(--color-surface-container-high);
		font-weight: var(--font-weight-semibold);
		text-decoration: none;
	}

	main :global(a.pill:hover) {
		color: var(--color-on-surface);
		background-color: var(--color-surface-container-highest);
	}

	main :global(ul.rows) {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	main :global(ul.rows > li) {
		padding: var(--space-4) var(--space-5);
		border-radius: var(--radius-card);
		background-color: var(--color-surface-container);
	}

	main :global(stack-l > *) {
		min-inline-size: 0;
	}

	main :global(.table-scroll) {
		max-inline-size: 100%;
		overflow-x: auto;
	}

	main :global(table.quiet) {
		inline-size: 100%;
		border-collapse: separate;
		border-spacing: 0 var(--space-1);
	}

	main :global(table.quiet) {
		min-inline-size: 28rem;
	}

	main :global(table.quiet:has(thead th:nth-child(4))) {
		min-inline-size: max-content;
	}

	main :global(table.quiet caption) {
		padding-block-end: var(--space-2);
		font-weight: var(--font-weight-semibold);
		text-align: start;
	}

	main :global(table.quiet :is(th, td)) {
		padding: var(--space-3) var(--space-4);
		text-align: start;
		vertical-align: top;
		background-color: var(--color-surface-container);
	}

	main :global(table.quiet thead :is(th, td)) {
		padding-block: var(--space-1);
		color: var(--color-on-surface-muted);
		font-weight: var(--font-weight-medium);
		background: none;
	}

	main :global(table.quiet tbody th) {
		font-weight: var(--font-weight-normal);
		overflow-wrap: anywhere;
	}

	main :global(table.quiet tr > :first-child) {
		border-start-start-radius: var(--radius-field);
		border-end-start-radius: var(--radius-field);
	}

	main :global(table.quiet tr > :last-child) {
		border-start-end-radius: var(--radius-field);
		border-end-end-radius: var(--radius-field);
	}

	main :global(table.quiet tfoot :is(th, td)) {
		font-weight: var(--font-weight-semibold);
		background: none;
	}

	main :global(table.quiet .number) {
		text-align: end;
		font-variant-numeric: tabular-nums;
	}

	@container shell (width < 48rem) {
		.frame {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: auto 1fr;
		}

		.chrome {
			position: static;
			block-size: auto;
			overflow: visible;
		}

		main {
			padding: 0 var(--space-2) var(--space-2);
			--page-gutter: var(--space-4);
		}

		.panel {
			padding-block-end: var(--space-10);
		}
	}
</style>
