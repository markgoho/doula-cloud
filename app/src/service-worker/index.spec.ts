import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { pushMessageFor, type PushPayload } from '#lib/push.js';

const worker = vi.hoisted(() => {
	const listeners = new Map<string, (event: unknown) => void>();
	const page = { postMessage: vi.fn() };
	return {
		listeners,
		page,
		addEventListener(type: string, listener: (event: unknown) => void) {
			listeners.set(type, listener);
		},
		clients: { claim: vi.fn(), matchAll: vi.fn(async () => [page]), openWindow: vi.fn() },
		registration: { showNotification: vi.fn<(title: string, options: NotificationOptions) => void>() }
	};
});

vi.mock('$app/service-worker', () => ({ self: worker }));

async function dispatch(type: string, event: object) {
	const waited: unknown[] = [];
	worker.listeners.get(type)?.({
		...event,
		waitUntil(work: unknown) {
			waited.push(work);
		}
	});
	await Promise.all(waited);
}

const push = (raw: string) => dispatch('push', { data: { text: () => raw } });
const tap = (data: unknown) => dispatch('notificationclick', { notification: { close: vi.fn(), data } });

beforeAll(async () => {
	await import('./index.js');
});

beforeEach(() => vi.clearAllMocks());

describe('the service worker', () => {
	it.each<[string, string, PushPayload, string, string]>([
		['a Message', '{"engagementId":"e1"}', { engagementId: 'e1' }, 'New message', '/portal/engagements/e1'],
		[
			'a contract',
			'{"engagementId":"e1","kind":"contract"}',
			{ engagementId: 'e1', kind: 'contract' },
			'Contract',
			'/portal/engagements/e1/contract'
		],
		[
			'an unknown kind',
			'{"engagementId":"e1","kind":"later"}',
			{ engagementId: 'e1', kind: 'unknown' },
			'DoulaCloud',
			'/portal/engagements/e1'
		]
	])('shows, refreshes open pages and opens the page for %s', async (_, raw, payload, title, url) => {
		await push(raw);

		expect(worker.registration.showNotification).toHaveBeenCalledWith(title, expect.anything());
		expect(worker.page.postMessage).toHaveBeenCalledWith(pushMessageFor(payload));

		const options = worker.registration.showNotification.mock.calls.at(0)?.[1];
		await tap(options?.data);

		expect(worker.clients.openWindow).toHaveBeenCalledWith(url);
	});

	it('shows nothing and opens nothing without an Engagement', async () => {
		await push('{"kind":"contract"}');
		await tap(undefined);

		expect(worker.registration.showNotification).not.toHaveBeenCalled();
		expect(worker.clients.openWindow).not.toHaveBeenCalled();
	});
});
