import { describe, it, expect, vi, afterEach } from 'vitest';
import { CONNECTION_PROBLEM } from './formErrors.js';
import { signOut } from '#testing/firebaseMock.js';

const goto = vi.fn();
vi.mock('$app/navigation', () => ({ goto }));

vi.mock('firebase/auth', () => import('#testing/firebaseMock.js'));

const getFirebaseAuth = vi.fn(() => 'the-auth-instance');
vi.mock('./firebase.js', () => ({ getFirebaseAuth }));

const { apiBaseURL, apiFetch, apiFetchWithSession, didFollowSessionRefusal, probeSession, readSession, READ_LIMIT_MS } = await import('./api');
const { forgetSessionHeld } = await import('./sessionEnded');

describe('apiBaseURL', () => {
	it('defaults to same-origin (empty string) when unset', () => {
		expect(apiBaseURL()).toBe('');
	});
});

const refuse = (path: string) => apiFetchWithSession(`/api/practices/prac-1/${path}`);
const signInFrom = (from: string) => `/login?returnTo=${encodeURIComponent(`/practices/prac-1/${from}`)}`;

describe('apiFetchWithSession', () => {
	interface SetupOptions {
		status?: number;
		pathname?: string;
	}

	function setup({ status = 200, pathname = '/practices/prac-1' }: SetupOptions = {}) {
		// mockReset, not mockClear: a prior test in this block can leave a
		// pending-promise implementation behind (the concurrent-refusal test
		// below controls goto's own resolution), which would otherwise hang
		// the next test that never awaits it explicitly.
		goto.mockReset();
		signOut.mockClear();
		signOut.mockImplementation(async () => {});
		const fetchMock = vi.fn(async () => new Response(undefined, { status }));
		vi.stubGlobal('fetch', fetchMock);
		const location = { pathname, search: '', hash: '' };
		vi.stubGlobal('location', location);
		forgetSessionHeld();
		return { fetchMock, location };
	}

	/**
	A `goto` that lands on `screen` once the function returned is called.
	*/
	function setupHeldGoto(screen: string): () => void {
		const { location } = setup({ pathname: '/practices/prac-1' });
		const { promise, resolve: land } = Promise.withResolvers<void>();
		goto.mockImplementation(async () => {
			await promise;
			location.pathname = screen;
		});
		return land;
	}

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('sends credentials and returns the response on a non-401', async () => {
		const { fetchMock } = setup({ status: 200 });

		const response = await apiFetchWithSession('/api/practices/prac-1/session', {
			headers: { 'X-Test': 'yes' }
		});

		expect(fetchMock).toHaveBeenCalledWith(
			'/api/practices/prac-1/session',
			expect.objectContaining({ headers: { 'X-Test': 'yes' }, credentials: 'include' })
		);
		expect(response.status).toBe(200);
		expect(goto).not.toHaveBeenCalled();
		expect(signOut).not.toHaveBeenCalled();
	});

	it('clears the signed-in Identity Platform user before redirecting on a 401', async () => {
		const resolveSignOut = Promise.withResolvers<void>();
		setup({ status: 401 });
		signOut.mockImplementation(() => resolveSignOut.promise);

		const pending = apiFetchWithSession('/api/practices/prac-1/session');
		await vi.waitFor(() => expect(signOut).toHaveBeenCalledWith('the-auth-instance'));
		expect(goto).not.toHaveBeenCalled();

		resolveSignOut.resolve();
		await pending;

		expect(goto).toHaveBeenCalled();
	});

	it('routes a 401 on a Staff route to the Staff login, carrying the address to come back to', async () => {
		const { location } = setup({ status: 401, pathname: '/practices/prac-1/clients' });
		location.search = '?q=pat';
		location.hash = '#list';

		await apiFetchWithSession('/api/practices/prac-1/clients');

		expect(goto).toHaveBeenCalledWith('/login?returnTo=%2Fpractices%2Fprac-1%2Fclients%3Fq%3Dpat%23list');
	});

	// #2259: the notice is for a session this document held, not for a
	// device that never signed in.
	it('says the session ended when an earlier request in this document was answered', async () => {
		const { fetchMock } = setup({ status: 401, pathname: '/practices/prac-1' });
		fetchMock.mockResolvedValueOnce(new Response(undefined, { status: 200 }));
		await apiFetchWithSession('/api/practices/prac-1/session');

		await apiFetchWithSession('/api/practices/prac-1/clients');

		expect(goto).toHaveBeenCalledWith('/login?sessionEnded=true&returnTo=%2Fpractices%2Fprac-1');
	});

	it('routes a 401 on a portal route to the portal login, carrying the page it was on', async () => {
		setup({ status: 401, pathname: '/portal/engagements/eng-1' });

		await apiFetchWithSession('/api/portal/engagements/eng-1/session');

		expect(goto).toHaveBeenCalledWith('/portal/login?returnTo=%2Fportal%2Fengagements%2Feng-1');
	});

	it('routes a 401 on a portal route to the portal login, saying the session ended when it held one', async () => {
		const { fetchMock } = setup({ status: 401, pathname: '/portal/engagements/eng-1' });
		fetchMock.mockResolvedValueOnce(new Response(undefined, { status: 200 }));
		await apiFetchWithSession('/api/portal/engagements/eng-1/session');

		await apiFetchWithSession('/api/portal/engagements/eng-1/messages');

		expect(goto).toHaveBeenCalledWith('/portal/login?sessionEnded=true&returnTo=%2Fportal%2Fengagements%2Feng-1');
	});

	/*
	 * #606: a 403 carrying `{code: "MFA_REQUIRED"}` is a live, valid
	 * session that may not enter this Practice -- not an ended session, so
	 * it never touches `signOut` -- and it routes to enrollment rather than
	 * to a login screen.
	 */
	it('routes a 403 carrying MFA_REQUIRED to enrollment, carrying returnTo', async () => {
		setup({ pathname: '/practices/prac-1/invoices' });
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json({ code: 'MFA_REQUIRED' }, { status: 403 }))
		);

		await apiFetchWithSession('/api/practices/prac-1/invoices');

		expect(goto).toHaveBeenCalledWith('/mfa/enroll?returnTo=%2Fpractices%2Fprac-1%2Finvoices');
		expect(signOut).not.toHaveBeenCalled();
	});

	it('leaves every other 403 alone -- a role or Membership refusal is not this ticket’s', async () => {
		setup();
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json({ code: 'FORBIDDEN' }, { status: 403 }))
		);

		const response = await apiFetchWithSession('/api/practices/prac-1/invoices');

		expect(goto).not.toHaveBeenCalled();
		expect(response.status).toBe(403);
	});

	// JSON's own null, which the BFF never sends but a proxy might.
	it.each([JSON.parse('null') as unknown, 'a bare string', { message: 'no code at all' }])(
		'reads a 403 whose JSON body carries no code (%j) as no reason to redirect',
		async (body) => {
			setup();
			vi.stubGlobal('fetch', vi.fn(async () => Response.json(body, { status: 403 })));

			await apiFetchWithSession('/api/practices/prac-1/invoices');

			expect(goto).not.toHaveBeenCalled();
		}
	);

	it('reads a 403 with no JSON body as anything other than MFA_REQUIRED', async () => {
		setup();
		vi.stubGlobal('fetch', vi.fn(async () => new Response('only an Owner can do that', { status: 403 })));

		await apiFetchWithSession('/api/practices/prac-1/invoices');

		expect(goto).not.toHaveBeenCalled();
	});

	/*
	 * practices/+layout.svelte and the practice landing page each fire
	 * several of these calls on one navigation -- confirmed as a real e2e
	 * failure, not a theoretical one: a second refusal's own redirect read
	 * location.pathname after the first had already landed on /mfa/enroll,
	 * clobbering returnTo with that path instead of the Practice she was
	 * trying to reach.
	 */
	it('lets a second concurrent MFA_REQUIRED refusal fall through instead of re-redirecting', async () => {
		const land = setupHeldGoto('/mfa/enroll');
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json({ code: 'MFA_REQUIRED' }, { status: 403 }))
		);

		const first = apiFetchWithSession('/api/practices/prac-1/session');
		await vi.waitFor(() => expect(goto).toHaveBeenCalledTimes(1));

		// Fired while the first redirect is still in flight -- exactly the
		// concurrent-call shape the race needs.
		const second = apiFetchWithSession('/api/practices/prac-1/invoices');
		land();
		await first;

		const { status } = await second;
		expect(status).toBe(403);
		expect(goto).toHaveBeenCalledExactlyOnceWith('/mfa/enroll?returnTo=%2Fpractices%2Fprac-1');
	});

	/*
	 * The actual shape of the e2e failure: practices/[practiceId]/+page.svelte's
	 * onMount awaits three such calls one after another, not concurrently --
	 * `redirecting` alone resets as soon as the first goto's own promise
	 * settles, which is *before* the later, sequential calls in that same
	 * onMount discover their own refusal. By then location.pathname already
	 * reads /mfa/enroll, so the later call must recognize it is already
	 * there rather than reading that as the destination to send returnTo to.
	 */
	it('lets a later, sequential MFA_REQUIRED refusal fall through once an earlier one has already landed on /mfa/enroll', async () => {
		const { location } = setup({ pathname: '/practices/prac-1' });
		goto.mockImplementation(async () => {
			location.pathname = '/mfa/enroll';
		});
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json({ code: 'MFA_REQUIRED' }, { status: 403 }))
		);

		const first = await apiFetchWithSession('/api/practices/prac-1/session');
		const second = await apiFetchWithSession('/api/practices/prac-1/invoices');

		expect(goto).toHaveBeenCalledTimes(1);
		expect(goto).toHaveBeenCalledWith('/mfa/enroll?returnTo=%2Fpractices%2Fprac-1');
		expect(first.status).toBe(403);
		expect(second.status).toBe(403);
	});

	it('redirects again on a later, unrelated refusal once the first redirect has finished', async () => {
		setup({ pathname: '/practices/prac-1' });
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json({ code: 'MFA_REQUIRED' }, { status: 403 }))
		);

		await apiFetchWithSession('/api/practices/prac-1/session');
		await apiFetchWithSession('/api/practices/prac-1/session');

		expect(goto).toHaveBeenCalledTimes(2);
	});

	/*
	 * #1549: an Owner whose Practice waits on her agreement to a material
	 * change goes to the one screen that asks, for the Practice in the
	 * address -- never to the login screen, and never out of her session.
	 */
	it('routes a 403 carrying TERMS_AGREEMENT_REQUIRED to the agreement screen for the Practice in the address', async () => {
		setup({ pathname: '/practices/prac-1/clients' });
		vi.stubGlobal('fetch', vi.fn(async () => Response.json({ code: 'TERMS_AGREEMENT_REQUIRED' }, { status: 403 })));

		const response = await apiFetchWithSession('/api/practices/prac-1/clients');

		expect(goto).toHaveBeenCalledWith('/practices/prac-1/agreement');
		expect(signOut).not.toHaveBeenCalled();
		expect(response.status).toBe(403);
	});

	it.each(['/practices/prac-1/agreement', '/account'])(
		'stays put on a TERMS_AGREEMENT_REQUIRED refusal met at %s',
		async (pathname) => {
			setup({ pathname });
			vi.stubGlobal('fetch', vi.fn(async () => Response.json({ code: 'TERMS_AGREEMENT_REQUIRED' }, { status: 403 })));

			await apiFetchWithSession('/api/practices/prac-1/terms-agreement');

			expect(goto).not.toHaveBeenCalled();
		}
	);

	it('lets a second concurrent TERMS_AGREEMENT_REQUIRED refusal fall through instead of re-redirecting', async () => {
		const land = setupHeldGoto('/practices/prac-1/agreement');
		vi.stubGlobal('fetch', vi.fn(async () => Response.json({ code: 'TERMS_AGREEMENT_REQUIRED' }, { status: 403 })));

		const first = apiFetchWithSession('/api/practices/prac-1/clients');
		await vi.waitFor(() => expect(goto).toHaveBeenCalledTimes(1));
		const second = apiFetchWithSession('/api/practices/prac-1/schedule');
		land();
		await Promise.all([first, second]);

		expect(goto).toHaveBeenCalledOnce();
	});

	/**
	Has `goto` answer as SvelteKit does: it lands unless another navigation came after it, and settles either
	way. `press` is Back or Forward; `follow` is a link, which leaves the address alone until it lands.
	*/
	function setupBrowser(pathname: string) {
		const { location } = setup({ status: 401, pathname });
		const windowListeners: Record<string, () => void> = {};
		vi.stubGlobal('addEventListener', (type: string, listener: () => void) => (windowListeners[type] = listener));
		vi.stubGlobal('removeEventListener', (type: string) => delete windowListeners[type]);
		const waiting: { href: string; isLast: boolean; settle: () => void }[] = [];
		const supersede = () => {
			for (const each of waiting) each.isLast = false;
		};
		const moveTo = (href: string) => {
			const { pathname: to, search } = new URL(href, 'https://example.test');
			Object.assign(location, { pathname: to, search });
		};
		goto.mockImplementation((href: string) => {
			supersede();
			const { promise, resolve } = Promise.withResolvers<void>();
			waiting.push({ href, isLast: true, settle: resolve });
			return promise;
		});
		return {
			location,
			hasLeftFor: (times: number) => vi.waitFor(() => expect(goto).toHaveBeenCalledTimes(times)),
			press(href: string) {
				supersede();
				moveTo(href);
				windowListeners.popstate!();
			},
			follow(href: string) {
				supersede();
				moveTo(href);
			},
			settle() {
				for (const { href, isLast, settle } of waiting) {
					if (isLast) moveTo(href);
					settle();
				}
				waiting.length = 0;
			}
		};
	}

	describe('a refusal while the way to sign-in is loading (#4520)', () => {
		it('goes again when Back was pressed, and draws the next refusal nowhere until it lands', async () => {
			const browser = setupBrowser('/practices/prac-1/staff');
			const first = refuse('staff');
			await browser.hasLeftFor(1);

			browser.press('/practices/prac-1/clients');
			const drawn = vi.fn();
			const readAndDraw = async () => {
				await refuse('clients');
				drawn();
			};
			const second = readAndDraw();
			browser.settle();
			await browser.hasLeftFor(2);
			expect(drawn).not.toHaveBeenCalled();
			browser.settle();
			await Promise.all([first, second]);

			expect(goto).toHaveBeenLastCalledWith(signInFrom('clients'));
			expect(goto).toHaveBeenCalledTimes(2);
			expect(browser.location.pathname).toBe('/login');
		});

		it('goes again when Back then Forward led to the same screen, which asks for nothing', async () => {
			const browser = setupBrowser('/practices/prac-1/staff');
			const first = refuse('staff');
			await browser.hasLeftFor(1);

			browser.press('/practices/prac-1/clients');
			browser.press('/practices/prac-1/staff');
			browser.settle();
			await browser.hasLeftFor(2);
			browser.settle();
			await first;

			expect(goto).toHaveBeenLastCalledWith(signInFrom('staff'));
			expect(browser.location.pathname).toBe('/login');
		});

		it('keeps what the sign-in page says when Back led to an earlier visit to it', async () => {
			const browser = setupBrowser('/portal/engagements/eng-1');
			const first = apiFetchWithSession('/api/portal/engagements/eng-1/visits');
			await browser.hasLeftFor(1);

			browser.press('/portal/login');
			browser.settle();
			await browser.hasLeftFor(2);
			browser.settle();
			await first;

			expect(goto.mock.calls[1]).toEqual(goto.mock.calls[0]);
			expect(goto).toHaveBeenLastCalledWith('/portal/login?returnTo=%2Fportal%2Fengagements%2Feng-1');
		});

		it('goes again for the screen a link opened meanwhile', async () => {
			const browser = setupBrowser('/practices/prac-1/staff');
			const first = refuse('staff');
			await browser.hasLeftFor(1);

			browser.follow('/practices/prac-1/clients');
			const second = refuse('clients');
			browser.settle();
			await browser.hasLeftFor(2);
			browser.settle();
			await Promise.all([first, second]);

			expect(goto).toHaveBeenLastCalledWith(signInFrom('clients'));
			expect(browser.location.pathname).toBe('/login');
		});

		it('goes once for two refusals of one screen, and nowhere for one that comes after it landed', async () => {
			const browser = setupBrowser('/practices/prac-1/staff');
			const both = [refuse('staff'), refuse('clients')];
			await browser.hasLeftFor(1);
			browser.settle();
			await Promise.all(both);
			await refuse('late');

			expect(goto).toHaveBeenCalledOnce();
			expect(browser.location.search).toBe('?returnTo=%2Fpractices%2Fprac-1%2Fstaff');
		});

		it('goes for a session that ended while the way to enrollment was loading', async () => {
			const browser = setupBrowser('/practices/prac-1/staff');
			const barred = didFollowSessionRefusal(Response.json({ code: 'MFA_REQUIRED' }, { status: 403 }));
			await browser.hasLeftFor(1);
			const ended = refuse('staff');
			await browser.hasLeftFor(2);
			browser.settle();
			await Promise.all([barred, ended]);

			expect(goto).toHaveBeenLastCalledWith(signInFrom('staff'));
		});

		it('goes for the next refusal after a way there that failed', async () => {
			setup({ status: 401, pathname: '/practices/prac-1/staff' });
			signOut.mockRejectedValueOnce(new Error('no Firebase'));
			await expect(refuse('staff')).rejects.toThrow('no Firebase');

			await refuse('staff');

			expect(goto).toHaveBeenCalledExactlyOnceWith(signInFrom('staff'));
		});
	});

	describe.each([
		['enrollment', 'MFA_REQUIRED', '/mfa/enroll', (from: string) => `/mfa/enroll?returnTo=${encodeURIComponent(from)}`],
		['the Terms agreement', 'TERMS_AGREEMENT_REQUIRED', '/practices/prac-1/agreement', () => '/practices/prac-1/agreement']
	])('a refusal while the way to %s is loading (#4606)', (_name, code, screen, hrefFrom) => {
		const STAFF = '/practices/prac-1/staff';
		const CLIENTS = '/practices/prac-1/clients';
		const bar = () => didFollowSessionRefusal(Response.json({ code }, { status: 403 }));

		it('goes again when Back was pressed, for the screen Back led to', async () => {
			const browser = setupBrowser(STAFF);
			const first = bar();
			await browser.hasLeftFor(1);

			browser.press(CLIENTS);
			const second = bar();
			browser.settle();
			await browser.hasLeftFor(2);
			browser.settle();

			await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
			expect(goto).toHaveBeenCalledTimes(2);
			expect(goto).toHaveBeenLastCalledWith(hrefFrom(CLIENTS));
			expect(browser.location.pathname).toBe(screen);
		});

		it('goes again when Back then Forward led to the same screen, which asks for nothing', async () => {
			const browser = setupBrowser(STAFF);
			const first = bar();
			await browser.hasLeftFor(1);

			browser.press(CLIENTS);
			browser.press(STAFF);
			browser.settle();
			await browser.hasLeftFor(2);
			browser.settle();
			await first;

			expect(goto).toHaveBeenLastCalledWith(hrefFrom(STAFF));
			expect(browser.location.pathname).toBe(screen);
		});

		it('goes for the screen a link opened meanwhile', async () => {
			const browser = setupBrowser(STAFF);
			const first = bar();
			await browser.hasLeftFor(1);

			browser.follow(CLIENTS);
			const second = bar();
			browser.settle();
			await browser.hasLeftFor(2);
			browser.settle();
			await Promise.all([first, second]);

			expect(goto).toHaveBeenLastCalledWith(hrefFrom(CLIENTS));
			expect(browser.location.pathname).toBe(screen);
		});

		it('leaves a person who went Back out of the Practice where they are, and that screen draws', async () => {
			const browser = setupBrowser(STAFF);
			const first = bar();
			await browser.hasLeftFor(1);

			browser.press('/account');
			await expect(didFollowSessionRefusal(new Response())).resolves.toBe(false);
			browser.settle();
			await first;

			expect(goto).toHaveBeenCalledOnce();
			expect(browser.location.pathname).toBe('/account');
		});

		it('sends a person Back in another Practice that bars them to its own screen', async () => {
			const browser = setupBrowser(STAFF);
			const first = bar();
			await browser.hasLeftFor(1);

			browser.press('/practices/prac-2/staff');
			const second = bar();
			await browser.hasLeftFor(2);
			browser.settle();
			await Promise.all([first, second]);

			expect(goto).toHaveBeenLastCalledWith(hrefFrom('/practices/prac-2/staff').replace('prac-1', 'prac-2'));
		});

		it('gives way to a session that ended', async () => {
			const browser = setupBrowser(STAFF);
			const first = bar();
			await browser.hasLeftFor(1);
			const ended = refuse('staff');
			await browser.hasLeftFor(2);

			await expect(bar()).resolves.toBe(true);
			browser.settle();
			await Promise.all([first, ended]);

			expect(goto).toHaveBeenCalledTimes(2);
			expect(browser.location.pathname).toBe('/login');
		});
	});

	// #2249: a screen whose `load` read through plain `apiFetch` follows the
	// refusal itself, and keeps its loading state while the browser leaves.
	describe('didFollowSessionRefusal', () => {
		it.each([
			['an ended session', () => new Response(undefined, { status: 401 })],
			['a second factor the Practice requires', () => Response.json({ code: 'MFA_REQUIRED' }, { status: 403 })],
			['a Terms agreement that is due', () => Response.json({ code: 'TERMS_AGREEMENT_REQUIRED' }, { status: 403 })]
		])('reports that it is sending the browser elsewhere for %s', async (_reason, response) => {
			setup({ pathname: '/practices/prac-1/invoices' });

			await expect(didFollowSessionRefusal(response())).resolves.toBe(true);
			expect(goto).toHaveBeenCalledOnce();
		});

		it.each([
			['a role refusal', '/practices/prac-1/invoices', () => Response.json({ code: 'FORBIDDEN' }, { status: 403 })],
			['a Terms refusal met on the agreement screen', '/practices/prac-1/agreement', () => Response.json({ code: 'TERMS_AGREEMENT_REQUIRED' }, { status: 403 })],
			['a second-factor refusal met on enrollment', '/mfa/enroll', () => Response.json({ code: 'MFA_REQUIRED' }, { status: 403 })]
		])('leaves the screen to draw %s', async (_reason, pathname, response) => {
			setup({ pathname });

			await expect(didFollowSessionRefusal(response())).resolves.toBe(false);
			expect(goto).not.toHaveBeenCalled();
		});

		it('reports a redirect already underway, whatever the response', async () => {
			setup({ status: 401, pathname: '/practices/prac-1/invoices' });
			const resolveGoto = Promise.withResolvers<void>();
			goto.mockImplementation(() => resolveGoto.promise);

			const first = apiFetchWithSession('/api/practices/prac-1/invoices');
			await vi.waitFor(() => expect(goto).toHaveBeenCalledTimes(1));

			await expect(didFollowSessionRefusal(Response.json({ code: 'FORBIDDEN' }, { status: 403 }))).resolves.toBe(true);
			resolveGoto.resolve();
			await first;
		});
	});
});

