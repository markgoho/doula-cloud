import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { goto, pageState } from '#testing/routePage.js';
import { openEmailedLink, type EmailedLink } from './emailedLink.svelte.js';
import { jsonResponse } from './testResponse.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('$app/navigation', () => import('#testing/routePage.js'));

const here = location.pathname + location.search;
const cleanups: (() => void)[] = [];

const keyAt = (pathname: string) => `doula-cloud:emailed-link:${pathname}`;
const keptAt = (pathname: string) => sessionStorage.getItem(keyAt(pathname));
const keepAt = (pathname: string, token: string) => sessionStorage.setItem(keyAt(pathname), `token=${token}`);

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

	it('says a spent link was used, and a cut-short one is not complete', () => {
		expect(openAt('').link.noTokenMessage).toBe('This link is not complete.');

		openAt('#token=token-1').link.forget();

		expect(openAt('').link.noTokenMessage).toBe('This link has expired or was already used.');
		expect(openAt('#token=token-2').link.token).toBe('token-2');
	});

	it('forgets the copy another page kept of the same token, and no other', () => {
		keepAt('/offers/1', 'token-1');
		keepAt('/offers/2', 'token-2');
		sessionStorage.setItem('elsewhere', 'token=token-1');

		openAt('#token=token-1').link.forget();

		expect(keptAt('/offers/1')).toBe('spent');
		expect(keptAt('/offers/2')).toBe('token=token-2');
		expect(sessionStorage.getItem('elsewhere')).toBe('token=token-1');
	});

	it('leaves a copy the caller says is still good', () => {
		keepAt('/offers/1', 'token-1');
		keepAt('/accept-invite', 'token-1');

		openAt('#token=token-1').link.forget((pathname) => pathname === '/accept-invite');

		expect(keptAt('/offers/1')).toBe('token=token-1');
		expect(keptAt('/accept-invite')).toBe('spent');
		expect(openAt('').link.token).toBe('');
	});

	it('is forgotten when the BFF refuses the link itself', async () => {
		const { link } = openAt('#token=token-1');

		expect(await link.isRefused(jsonResponse({ code: 'LINK_UNUSABLE', message: 'used' }, 410))).toBe(true);
		expect(openAt('').link.token).toBe('');
	});

	it.each([
		['a server failure', 503, 'INTERNAL'],
		['a duplicate still running', 409, 'IDEMPOTENCY_KEY_IN_FLIGHT'],
		['a rate limit', 429, 'RATE_LIMITED'],
		['a sign-out to confirm', 409, 'SESSION_EVICTION_UNCONFIRMED'],
		['an answer the person can change', 400, 'INVALID_ARGUMENT']
	])('is kept after %s', async (_, status, code) => {
		const { link } = openAt('#token=token-1');

		expect(await link.isRefused(jsonResponse({ code, message: 'no' }, status))).toBe(false);
		expect(openAt('').link.token).toBe('token-1');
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
