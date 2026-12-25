/**
 * Converts a URL-safe base64 VAPID public key (the shape
 * webpush.GenerateVAPIDKeys and the api/internal/push package produce)
 * into the Uint8Array PushManager.subscribe's applicationServerKey
 * expects.
 */
import { VAPID_PUBLIC_KEY } from '$app/env/public';
import type { Fetcher } from './fetcher.js';

import { routeRequest } from './bffRoute.js';
import { installWorker } from './startServiceWorker.js';

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
	const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
	const base64 = (base64String + padding).replaceAll('-', '+').replaceAll('_', '/');
	const rawData = atob(base64);
	return Uint8Array.from([...rawData].map((c) => c.codePointAt(0)!));
}

/**
 * The VAPID public key the BFF signs pushes with -- public by design
 * (the private half never leaves the server), so safe to inline at build
 * time the same way firebase.ts inlines the browser API key.
 */
export function vapidPublicKey(): string {
	return VAPID_PUBLIC_KEY;
}

export interface HomeScreenInputs {
	userAgent: string;
	maxTouchPoints: number;
	isStandalone: boolean;
	hasPushManager: boolean;
}

/**
 * Whether only an app on the Home Screen can get a notification here: every
 * browser on an iPhone or an iPad, not Safari alone.
 */
export function requiresHomeScreenForPush({
	userAgent,
	maxTouchPoints,
	isStandalone,
	hasPushManager
}: HomeScreenInputs): boolean {
	if (hasPushManager || isStandalone) return false;
	const isIPadAsMac = maxTouchPoints > 1 && userAgent.includes('Macintosh');
	return isIPadAsMac || /iPhone|iPad|iPod/.test(userAgent);
}

export function isHomeScreenRequiredForPush(): boolean {
	return requiresHomeScreenForPush({
		userAgent: navigator.userAgent,
		maxTouchPoints: navigator.maxTouchPoints,
		isStandalone:
			matchMedia('(display-mode: standalone)').matches ||
			(navigator as Navigator & { standalone?: boolean }).standalone === true,
		hasPushManager: 'PushManager' in globalThis
	});
}

/**
 * Whose push subscription this is: a Practice's Staff (the landing page
 * registers against it (#61), the authenticated layout unregisters on
 * sign-out (#152)) or an Engagement's Client portal (register on the thread
 * screen (#61), unregister on sign-out (#153)).
 */
export type PushOwner = { practiceId: string } | { engagementId: string };

const PRACTICE_SUBSCRIBE = 'POST /api/practices/{practiceId}/push-subscriptions' as const;
const PRACTICE_UNSUBSCRIBE = 'POST /api/practices/{practiceId}/push-subscriptions/unregister' as const;
const PORTAL_SUBSCRIBE = 'POST /api/portal/engagements/{engagementId}/push-subscriptions' as const;
const PORTAL_UNSUBSCRIBE = 'POST /api/portal/engagements/{engagementId}/push-subscriptions/unregister' as const;
const PORTAL_PREFERENCE = 'GET /api/portal/engagements/{engagementId}/notification-preference' as const;

/**
 * How long an attempt waits for the service worker's install, which took
 * about 35 seconds on a slow connection (#1929), before it says it did not
 * finish.
 */
export const INSTALL_LIMIT_MS = 90_000;

/**
 * `not-installed`: the service worker did not install, so trying again can
 * work. `refused`: this browser or the service would not take the device.
 */
export type PushOutcome = 'registered' | 'not-installed' | 'refused';

function subscribeRequest(owner: PushOwner, init: RequestInit): [path: string, init?: RequestInit] {
	return routeRequest('practiceId' in owner ? PRACTICE_SUBSCRIBE : PORTAL_SUBSCRIBE, owner, init);
}

async function within<T>(work: Promise<T>, limitMs: number): Promise<T | undefined> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const limit = new Promise<undefined>((resolve) => {
		timer = setTimeout(() => resolve(undefined), limitMs);
	});
	try {
		return await Promise.race([work, limit]);
	} finally {
		clearTimeout(timer);
	}
}

async function subscribeThrough(
	findWorker: () => Promise<ServiceWorkerRegistration | undefined>
): Promise<PushSubscription | undefined> {
	const registration = await findWorker();
	if (!registration) return undefined;
	return (
		(await registration.pushManager.getSubscription()) ??
		(await registration.pushManager.subscribe({
			userVisibleOnly: true,
			// TS's DOM lib types applicationServerKey as BufferSource, which
			// (in this TS version) distinguishes ArrayBuffer- from
			// SharedArrayBuffer-backed views more strictly than
			// Uint8Array.from's inferred return type satisfies -- the
			// runtime value is a plain ArrayBuffer-backed Uint8Array either
			// way, so this cast is safe.
			applicationServerKey: urlBase64ToUint8Array(vapidPublicKey()) as BufferSource
		}))
	);
}

// The service hears of the device only after the wait, so an attempt that has
// given up never registers it later.
async function registerThrough(
	findWorker: () => Promise<ServiceWorkerRegistration | undefined>,
	owner: PushOwner,
	fetcher: Fetcher,
	limitMs: number
): Promise<PushOutcome> {
	try {
		if (!('serviceWorker' in navigator) || !('PushManager' in globalThis) || !vapidPublicKey()) return 'refused';

		const subscription = await within(subscribeThrough(findWorker), limitMs);
		if (!subscription) return 'not-installed';

		const json = subscription.toJSON();
		const response = await fetcher(
			...subscribeRequest(owner, {
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys })
			})
		);
		return response.ok ? 'registered' : 'refused';
	} catch {
		return 'refused';
	}
}