// One Message submit, sent the way a route sends it.
function submitMessage(): Promise<Response> {
	return apiFetchWithSession('/api/practices/prac-1/engagements/eng-1/messages', {
		method: 'POST',
		body: JSON.stringify({ body: 'See you Tuesday' })
	});
}

describe('apiFetch', () => {
	it('hands a 401 straight back instead of sending the caller to the login screen', async () => {
		goto.mockClear();
		signOut.mockClear();
		vi.stubGlobal('fetch', vi.fn(async () => new Response(undefined, { status: 401 })));

		const response = await apiFetch('/api/practices/prac-1/push-subscriptions', {
			method: 'DELETE'
		});

		expect(response.status).toBe(401);
		expect(goto).not.toHaveBeenCalled();
		expect(signOut).not.toHaveBeenCalled();
		vi.unstubAllGlobals();
	});

	// #2590: a route's load passes its own fetch, and the window's stays unused.
	it('sends through the fetcher it is given instead of the window', async () => {
		const windowFetch = vi.fn();
		vi.stubGlobal('fetch', windowFetch);
		const loadFetch = vi.fn(async () => new Response(undefined, { status: 200 }));

		await apiFetch('/api/staff/session', {}, loadFetch);
		await probeSession('GET /api/staff/session', loadFetch);

		expect(loadFetch).toHaveBeenCalledTimes(2);
		expect(windowFetch).not.toHaveBeenCalled();
		vi.unstubAllGlobals();
	});

	// #1924: the seam is apiFetch, so every POST a route sends through
	// apiFetchWithSession carries the key without the route naming one.
	it('sends the same Idempotency-Key when a dropped submit is pressed again, and a new one after it lands', async () => {
		const sent: (string | null)[] = [];
		const state = { shouldDrop: true };
		vi.stubGlobal(
			'fetch',
			vi.fn(async (_url: string, init: RequestInit) => {
				sent.push(new Headers(init.headers).get('Idempotency-Key'));
				if (state.shouldDrop) {
					state.shouldDrop = false;
					throw new TypeError('Failed to fetch');
				}
				return new Response(undefined, { status: 201 });
			})
		);

		await expect(submitMessage()).rejects.toThrow(CONNECTION_PROBLEM);
		await submitMessage();
		await submitMessage();

		expect(sent[0]).toMatch(/^[0-9a-f-]{36}$/);
		expect(sent[1]).toBe(sent[0]);
		expect(sent[2]).not.toBe(sent[0]);
		vi.unstubAllGlobals();
	});

	it('says a request that never arrived in the connection words, and leaves any other failure as it is', async () => {
		vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')));
		let dropped: unknown;
		try {
			await apiFetch('/api/x');
		} catch (error) {
			dropped = error;
		}

		expect(dropped).toBeInstanceOf(TypeError);
		expect((dropped as TypeError).message).toBe(CONNECTION_PROBLEM);
		expect((dropped as TypeError).cause).toBeInstanceOf(TypeError);

		vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new DOMException('Aborted', 'AbortError')));
		await expect(apiFetch('/api/x')).rejects.toThrow('Aborted');
		vi.unstubAllGlobals();
	});
});

