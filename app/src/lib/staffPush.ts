/*
 * Notifications for a signed-in Staff member on this device (#4347). The
 * registration itself is pushRegistration.ts's; this decides whether to make
 * it, and remembers that this person turned it off here, so that the next
 * Overview does not turn it back on.
 */
import type { Fetcher } from './fetcher.js';
import { hasOtherStaff, isDoula, isOwnerOrAdmin } from './roles.js';
import {
	isHomeScreenRequiredForPush,
	registerPushSubscription,
	requestPushPermission,
	turnOnPushSubscription,
	unregisterPushSubscription,
	type PushOutcome
} from './pushRegistration.js';

export type DeviceNotifications = 'home-screen' | 'unsupported' | 'blocked' | 'unasked' | 'off' | 'on';

export interface StaffDevice {
	staffId: string;
	practiceId: string;
}

// The account page says "Checking" while the silent registration waits, so its limit is short.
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
	device: StaffDevice,
	fetcher: Fetcher
): Promise<DeviceNotifications> {
	return registerThrough(device, () => registerPushSubscription({ practiceId: device.practiceId }, fetcher, REGISTER_WITHIN_MS));
}

async function registerThrough({ staffId }: StaffDevice, register: () => Promise<PushOutcome>): Promise<DeviceNotifications> {
	if (isHomeScreenRequiredForPush()) return 'home-screen';
	if (!('Notification' in globalThis && 'serviceWorker' in navigator && 'PushManager' in globalThis)) return 'unsupported';
	if (Notification.permission === 'denied') return 'blocked';
	if (Notification.permission === 'default') return 'unasked';
	if (isTurnedOff(staffId)) return 'off';
	return (await register()) === 'registered' ? 'on' : 'off';
}

/**
 * Call from a press: the browser asks its permission here and nowhere else.
 */
export async function turnOnStaffDevice(device: StaffDevice, fetcher: Fetcher): Promise<DeviceNotifications> {
	await requestPushPermission();
	rememberTurnedOff(device.staffId, false);
	return registerThrough(device, () => turnOnPushSubscription({ practiceId: device.practiceId }, fetcher));
}

/**
 * Takes this device alone off at the server, and stays on where it could not.
 */
export async function turnOffStaffDevice({ staffId, practiceId }: StaffDevice, fetcher: Fetcher): Promise<DeviceNotifications> {
	if (!(await unregisterPushSubscription({ practiceId }, fetcher))) return 'on';
	rememberTurnedOff(staffId, true);
	return 'off';
}

/**
 * Whose Messages this person is notified of: the Clients whose work they are
 * on, and for an Owner or an Admin the Clients with no Doula (GLOSSARY.md,
 * Notification).
 */
export function notifiedOf(session: { roles: string[]; hasOtherStaff?: boolean }): string {
	if (!isOwnerOrAdmin(session)) return 'New messages from your Clients';
	if (!hasOtherStaff(session)) return 'New messages from Clients';
	return isDoula(session) ? 'New messages from your Clients and Clients with no Doula' : 'New messages from Clients with no Doula';
}
