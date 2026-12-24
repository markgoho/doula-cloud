/*
 * Notifications for a signed-in Staff member on this device (#4347). The
 * registration itself is pushRegistration.ts's; this decides whether to make
 * it, and remembers that this person turned it off here, so that the next
 * Overview does not turn it back on.
 */
import type { Fetcher } from './fetcher.js';
import {
	isHomeScreenRequiredForPush,
	registerPushSubscription,
	unregisterPushSubscription
} from './pushRegistration.js';

export type DeviceNotifications = 'home-screen' | 'unsupported' | 'blocked' | 'unasked' | 'off' | 'on';

export interface StaffDevice {
	staffId: string;
	practiceId: string;
}

// `serviceWorker.ready`, which the registration awaits, never settles where no worker activates.
export const REGISTER_WITHIN_MS = 10_000;

const offKey = (staffId: string) => `doulacloud.notificationsOff.${staffId}`;
const offerClosedKey = (staffId: string) => `doulacloud.notificationsOfferClosed.${staffId}`;

function isTurnedOff(staffId: string): boolean {
	try {
		return localStorage.getItem(offKey(staffId)) !== null;
	} catch {
		return false;
	}
}

function rememberTurnedOff(staffId: string, isOff: boolean): void {
	try {
		if (isOff) localStorage.setItem(offKey(staffId), '1');
		else localStorage.removeItem(offKey(staffId));
	} catch {
		// A device that cannot store registers again on the next Overview.
	}
}

/**
 * Whether this device still offers this person notifications: not after the
 * offer was closed here, or after they turned notifications off here.
 */
export function isNotificationsOfferOpen(staffId: string): boolean {
	try {
		return !isTurnedOff(staffId) && localStorage.getItem(offerClosedKey(staffId)) === null;
	} catch {
		return false;
	}
}

export function closeNotificationsOffer(staffId: string): void {
	try {
		localStorage.setItem(offerClosedKey(staffId), '1');
	} catch {
		// A device that cannot store offers again on the next visit.
	}
}

/**
 * Registers this device where the browser already allows it and the person
 * has not turned it off here. Never asks the browser's permission.
 */
export async function registerStaffDevice(
	{ staffId, practiceId }: StaffDevice,
	fetcher: Fetcher
): Promise<DeviceNotifications> {
	if (isHomeScreenRequiredForPush()) return 'home-screen';
	if (!('Notification' in globalThis && 'serviceWorker' in navigator && 'PushManager' in globalThis)) return 'unsupported';
	if (Notification.permission === 'denied') return 'blocked';
	if (Notification.permission === 'default') return 'unasked';
	if (isTurnedOff(staffId)) return 'off';
	const isRegistered = await Promise.race([
		registerPushSubscription({ practiceId }, fetcher),
		new Promise<boolean>((resolve) => {
			setTimeout(() => resolve(false), REGISTER_WITHIN_MS);
		})
	]);
	return isRegistered ? 'on' : 'off';
}

/**
 * Call from a press: the browser asks its permission here and nowhere else.
 */
export async function turnOnStaffDevice(device: StaffDevice, fetcher: Fetcher): Promise<DeviceNotifications> {
	await Notification.requestPermission();
	rememberTurnedOff(device.staffId, false);
	return registerStaffDevice(device, fetcher);
}

/**
 * Takes this device alone off at the server, and stays on where it could not.
 */
export async function turnOffStaffDevice({ staffId, practiceId }: StaffDevice, fetcher: Fetcher): Promise<DeviceNotifications> {
	if (!(await unregisterPushSubscription({ practiceId }, fetcher))) return 'on';
	rememberTurnedOff(staffId, true);
	return 'off';
}