/**
A Practice page in a document that has held no session: `/api/session`
answers with answer, and every other read is refused.
*/
function onPracticePageRefused(answer: () => Response) {
	goto.mockReset();
	forgetSessionHeld();
	vi.stubGlobal('location', { pathname: '/practices/prac-1', search: '', hash: '' });
	vi.stubGlobal(
		'fetch',
		vi.fn(async (url: string) => (url === '/api/session' ? answer() : new Response(undefined, { status: 401 })))
	);
}

async function failureOf(pending: Promise<unknown>): Promise<unknown> {
	try {
		await pending;
		return undefined;
	} catch (error) {
		return error;
	}
}

function hangingFetch() {
	vi.useFakeTimers();
	return vi.fn<typeof fetch>(
		(_input, init) =>
			new Promise((_resolve, reject) => {
				init?.signal?.addEventListener('abort', () => reject(init.signal?.reason as Error));
			})
	);
}

describe('the time a read is given', () => {
	afterEach(() => vi.useRealTimers());

	it('gives up on a read that hangs, in the connection words', async () => {
		const pending = apiFetch('/api/session', {}, hangingFetch());
		const outcome = failureOf(pending);

		await vi.advanceTimersByTimeAsync(READ_LIMIT_MS);

		await expect(outcome).resolves.toMatchObject({ message: CONNECTION_PROBLEM });
	});

	it('never gives up on a write that hangs, which the service may have taken', async () => {
		const settled = vi.fn();
		const hanging = hangingFetch();
		void apiFetch('/api/feedback', { method: 'POST' }, hanging).finally(settled);

		await vi.advanceTimersByTimeAsync(READ_LIMIT_MS * 10);

		expect(settled).not.toHaveBeenCalled();
		expect(hanging.mock.calls[0]?.[1]?.signal).toBeUndefined();
	});

	it('leaves the body of an answer that has begun as long as it takes', async () => {
		const hanging = hangingFetch();
		hanging.mockResolvedValue(new Response('late'));
		await apiFetch('/api/session', {}, hanging);

		await vi.advanceTimersByTimeAsync(READ_LIMIT_MS);

		expect(hanging.mock.calls[0]?.[1]?.signal?.aborted).toBe(false);
	});

	it('still stops for a caller that stops it', async () => {
		const caller = new AbortController();
		const pending = apiFetch('/api/session', { signal: caller.signal }, hangingFetch());
		const outcome = failureOf(pending);

		caller.abort();

		await expect(outcome).resolves.toMatchObject({ name: 'AbortError' });
	});
});

