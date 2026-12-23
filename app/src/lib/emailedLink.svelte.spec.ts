import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { goto, pageState } from '#testing/routePage.js';
import { openEmailedLink, type EmailedLink } from './emailedLink.svelte.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('$app/navigation', () => import('#testing/routePage.js'));

const here = location.pathname + location.search;
const cleanups: (() => void)[] = [];

/**
Opens this page the way a browser does: the address bar and `page.url` agree.
*/
function openAt(suffix: string, reload = vi.fn()): { link: EmailedLink; reload: typeof reload } {
	history.replaceState(history.state, '', here + suffix);
	pageState.url = new URL(location.href);
	let link: EmailedLink | undefined;
	cleanups.push(
		$effect.root(() => {
			link = openEmailedLink(reload);
		})
	);
	flushSync();
	return { link: link!, reload };
}

beforeEach(() => {
	sessionStorage.clear();
	goto.mockReset();
});

afterEach(() => {
	for (const cleanup of cleanups) cleanup();
	cleanups.length = 0;
	vi.restoreAllMocks();
	history.replaceState(history.state, '', here);
});

describe('an emailed link', () => {
	it('reads the token and the address from the fragment', () => {
		const { link } = openAt('#token=tok%2B1&email=anne%2Bmarie%40example.test');

		expect(link.token).toBe('tok+1');
		expect(link.address).toBe('anne+marie@example.test');
	});

	it('takes the token off the address bar, in place', () => {
		openAt('#token=token-1&email=anne%40example.test');

		expect(goto).toHaveBeenCalledExactlyOnceWith(here, { replace: true, reset: false });
	});

	it('still has the token after a reload, until it is forgotten', () => {
		openAt('#token=token-1&email=anne%40example.test');
		const { link: reloaded } = openAt('');
		expect([reloaded.token, reloaded.address]).toEqual(['token-1', 'anne@example.test']);

		reloaded.forget();
		expect(openAt('').link.token).toBe('');
	});

	it('does not read a token from the query', () => {
		const separator = location.search ? '&' : '?';
		const { link } = openAt(`${separator}token=token-1`);

		expect(link.token).toBe('');
		expect(goto).not.toHaveBeenCalled();
	});

	it('loads the page again when a second link is opened over it', async () => {
		const { reload } = openAt('');

		const { promise: moved, resolve } = Promise.withResolvers<Event>();
		addEventListener('hashchange', resolve, { once: true });
		location.hash = '#details';
		await moved;
		expect(reload).not.toHaveBeenCalled();

		location.hash = '#token=token-2';

		await vi.waitFor(() => expect(reload).toHaveBeenCalled());
	});

	it('works in a browser that refuses storage', () => {
		for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
			vi.spyOn(Storage.prototype, method).mockImplementation(() => {
				throw new DOMException('refused', 'SecurityError');
			});
		}

		const { link } = openAt('#token=token-1');
		expect(link.token).toBe('token-1');
		expect(() => link.forget()).not.toThrow();
		expect(openAt('').link.token).toBe('');
	});
});
