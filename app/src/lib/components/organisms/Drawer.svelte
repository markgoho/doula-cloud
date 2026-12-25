<script lang="ts">
	import { tick, type Snippet } from 'svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import { didHoldPanel, holdPanelOnCancel } from '#lib/components/cancelOnEscape.js';
	import { didFocusFirstField, syncDialogOpen } from '#lib/components/nativeDialog.js';

	/*
	 * A panel that slides in over the screen from the inline end (#1521),
	 * first built for the Feedback form (#1519) but owning the
	 * behavior on its own -- the form is a consumer, not its definition.
	 *
	 * A native modal <dialog>, like `molecules/Dialog.svelte` (#473), at
	 * every width: `showModal()` gives the top layer, the dimmed and inert
	 * page (`::backdrop`), the focus trap, Escape and focus return, so none
	 * of them is written here.
	 */
	interface Properties {
		open?: boolean;
		/**
		 * Both the dialog's accessible name (as its `aria-label`) and the
		 * visible heading rendered inside it -- the same shape
		 * `ConfirmDialog.svelte` already uses for its title.
		 */
		heading: string;
		/**
		 * One short line under the heading: what the panel is about, such as
		 * the dates or the person it concerns.
		 */
		description?: string;
		/**
		 * Where focus lands on opening: the panel itself, which announces
		 * its name (the default), or the first field, for a form. A caller
		 * that swaps a list for a form while the panel is open changes this
		 * with it, and focus lands again if the swap took the control that
		 * held it (#4547).
		 */
		initialFocus?: 'panel' | 'first-field';
		/**
		 * The id a caller's own control names via `aria-controls`
		 * (a caller's `controlsId`, #1522) -- optional,
		 * since a Drawer with no such control has nothing to be named for.
		 */
		id?: string;
		children: Snippet;
	}

	let { open = $bindable(false), heading, description, initialFocus = 'panel', id, children }: Properties = $props();

	let dialog = $state<HTMLDialogElement>();

	// Closed before the content updates: a caller that unmounts its form on
	// close would take focus out of the panel first.
	$effect.pre(() => {
		if (!open && dialog?.open) dialog.close();
	});

	/*
	 * `showModal()` alone would focus the Close button. The panel carries the
	 * name (`aria-label`), so focusing it announces what opened.
	 */
	$effect(() => {
		syncDialogOpen(dialog, open, landFocus);
	});

	function landFocus(d: HTMLDialogElement) {
		if (initialFocus === 'first-field' && didFocusFirstField(d)) return;
		d.focus();
	}

	$effect(() => {
		void initialFocus;
		void tick().then(() => {
			if (dialog?.open && document.activeElement === document.body) landFocus(dialog);
		});
	});

	// Fires on Escape and on any close() call: the one place that syncs
	// `open` back.
	function handleClose() {
		open = false;
	}
</script>

<svelte:window onkeydown={(event) => didHoldPanel(event, dialog)} />

