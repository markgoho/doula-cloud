import { describe, expect, it, vi } from 'vitest';
import { reloadRestoredPage } from './restoredPage.js';

function windowAt(pathname: string, isOnline: boolean) {
	let listener: ((event: { persisted: boolean }) => void) | undefined;
	const win = {
		addEventListener: vi.fn((_type: string, handler: typeof listener) => {
			listener = handler;
		}),
		location: { pathname, reload: vi.fn() },
		navigator: { onLine: isOnline },
		document: { documentElement: { style: { visibility: '' } } }
	};
	return { win, show: (isPersisted: boolean) => listener?.({ persisted: isPersisted }) };
}

describe('reloadRestoredPage', () => {
	it.each(['/practices/p/engagements/e', '/portal/engagements/e/contract', '/account', '/no-practice', '/'])(
		'hides and reloads a page the browser restored from its back-forward cache on %s',
		(pathname) => {
			const { win, show } = windowAt(pathname, true);
			reloadRestoredPage(win);
			show(true);
			expect(win.addEventListener).toHaveBeenCalledWith('pageshow', expect.any(Function));
			expect(win.location.reload).toHaveBeenCalledOnce();
			expect(win.document.documentElement.style.visibility).toBe('hidden');
		}
	);

	it('leaves a page that was loaded afresh alone', () => {
		const { win, show } = windowAt('/practices/p/engagements/e', true);
		reloadRestoredPage(win);
		show(false);
		expect(win.location.reload).not.toHaveBeenCalled();
	});

	it('keeps the restored page when there is no signal to reload with', () => {
		const { win, show } = windowAt('/practices/p/engagements/e', false);
		reloadRestoredPage(win);
		show(true);
		expect(win.location.reload).not.toHaveBeenCalled();
		expect(win.document.documentElement.style.visibility).toBe('');
	});

	it('leaves a signed-out screen alone, so a half-typed form survives', () => {
		const { win, show } = windowAt('/login', true);
		reloadRestoredPage(win);
		show(true);
		expect(win.location.reload).not.toHaveBeenCalled();
	});
});