/**
 * Registers this device's push subscription for owner on a page load, via the
 * service worker the app itself starts -- "once per device after login" per
 * #61's AC; safe to call on every mount since the BFF's register endpoint
 * upserts by endpoint. Best-effort: push notifications are an enhancement, not
 * a precondition for using the app, so a failure is an outcome and never
 * thrown.
 */
export async function registerPushSubscription(
	owner: PushOwner,
	fetcher: Fetcher,
	limitMs = INSTALL_LIMIT_MS
): Promise<PushOutcome> {
	return registerThrough(() => navigator.serviceWorker.ready, owner, fetcher, limitMs);
}

/**
 * The same registration for a press, which also starts the service worker's
 * install again where the last one failed. Call requestPushPermission first.
 */
export async function turnOnPushSubscription(owner: PushOwner, fetcher: Fetcher): Promise<PushOutcome> {
	return registerThrough(() => installWorker(navigator.serviceWorker), owner, fetcher, INSTALL_LIMIT_MS);
}

/**
 * Asks the browser's permission. Call it straight from the press, before any
 * wait: a browser may refuse a question that comes long after one.
 */
export async function requestPushPermission(): Promise<NotificationPermission> {
	return 'Notification' in globalThis ? Notification.requestPermission() : 'denied';
}

/**
 * Whether this device can receive a push right now, independently of the
 * durable per-Engagement preference (#715): that preference carries no
 * device dimension, so a Client who has switched browsers, denied the
 * permission prompt, or revoked it since last granting it needs a
 * device-local answer instead. A mere read of `Notification.permission` --
 * never a subscribe attempt -- so calling this can never itself trigger
 * the browser's own permission prompt. `denied` where the browser has no push.
 */
export function pushPermission(): NotificationPermission {
	const canPush = 'Notification' in globalThis && 'serviceWorker' in navigator && 'PushManager' in globalThis;
	return canPush ? Notification.permission : 'denied';
}

/**
 * Consults the Engagement's notification preference before ever registering for push (#303 AC1/AC4):
 * a Client who has never turned notifications on, or who has turned them
 * off, must never see the browser's permission prompt fire on a mere page
 * load -- only the notification-settings screen's own explicit action does
 * that, so a device that has not been asked is left alone too. `register` is registerPushSubscription by default, injected so
 * this gate is provable without the Service Worker/PushManager browser
 * APIs that function itself needs (the same injection shape
 * signOutOfSession's `unregisterPush` parameter already uses).
 *
 * A failed or malformed preference read is treated the same as
 * "disabled": this call sits on every authenticated portal mount, and a
 * transient failure here must never turn into a silent, unexplained
 * permission prompt.
 */
export async function registerPushSubscriptionIfEnabled(
	engagementId: string,
	fetcher: Fetcher,
	register: (owner: PushOwner, fetcher: Fetcher) => Promise<PushOutcome> = registerPushSubscription
): Promise<void> {
	let isEnabled = false;
	try {
		const response = await fetcher(...routeRequest(PORTAL_PREFERENCE, { engagementId }));
		if (response.ok) {
			const data: unknown = await response.json();
			isEnabled = typeof data === 'object' && data !== null && (data as { enabled?: unknown }).enabled === true;
		}
	} catch {
		// Treated as disabled -- see the doc comment above.
	}

	if (isEnabled && pushPermission() === 'granted') {
		await register({ engagementId }, fetcher);
	}
}

/**
 * Takes this device off push for owner, by deleting the
 * subscription the BFF holds for this browser's push endpoint. Called on
 * sign-out -- Staff (#152) and the Client portal (#153) alike -- so the
 * next person on a shared laptop or a borrowed phone does not see the
 * previous person's pushes on the lock screen.
 *
 * The browser's own PushSubscription is left in place: the server row is
 * gone, so nothing can push to it, and the register endpoint upserts by
 * endpoint, so the next person to sign in on this device takes the same
 * endpoint over. Best-effort and never fatal, the same as its register
 * sibling -- a device that cannot be unregistered must not keep someone
 * signed in. Resolves false when the BFF may still hold this device, for the
 * caller that turns notifications off and has to say so (#4347).
 */
/* istanbul ignore start -- requires the Service Worker/PushManager browser APIs, which headless Vitest/Chromium does not give a subscription to drive */
function unsubscribeRequest(owner: PushOwner, endpoint: string): [path: string, init?: RequestInit] {
	return routeRequest('practiceId' in owner ? PRACTICE_UNSUBSCRIBE : PORTAL_UNSUBSCRIBE, owner, {
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ endpoint })
	});
}

// eslint-disable-next-line unicorn-js/consistent-boolean-name -- an action verb, as registerPushSubscription above
export async function unregisterPushSubscription(
	owner: PushOwner,
	fetcher: Fetcher
): Promise<boolean> {
	try {
		if (!('serviceWorker' in navigator) || !('PushManager' in globalThis)) return true;

		// getRegistration(), not the `ready` its register sibling awaits:
		// `ready` never settles when no worker ever activates -- it does not
		// reject, so no catch can rescue it -- and this call runs *before*
		// the end-session request, so hanging here would leave someone stuck
		// on a live session with a spinning button and no message.
		const registration = await navigator.serviceWorker.getRegistration();
		const subscription = await registration?.pushManager.getSubscription();
		if (!subscription) return true;

		const response = await fetcher(...unsubscribeRequest(owner, subscription.endpoint));
		return response.ok;
	} catch {
		// Best-effort unregistration -- see the doc comment above.
		return false;
	}
}
/* istanbul ignore stop */
