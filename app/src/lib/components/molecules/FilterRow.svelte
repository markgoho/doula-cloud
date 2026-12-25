<script lang="ts">
	/*
	 * The one quiet row that narrows a list (ADR-0077, #3561): the pills that
	 * act at once, a select for days or for a Doula (each drawn only where the
	 * data holds a choice), then "More filters (n)" for the rest. The On call
	 * roster, the Schedule and the Clients list share it, so the three read as
	 * one product.
	 *
	 * The Clients list uses the other shape (#3613): `tabs`, the one choice
	 * the list is of, above the row, then `narrow`, the switches and selects
	 * that narrow it, with no Apply and no fold of their own: they sit in the row from 43rem of its own width and behind
	 * "Filters (n)" under that. A switch is a `box` link with a check square
	 * that is always drawn, so none changes size or place when it is turned
	 * on or off.
	 *
	 * A real `<form method="get">`, so Enter submits it and, with no script, a
	 * pill link or Apply still reaches the right address. `onSubmit` is the
	 * route's upgrade to a client-side navigation and owns `preventDefault()`.
	 * With `onChangeApply`, a box, a radio or a select applies when changed
	 * (`ChangeApply`: a 250ms settle, a select the keyboard stepped waits for
	 * Enter or for focus to leave it). A typed field waits for Apply or Enter,
	 * so a list never moves under the person typing: `typed` draws such fields
	 * under the row with the one Apply. With none, Apply sits at the end of
	 * the fold, where it is only for a person with no script and for the
	 * fields typed there.
	 *
	 * The fold is a native `<details>`: its summary stays where it sits in the
	 * row, open or closed, and its content takes the line below (where
	 * `::details-content` is supported; elsewhere the whole fold takes a line
	 * of its own while open). It opens by itself only while a filter
	 * in it is on or while a refusal must be seen (`isForcedOpen`).
	 *
	 * `status` is the result in a few words, drawn as one muted line above the
	 * row, and a polite live region so a new range is announced.
	 */
	import { untrack, type Snippet } from 'svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Tabs from '#lib/components/molecules/Tabs.svelte';
	import { ChangeApply, type OnChangeApply } from '#lib/changeApply.js';
	import type { Properties } from './FilterRow.types.js';

	const uid = $props.id();
	let {
		action,
		onSubmit,
		onChangeApply,
		label,
		status,
		isStatusHidden = false,
		statusId = `filter-row-status-${uid}`,
		moreCount = 0,
		isForcedOpen = false,
		isBusy = false,
		clearHref,
		onClear,
		search,
		children,
		tabs,
		narrow,
		narrowCount = 0,
		narrowControls = 2,
		typed,
		more,
		moreActions
	}: Properties = $props();

	const changes = new ChangeApply(() => onChangeApply);
	$effect(() => changes.cancel);

	function handleSubmit(event: SubmitEvent) {
		changes.handleSubmit();
		onSubmit?.(event);
	}

	let statusLine = $state<HTMLParagraphElement>();

	/**
	 * Moves focus to the result line, so a keyboard user who has just changed
	 * a filter lands on its result and not at the top of the page.
	 */
	export function focusStatus() {
		statusLine?.focus();
	}

	let isOpen = $state(untrack(() => moreCount > 0));
	$effect(() => {
		if (isForcedOpen) isOpen = true;
	});
	const summary = $derived(moreCount > 0 ? `More filters (${moreCount})` : 'More filters');

	let isNarrowOpen = $state(untrack(() => narrowCount > 0));
	const narrowSummary = $derived(narrowCount > 0 ? `Filters (${narrowCount})` : 'Filters');
</script>

<svelte:window onpopstate={changes.handlePopstate} />

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<!-- typed-work:ignore: a filter, kept in the address. -->
<!-- stacked-form:ignore: the one GET narrowing form: pills, a search and a fold of filters, not a stack of questions -->
<form
	method="get"
	{action}
	novalidate
	onsubmit={handleSubmit}
	onchange={changes.handleChange}
	onkeydown={changes.handleKeydown}
	onkeyup={changes.handleKeyup}
	onfocusin={changes.handleFocusin}
	onfocusout={changes.handleFocusout}