<div class="scope">
	<dialog {id} bind:this={dialog} aria-label={heading} tabindex="-1" oncancel={holdPanelOnCancel} onclose={handleClose}>
		<div class="head">
			<div class="title">
				<Heading level={2} text={heading} />
				{#if description}
					<p class="description">{description}</p>
				{/if}
			</div>
			<span class="close">
				<Button label="Close" icon="x" iconOnly variant="secondary" onClick={() => (open = false)} />
			</span>
		</div>
		<div class="body">
			{@render children()}
		</div>
	</dialog>
</div>

<style>
	@layer components {
		/*
		 * The measured element (ADR-0024 rule 2): a plain block in normal
		 * flow, so its own width is however much room a caller's layout
		 * actually gives this instance -- the viewport today, wherever
		 * nothing yet narrows it, and whatever a future embedding host
		 * gives it without this component changing at all. Named, the
		 * same `container: name / inline-size` shape `StaffTopBar.svelte`
		 * already uses and for the same reason: an unnamed query that
		 * failed to find this declaration would silently resolve against
		 * the page and be a viewport query again, with no test able to
		 * tell.
		 */
		.scope {
			container: drawer-scope / inline-size;
		}

		/* Set on `dialog`, not on `.scope`: a container query cannot restyle
		   the element that is the container. Full width is the default and
		   the query narrows it, because `layout.usage.spec.ts` (ADR-0025)
		   recognizes only `min-width`. */
		/* The same 30rem the panel is sized with, below. */
		@container drawer-scope (min-width: 30rem) {
			dialog {
				border-start-start-radius: var(--radius-panel);
				border-end-start-radius: var(--radius-panel);
			}
		}

		/*
		 * Over the screen, never beside it (AC1): fixed to the viewport
		 * rather than sized by a layout parent, so the screen under it
		 * keeps its own layout and never reflows.
		 *
		 * The UA's own modal caps (`max-inline-size`/`max-block-size`)
		 * have to go the same way `StaffTopBar`'s full-screen sheet
		 * already overrides them, or a wide panel gets clipped back down
		 * to the UA's own guess at a comfortable dialog size.
		 */
		dialog {
			position: fixed;
			inset-block: 0;
			/* The UA stylesheet centers a <dialog> with `inset: 0` (all
			   four sides) plus `margin: auto`; overriding `margin` alone
			   still leaves its own `inset-inline-start: 0` in effect
			   alongside this rule's `inset-inline-end: 0` below, and with
			   both sides and an explicit width set, the CSS spec's
			   over-constrained resolution keeps `inset-inline-start` and
			   drops `inset-inline-end` in a left-to-right document --
			   measured directly: without this the panel pinned to the
			   wrong edge. `auto` here is what actually cedes the position
			   to `inset-inline-end`. */
			inset-inline-start: auto;
			inset-inline-end: 0;
			margin: 0;
			/* The pairing (ADR-0024 rule 4): `.scope` above is a new
			   containment context, so this re-declares the base size on
			   its child rather than letting the dialog's text inherit
			   whatever `--text-body-size`'s own `cqi` resolved to outside
			   it -- the viewport's width when the panel itself is 30rem,
			   which is not the same number. */
			font-size: var(--text-body-size);
			/* tokens:ignore -- the panel's width is this one organism's
			   decision, as Dialog's is its own; no other surface shares it. */
			inline-size: min(30rem, 100%);
			block-size: 100%;
			max-inline-size: none;
			max-block-size: none;
			padding: 0;
			overflow: hidden;
			border: 0;
			background-color: var(--color-surface-bright);
			color: var(--color-on-surface);
			/* Off-screen at rest, past its own inline-end edge: `translate`'s
			   percentages resolve against the element's own box, not its
			   container, so 100% clears the panel regardless of how wide it
			   rendered (30rem, or the full screen). */
			translate: 100% 0;
		}

		/*
		 * `display` lives here, not on the bare `dialog` selector above:
		 * an author rule wins over the UA stylesheet's own
		 * `dialog:not([open]) { display: none }` regardless of
		 * specificity, so a `display: flex` declared unconditionally
		 * would force the panel visible even while closed -- measured
		 * directly, that broke every "is it still in the document" check
		 * a closed drawer needs to pass.
		 */
		dialog[open] {
			display: flex;
			flex-direction: column;
			translate: 0 0;
		}

		/*
		 * Motion is opt-in (AC3), the same shape `atoms/Checkbox.svelte`
		 * already uses: with no `prefers-reduced-motion` support at all,
		 * or with it set to `reduce`, there is no `transition` at all and
		 * `translate` above simply snaps between its two values.
		 *
		 * `display` and `overlay` ride the same transition so a closing
		 * dialog stays rendered (and, while modal, stays in the top
		 * layer) for the slide's duration instead of vanishing on the
		 * first frame -- `allow-discrete` is what lets a property with no
		 * in-between values (`display: none` <-> `block`) animate at all.
		 */
		@media (prefers-reduced-motion: no-preference) {
			dialog {
				transition:
					translate var(--motion-enter) var(--ease-out),
					display var(--motion-enter) allow-discrete,
					overlay var(--motion-enter) allow-discrete;
			}

			dialog[open] {
				@starting-style {
					translate: 100% 0;
				}
			}
		}

		/* The panel takes focus so its name is announced; it is not a control, so it draws no ring around the whole panel. */
		dialog:focus-visible {
			outline: none;
		}

		dialog::backdrop {
			background-color: transparent;
		}

		dialog[open]::backdrop {
			background-color: color-mix(in oklch, var(--color-scrim) 45%, transparent);
		}

		/* The page dims and clears with the slide. */
		@media (prefers-reduced-motion: no-preference) {
			dialog::backdrop {
				transition:
					background-color var(--motion-enter) var(--ease-out),
					display var(--motion-enter) allow-discrete,
					overlay var(--motion-enter) allow-discrete;
			}

			dialog[open]::backdrop {
				@starting-style {
					background-color: transparent;
				}
			}
		}

		.head {
			display: flex;
			align-items: flex-start;
			justify-content: space-between;
			gap: var(--space-3);
			padding: var(--space-6) var(--space-4) var(--space-3);
		}

		.title {
			display: grid;
			gap: var(--space-1);
			min-inline-size: 0;
		}

		.description {
			margin: 0;
			color: var(--color-on-surface-variant);
			overflow-wrap: anywhere;
		}

		.head .close {
			flex: none;
		}

		.head .close :global(button) {
			border: 0;
			border-radius: var(--radius-pill);
			background-color: var(--color-surface-container-high);
			color: var(--color-on-surface);
		}

		.body {
			display: grid;
			align-content: start;
			gap: var(--space-4);
			flex: 1 1 auto;
			min-block-size: 0;
			/* Room for the focus ring of what comes first, which the scroll would cut. */
			padding: var(--space-1) var(--space-4) var(--space-8);
			overflow-y: auto;
		}	}
</style>