describe('readSession', () => {
	it('throws for a request that never arrived, which probeSession takes as signed out', async () => {
		const dropped = vi.fn(async () => {
			throw new TypeError('Failed to fetch');
		});

		await expect(readSession('GET /api/session', dropped)).rejects.toThrow(CONNECTION_PROBLEM);
		await expect(probeSession('GET /api/session', dropped)).resolves.toBeUndefined();
	});
});

describe('probeSession', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('returns the parsed body for a live session', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json({ memberships: [] }))
		);

		await expect(probeSession('GET /api/staff/session')).resolves.toEqual({ memberships: [] });
	});

	it('reads a non-OK response as no session of this kind, not a failure', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response('no session', { status: 401 }))
		);

		await expect(probeSession('GET /api/staff/session')).resolves.toBeUndefined();
	});

	// #2259: only a session this document held can have ended under her.
	it.each([
		['nobody', '/login?returnTo=%2Fpractices%2Fprac-1'],
		['staff', '/login?sessionEnded=true&returnTo=%2Fpractices%2Fprac-1'],
		['client', '/login?sessionEnded=true&returnTo=%2Fpractices%2Fprac-1']
	])('after %s, a refused read goes to %s', async (signedInAs, login) => {
		onPracticePageRefused(() => Response.json({ signedInAs }));

		await probeSession('GET /api/session');
		await apiFetchWithSession('/api/practices/prac-1/session');

		expect(goto).toHaveBeenCalledWith(login);
	});

	it('counts signing in as a session held, though it shares that path', async () => {
		onPracticePageRefused(() => new Response(undefined, { status: 201 }));

		await apiFetch('/api/session', { method: 'POST' });
		await apiFetchWithSession('/api/practices/prac-1/session');

		expect(goto).toHaveBeenCalledWith('/login?sessionEnded=true&returnTo=%2Fpractices%2Fprac-1');
	});

	it('reads a thrown fetch the same way as no session', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => {
				throw new TypeError('Failed to fetch');
			})
		);

		await expect(probeSession('GET /api/staff/session')).resolves.toBeUndefined();
	});
});
