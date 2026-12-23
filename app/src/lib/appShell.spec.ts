import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAppShell, NEWER_SHELL_LIMIT_MS, type AppShell, type ShellCaches } from './appShell.js';

const ORIGIN = 'https://app.doula.cloud';
const pathOf = (input: string | URL | Request) => new URL(input instanceof Request ? input.url : input, ORIGIN).pathname;

function device() {
	const stores = new Map<string, Map<string, Response>>();
	const caches: ShellCaches = {
		open: async (name) => {
			const entries = stores.get(name) ?? new Map<string, Response>();
			stores.set(name, entries);
			return {
				put: async (path, response) => void entries.set(path, response),
				delete: async (path) => entries.delete(path),
				keys: async () => Array.from(entries.keys(), (path) => ({ url: ORIGIN + path }))
			};
		},
		keys: async () => stores.keys().toArray(),
		delete: async (name) => stores.delete(name),
		match: async (path, { cacheName }) =>
			[...stores]
				.filter(([name]) => cacheName === undefined || cacheName === name)
				.map(([, entries]) => entries.get(path))
				.find((response) => response !== undefined)
				?.clone()
	};
	return {
		caches,
		stores,
		pages: new Set<string>(),
		shells: () => stores.keys().toArray(),
		pathsIn: (shell: string) => stores.get(shell)?.keys().toArray()
	};
}

type Device = ReturnType<typeof device>;
type Answers = Record<string, () => Response | Promise<Response>>;

const shellHTML = (version: string) => `<script>version: "${version}"</script>`;

function build(on: Device, version: string, answers: Answers = {}) {
	const files = ['/icon.svg', '/_app/immutable/shared.js', `/_app/immutable/${version}.js`];
	const server: Answers = {
		'/': () => new Response(shellHTML(version)),
		'/_app/version.json': () => Response.json({ version }),
		...Object.fromEntries(files.map((path) => [path, () => new Response(`${path} of ${version}`)])),
		...answers
	};
	const fetch = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
		const answer = server[pathOf(input)];
		return answer ? answer() : new Response('', { status: 404 });
	});
	const shell = createAppShell({
		version,
		files,
		serverFiles: ['/robots.txt', '/service-worker.js'],
		origin: ORIGIN,
		caches: on.caches,
		clients: {
			get: async (id) => (on.pages.has(id) ? { id } : undefined),
			matchAll: async () => [...on.pages].map((id) => ({ id }))
		},
		fetch
	});
	return { shell, fetch, server };
}

async function ask(shell: AppShell, path: string, { mode = 'cors', method = 'GET', opens = '' } = {}) {
	const work: Promise<unknown>[] = [];
	const request = Object.defineProperty(new Request(new URL(path, ORIGIN), { method }), 'mode', { value: mode });
	const response = await shell.answer({
		request,
		resultingClientId: opens,
		waitUntil: (each) => void work.push(each)
	});
	await Promise.all(work);
	return response;
}

const openPage = (shell: AppShell, path: string, opens = '') => ask(shell, path, { mode: 'navigate', opens });

async function installed(on: Device, version: string, answers?: Answers) {
	const built = build(on, version, answers);
	await built.shell.install();
	await built.shell.activate();
	built.fetch.mockClear();
	return built;
}

afterEach(() => vi.useRealTimers());

const noRoom = () => Promise.reject(new DOMException('full', 'QuotaExceededError'));

