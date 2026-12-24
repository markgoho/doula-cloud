/*
 * Where focus goes on a two-layer page: to the panel's heading when an entry
 * is opened by keyboard, and back to that entry when the list comes back.
 */
function takeFocus(heading: HTMLElement) {
	heading.tabIndex = -1;
	heading.focus();
}

export function panelFocus(panelOf: () => HTMLElement | undefined) {
	let openedHref = '';
	let watcher: MutationObserver | undefined;

	const headingIn = () => panelOf()?.querySelector<HTMLElement>('h1, h2');
	const stop = () => watcher?.disconnect();

	function note(event: MouseEvent) {
		const link = (event.target as Element).closest('a[href]');
		if (!link) return;
		openedHref = link.getAttribute('href')!;
		stop();
		const panel = panelOf();
		// A click with no pointer behind it (`detail` 0) is Enter on the link.
		if (!panel || event.detail !== 0) return;
		const before = headingIn();
		const words = before?.textContent;
		let taken = link.getAttribute('aria-current') === 'true' ? (before ?? undefined) : undefined;
		if (taken) takeFocus(taken);
		// The chosen entry's heading lands after the navigation and its read,
		// and a page that reads its own can then replace it.
		watcher = new MutationObserver(() => {
			const active = document.activeElement;
			// The reader has moved on.
			const isElsewhere = ![document.body, link, taken].includes(active as Element);
			if (isElsewhere) {
				stop();
				return;
			}
			const heading = headingIn();
			const isStale = heading === before && heading?.textContent === words;
			if (!heading || taken?.isConnected || (!taken && isStale)) return;
			taken = heading;
			takeFocus(heading);
		});
		watcher.observe(panel, { childList: true, subtree: true, characterData: true });
	}

	function returnTo(list: HTMLElement | undefined) {
		stop();
		const active = document.activeElement;
		if (active !== document.body && !panelOf()?.contains(active)) return;
		list?.querySelector<HTMLElement>(`a[href="${CSS.escape(openedHref)}"]`)?.focus();
	}

	return { note, returnTo, stop };
}
