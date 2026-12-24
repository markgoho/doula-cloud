const SIGNED_IN_PREFIXES = ['/practices', '/portal', '/account', '/no-practice'];
const CHOOSER = '/';

/**
 * Loads a signed-in page again when the browser restores it from its
 * back/forward cache, hidden until then: the session may have ended since it
 * was left (#3452, #4478). Hidden by `visibility`, so the place on the page is
 * still there to be kept.
 */
export function reloadRestoredPage(
	win: {
		addEventListener(type: 'pageshow', listener: (event: { persisted: boolean }) => void): void;
		location: Pick<Location, 'pathname' | 'reload'>;
		navigator: Pick<Navigator, 'onLine'>;
		document: { documentElement: { style: Pick<CSSStyleDeclaration, 'visibility'> } };
	}
): void {
	win.addEventListener('pageshow', (event) => {
		if (!event.persisted || !win.navigator.onLine) return;
		const { pathname } = win.location;
		if (pathname !== CHOOSER && SIGNED_IN_PREFIXES.every((prefix) => !pathname.startsWith(prefix))) return;
		win.document.documentElement.style.visibility = 'hidden';
		win.location.reload();
	});
}