describe('install', () => {
	it('puts the shell and every file of the build on the device', async () => {
		const on = device();
		await installed(on, 'v1');

		expect(new Set(on.pathsIn('app-shell-v1'))).toEqual(new Set([
			'/',
			'/_app/immutable/shared.js',
			'/_app/immutable/v1.js',
			'/icon.svg'
		]));
	});

	it.each<[string, Answers]>([
		['a file is missing', { '/_app/immutable/v2.js': () => new Response('', { status: 404 }) }],
		['the shell is the build before', { '/': () => new Response(shellHTML('v1')) }],
		['the shell is a failure', { '/': () => new Response(shellHTML('v2'), { status: 500 }) }],
		['the signal drops', { '/icon.svg': () => Promise.reject(new TypeError('Failed to fetch')) }]
	])('fails and keeps nothing of the new build when %s, and the old one goes on answering', async (_, answers) => {
		const on = device();
		const { shell: old } = await installed(on, 'v1');

		await expect(build(on, 'v2', answers).shell.install()).rejects.toThrow(/answered 404|is not build v2|Failed to fetch/);

		expect(on.shells()).toEqual(['app-shell-v1']);
		const page = await openPage(old, '/');
		await expect(page!.text()).resolves.toBe(shellHTML('v1'));
	});

	it('installs with no shell on a device with no room, and pages come from the network', async () => {
		const on = device();
		await installed(on, 'v1');
		const { shell } = build(on, 'v2', { '/icon.svg': noRoom });

		await shell.install();

		await shell.activate();

		expect(on.shells()).toEqual(['app-shell-v2']);
		expect(on.stores.get('app-shell-v2')!.size).toBe(0);
		const page = await openPage(shell, '/');
		await expect(page!.text()).resolves.toBe(shellHTML('v2'));
	});
});

describe('what the worker answers', () => {
	it.each(['/', '/login', '/practices/p1/clients?view=mine', '/portal/engagements/e1', '/apiary'])(
		'answers a page load of %s from the device, with no signal',
		async (path) => {
			const { shell, fetch } = await installed(device(), 'v1');
			fetch.mockRejectedValue(new TypeError('Failed to fetch'));

			const page = await openPage(shell, path);

			await expect(page!.text()).resolves.toBe(shellHTML('v1'));
			expect(fetch).not.toHaveBeenCalled();
		}
	);

	it.each([
		['an API read', '/api/practices/p1/clients', {}],
		['a portal API read', '/api/portal/engagements/e1', {}],
		['the session', '/api/session', {}],
		['a download opened as a page', '/api/practices/p1/export', { mode: 'navigate' }],
		['the API root', '/api', { mode: 'navigate' }],
		['a write', '/practices/p1', { method: 'POST' }],
		['sign-out', '/api/session', { method: 'DELETE' }],
		['a HEAD', '/', { method: 'HEAD' }],
		['another origin', 'https://js.stripe.com/_app/immutable/v1.js', {}],
		['a file the server answers by name', '/robots.txt', { mode: 'navigate' }],
		['the icon opened as a page', '/icon.svg', { mode: 'navigate' }],
		['the worker itself', '/service-worker.js', {}],
		['a built file opened as a page', '/_app/immutable/v1.js', { mode: 'navigate' }],
		['anything else', '/favicon.ico', {}]
	])('leaves %s to the browser and keeps nothing of it', async (_, path, options) => {
		const on = device();
		const { shell, fetch } = await installed(on, 'v1');
		const before = on.pathsIn('app-shell-v1');

		await expect(ask(shell, path, options)).resolves.toBeUndefined();

		expect(fetch).not.toHaveBeenCalled();
		expect(on.pathsIn('app-shell-v1')).toEqual(before);
	});

	it('answers a file from the device, and one it does not hold from the network without keeping it', async () => {
		const on = device();
		const { shell, fetch } = await installed(on, 'v1', { '/_app/immutable/guide.js': () => new Response('guide') });

		const icon = await ask(shell, '/icon.svg');
		await expect(icon!.text()).resolves.toBe('/icon.svg of v1');
		expect(fetch).not.toHaveBeenCalled();

		const guide = await ask(shell, '/_app/immutable/guide.js');
		await expect(guide!.text()).resolves.toBe('guide');
		expect(on.stores.get('app-shell-v1')!.has('/_app/immutable/guide.js')).toBe(false);
	});

	it('answers from the network when the device cannot be read', async () => {
		const on = device();
		const { shell } = await installed(on, 'v1');
		on.caches.match = () => Promise.reject(new Error('blocked'));

		const page = await openPage(shell, '/');

		await expect(page!.text()).resolves.toBe(shellHTML('v1'));
	});
});

