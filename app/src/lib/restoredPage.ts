const SIGNED_IN_PREFIXES = ['/practices', '/portal'];

export function reloadRestoredPage(
	win: {
		addEventListener(type: 'pageshow', listener: (event: { persisted: boolean }) => void): void;
		location: Pick<Location, 'pathname' | 'reload'>;
		navigator: Pick<Navigator, 'onLine'>;
	}
): void {
	win.addEventListener('pageshow', (event) => {
		if (!event.persisted || !win.navigator.onLine) return;
		const { pathname } = win.location;
		if (SIGNED_IN_PREFIXES.every((prefix) => !pathname.startsWith(prefix))) return;
		win.location.reload();
	});
}
