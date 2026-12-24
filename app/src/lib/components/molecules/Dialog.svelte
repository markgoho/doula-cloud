<script lang="ts">
	import type { Snippet } from 'svelte';
	import { didHoldPanel, holdPanelOnCancel } from '#lib/components/cancelOnEscape.js';
	import { didFocusFirstField, syncDialogOpen } from '#lib/components/nativeDialog.js';

	/*
	 * The generic native-<dialog> primitive (#473): showModal()/close() so
	 * the top layer, light dismiss, Escape and focus return are the
	 * browser's job, never hand-rolled again. StaffTopBar's sheet is the
	 * one existing hand-written version of this; new call sites use this
	 * instead.
	 *
	 * A dialog holds one quick act or one short fact and never scrolls, at
	 * 320px included (ADR-0077): it has no overflow of its own, so content
	 * that does not fit is a sign it belongs in a `Drawer` or on a page.
	 * Picking from a list, or a form of more than two fields, is one of those.
	 */
	interface Properties {
		open?: boolean;
		label: string;
		/**
		 * Where focus lands on opening (#2755). `first-field` (the default)
		 * is the first field, or the heading where there is none; `heading`
		 * is for a dialog whose first content is not a field, such as a list
		 * of rows with their own buttons above the form.
		 */
		initialFocus?: 'first-field' | 'heading';
		children: Snippet;
	}

	let { open = $bindable(false), label, initialFocus = 'first-field', children }: Properties = $props();

	let dialog = $state<HTMLDialogElement>();

	// The sync-and-guard logic is `nativeDialog.ts`'s `syncDialogOpen`
	// (#1521), shared with `organisms/Drawer.svelte`; this is always modal.
	$effect(() => {
		syncDialogOpen(dialog, open, (d) => {
			d.showModal();
			setInitialFocus(d);
		});
	});

	/*
	 * A dialog that asks fields opens with focus in the first (#2755); one with
	 * no field, or told `heading`, opens on its first heading, which is made
	 * focusable here when the consumer did not.
	 */
	function setInitialFocus(d: HTMLDialogElement) {
		if (initialFocus === 'first-field' && didFocusFirstField(d)) return;
		const heading = d.querySelector<HTMLElement>('h1, h2, h3, h4, h5, h6');
		if (!heading) return;
		if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
		heading.focus();
	}

	// Fires on Escape and on any close() call, so this is the one place
	// that needs to sync `open` back -- callers never listen for Escape.
	function handleClose() {
		open = false;
	}
</script>

<svelte:window onkeydown={(event) => didHoldPanel(event, dialog)} />

<dialog bind:this={dialog} aria-label={label} oncancel={holdPanelOnCancel} onclose={handleClose}>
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
			border-radius: var(--radius-panel);
			background-color: var(--color-surface-bright);
			color: var(--color-on-surface);
			overflow: visible;
			max-block-size: none;
			overflow-wrap: anywhere;
		}

		dialog::backdrop {
			background-color: color-mix(in oklch, var(--color-scrim) 60%, transparent);
		}
	}
</style>
