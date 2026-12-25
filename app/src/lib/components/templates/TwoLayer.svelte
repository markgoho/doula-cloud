<script lang="ts">
	/*
	 * Archetype D -- the two-layer page (ADR-0077). A list that is picked
	 * from sits on the ground beside the white panel that shows what was
	 * picked: Overview, Schedule and Invoices.
	 *
	 * The page's heading and its one action head the list column, so they
	 * stand where every other Staff nav page's heading stands. The list
	 * scrolls by itself under them, and so does the panel, so neither moves
	 * the other. Past `two-layer`'s floor the two sit side by side; below it
	 * the list is the page, and a chosen item opens as the page, under the
	 * same heading, with a way back to the list.
	 *
	 * Selection is the route's, never this Template's: the page puts what
	 * was chosen in its address (a path or a search parameter), draws each
	 * list entry as a link to it, and tells this Template `hasSelection`.
	 * Back, reload and a shared link then all land on the same item, and
	 * this Template holds no state that could disagree with the address.
	 * `listHref` is where the list alone is, and what the way back follows.
	 * Opening an entry by keyboard moves focus to the panel's heading, and
	 * coming back to the list returns it to the entry.
	 *
	 * A wide screen with nothing chosen shows `nothingChosen` in the panel,
	 * which a page leaves out when it opens its first item by default.
	 *
	 * Why a Template and not three pages' own grids: the heading's place, the
	 * two scrolls and the stack are one decision (ADR-0018's bar of two
	 * consumers, met three times over). A page holds none of it.
	 */
	import { orReload } from '#lib/readWords.js';
	import type { Snippet } from 'svelte';
	import BackLink from '#lib/components/molecules/BackLink.svelte';
	import PageHeader from '#lib/components/molecules/PageHeader.svelte';
	import PageReadPending from '#lib/components/molecules/PageReadPending.svelte';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import { panelFocus } from './panelFocus.js';
	import { LOADED_PAGE, type PageReadState, type PageTitling } from '#lib/pageRead.svelte.js';

	interface Properties extends PageTitling {
		/**
		The one action the page is for, beside the title.
		*/
		actions?: Snippet;
		/**
		A line under the title and above the list, such as the span of dates
		the list covers.
		*/
		intro?: Snippet;
		/**
		The list. Each entry is a link to its own address and the chosen
		one carries `aria-current="true"`.
		*/
		list: Snippet;
		/**
		What the chosen entry shows, in the panel.
		*/
		detail: Snippet;
		/**
		Shown in the panel of a wide screen when nothing is chosen.
		*/
		nothingChosen?: Snippet;
		/**
		An entry is chosen. A narrow screen then shows `detail` in place of
		the list, under the title.
		*/
		hasSelection: boolean;
		/**
		The list holds nothing, with no filter or search narrowing it. The
		page is then one panel at every width: the head and `list`, at a
		reading measure, and no panel beside them.
		*/
		isEmpty?: boolean;
		/**
		A narrow screen with an entry chosen draws the entry's own heading as
		the page's, under the way back, and keeps the title for assistive
		technology only: Settings, where each entry is a page of its own.
		*/
		isTitleFoldedWhenChosen?: boolean;
		/**
		Where the list alone is. The way back from a chosen entry follows it
		on a narrow screen.
		*/
		listHref: string;
		/**
		The way back's words. Never the nav item's own name, which the nav
		already says: "All invoices", "Everything", the list's own word.
		*/
		listLabel: string;
		read?: PageReadState;
		/**
		What the head draws under the title while the read loads: only what is
		known without it, such as the day.
		*/
		pendingIntro?: Snippet;
	}

	let {
		title,
		serviceName,
		actions,
		intro,
		list,
		detail,
		nothingChosen,
		hasSelection,
		isEmpty = false,
		isTitleFoldedWhenChosen = false,
		listHref,
		listLabel,
		read = LOADED_PAGE,
		pendingIntro
	}: Properties = $props();

	const isOnePanel = $derived(isEmpty && read.status === 'loaded');

	let listElement = $state<HTMLElement>();
	let panelElement = $state<HTMLElement>();
	const opening = panelFocus(() => panelElement);

	let wasSelected = false;
	$effect(() => {
		const isSelected = hasSelection;
		if (wasSelected && !isSelected) {
			opening.returnTo(listElement);
		}
		wasSelected = isSelected;
	});
	$effect(() => opening.stop);
</script>

<PageTitle page={title} {serviceName} isPending={read.status === 'loading'} />

