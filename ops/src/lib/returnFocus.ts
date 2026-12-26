/**
 * Puts the focus back on the row a person came back from, once its list is
 * drawn. For a list's `{@attach}`; `undefined` where nobody came back.
 */
export function returnFocusTo(href: string | undefined) {
	return (list: HTMLElement) => {
		if (!href) return;
		const row = list.querySelector<HTMLElement>(`a[href="${CSS.escape(href)}"]`);
		row?.focus({ preventScroll: true });
		row?.scrollIntoView({ block: 'nearest' });
	};
}
