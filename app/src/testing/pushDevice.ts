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
	const registration = { pushManager: { getSubscription: async () => subscription } };
	vi.stubGlobal('Notification', notification);
	vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'aGVsbG8');
	const registered = registration as never;
	vi.spyOn(navigator.serviceWorker, 'ready', 'get').mockReturnValue(Promise.resolve(registered));
	vi.spyOn(navigator.serviceWorker, 'getRegistration').mockResolvedValue(registered);
	return notification;
}

export function removePushDevice(): void {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
	localStorage.clear();
}
