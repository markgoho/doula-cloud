import { apiFetch } from './api.js';
import { readRoute, routeRequest } from './bffRoute.js';
import { deviceSecret, forgetCopy, forgetEndedCopy, forgetPractice, practicesKept, replaceCopy } from './deviceStore.js';

const DEVICE_COPY = 'GET /api/practices/{practiceId}/device-copy' as const;

/*
 * Whether the next Practice is worth asking: not once the session has ended.
 */
async function didSyncPractice(practiceId: string): Promise<boolean> {
	const secret = deviceSecret();
	if (secret === undefined) return false;
	const response = await apiFetch(...routeRequest(DEVICE_COPY, { practiceId }));
	if (response.status === 401) {
		await forgetCopy();
		return false;
	}
	if (response.status === 403 || response.status === 404) await forgetPractice(practiceId);
	else if (response.ok) await replaceCopy(practiceId, secret, await readRoute(DEVICE_COPY, response));
	return true;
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
	void syncDeviceCopy(practiceId);
	addEventListener('online', syncIfSeen);
	document.addEventListener('visibilitychange', syncIfSeen);
	return () => {
		removeEventListener('online', syncIfSeen);
		document.removeEventListener('visibilitychange', syncIfSeen);
	};
}
