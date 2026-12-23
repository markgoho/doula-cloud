import { answerWithin } from './answerWithin.js';

/*
 * The app shell on the device (ADR-0059, position 2, #1929): one cache for
 * each build, holding the page every route starts from and the files it
 * loads. No response with a person's data is ever put in it: the only writes
 * are the build's own files at install and the empty markers below.
 *
 * How a new build takes over. A new worker takes over as soon as its files
 * are all on the device, without waiting for open pages to close: an app on a
 * phone's home screen may never close. The next full page load then gets the
 * new shell. A page that is already open is not reloaded, so what is typed in
 * it stays. It goes on running the build it started with, and that build's
 * files stay on the device until the last page that uses them has gone. Then
 * they are deleted. `#lib/versionSkew.ts` makes that page's next navigation a
 * full page load.
 */

const CACHE_PREFIX = 'app-shell-';
const SHELL_PATH = '/';
const VERSION_PATH = '/_app/version.json';
const BUILT_FILES = '/_app/immutable/';

/*
 * Markers, kept beside the files under names the server never serves.
 */
const PAGE_MARKER = '/_app/shell/page/';
const REPLACED_MARKER = '/_app/shell/replaced';

/*
 * How many files install asks for at once. Under a browser's six connections
 * to a host over HTTP/1.1, so a first visit's own requests always have room.
 */
const FILES_AT_ONCE = 4;

/*
 * How long a page load waits for the server's newer shell before the one on
 * the device is used. Short, because the fallback is a working app.
 */
export const NEWER_SHELL_LIMIT_MS = 3000;

/**
What of a browser's cache this needs.
*/
export interface ShellCache {
	put(path: string, response: Response): Promise<void>;
	delete(path: string): Promise<boolean>;
	keys(): Promise<readonly { url: string }[]>;
}

export interface ShellCaches {
	open(name: string): Promise<ShellCache>;
	keys(): Promise<string[]>;
	delete(name: string): Promise<boolean>;
	match(path: string, options: { cacheName?: string; ignoreVary: boolean }): Promise<Response | undefined>;
}

interface Page {
	id: string;
}

export interface AppShellHost {
	version: string;
	/**
	 * The paths put on the device at install, beside the shell itself.
	 */
	files: readonly string[];
	/**
	 * Files the server answers by name, which are not pages of the app.
	 */
	serverFiles: readonly string[];
	origin: string;
	caches: ShellCaches;
	clients: {
		get(id: string): Promise<Page | undefined>;
		matchAll(options: { type: 'window'; includeUncontrolled: true }): Promise<readonly Page[]>;
	};
	fetch: typeof globalThis.fetch;
}

export interface ShellRequest {
	request: Request;
	/**
	 * The page a navigation opens, where the browser names it.
	 */
	resultingClientId: string;
	waitUntil: (work: Promise<unknown>) => void;
}

export interface AppShell {
	install(): Promise<void>;
	activate(): Promise<void>;
	/**
	 * The answer to a request, or undefined for one the worker leaves to the
	 * browser: anything under `/api`, anything but a GET, another origin's.
	 */
	answer(event: ShellRequest): Promise<Response> | undefined;
}

