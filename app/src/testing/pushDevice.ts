import { vi } from 'vitest';

export const DEVICE_ENDPOINT = 'https://push.example.com/this-device';

interface PushDeviceOptions {
	permission?: NotificationPermission;
	/**
	 * What the browser's prompt answers, where it is asked.
	 */
	answer?: NotificationPermission;
}

/*
 * A browser that can take notifications, which headless Chromium under test
 * cannot: it has no active worker to subscribe through.
 */
export function installPushDevice({ permission = 'granted', answer = 'granted' }: PushDeviceOptions = {}) {
	const notification = {
		permission,
		requestPermission: vi.fn(async () => {
			notification.permission = answer;
			return answer;
		})
	};
	const subscription = {
		endpoint: DEVICE_ENDPOINT,
		toJSON: () => ({ endpoint: DEVICE_ENDPOINT, keys: { p256dh: 'p256dh', auth: 'auth' } })
	};
	const registration = { active: {}, pushManager: { getSubscription: async () => subscription } };
	vi.stubGlobal('Notification', notification);
	vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'aGVsbG8');
	const registered = registration as never;
	vi.spyOn(navigator.serviceWorker, 'ready', 'get').mockReturnValue(Promise.resolve(registered));
	vi.spyOn(navigator.serviceWorker, 'getRegistration').mockResolvedValue(registered);
	return notification;
}

/**
 * A first visit on a browser that can take notifications: each worker the app
 * registers installs only when the test says how it ended.
 */
export function installFirstVisit() {
	const notification = installPushDevice();
	const pushManager = { getSubscription: vi.fn(async () => ({ toJSON: () => ({ endpoint: DEVICE_ENDPOINT }) })) };
	const workers: { end: (state: 'activated' | 'redundant') => void }[] = [];
	let held: ServiceWorkerRegistration | undefined;
	vi.spyOn(navigator.serviceWorker, 'ready', 'get').mockReturnValue(new Promise(() => {}));
	vi.spyOn(navigator.serviceWorker, 'getRegistration').mockImplementation(async () => held);
	const register = vi.spyOn(navigator.serviceWorker, 'register').mockImplementation(async () => {
		const worker = Object.assign(new EventTarget(), { state: 'installing' });
		const registration = { pushManager, installing: worker, active: undefined as unknown };
		held = registration as never;
		workers.push({
			end(state) {
				worker.state = state;
				if (state === 'activated') registration.active = worker;
				else held = undefined;
				worker.dispatchEvent(new Event('statechange'));
			}
		});
		return registration as never;
	});
	return { notification, pushManager, register, workers };
}

export function removePushDevice(): void {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
	localStorage.clear();
}
