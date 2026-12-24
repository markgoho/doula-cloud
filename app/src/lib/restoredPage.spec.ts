import { describe, expect, it, vi } from 'vitest';
import { reloadRestoredPage } from './restoredPage.js';

interface SetupOptions {
	pathname?: string;
	isOnline?: boolean;
	/**
	The session the page was left in, and the one it comes back to.
	*/
	left?: string;
	back?: string;
	/**
	Reads the session from this device's own cookie, which a spec has none of.
	*/
	isOwnCookie?: boolean;
}

function setup({
	pathname = '/practices/p/engagements/e',
	isOnline = true,
	left,
	back,
	isOwnCookie = false
}: SetupOptions = {}) {
	const listeners: Record<string, (event: { persisted: boolean }) => void> = {};
	const win = {
		addEventListener: (type: string, handler: (event: { persisted: boolean }) => void) => {
			listeners[type] = handler;
		},
		location: { pathname, reload: vi.fn() },
		navigator: { onLine: isOnline },
		document: { documentElement: { style: { visibility: '' } } }
	};
	const session = vi.fn<() => string | undefined>().mockReturnValueOnce(left).mockReturnValue(back);
	reloadRestoredPage(win, isOwnCookie ? undefined : session);
	listeners.pagehide!({ persisted: true });
	const show = (isPersisted = true) => listeners.pageshow!({ persisted: isPersisted });
	return { win, show };
}

describe('reloadRestoredPage', () => {
	it.each(['/practices/p/engagements/e', '/portal/engagements/e/contract', '/account', '/no-practice', '/'])(
		'hides and reloads a page the browser restored from its back-forward cache on %s',
		(pathname) => {
			const { win, show } = setup({ pathname, left: 'one', back: 'one' });
			show();
			expect(win.location.reload).toHaveBeenCalledOnce();
			expect(win.document.documentElement.style.visibility).toBe('hidden');
		}
	);

	it('leaves a page that was loaded afresh alone', () => {
		const { win, show } = setup();
		show(false);
		expect(win.location.reload).not.toHaveBeenCalled();
	});

	it('keeps the restored page with no signal while its session is live', () => {
		const { win, show } = setup({ isOnline: false, left: 'one', back: 'one' });
		show();
		expect(win.location.reload).not.toHaveBeenCalled();
		expect(win.document.documentElement.style.visibility).toBe('');
	});

	it.each([
		['its session has ended', { left: 'one' }],
		['another session has started', { left: 'one', back: 'two' }],
		['the device cannot say', { pathname: '/portal/engagements/e' }],
		['the device holds no session cookie', { isOwnCookie: true }]
	])('hides and reloads the restored page with no signal once %s', (_case, options) => {
		const { win, show } = setup({ isOnline: false, ...options });
		show();
		expect(win.location.reload).toHaveBeenCalledOnce();
		expect(win.document.documentElement.style.visibility).toBe('hidden');
	});

	it.each([true, false])('leaves a signed-out screen alone, so a half-typed form survives (online: %s)', (isOnline) => {
		const { win, show } = setup({ pathname: '/login', isOnline });
		show();
		expect(win.location.reload).not.toHaveBeenCalled();
	});
});
