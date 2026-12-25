/**
 * Brings a section of the page to the top and moves focus to its heading,
 * unless focus is already somewhere the person put it.
 */
export function landOnSection(sectionId: string): void {
	if (document.activeElement !== document.body) return;
	const section = document.querySelector<HTMLElement>(`#${CSS.escape(sectionId)}`);
	const heading = document.querySelector<HTMLElement>(`#${CSS.escape(sectionId)}-heading`);
	if (!section || !heading) return;
	section.scrollIntoView({ block: 'start' });
	heading.tabIndex = -1;
	heading.focus({ preventScroll: true });
}

/**
 * Brings the row a link named into view and focuses it (#2240, #2747). The
 * row's own `scroll-margin-block-start` keeps it clear of the sticky top bar.
 */
export function landOnRow(rowDomId: string): void {
	const row = document.querySelector<HTMLElement>(`#${CSS.escape(rowDomId)}`);
	if (!row) return;
	if (![document.body, row].includes(document.activeElement as HTMLElement)) return;
	row.scrollIntoView({ block: 'start' });
	row.focus({ preventScroll: true });
}