>
	{#if tabs}<Tabs {label} {tabs} />{/if}
	{#if status !== undefined}
		<p id={statusId} role="status" class="status" class:visually-hidden={isStatusHidden} tabindex="-1" bind:this={statusLine}>{status}</p>
	{/if}
	<div class="row">
		{#if search}
			<div class="search">{@render search()}</div>
		{/if}
		{#if children}
			<div class="pills" role="group" aria-label={label}>
				{@render children()}
			</div>
		{/if}
		{#if narrow && narrowControls <= 1}
			<div class="narrow-single">{@render narrow()}</div>
		{:else if narrow}
			<details class="narrow" open={isNarrowOpen} ontoggle={(event) => (isNarrowOpen = event.currentTarget.open)}>
				<summary><span class="summary-words"><span>{narrowSummary}</span></span><Icon name="caret-down" size={16} /></summary>
				<div class="narrow-items">{@render narrow()}</div>
			</details>
		{/if}
		{#if more}
			<details class="fold" open={isOpen} ontoggle={(event) => (isOpen = event.currentTarget.open)}>
				<summary>{summary}</summary>
				<div class="inside">
					{@render more()}
					{#if !typed}
						<div class="apply">
							<Button label="Apply" type="submit" loading={isBusy} />
							{#if clearHref}
								<Link href={clearHref} label="Clear filters" onClick={onClear} />
							{/if}
							{@render moreActions?.()}
						</div>
					{/if}
				</div>
			</details>
		{/if}
	</div>
	{#if typed}
		<div class="typed">
			{@render typed()}
			<Button label="Apply" type="submit" loading={isBusy} />
			{#if clearHref}
				<Link href={clearHref} label="Clear filters" onClick={onClear} />
			{/if}
		</div>
	{/if}
</form>

<style>
	@layer components {
		form {
			display: flex;
			flex-direction: column;
			gap: var(--space-related);
		}

		.status {
			margin: 0;
			color: var(--color-on-surface-variant);
			font-size: var(--text-meta-size);
			line-height: var(--text-meta-leading);
		}

		p.status:not(.visually-hidden) {
			inline-size: fit-content;
		}

		.status:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.row {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-2) var(--space-1);
		}

		/* Tabs with nothing to narrow, as a contractor's Clients list has. */
		.row:not(:has(*)) {
			display: none;
		}

		.pills {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-2);
			min-inline-size: 0;
		}

		form {
			container: filter-row / inline-size;
			inline-size: 100%;
		}

		form > * {
			font-size: var(--text-body-size);
		}

		.narrow,
		.narrow-single {
			min-inline-size: 0;
		}

		.narrow-single {
			display: contents;
		}

		/*
		 * The summary keeps its place in the row, open or closed, and the
		 * items it opens take the line below it, as the fold's do.
		 */
		@supports selector(::details-content) {
			.narrow,
			.narrow[open] {
				display: contents;
			}

			.narrow::details-content {
				order: 1;
				flex-basis: 100%;
				min-inline-size: 0;
			}
		}

		.narrow > summary {
			display: inline-flex;
			align-items: center;
			gap: var(--space-2);
			min-block-size: var(--hit-target-min);
			padding-inline: var(--space-4);
			border-radius: var(--radius-pill);
			background-color: var(--color-surface-container-high);
			color: var(--color-on-surface-variant);
			font-size: var(--text-label-size);
			font-weight: var(--font-weight-medium);
			cursor: pointer;
			list-style: none;
		}

		/* The words keep the room "Filters (9)" takes, so the count appearing moves nothing. */
		.summary-words {
			display: inline-grid;
			justify-items: center;
		}

		.summary-words > span,
		.summary-words::after {
			grid-area: 1 / 1;
		}

		.summary-words::after {
			content: 'Filters (9)';
			visibility: hidden;
		}

		.narrow > summary::-webkit-details-marker {
			display: none;
		}

		.narrow[open] > summary {
			background-color: var(--color-surface-container-highest);
		}

		.narrow > summary:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.narrow-items {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-2);
			padding-block: var(--space-related);
		}

		@container filter-row (min-width: 43rem) {
			@supports selector(::details-content) {
				.narrow,
				.narrow-items {
					display: contents;
				}

				.narrow > summary {
					display: none;
				}

				.narrow::details-content {
					content-visibility: visible;
					display: contents;
				}
			}
		}

		.search {
			flex: 1 1 calc(16 * var(--digit-width));
			max-inline-size: calc(26 * var(--digit-width));
		}

		.search:empty,
		.search:has(> :global(div:empty)) {
			display: none;
		}

		.fold {
			min-inline-size: 0;
		}

		.fold[open] {
			flex-basis: 100%;
		}

		@supports selector(::details-content) {
			.fold,
			.fold[open] {
				display: contents;
			}

			.fold::details-content {
				order: 1;
				flex-basis: 100%;
				min-inline-size: 0;
			}
		}

		summary {
			cursor: pointer;
			display: flex;
			align-items: center;
			min-block-size: var(--hit-target-min);
			font-size: var(--text-label-size);
			font-weight: var(--font-weight-medium);
			color: var(--color-primary);
		}

		.fold[open] > summary {
			inline-size: fit-content;
		}

		summary:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.inside {
			display: flex;
			flex-direction: column;
			align-items: flex-start;
			gap: var(--space-related);
			padding-block: var(--space-related);
		}

		.apply,
		.typed {
			display: flex;
			flex-wrap: wrap;
			align-items: flex-end;
			gap: var(--space-related) var(--space-group);
		}

		.apply {
			align-items: center;
		}
	}
</style>
