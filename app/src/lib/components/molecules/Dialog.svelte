<script lang="ts">
	import type { Snippet } from 'svelte';
	import { syncDialogOpen } from '#lib/components/nativeDialog.js';

	/*
	 * The generic native-<dialog> primitive (#473): showModal()/close() so
	 * the top layer, light dismiss, Escape and focus return are the
	 * browser's job, never hand-rolled again. StaffTopBar's sheet is the
	 * one existing hand-written version of this; new call sites use this
	 * instead.
	 */
	interface Properties {
		open?: boolean;
		label: string;
		/**
		 * A form with fields on one line (#3034): the dialog is as wide as
		 * those lines need, up to a width of its own, and never the page's.
		 * Without it a dialog holds a sentence and a choice and stops at a
		 * reading width.
		 */
		isWide?: boolean;
		children: Snippet;
	}

	let { open = $bindable(false), label, isWide = false, children }: Properties = $props();

	let dialog = $state<HTMLDialogElement>();

	// The sync-and-guard logic is `nativeDialog.ts`'s `syncDialogOpen`
	// (#1521), shared with `organisms/Drawer.svelte`; this is always modal.
	$effect(() => {
		syncDialogOpen(dialog, open, (d) => {
			d.showModal();
			focusFirstField(d);
		});
	});

	/*
	 * A dialog that asks fields opens with focus in the first (#2755). The
	 * browser's own choice is the first focusable thing, which is a heading a
	 * consumer made focusable; a dialog with no field keeps the browser's.
	 */
	function focusFirstField(d: HTMLDialogElement) {
		d.querySelector<HTMLElement>('input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled)')?.focus();
	}

	// Fires on Escape and on any close() call, so this is the one place
	// that needs to sync `open` back -- callers never listen for Escape.
	function handleClose() {
		open = false;
	}
</script>

<dialog bind:this={dialog} aria-label={label} class:wide={isWide} onclose={handleClose}>
	{@render children()}
</dialog>

<style>
	@layer components {
		dialog {
			/* tokens:ignore -- the panel's width is this one molecule's
			   decision, as Drawer's is its own; no other surface shares it. */
			max-inline-size: min(32rem, calc(100dvw - var(--space-8)));
			padding: var(--space-6);
			border: 0;
			border-radius: var(--radius);
			background-color: var(--color-surface-bright);
			color: var(--color-on-surface);
		}

		/* tokens:ignore -- the wide panel's cap, the same decision. */
		dialog.wide {
			max-inline-size: min(46rem, calc(100dvw - var(--space-8)));
		}

		/*
		 * A form's closing row of Buttons stays at the dialog's bottom while the
		 * body scrolls (#2755): the dialog never grows past the window, so a long
		 * form would otherwise carry its Send and Cancel out of reach. The row is
		 * the last `cluster-l` of the form, section or stack the consumer draws
		 * (`StackedForm` holds its fields and its Buttons in a `stack-l`).
		 */
		dialog :global(:is(form, section, stack-l) > cluster-l:last-child) {
			position: sticky;
			inset-block-end: 0;
			padding-block: var(--space-3);
			border-block-start: var(--border-thin) solid var(--color-outline-variant);
			background-color: var(--color-surface-bright);
			/* The row's background and rule run out to the dialog's edges through
			   shadows, which add nothing to the form's scrollable width the way a
			   negative inline margin did (a stack-l then needed 24px it was not
			   given at 320px). */
			box-shadow:
				calc(-1 * var(--space-6)) 0 0 var(--color-surface-bright),
				var(--space-6) 0 0 var(--color-surface-bright),
				calc(-1 * var(--space-6)) calc(-1 * var(--border-thin)) 0 var(--color-outline-variant),
				var(--space-6) calc(-1 * var(--border-thin)) 0 var(--color-outline-variant);
		}

		dialog::backdrop {
			background-color: color-mix(in oklch, var(--color-on-surface) 50%, transparent);
		}
	}
</style>