export function createAppShell(host: AppShellHost): AppShell {
	const name = CACHE_PREFIX + host.version;
	const files = new Set(host.files);
	const serverFiles = new Set([...host.files, ...host.serverFiles]);
	let hasOlder = true;
	let clearing: Promise<void> | undefined;

	/*
	 * A device whose storage cannot be read is answered from the network.
	 */
	async function held(path: string, cacheName?: string): Promise<Response | undefined> {
		try {
			return await host.caches.match(path, { cacheName, ignoreVary: true });
		} catch {
			return undefined;
		}
	}

	async function mark(path: string): Promise<void> {
		const cache = await host.caches.open(name);
		await cache.put(path, new Response(''));
	}

	async function store(cache: ShellCache, path: string): Promise<void> {
		const response = await host.fetch(path, { priority: 'low' });
		if (!response.ok) throw new Error(`${path} answered ${response.status}`);
		await cache.put(path, response);
	}

	/*
	 * While a deploy rolls out, an old server can answer the shell of the build
	 * before. Kept, it would name files the next server does not have.
	 */
	async function storeShell(cache: ShellCache): Promise<void> {
		const response = await host.fetch(SHELL_PATH, { cache: 'no-store' });
		const html = await response.clone().text();
		if (!response.ok || !html.includes(JSON.stringify(host.version))) {
			throw new Error(`the shell is not build ${host.version}`);
		}
		await cache.put(SHELL_PATH, response);
	}

	/*
	 * All or nothing: a worker missing a file would not install, the one before
	 * it goes on answering, and the browser tries again on the next page load. A
	 * device with no room is the exception: trying again would not help, so the
	 * worker installs with no shell, and pages and push work as they do without
	 * one.
	 */
	async function install(): Promise<void> {
		try {
			const cache = await host.caches.open(name);
			await storeShell(cache);
			const queue = files.values();
			const takeTurns = async () => {
				for (const path of queue) await store(cache, path);
			};
			await Promise.all(Array.from({ length: FILES_AT_ONCE }, takeTurns));
		} catch (error) {
			await host.caches.delete(name);
			if (!(error instanceof DOMException && error.name === 'QuotaExceededError')) throw error;
		}
	}

	/*
	 * The browser lists caches in the order they were made. One made after this
	 * worker's belongs to a newer worker that is still installing.
	 */
	async function olderShells(): Promise<string[]> {
		const names = await host.caches.keys();
		return names.slice(0, Math.max(names.indexOf(name), 0)).filter((each) => each.startsWith(CACHE_PREFIX));
	}

	async function pagesOf(shell: string): Promise<string[]> {
		const cache = await host.caches.open(shell);
		const requests = await cache.keys();
		return requests
			.map(({ url }) => new URL(url).pathname)
			.filter((path) => path.startsWith(PAGE_MARKER))
			.map((path) => path.slice(PAGE_MARKER.length));
	}

	async function clearOlder(): Promise<void> {
		const older = await olderShells();
		const isKept = await Promise.all(
			older.map(async (shell) => {
				const pages = await pagesOf(shell);
				const open = await Promise.all(pages.map((id) => host.clients.get(id)));
				if (open.some((page) => page !== undefined)) return true;
				await host.caches.delete(shell);
				return false;
			})
		);
		hasOlder = isKept.includes(true);
	}

	/*
	 * A page the network answered, such as a first visit's, is on no list yet. It
	 * is counted as this build's, so that the next deploy keeps its files.
	 */
	async function activate(): Promise<void> {
		await host.caches.open(name);
		const older = await olderShells();
		const lists = await Promise.all(older.map((shell) => pagesOf(shell)));
		const listed = new Set(lists.flat());
		await clearOlder();
		const open = await host.clients.matchAll({ type: 'window', includeUncontrolled: true });
		await Promise.all(open.filter(({ id }) => !listed.has(id)).map(({ id }) => mark(PAGE_MARKER + id)));
	}

	/*
	 * The app asks for the server's version once a minute, and whenever a read
	 * fails. When it is not this worker's, a newer worker is on its way or could
	 * not install. Until one takes over, page loads ask the server first, so no
	 * failed install can hold the app on old code.
	 */
	async function answerVersion(request: Request): Promise<Response> {
		const response = await host.fetch(request);
		try {
			const { version } = (await response.clone().json()) as { version?: unknown };
			if (response.ok && version === host.version) {
				const cache = await host.caches.open(name);
				await cache.delete(REPLACED_MARKER);
			} else if (response.ok) {
				await mark(REPLACED_MARKER);
			}
		} catch {
			// The app reads this answer for itself, and asks again in a minute.
		}
		return response;
	}

	async function newerShell(request: Request): Promise<Response | undefined> {
		try {
			const response = await answerWithin(NEWER_SHELL_LIMIT_MS, new Error('no answer in time'), (signal) =>
				host.fetch(request, { signal })
			);
			return response.ok ? response : undefined;
		} catch {
			return undefined;
		}
	}

	async function answerPage({ request, resultingClientId, waitUntil }: ShellRequest): Promise<Response> {
		const [shell, replaced] = await Promise.all([held(SHELL_PATH, name), held(REPLACED_MARKER, name)]);
		if (!shell) return host.fetch(request);
		const newer = replaced && (await newerShell(request));
		if (newer) return newer;
		if (resultingClientId) waitUntil(mark(PAGE_MARKER + resultingClientId));
		return shell;
	}

	/*
	 * A hashed file is the same in every build that has it, so an open page's
	 * older build answers for it too.
	 */
	async function answerFile(request: Request, path: string): Promise<Response> {
		const isHashed = path.startsWith(BUILT_FILES);
		return (await held(path, isHashed ? undefined : name)) ?? host.fetch(request);
	}

	function answerTo(event: ShellRequest): Promise<Response> | undefined {
		const { request } = event;
		const { origin, pathname } = new URL(request.url);
		if (request.method !== 'GET' || origin !== host.origin) return undefined;
		if (pathname.split('/', 2).at(1) === 'api') return undefined;
		if (request.mode === 'navigate') {
			return pathname.startsWith('/_app/') || serverFiles.has(pathname) ? undefined : answerPage(event);
		}
		if (pathname === VERSION_PATH) return answerVersion(request);
		return pathname.startsWith(BUILT_FILES) || files.has(pathname) ? answerFile(request, pathname) : undefined;
	}

	async function clearOnce(): Promise<void> {
		try {
			await clearOlder();
		} finally {
			clearing = undefined;
		}
	}

	function answer(event: ShellRequest): Promise<Response> | undefined {
		const response = answerTo(event);
		if (response && hasOlder) {
			clearing ??= clearOnce();
			event.waitUntil(clearing);
		}
		return response;
	}

	return { install, activate, answer };
}
