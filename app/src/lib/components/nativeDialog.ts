export function didFocusFirstField(dialog: HTMLElement): boolean {
	const field = dialog.querySelector<HTMLElement>(
		'input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled)'
	);
	if (!field) return false;
	field.focus();
	return true;
}

/*
 * The open-state effect `molecules/Dialog.svelte` (#473) and
 * `organisms/Drawer.svelte` (#1521) share: syncing a bindable `open`
 * boolean onto a native `<dialog>`'s own imperative API, always modal.
 * `landFocus` runs once it is open.
 */
export function syncDialogOpen(
	dialog: HTMLDialogElement | undefined,
	isOpen: boolean,
	landFocus: (dialog: HTMLDialogElement) => void
): void {
	/* istanbul ignore next -- dialog is bound via bind:this before this function
	   is ever called from an effect, so this guard exists only to satisfy
	   HTMLDialogElement | undefined, not a reachable branch. */
	if (!dialog) return;
	/*
	 * The parent's checkVisibility(), not the dialog's own: a closed
	 * <dialog> is display:none by the UA stylesheet regardless of its
	 * ancestors (dialog:not([open])), so checking the dialog itself
	 * always reads false right here, before showModal() has run.
	 *
	 * This guards the open call because DataTable renders its rowActions
	 * content once per tree, one hidden via display:none (#508, ADR-0024),
	 * so a caller whose open state is a shared boolean bound outside the
	 * row -- confirmEndSessionsFor === member.staffId, the same shape
	 * every ConfirmDialog call site here uses -- flips both copies' `open`
	 * true together. A display:none ancestor does not stop showModal()
	 * from succeeding (verified directly: dialog.open and :modal both come
	 * back true), so without this the hidden copy's own ::backdrop -- a
	 * top-layer sibling, unaffected by its own ancestor's display:none --
	 * can end up stacked over the real one and swallow every click meant
	 * for it.
	 */
	if (isOpen && !dialog.open) {
		if (!dialog.parentElement?.checkVisibility()) return;
		dialog.showModal();
		landFocus(dialog);
	} else if (!isOpen && dialog.open) {
		dialog.close();
	}
}
