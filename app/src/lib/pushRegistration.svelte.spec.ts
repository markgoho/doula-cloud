import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEVICE_ENDPOINT, installFirstVisit, installPushDevice, removePushDevice } from '#testing/pushDevice.js';
import { sentJson } from '#testing/sentRequests.js';
import {
	INSTALL_LIMIT_MS,
	registerPushSubscription,
	requestPushPermission,
	turnOnPushSubscription
} from './pushRegistration.js';

const owner = { engagementId: 'engagement-1' };
const ok = () => vi.fn(async (_path: string, _init?: RequestInit) => new Response(undefined, { status: 204 }));

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
	removePushDevice();
});

describe('turnOnPushSubscription', () => {
	it('finishes by itself when an install that takes 35 seconds ends', async () => {
		const { workers } = installFirstVisit();
		const fetcher = ok();
		const outcome = turnOnPushSubscription(owner, fetcher);

		await vi.advanceTimersByTimeAsync(35_000);
		expect(fetcher).not.toHaveBeenCalled();
		workers[0]!.end('activated');

		await expect(outcome).resolves.toBe('registered');
		expect(fetcher.mock.calls[0]?.[0]).toBe('/api/portal/engagements/engagement-1/push-subscriptions');
		expect(sentJson(fetcher.mock.calls[0]?.[1])).toEqual({ endpoint: DEVICE_ENDPOINT });
	});

	it('stops at once where the install fails, and installs again at the next press', async () => {
		const { workers, register } = installFirstVisit();
		const fetcher = ok();
		const first = turnOnPushSubscription(owner, fetcher);
		await vi.advanceTimersByTimeAsync(0);
		workers[0]!.end('redundant');
		await expect(first).resolves.toBe('not-installed');
		expect(fetcher).not.toHaveBeenCalled();

		const second = turnOnPushSubscription(owner, fetcher);
		await vi.advanceTimersByTimeAsync(0);
		workers[1]!.end('activated');

		await expect(second).resolves.toBe('registered');
		expect(register).toHaveBeenCalledTimes(2);
	});

	it('stops at the limit where the install never ends, and does not register the device later', async () => {
		const { workers } = installFirstVisit();
		const fetcher = ok();
		const outcome = turnOnPushSubscription(owner, fetcher);
		await vi.advanceTimersByTimeAsync(INSTALL_LIMIT_MS);
		await expect(outcome).resolves.toBe('not-installed');

		workers[0]!.end('activated');
		await vi.advanceTimersByTimeAsync(INSTALL_LIMIT_MS);

		expect(fetcher).not.toHaveBeenCalled();
	});

	it('is refused where the browser will not subscribe', async () => {
		const { workers, pushManager } = installFirstVisit();
		pushManager.getSubscription.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
		const outcome = turnOnPushSubscription(owner, ok());
		await vi.advanceTimersByTimeAsync(0);
		workers[0]!.end('activated');

		await expect(outcome).resolves.toBe('refused');
	});
});

describe('registerPushSubscription', () => {
	it('subscribes with the push key where this browser holds no subscription', async () => {
		installPushDevice();
		const subscribe = vi.fn(async () => ({ toJSON: () => ({ endpoint: DEVICE_ENDPOINT }) }));
		vi.spyOn(navigator.serviceWorker, 'ready', 'get').mockReturnValue(
			Promise.resolve({ pushManager: { getSubscription: vi.fn(), subscribe } } as never)
		);

		await expect(registerPushSubscription(owner, ok())).resolves.toBe('registered');
		expect(subscribe).toHaveBeenCalledWith({
			userVisibleOnly: true,
			applicationServerKey: new TextEncoder().encode('hello')
		});
	});

	it('is refused where the service will not take the device', async () => {
		installPushDevice();

		await expect(registerPushSubscription(owner, async () => new Response(undefined, { status: 409 }))).resolves.toBe('refused');
	});

	it('never starts an install of its own', async () => {
		const { register } = installFirstVisit();
		const outcome = registerPushSubscription(owner, ok());
		await vi.advanceTimersByTimeAsync(INSTALL_LIMIT_MS);

		await expect(outcome).resolves.toBe('not-installed');
		expect(register).not.toHaveBeenCalled();
	});
});

describe('requestPushPermission', () => {
	it('gives the browser\'s answer', async () => {
		installPushDevice({ permission: 'default', answer: 'granted' });

		await expect(requestPushPermission()).resolves.toBe('granted');
	});

	it('is denied where the browser has no notifications', async () => {
		const notification = Object.getOwnPropertyDescriptor(globalThis, 'Notification')!;
		Reflect.deleteProperty(globalThis, 'Notification');
		try {
			await expect(requestPushPermission()).resolves.toBe('denied');
		} finally {
			Object.defineProperty(globalThis, 'Notification', notification);
		}
	});
});