<div class="two-layer" data-two-layer>
	<div
		class="layers"
		class:is-empty={isOnePanel}
		class:has-selection={hasSelection && !isOnePanel}
		class:folds-title={isTitleFoldedWhenChosen}
	>
		<div class="head">
			{#if read.status === 'loaded'}
				<PageHeader {title} {actions} />
				{#if intro}
					<div>{@render intro()}</div>
				{/if}
			{:else if read.status === 'loading'}
				<PageHeader {title} />
				{#if pendingIntro}
					<div>{@render pendingIntro()}</div>
				{/if}
			{:else}
				<PageReadPending {title} {read} skeleton="row" inHeaderRow />
			{/if}
		</div>

		{#if read.status === 'loaded'}
			<div class="list" bind:this={listElement} onclickcapture={opening.note}>{@render list()}</div>
			{#if !isOnePanel}
				<div class="panel" bind:this={panelElement}>
					<div class="back"><BackLink href={listHref} label={listLabel} /></div>
					{#if hasSelection}
						{@render detail()}
					{:else if nothingChosen}
						{@render nothingChosen()}
					{/if}
				</div>
			{/if}
		{:else if read.status === 'failed'}
			<div class="list"><Notice variant="error" message={orReload(read.message)} /></div>
		{:else}
			<div class="list" role="status" aria-busy="true" aria-label={read.label}>
				<stack-l space="var(--space-group)">
					{#each [4, 2] as rows, section (section)}
						<stack-l space="var(--space-1)">
							<Skeleton variant="section" lines={1} />
							<Skeleton variant="entry" lines={rows} />
						</stack-l>
					{/each}
				</stack-l>
			</div>
			<div class="panel">
				<stack-l space="var(--space-group)">
					<Skeleton variant="entry" lines={1} />
					<Skeleton variant="text" lines={3} />
				</stack-l>
			</div>
		{/if}
	</div>
</div>

<style>
	@layer components {
		.two-layer {
			container: two-layer / inline-size;
			min-inline-size: 0;
		}

		.two-layer > * {
			font-size: var(--text-body-size);
		}

		/* Stacked: the list is the page, or the chosen entry is. The panel
		   of the shell is white and the page is read in it, so this is
		   too. */
		.layers {
			display: grid;
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: auto;
			align-content: start;
			min-block-size: 100%;
			padding-block: var(--page-top, var(--space-8)) var(--space-8);
			padding-inline: var(--page-gutter);
			border-radius: var(--panel-radius, var(--radius-panel));
			background-color: var(--color-surface-bright);
		}

		.head,
		.list,
		.panel {
			min-inline-size: 0;
		}

		.head {
			display: flex;
			flex-direction: column;
			gap: var(--space-related);
		}

		.list,
		.panel {
			padding-block-start: var(--space-group);
		}

		.panel {
			display: none;
		}

		.is-empty > * {
			max-inline-size: var(--measure);
		}

		.has-selection .list {
			display: none;
		}

		.has-selection .panel {
			display: block;
		}

		.back {
			padding-block-end: var(--space-group);
		}

		/* Out of the flow and clipped to nothing: the heading stays for
		   assistive technology at its own size, and takes no room. */
		.folds-title.has-selection > .head {
			position: absolute;
			clip-path: inset(50%);
		}

		.folds-title.has-selection > .panel {
			padding-block-start: 0;
		}

		.folds-title.has-selection .back {
			padding-block-end: var(--space-related);
		}

		/* Unavoidable (ADR-0024): list beside panel and one layer at a time
		   are two presentations of three regions, and nothing intrinsic picks
		   between them. 52rem is a decided floor, the list column's 24rem and
		   a panel of 28rem, which holds a Visit or an Invoice's facts on one
		   line. */
		@container two-layer (min-width: 52rem) {
			.two-layer .layers.is-empty {
				min-block-size: var(--stage-block-size, 100dvh);
			}

			.two-layer .layers:not(.is-empty) {
				grid-template-columns: minmax(var(--list-column-min), var(--list-column-max)) minmax(0, 1fr);
				grid-template-rows: auto minmax(0, 1fr);
				column-gap: 0;
				block-size: var(--stage-block-size, 100dvh);
				padding: 0;
				background-color: transparent;
			}

			.two-layer .layers:not(.is-empty) > .head {
				position: static;
				clip-path: none;
				grid-column: 1;
				grid-row: 1;
				padding-block-start: var(--page-top, var(--space-8));
				padding-inline: var(--page-gutter);
			}

			.two-layer .layers:not(.is-empty) > .list {
				display: block;
				grid-column: 1;
				grid-row: 2;
				overflow-y: auto;
				padding-inline: var(--page-gutter);
				padding-block-end: var(--space-8);
				scrollbar-width: thin;
			}

			.two-layer .layers:not(.is-empty) > .panel {
				display: block;
				grid-column: 2;
				grid-row: 1 / span 2;
				overflow-y: auto;
				padding: var(--page-top, var(--space-8)) var(--page-gutter) var(--space-8);
				border-radius: var(--panel-radius, var(--radius-panel));
				background-color: var(--color-surface-bright);
			}

			.back {
				display: none;
			}
		}
	}
</style>
