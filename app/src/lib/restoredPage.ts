import { deviceSecret } from './deviceStore.js';

const SIGNED_IN_PREFIXES = ['/practices', '/portal', '/account', '/no-practice'];
const CHOOSER = '/';

/**
 * Loads a signed-in page again when the browser restores it from its
 * back/forward cache, hidden until then: the session may have ended since it
 * was left (#3452, #4478). Hidden by `visibility`, so the place on the page is
 * still there to be kept.
 *
 * With no signal the page stays only where the device says the session it was
 * left in is still live (#4498). The portal keeps nothing on the device, so
 * there it cannot say.
 */
export function reloadRestoredPage(
	win: {
		addEventListener(type: 'pageshow', listener: (event: { persisted: boolean }) => void): void;
		addEventListener(type: 'pagehide', listener: () => void): void;
		location: Pick<Location, 'pathname' | 'reload'>;
		navigator: Pick<Navigator, 'onLine'>;
		document: { documentElement: { style: Pick<CSSStyleDeclaration, 'visibility'> } };
	},
	session: () => string | undefined = deviceSecret
): void {
	let leftIn: string | undefined;
	win.addEventListener('pagehide', () => {
		leftIn = session();
	});
	win.addEventListener('pageshow', (event) => {
		if (!event.persisted) return;
		const { pathname } = win.location;
		if (pathname !== CHOOSER && SIGNED_IN_PREFIXES.every((prefix) => !pathname.startsWith(prefix))) return;
		if (leftIn !== undefined && !win.navigator.onLine && leftIn === session()) return;
		win.document.documentElement.style.visibility = 'hidden';
		win.location.reload();
	});
}
