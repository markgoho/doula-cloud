import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	isHomeScreenRequiredForPush,
	pushPermission,
	requiresHomeScreenForPush,
	registerPushSubscription,
	registerPushSubscriptionIfEnabled,
	urlBase64ToUint8Array,
	vapidPublicKey
} from './pushRegistration.js';

function stubPush(permission: NotificationPermission) {
	vi.stubGlobal('Notification', { permission });
	vi.stubGlobal('navigator', { serviceWorker: {} });
	vi.stubGlobal('PushManager', class {});
}

describe('vapidPublicKey', () => {
	it('is the key the build was given', () => {
		expect(vapidPublicKey()).toBe('aGVsbG8');
	});
});

describe('urlBase64ToUint8Array', () => {
	it('decodes a URL-safe base64 string into its raw bytes', () => {
		// "hello" base64-encoded, with a trailing "=" stripped and no
		// URL-unsafe characters -- exercises the padding restoration path.
		const bytes = urlBase64ToUint8Array('aGVsbG8');
		expect(new TextDecoder().decode(bytes)).toBe('hello');
	});

	it('restores URL-safe "-"/"_" substitutions back to "+"/"/"', () => {
		// Byte 0xFB 0xFF encodes to "-_8=" in URL-safe base64
		// ("+/8=" in standard base64).
		const bytes = urlBase64ToUint8Array('-_8=');
		expect([...bytes]).toEqual([0xFB, 0xFF]);
	});
});

describe('registerPushSubscriptionIfEnabled', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('falls back to the browser registration when none is passed, and never throws without a push key', async () => {
		stubPush('granted');
		const fetcher = vi.fn(async () => Response.json({ enabled: true }));

		await expect(registerPushSubscriptionIfEnabled('engagement-1', fetcher)).resolves.toBeUndefined();

		expect(fetcher).toHaveBeenCalledTimes(1);
		expect(fetcher).toHaveBeenCalledWith('/api/portal/engagements/engagement-1/notification-preference');
	});

	it('does not register when the stored preference is off', async () => {
		stubPush('granted');
		const register = vi.fn();
		const fetcher = vi.fn(async () => Response.json({ enabled: false }));

		await registerPushSubscriptionIfEnabled('engagement-1', fetcher, register);

		expect(register).not.toHaveBeenCalled();
	});

	it.each(['default', 'denied'] as const)('never registers, so never asks, where permission is %s', async (permission) => {
		stubPush(permission);
		const register = vi.fn();

		await registerPushSubscriptionIfEnabled('engagement-1', async () => Response.json({ enabled: true }), register);

		expect(register).not.toHaveBeenCalled();
	});

	it('registers when the stored preference is on', async () => {
		stubPush('granted');
		const register = vi.fn();
		const fetcher = vi.fn(async () => Response.json({ enabled: true }));

		await registerPushSubscriptionIfEnabled('engagement-1', fetcher, register);

		expect(register).toHaveBeenCalledWith({ engagementId: 'engagement-1' }, fetcher);
	});

	it('treats a failed preference read as off, never registering', async () => {
		stubPush('granted');
		const register = vi.fn();
		const fetcher = vi.fn(async () => {
			throw new Error('network down');
		});

		await registerPushSubscriptionIfEnabled('engagement-1', fetcher, register);

		expect(register).not.toHaveBeenCalled();
	});

	it('treats a non-OK response as off, never registering', async () => {
		stubPush('granted');
		const register = vi.fn();
		const fetcher = vi.fn(async () => new Response('', { status: 401 }));

		await registerPushSubscriptionIfEnabled('engagement-1', fetcher, register);

		expect(register).not.toHaveBeenCalled();
	});
});

describe('pushPermission', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('is denied where the browser has no push', () => {
		expect(pushPermission()).toBe('denied');
	});

	it.each(['default', 'denied', 'granted'] as const)('is what the browser holds: %s', (permission) => {
		stubPush(permission);

		expect(pushPermission()).toBe(permission);
	});
});

const IPHONE_SAFARI =
	'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
const IPAD_SAFARI =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';

const inBrowserTab = {
	userAgent: IPHONE_SAFARI,
	maxTouchPoints: 5,
	isStandalone: false,
	hasPushManager: false
};

describe('requiresHomeScreenForPush', () => {
	it('is true on an iPhone in Safari, outside standalone mode, with no PushManager', () => {
		expect(requiresHomeScreenForPush(inBrowserTab)).toBe(true);
	});

	it('is true on an iPad that presents as a Mac', () => {
		expect(requiresHomeScreenForPush({ ...inBrowserTab, userAgent: IPAD_SAFARI })).toBe(true);
	});

	it.each(['CriOS/143.0.0.0', 'FxiOS/145.0', 'EdgiOS/143.0.0.0'])('is true on an iPhone in another browser, %s', (browser) => {
		const userAgent = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${browser} Mobile/15E148 Safari/604.1`;
		expect(requiresHomeScreenForPush({ ...inBrowserTab, userAgent })).toBe(true);
	});

	it('is false once the app is added to the Home Screen', () => {
		expect(requiresHomeScreenForPush({ ...inBrowserTab, isStandalone: true, hasPushManager: true })).toBe(false);
		expect(requiresHomeScreenForPush({ ...inBrowserTab, isStandalone: true })).toBe(false);
	});

	it('is false in any browser that has PushManager', () => {
		expect(requiresHomeScreenForPush({ ...inBrowserTab, hasPushManager: true })).toBe(false);
	});

	it('is false on a Mac with no touch screen and on Android', () => {
		expect(requiresHomeScreenForPush({ ...inBrowserTab, userAgent: IPAD_SAFARI, maxTouchPoints: 0 })).toBe(false);
		expect(requiresHomeScreenForPush({ ...inBrowserTab, userAgent: 'Mozilla/5.0 (Linux; Android 14)' })).toBe(false);
	});
});

describe('isHomeScreenRequiredForPush', () => {
	it('reads the device: true for iPhone Safari in a tab, false once standalone', () => {
		vi.stubGlobal('navigator', { userAgent: IPHONE_SAFARI, maxTouchPoints: 5 });
		vi.stubGlobal('matchMedia', () => ({ matches: false }));
		vi.stubGlobal('PushManager', class {});
		expect(isHomeScreenRequiredForPush()).toBe(false);

		Reflect.deleteProperty(globalThis, 'PushManager');
		expect(isHomeScreenRequiredForPush()).toBe(true);

		vi.stubGlobal('matchMedia', () => ({ matches: true }));
		expect(isHomeScreenRequiredForPush()).toBe(false);

		vi.stubGlobal('matchMedia', () => ({ matches: false }));
		vi.stubGlobal('navigator', { userAgent: IPHONE_SAFARI, maxTouchPoints: 5, standalone: true });
		expect(isHomeScreenRequiredForPush()).toBe(false);
	});
});

describe('registerPushSubscription', () => {
	it('is refused where the browser has no push at all', async () => {
		vi.stubGlobal('navigator', {});
		const fetcher = vi.fn();
		await expect(registerPushSubscription({ practiceId: 'practice-1' }, fetcher)).resolves.toBe('refused');
		expect(fetcher).not.toHaveBeenCalled();
	});
});
