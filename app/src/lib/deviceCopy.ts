import { apiFetch } from './api.js';
import { readRoute, routeRequest } from './bffRoute.js';
import { keepAnswers, keepWaiting } from './deviceReads.js';
import {
	PRACTICE_ROWS,
	deviceSecret,
	forgetEndedCopy,
	forgetPractice,
	keepRows,
	practicesKept,
	readKept,
	replaceCopy
} from './deviceStore.js';
import { leaveEndedSession } from './sessionTabs.js';
import { noteSignal } from './signalState.svelte.js';
import { settleTypedForms } from './typedForms.js';
import { loadUnsent, didSendUnsent } from './unsentWrites.svelte.js';

const DEVICE_COPY = 'GET /api/practices/{practiceId}/device-copy' as const;
const RECORDS = 'GET /api/practices/{practiceId}/device-copy/records' as const;

/**
How long what was read ahead stands before it is read again.
*/
export const AHEAD_MS = 15 * 60 * 1000;

const AHEAD = 'ahead';

/*
 * The records of every Engagement this person is on, read in one request, so one
 * nobody has opened today opens with no signal too (#1931). Not again within
 * `AHEAD_MS`, in any tab, unless the Engagements are others now.
 */
async function readAhead(practiceId: string, secret: string, engagementIds: string): Promise<void> {
	const before = await readKept<string>(practiceId, PRACTICE_ROWS, AHEAD);
	if (before?.value === engagementIds && Date.now() - before.at < AHEAD_MS) return;
	const asked = { at: Date.now(), secret };
	const response = await apiFetch(...routeRequest(RECORDS, { practiceId }));
	if (!response.ok) return;
	const { answers } = await readRoute(RECORDS, response);
	await keepAnswers(answers, asked);
	await keepWaiting();
	await keepRows(practiceId, [{ engagementId: PRACTICE_ROWS, name: AHEAD, value: engagementIds }], asked);
}

/*
 * Whether the next Practice is worth asking: not once the session has ended.
 */
async function didSyncPractice(practiceId: string): Promise<boolean> {
	const secret = deviceSecret();
	if (secret === undefined) return false;
	const response = await apiFetch(...routeRequest(DEVICE_COPY, { practiceId }));
	if (response.status === 401) {
		await leaveEndedSession(globalThis);
		return false;
	}
	if (response.status === 403 || response.status === 404) await forgetPractice(practiceId);
	if (!response.ok) {
		noteSignal();
		return true;
	}
	const allowed = await readRoute(DEVICE_COPY, response);
	await replaceCopy(practiceId, secret, allowed);
	await keepWaiting();
	await settleTypedForms();
	// Before the screens read again, so they read what was written too.
	if (!(await didSendUnsent(apiFetch))) return false;
	noteSignal();
	if (allowed.engagements.length > 0) {
		await readAhead(practiceId, secret, allowed.engagements.map(({ engagementId }) => engagementId).join(' '));
	}
	return true;
}

/**
Makes the live session the one that holds the device, and reads nothing ahead: for
what has to be opened before a page draws.
*/
export async function holdDevice(practiceId: string): Promise<void> {
	const secret = deviceSecret();
	if (secret === undefined) return;
	try {
		const response = await apiFetch(...routeRequest(DEVICE_COPY, { practiceId }));
		if (response.ok) await replaceCopy(practiceId, secret, await readRoute(DEVICE_COPY, response));
	} catch {
		// The next sync does it.
	}
}

/**
Asks the BFF which Clients this device may keep, at this Practice and at every
other the device holds anything of, and makes the device match (ADR-0059,
position 4). A Practice that refuses is deleted from the device: that is how it
learns a Membership ended, or a Practice was deleted. With no signal, or a
service that fails, nothing changes. One tab asks at a time, so an older answer
never lands on a newer one.
*/
export async function syncDeviceCopy(practiceId: string): Promise<void> {
	if (deviceSecret() === undefined) {
		await forgetEndedCopy();
		return;
	}
	try {
		await navigator.locks.request('doulacloud-device-copy', async () => {
			const practices = new Set([practiceId, ...(await practicesKept())]);
			for (const each of practices) {
				if (!(await didSyncPractice(each))) return;
			}
		});
	} catch {
		// The next sync asks again.
	}
}

/**
Syncs now, when the signal returns to a tab that is seen, and when a tab is seen
again. A hidden tab asks nothing: any request can renew the session, and with it
the copy's key, with nobody there. Returns what stops it.
*/
export function keepDeviceCopyCurrent(practiceId: string): () => void {
	const syncIfSeen = () => {
		if (document.visibilityState === 'visible') void syncDeviceCopy(practiceId);
	};
	void loadUnsent();
	void syncDeviceCopy(practiceId);
	addEventListener('online', syncIfSeen);
	document.addEventListener('visibilitychange', syncIfSeen);
	return () => {
		removeEventListener('online', syncIfSeen);
		document.removeEventListener('visibilitychange', syncIfSeen);
	};
}

const RETRY_MS = { first: 15_000, longest: 60_000 };
const watch = { wait: RETRY_MS.first, returnedAt: 0 };

/**
While the signal is lost or something waits to be sent: asks for it, less and less often, for a phone that shows
bars and reaches nothing says no `online` when it can again. Returns what stops it.
*/
export function watchForSignal(practiceId: string): () => void {
	// A loss right after a return is one read that keeps failing, not a signal gone.
	watch.wait = Date.now() - watch.returnedAt < RETRY_MS.longest ? Math.min(watch.wait * 2, RETRY_MS.longest) : RETRY_MS.first;
	let timer: ReturnType<typeof setTimeout>;
	let isStopped = false;
	const ask = async () => {
		if (document.visibilityState === 'visible') await syncDeviceCopy(practiceId);
		watch.wait = Math.min(watch.wait * 2, RETRY_MS.longest);
		if (!isStopped) askLater();
	};
	const askLater = () => {
		timer = setTimeout(() => void ask(), watch.wait);
	};
	askLater();
	return () => {
		isStopped = true;
		watch.returnedAt = Date.now();
		clearTimeout(timer);
	};
}