describe('after a deploy', () => {
	it('deletes the old build and answers with the new one', async () => {
		const on = device();
		await installed(on, 'v1');
		const { shell } = await installed(on, 'v2');

		expect(on.shells()).toEqual(['app-shell-v2']);
		const page = await openPage(shell, '/');
		await expect(page!.text()).resolves.toBe(shellHTML('v2'));
	});

	it('leaves a newer build that is still installing alone, even after the worker restarts', async () => {
		const on = device();
		const { server } = await installed(on, 'v1');
		const last = Promise.withResolvers<Response>();
		const newer = build(on, 'v2', { '/_app/immutable/v2.js': () => last.promise });
		const installing = newer.shell.install();

		await openPage(build(on, 'v1', server).shell, '/', 'tab-1');
		last.resolve(new Response('v2'));
		await installing;

		expect(on.pathsIn('app-shell-v2')).toContain('/_app/immutable/v2.js');
	});

	it('leaves a cache that is not an app shell alone', async () => {
		const on = device();
		await on.caches.open('someone-else');
		await installed(on, 'v1');

		expect(on.stores.has('someone-else')).toBe(true);
	});

	it('keeps the files of a page still open on the old build until it closes', async () => {
		const on = device();
		const { shell: old } = await installed(on, 'v1');
		on.pages.add('tab-1');
		await openPage(old, '/practices/p1', 'tab-1');

		const { shell } = await installed(on, 'v2');
		on.pages.add('tab-2');
		await openPage(shell, '/', 'tab-2');

		const chunk = await ask(shell, '/_app/immutable/v1.js');
		await expect(chunk!.text()).resolves.toBe('/_app/immutable/v1.js of v1');
		const icon = await ask(shell, '/icon.svg');
		await expect(icon!.text()).resolves.toBe('/icon.svg of v2');

		on.pages.delete('tab-1');
		await ask(shell, '/_app/version.json');
		expect(on.shells()).toEqual(['app-shell-v2']);
	});

	it('counts a page the network answered, such as a first visit, as this build', async () => {
		const on = device();
		on.pages.add('first-visit');
		await installed(on, 'v1');
		await installed(on, 'v2');

		expect(on.shells()).toEqual(['app-shell-v1', 'app-shell-v2']);
	});
});

async function replaced() {
	const on = device();
	const built = await installed(on, 'v1');
	built.server['/_app/version.json'] = () => Response.json({ version: 'v2' });
	built.server['/'] = () => new Response(shellHTML('v2'));
	await ask(built.shell, '/_app/version.json');
	return { on, ...built };
}

describe('a worker the server has moved past', () => {
	it('answers a page load from the server, even after the worker restarts', async () => {
		const { on, server } = await replaced();
		const restarted = build(on, 'v1', server);

		const page = await openPage(restarted.shell, '/');

		await expect(page!.text()).resolves.toBe(shellHTML('v2'));
	});

	it.each<[string, () => Response | Promise<Response>]>([
		['there is no signal', () => Promise.reject(new TypeError('Failed to fetch'))],
		['the server fails', () => new Response('', { status: 503 })]
	])('falls back to the shell on the device when %s', async (_, answer) => {
		const { shell, server } = await replaced();
		server['/'] = answer;

		const page = await openPage(shell, '/');

		await expect(page!.text()).resolves.toBe(shellHTML('v1'));
	});

	it('falls back when the server does not answer in time', async () => {
		vi.useFakeTimers();
		const { shell, fetch } = await replaced();
		fetch.mockImplementation(
			(_, init) =>
				new Promise((_resolve, reject) => {
					init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason as Error));
				})
		);

		const pending = openPage(shell, '/');
		await vi.advanceTimersByTimeAsync(NEWER_SHELL_LIMIT_MS);

		const page = await pending;
		await expect(page!.text()).resolves.toBe(shellHTML('v1'));
	});

	it('answers from the device again once the server is back on its build', async () => {
		const { shell, server, fetch } = await replaced();
		server['/_app/version.json'] = () => Response.json({ version: 'v1' });
		await ask(shell, '/_app/version.json');
		fetch.mockClear();

		await openPage(shell, '/');

		expect(fetch).not.toHaveBeenCalled();
	});

	it.each([
		['a failure', () => Response.json({ version: 'v2' }, { status: 500 })],
		['no JSON', () => new Response('<!doctype html>')]
	])('takes nothing from a version answer that is %s, and hands it on', async (_, answer) => {
		const { shell, fetch } = await installed(device(), 'v1', { '/_app/version.json': answer });

		const version = await ask(shell, '/_app/version.json');
		expect(version!.status).toBe(answer().status);
		fetch.mockClear();

		await openPage(shell, '/');
		expect(fetch).not.toHaveBeenCalled();
	});
});
