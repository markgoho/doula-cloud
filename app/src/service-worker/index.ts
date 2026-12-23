// The service worker, for the Staff side and the Client portal alike. It does
// two things:
//
// - It keeps the app shell on the device: the build's own files, and the page
//   every route starts from, which answers every page load. The first frame
//   then paints from the device, and the app opens with no signal (#1929,
//   docs/adr/0059-going-offline-is-adopted-for-its-principles-and-the-app-is-offline-maybe-by-launch.md,
//   whose position 1 names the principles this follows). #lib/appShell.ts holds
//   the rules, and says how a new build takes over from an old one.
// - It shows push notifications (#61). #lib/push.ts holds that logic.
//
// It never answers or keeps anything under /api: no response with a person's
// data is in its caches. Reads go to the network, and #lib/api.ts gives up on
// one that hangs, because only the page can read what is kept for her on the
// device (#1930, #1931).
//
// SvelteKit builds this file (see https://svelte.dev/docs/kit/service-workers)
// and #lib/startServiceWorker.ts registers it; only the push subscription
// itself (pushRegistration.ts) needs an explicit, per-page call after login.
//
// The logic is in #lib so that Vitest covers it without a browser; this file
// only wires it to the worker's events.
//
// This directory is its own TypeScript project (tsconfig.json beside this
// file): a service worker has `WebWorker` types where the app has `DOM`,
// so the root tsconfig.json excludes it and `bun run check` checks the two
// separately.

import { version } from '$app/env';
import { assets, immutable } from '$app/manifest';
import { self as worker } from '$app/service-worker';
import { leftOut } from 'virtual:shell-left-out';
import { createAppShell } from '#lib/appShell.js';
import {
	asPushPayload,
	notificationFor,
	notificationURLFor,
	parsePushPayload,
	pushMessageFor
} from '#lib/push.js';

// The icon and the web manifest are the only files in static/ the app itself
// uses. robots.txt is for crawlers, and this worker's own file must always
// come from the server, so that a later deploy can replace any worker.
const SHELL_ASSETS = ['/icon.svg', '/manifest.webmanifest'];

const appShell = createAppShell({
	version,
	files: [
		...immutable.filter(({ path }) => !leftOut.includes(path)).map(({ path }) => `/${path}`),
		...SHELL_ASSETS
	],
	serverFiles: [...assets.map(({ path }) => `/${path}`), '/service-worker.js'],
	get origin() {
		return worker.location.origin;
	},
	caches: worker.caches,
	clients: worker.clients,
	fetch: (input, init) => worker.fetch(input, init)
});

async function install() {
	await appShell.install();
	await worker.skipWaiting();
}

worker.addEventListener('install', (event: ExtendableEvent) => {
	event.waitUntil(install());
});

worker.addEventListener('fetch', (event: FetchEvent) => {
	const response = appShell.answer({
		request: event.request,
		resultingClientId: event.resultingClientId,
		waitUntil: (work) => event.waitUntil(work)
	});
	if (response) event.respondWith(response);
});

// A page open before this service worker activates is otherwise never
// "controlled" by it (the browser only starts controlling a client on
// its *next* navigation) -- without claiming it here, clients.matchAll()
// below would never see that tab, so notifyOpenClients silently reaches
// no one for the entire session that installed the worker.
worker.addEventListener('activate', (event: ExtendableEvent) => {
	event.waitUntil(Promise.all([worker.clients.claim(), appShell.activate()]));
});

// notifyOpenClients posts pushMessageFor(payload) to every open window
// client -- see push.ts's PUSH_MESSAGE_TYPE doc comment for why this,
// not a fetch from the service worker itself, is how an already-open
// page refetches on push.
async function notifyOpenClients(payload: Parameters<typeof pushMessageFor>[0]) {
	const clients = await worker.clients.matchAll({ type: 'window' });
	for (const client of clients) {
		client.postMessage(pushMessageFor(payload));
	}
}

worker.addEventListener('push', (event: PushEvent) => {
	if (!event.data) return;
	const payload = parsePushPayload(event.data.text());
	if (!payload) return;

	const { title, options } = notificationFor(payload);
	event.waitUntil(
		Promise.all([worker.registration.showNotification(title, options), notifyOpenClients(payload)])
	);
});

worker.addEventListener('notificationclick', (event: NotificationEvent) => {
	event.notification.close();
	// event.notification.data is the PushPayload notificationFor attached
	// above, guarded against a stale or malformed notification.
	const payload = asPushPayload(event.notification.data);
	if (!payload) return;

	event.waitUntil(worker.clients.openWindow(notificationURLFor(payload)));
});
