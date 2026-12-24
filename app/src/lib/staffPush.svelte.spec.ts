import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFirstVisit, installPushDevice, removePushDevice, DEVICE_ENDPOINT } from '#testing/pushDevice.js';
import { sentJson } from '#testing/sentRequests.js';
import { REGISTER_WITHIN_MS, closeNotificationsOffer, isNotificationsOfferOpen, notifiedOf, registerStaffDevice, turnOffStaffDevice, turnOnStaffDevice } from './staffPush.js';

const device = { staffId: 'staff-1', practiceId: 'practice-1' };
const ok = () => vi.fn(async (_path: string, _init?: RequestInit) => new Response(undefined, { status: 204 }));

afterEach(removePushDevice);

describe('registerStaffDevice', () => {
	it('registers where the browser already allows it', async () => {
		installPushDevice();
		const fetcher = ok();

		await expect(registerStaffDevice(device, fetcher)).resolves.toBe('on');
		expect(fetcher.mock.calls[0]?.[0]).toBe('/api/practices/practice-1/push-subscriptions');
	});

	it.each([
		['default', 'unasked'],
		['denied', 'blocked']
	] as const)('never asks where permission is %s', async (permission, state) => {
		const notification = installPushDevice({ permission });
		const fetcher = ok();

		await expect(registerStaffDevice(device, fetcher)).resolves.toBe(state);
		expect(notification.requestPermission).not.toHaveBeenCalled();
		expect(fetcher).not.toHaveBeenCalled();
	});

	it('says off where the service refuses the device', async () => {
		installPushDevice();

		await expect(registerStaffDevice(device, vi.fn(async () => new Response(undefined, { status: 409 })))).resolves.toBe('off');
	});

	it('gives up where no worker ever takes over', async () => {
		installPushDevice();
		vi.spyOn(navigator.serviceWorker, 'ready', 'get').mockReturnValue(new Promise(() => {}));
		vi.useFakeTimers();
		try {
			const state = registerStaffDevice(device, ok());
			await vi.advanceTimersByTimeAsync(REGISTER_WITHIN_MS);

			await expect(state).resolves.toBe('off');
		} finally {
			vi.useRealTimers();
		}
	});

	it('says unsupported where the browser has no notifications', async () => {
		installPushDevice();
		const manager = Object.getOwnPropertyDescriptor(globalThis, 'PushManager')!;
		Reflect.deleteProperty(globalThis, 'PushManager');
		try {
			await expect(registerStaffDevice(device, ok())).resolves.toBe('unsupported');
		} finally {
			Object.defineProperty(globalThis, 'PushManager', manager);
		}
	});

	it('asks for the Home Screen on an iPhone in Safari', async () => {
		vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone) Version/18.0 Safari/604.1');
		const manager = Object.getOwnPropertyDescriptor(globalThis, 'PushManager')!;
		Reflect.deleteProperty(globalThis, 'PushManager');
		try {
			await expect(registerStaffDevice(device, ok())).resolves.toBe('home-screen');
		} finally {
			Object.defineProperty(globalThis, 'PushManager', manager);
		}
	});
});

describe('turning notifications off and on', () => {
	it('waits on a press for an install longer than the silent limit', async () => {
		const { workers } = installFirstVisit();
		vi.useFakeTimers();
		try {
			const state = turnOnStaffDevice(device, ok());
			await vi.advanceTimersByTimeAsync(35_000);
			workers[0]!.end('activated');

			await expect(state).resolves.toBe('on');
		} finally {
			vi.useRealTimers();
		}
	});

	it('stays off where the install fails, and turns on at the next press', async () => {
		const { workers } = installFirstVisit();
		const first = turnOnStaffDevice(device, ok());
		await vi.waitFor(() => expect(workers).toHaveLength(1));
		workers[0]!.end('redundant');
		await expect(first).resolves.toBe('off');

		const second = turnOnStaffDevice(device, ok());
		await vi.waitFor(() => expect(workers).toHaveLength(2));
		workers[1]!.end('activated');
		await expect(second).resolves.toBe('on');
	});

	it('removes this device alone and stays off until turned on', async () => {
		installPushDevice();
		const fetcher = ok();

		await expect(turnOffStaffDevice(device, fetcher)).resolves.toBe('off');
		expect(fetcher.mock.calls[0]?.[0]).toBe('/api/practices/practice-1/push-subscriptions/unregister');
		expect(sentJson(fetcher.mock.calls[0]?.[1])).toEqual({ endpoint: DEVICE_ENDPOINT });

		fetcher.mockClear();
		await expect(registerStaffDevice(device, fetcher)).resolves.toBe('off');
		expect(fetcher).not.toHaveBeenCalled();

		await expect(registerStaffDevice({ ...device, staffId: 'staff-2' }, fetcher)).resolves.toBe('on');
		await expect(turnOnStaffDevice(device, fetcher)).resolves.toBe('on');
		await expect(registerStaffDevice(device, fetcher)).resolves.toBe('on');
	});

	it.each([
		['refuses', async () => new Response(undefined, { status: 500 })],
		['cannot be reached', async () => {
			throw new TypeError('offline');
		}]
	])('stays on where the service %s', async (_why, respond) => {
		installPushDevice();

		await expect(turnOffStaffDevice(device, respond)).resolves.toBe('on');
		await expect(registerStaffDevice(device, ok())).resolves.toBe('on');
	});

	it('still works where the device cannot store', async () => {
		installPushDevice();
		for (const act of ['getItem', 'setItem', 'removeItem'] as const) {
			vi.spyOn(Storage.prototype, act).mockImplementation(() => {
				throw new Error('blocked');
			});
		}

		await expect(turnOffStaffDevice(device, ok())).resolves.toBe('off');
		await expect(turnOnStaffDevice(device, ok())).resolves.toBe('on');
	});

	it('keeps the offer closed, and shuts it where the device cannot read', () => {
		localStorage.clear();
		expect(isNotificationsOfferOpen('staff-9')).toBe(true);
		closeNotificationsOffer('staff-9');
		expect(isNotificationsOfferOpen('staff-9')).toBe(false);

		for (const act of ['getItem', 'setItem'] as const) {
			vi.spyOn(Storage.prototype, act).mockImplementation(() => {
				throw new Error('blocked');
			});
		}
		expect(() => closeNotificationsOffer('staff-9')).not.toThrow();
		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
			throw new Error('blocked');
		});
		expect(isNotificationsOfferOpen('staff-8')).toBe(false);
	});
});

describe('notifiedOf', () => {
	it.each([
		[['doula'], true, 'New messages from your Clients'],
		[['owner'], true, 'New messages from Clients with no Doula'],
		[['admin'], true, 'New messages from Clients with no Doula'],
		[['owner', 'doula'], true, 'New messages from your Clients and Clients with no Doula'],
		[['owner', 'admin', 'doula'], false, 'New messages from Clients']
	])('tells %j, others on Staff %s, "%s"', (roles, hasOtherStaff, words) => {
		expect(notifiedOf({ roles, hasOtherStaff })).toBe(words);
	});
});
