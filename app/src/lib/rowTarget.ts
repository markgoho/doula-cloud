const CONTROLS =
	'a, button, input, select, textarea, summary, label, option, details, dialog, [role=button], [role=link], [role=menuitem], [role=checkbox], [contenteditable], td.actions, .record-actions';
const MOVE_LIMIT = 5;

/*
 * What a press on a row has to tell its click apart from a drag, a text
 * selection and a press on a control inside it.
 */
function trackPress(row: HTMLElement) {
	let press: { x: number; y: number; wasSelecting: boolean } | undefined;

	const isSelectingInRow = () => {
		const selection = getSelection();
		return Boolean(
			selection && !selection.isCollapsed && selection.rangeCount > 0 && selection.getRangeAt(0).intersectsNode(row)
		);
	};

	return {
		onpointerdown(event: PointerEvent) {
			press = { x: event.clientX, y: event.clientY, wasSelecting: isSelectingInRow() };
		},
		isOnControl(event: Event) {
			const control = (event.target as Element).closest(CONTROLS);
			return Boolean(control && row.contains(control));
		},
		/*
		 * Ends the press this click closes, and says whether it was a drag or a selection.
		 */
		wasDragged(event: MouseEvent) {
			const started = press;
			press = undefined;
			return Boolean(
				started && (started.wasSelecting || Math.hypot(event.clientX - started.x, event.clientY - started.y) > MOVE_LIMIT)
			);
		}
	};
}

/*
 * Makes a row or a record card a click target as a whole (#2888): a plain
 * primary click anywhere on it calls `click()` on its one `[data-row-link]`,
 * so the keyboard and a screen reader still meet one link. `DataTable` and
 * the Contracts void-request cards attach it.
 */
export function rowTarget(row: HTMLElement) {
	const { onpointerdown, isOnControl, wasDragged } = trackPress(row);
	const link = () => row.querySelector<HTMLAnchorElement>('[data-row-link]')!;

	const onclick = (event: MouseEvent) => {
		const isDrag = wasDragged(event);
		if (isDrag || event.defaultPrevented || event.button !== 0 || isOnControl(event)) return;
		const target = link();
		if (event.ctrlKey || event.metaKey || event.shiftKey) {
			window.open(target.href, '_blank', 'noopener');
			return;
		}
		if (event.altKey || event.detail !== 1) return;
		target.click();
	};

	const onauxclick = (event: MouseEvent) => {
		if (event.button !== 1 || event.defaultPrevented || isOnControl(event)) return;
		window.open(link().href, '_blank', 'noopener');
	};

	row.addEventListener('pointerdown', onpointerdown);
	row.addEventListener('click', onclick);
	row.addEventListener('auxclick', onauxclick);
	return () => {
		row.removeEventListener('pointerdown', onpointerdown);
		row.removeEventListener('click', onclick);
		row.removeEventListener('auxclick', onauxclick);
	};
}

/*
 * Makes a row or a record card press to open (#3034): a plain primary click
 * anywhere on it that is not on a control, not the end of a drag and not the
 * end of a text selection calls `onPress`. A pointer convenience only; the
 * row's own button does the same for the keyboard and a screen reader.
 */
export function rowPress(onPress: () => void) {
	return (row: HTMLElement) => {
		const { onpointerdown, isOnControl, wasDragged } = trackPress(row);

		const onclick = (event: MouseEvent) => {
			const isDrag = wasDragged(event);
			if (isDrag || event.defaultPrevented || event.button !== 0 || isOnControl(event)) return;
			if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.detail > 1) return;
			onPress();
		};

		row.addEventListener('pointerdown', onpointerdown);
		row.addEventListener('click', onclick);
		return () => {
			row.removeEventListener('pointerdown', onpointerdown);
			row.removeEventListener('click', onclick);
		};
	};
}
