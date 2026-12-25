import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { READ_LIMIT_MS, apiFetch } from './api.js';
import { AHEAD_MS, holdDevice, keepDeviceCopyCurrent, syncDeviceCopy, watchForSignal } from './deviceCopy.js';
import { PRACTICE_ROWS, deviceSecret, didKeepUnsent, practicesKept, readKept, readUnsent } from './deviceStore.js';
import { forgetSignal, noteNoSignal, signalState } from './signalState.svelte.js';
import {
	LATER_SECRET,
	PRACTICE,
	SECRET,
	allowed,
	didKeep,
	emptyDevice,
	engagementsKept,
	expireSecret,
	giveSecret,
	rawRows,
	signedInWith
} from '#testing/deviceStore.js';
import { DELETE_LOGIN } from './loginDeletion.js';
import { knownName, rememberRecordNames } from './recordNames.svelte.js';
import { portalLoginAfterRefusal, staffLoginAfterRefusal } from './sessionEnded.js';
import { signOutOfSession } from './signOut.js';
import { forgetUnsentWrites } from './unsentWrites.svelte.js';
import { jsonResponse } from './testResponse.js';

// The real tab would leave this spec's own page.
const tab = vi.hoisted(() => ({
	location: { pathname: '/practices/practice-1', search: '', hash: '', reload: () => {}, replace: vi.fn() },
	document: { documentElement: { style: { visibility: '' } } }
}));
vi.mock('./sessionTabs.js', async (importOriginal) => {
	const { leaveEndedSession } = await importOriginal<typeof import('./sessionTabs.js')>();
	return { leaveEndedSession: () => leaveEndedSession(tab) };
});

const OTHER_PRACTICE = 'practice-2';

/**
Answers each Practice's read as the BFF would, and says which were asked.
*/
function bff(
	answers: Record<string, () => Response | Promise<Response>>,
	ahead: (practiceId: string) => Response = () => jsonResponse({ answers: [] }),
	whoIsSignedIn = () => Response.json({ signedInAs: 'nobody' })
) {
	const asked: string[] = [];
	vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
		if (input === '/api/session') {
			asked.push('who is signed in');
			return whoIsSignedIn();
		}
		const [, practiceId = '', isAhead] = /practices\/([^/]+)\/device-copy(\/records)?$/.exec(input as string)!;
		if (isAhead) return ahead(practiceId);
		asked.push(practiceId);
		return answers[practiceId]!();
	});
	return asked;
}

const refused = (status: number) => () => jsonResponse({ message: 'refused' }, status);
const names =
	(...engagementIds: string[]) =>
	() =>
		jsonResponse(allowed('staff-1', ...engagementIds));

beforeEach(emptyDevice);

afterEach(async () => {
	vi.restoreAllMocks();
	tab.location.replace.mockClear();
	vi.useRealTimers();
	forgetSignal();
	await emptyDevice();
});

describe('holdDevice', () => {
	it('makes the live session the holder, and reads nothing ahead', async () => {
		const ahead = vi.fn(() => jsonResponse({ answers: [] }));
		giveSecret(SECRET);
		bff({ [PRACTICE]: names('e-1') }, ahead);

		await holdDevice(PRACTICE);

		expect(await didKeepUnsent('draft-1', 'typed')).toBe(true);
		expect(ahead).not.toHaveBeenCalled();
	});

	it('asks nothing with no session, and leaves a refusal or a lost signal to the next sync', async () => {
		const asked = bff({ [PRACTICE]: refused(500) });
		await holdDevice(PRACTICE);
		expect(asked).toEqual([]);

		giveSecret(SECRET);
		await holdDevice(PRACTICE);
		vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
		await holdDevice(PRACTICE);

		expect(await rawRows('holder')).toEqual([]);
	});
});

describe('syncDeviceCopy', () => {
	it('keeps what the BFF names, and deletes an Engagement it stops naming', async () => {
		giveSecret(SECRET);
		bff({ [PRACTICE]: names('e-1', 'e-2') });
		await syncDeviceCopy(PRACTICE);
		expect(await engagementsKept()).toEqual(['e-1', 'e-2']);

		bff({ [PRACTICE]: names('e-2') });
		await syncDeviceCopy(PRACTICE);
		expect(await engagementsKept()).toEqual(['e-2']);
	});

	it.each([403, 404])('deletes a Practice that answers %i, and goes on to every other one kept', async (status) => {
		await signedInWith(allowed('staff-1', 'e-1'));
		await signedInWith(allowed('staff-1', 'e-2'), { practiceId: OTHER_PRACTICE });
		const asked = bff({ [PRACTICE]: names('e-1'), [OTHER_PRACTICE]: refused(status) });

		await syncDeviceCopy(PRACTICE);

		expect(asked).toEqual([PRACTICE, OTHER_PRACTICE]);
		expect(await practicesKept()).toEqual([PRACTICE]);
		expect(tab.location.replace).not.toHaveBeenCalled();
	});

	it('deletes everything, asks no more and leaves, once the BFF says the session is over', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		await signedInWith(allowed('staff-1', 'e-2'), { practiceId: OTHER_PRACTICE });
		rememberRecordNames([{ engagementId: 'e-1', name: 'Millie Boyd' }]);
		const asked = bff({ [PRACTICE]: refused(401) });

		await syncDeviceCopy(PRACTICE);

		expect(asked).toEqual([PRACTICE, 'who is signed in']);
		await vi.waitFor(async () => expect(await rawRows('kept')).toEqual([]));
		expect(deviceSecret()).toBeUndefined();
		expect(knownName('e-1')).toBeUndefined();
		expect(tab.location.replace).toHaveBeenCalledExactlyOnceWith(
			'/login?sessionEnded=true&returnTo=%2Fpractices%2Fpractice-1'
		);
	});

	it.each([
		['the person is signed in after all', () => Response.json({ signedInAs: 'staff' })],
		['the service fails to say who is signed in', refused(503)],
		[
			'the signal is gone before the service can say who is signed in',
			() => {
				throw new TypeError('Failed to fetch');
			}
		]
	])('deletes nothing for a refusal when %s (#4520)', async (_, whoIsSignedIn) => {
		await signedInWith(allowed('staff-1', 'e-1'));
		await didKeep(PRACTICE, PRACTICE_ROWS, 'person', { staffId: 'staff-1', memberships: [] });
		rememberRecordNames([{ engagementId: 'e-1', name: 'Millie Boyd' }]);
		bff({ [PRACTICE]: refused(401) }, undefined, whoIsSignedIn);

		await syncDeviceCopy(PRACTICE);

		expect(await engagementsKept()).toEqual(['e-1']);
		expect(deviceSecret()).toBe(SECRET);
		expect(knownName('e-1')).toBe('Millie Boyd');
		expect(tab.location.replace).not.toHaveBeenCalled();
	});

	it('has no read made again once the session has ended while the signal was lost (#4520)', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		noteNoSignal();
		const { returns } = signalState;
		bff({ [PRACTICE]: refused(401) });

		await syncDeviceCopy(PRACTICE);

		expect(signalState.returns).toBe(returns);
	});

	it('leaves what waits to be sent, which opens when the same person signs in again (#4520)', async () => {
		await setupHeldCopy();
		bff({ [PRACTICE]: refused(401) });

		await syncDeviceCopy(PRACTICE);
		await vi.waitFor(async () => expect(await rawRows('kept')).toEqual([]));

		expect(await rawRows('unsent')).toHaveLength(1);
		await signedInWith(allowed('staff-1', 'e-1'), { secret: LATER_SECRET });
		expect(await readUnsent('draft-1')).toEqual({ value: 'Prefers calls after nine' });
	});

	it.each([
		['the service fails', refused(503)],
		[
			'there is no signal',
			() => {
				throw new TypeError('Failed to fetch');
			}
		]
	])('changes nothing, and does not ask who is signed in, when %s', async (_, answer) => {
		await signedInWith(allowed('staff-1', 'e-1'));
		rememberRecordNames([{ engagementId: 'e-1', name: 'Millie Boyd' }]);
		const asked = bff({ [PRACTICE]: answer });

		await syncDeviceCopy(PRACTICE);

		expect(asked).toEqual([PRACTICE]);
		expect(await engagementsKept()).toEqual(['e-1']);
		expect(knownName('e-1')).toBe('Millie Boyd');
		expect(tab.location.replace).not.toHaveBeenCalled();
	});

	it('changes nothing, and does not ask who is signed in, when the service does not answer in time (#4520)', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_, init) => {
			await new Promise((aborted) => {
				init!.signal!.addEventListener('abort', aborted);
			});
			throw init!.signal!.reason;
		});

		const synced = syncDeviceCopy(PRACTICE);
		await vi.waitFor(() => expect(fetcher).toHaveBeenCalled());
		await vi.advanceTimersByTimeAsync(READ_LIMIT_MS);
		await synced;

		expect(fetcher).toHaveBeenCalledOnce();
		expect(await engagementsKept()).toEqual(['e-1']);
		expect(tab.location.replace).not.toHaveBeenCalled();
	});

	it('asks nothing without a session, and deletes what one left', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		expireSecret();
		const asked = bff({});

		await syncDeviceCopy(PRACTICE);

		expect(asked).toEqual([]);
		expect(await engagementsKept()).toEqual([]);
	});

	it.each([
		['signed out', expireSecret],
		['was replaced', () => giveSecret(LATER_SECRET)]
	])('drops an answer whose session has %s since it asked, and asks no more', async (_, change) => {
		await signedInWith(allowed('staff-1', 'e-2'), { practiceId: OTHER_PRACTICE });
		bff({
			[PRACTICE]: () => {
				change();
				return jsonResponse(allowed('staff-1', 'e-1'));
			},
			[OTHER_PRACTICE]: refused(503)
		});

		await syncDeviceCopy(PRACTICE);

		expect(await engagementsKept()).toEqual(['e-2']);
	});
});

it('says no signal is back while what was written with none cannot be sent', async () => {
	await signedInWith(allowed('staff-1', 'e-1'));
	noteNoSignal();
	await apiFetch(`/api/practices/${PRACTICE}/engagements/e-1/messages`, { method: 'POST', body: JSON.stringify({ body: 'On my way' }) });
	bff({ [PRACTICE]: names('e-1') });
	const answered = vi.mocked(fetch).getMockImplementation()!;
	vi.mocked(fetch).mockImplementation(async (input, init) => {
		if ((input as string).endsWith('/messages')) throw new TypeError('Failed to fetch');
		return answered(input, init);
	});

	await syncDeviceCopy(PRACTICE);

	expect(signalState.isLost).toBe(true);
	forgetUnsentWrites();
});

describe('what is read ahead', () => {
	const RECORD = `/api/practices/${PRACTICE}/engagements/e-1`;

	function setupAhead(respond = () => jsonResponse({ answers: [{ path: RECORD, status: 200, body: { clientName: 'Millie Boyd' } }] })) {
		giveSecret(SECRET);
		const ahead = vi.fn(respond);
		return { ahead, answering: (...engagementIds: string[]) => bff({ [PRACTICE]: names(...engagementIds) }, ahead) };
	}

	it('keeps the records of every Engagement in one request, and not again for a while', async () => {
		const { ahead, answering } = setupAhead();
		answering('e-1');

		await syncDeviceCopy(PRACTICE);
		await syncDeviceCopy(PRACTICE);

		expect(ahead).toHaveBeenCalledTimes(1);
		expect(await readKept(PRACTICE, 'e-1', 'record')).toMatchObject({ value: { body: { clientName: 'Millie Boyd' } } });
	});

	it('is read again once it is old, and at once when the Engagements are others', async () => {
		const { ahead, answering } = setupAhead();
		answering('e-1');
		await syncDeviceCopy(PRACTICE);

		answering('e-1', 'e-2');
		await syncDeviceCopy(PRACTICE);
		expect(ahead).toHaveBeenCalledTimes(2);

		const later = Date.now() + AHEAD_MS + 1;
		vi.spyOn(Date, 'now').mockReturnValue(later);
		await syncDeviceCopy(PRACTICE);
		expect(ahead).toHaveBeenCalledTimes(3);
	});

	it('is not asked for by a person on no Engagement', async () => {
		const { ahead, answering } = setupAhead();
		answering();

		await syncDeviceCopy(PRACTICE);

		expect(ahead).not.toHaveBeenCalled();
	});

	it('is asked for again at the next sync when the service failed', async () => {
		const { ahead, answering } = setupAhead(() => jsonResponse({ message: 'failed' }, 503));
		answering('e-1');

		await syncDeviceCopy(PRACTICE);
		await syncDeviceCopy(PRACTICE);

		expect(ahead).toHaveBeenCalledTimes(2);
		expect(await engagementsKept()).toEqual(['e-1']);
	});
});

describe('watchForSignal', () => {
	it('asks until the service answers, and a hidden tab does not', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		giveSecret(SECRET);
		const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
		const asked = bff({ [PRACTICE]: names('e-1') });
		noteNoSignal(1000);
		const stop = watchForSignal(PRACTICE);

		await vi.advanceTimersByTimeAsync(20_000);
		expect(asked).toEqual([]);

		visibility.mockReturnValue('visible');
		await vi.advanceTimersByTimeAsync(60_000);
		vi.useRealTimers();
		await vi.waitFor(() => expect(asked).toEqual([PRACTICE]));
		await vi.waitFor(() => expect(signalState.isLost).toBe(false));
		stop();
	});

	it('asks no more once it is stopped while it was asking', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		giveSecret(SECRET);
		const { promise, resolve } = Promise.withResolvers<Response>();
		const fetched = vi.spyOn(globalThis, 'fetch').mockReturnValue(promise);
		const stop = watchForSignal(PRACTICE);
		await vi.advanceTimersByTimeAsync(60_000);
		vi.useRealTimers();
		await vi.waitFor(() => expect(fetched).toHaveBeenCalledOnce());
		const wait = vi.spyOn(globalThis, 'setTimeout');

		stop();
		resolve(jsonResponse({}, 503));
		await promise;
		await vi.waitFor(() => expect(wait).not.toHaveBeenCalledWith(expect.any(Function), 60_000));
	});

	it('waits longer for a loss that comes right after a return', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		watchForSignal(PRACTICE)();
		const wait = vi.spyOn(globalThis, 'setTimeout');

		watchForSignal(PRACTICE)();

		expect(wait).toHaveBeenLastCalledWith(expect.any(Function), 60_000);
	});
});

/**
Starts keeping the copy current in a tab that is seen, once it has asked.
*/
async function setupSeenTab() {
	giveSecret(SECRET);
	const asked = bff({ [PRACTICE]: names('e-1') });
	const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
	const stop = keepDeviceCopyCurrent(PRACTICE);
	await vi.waitFor(() => expect(asked).toHaveLength(1));
	return { asked, visibility, stop };
}

const signalReturns = () => dispatchEvent(new Event('online'));
const visibilityChanges = () => document.dispatchEvent(new Event('visibilitychange'));

describe('keepDeviceCopyCurrent', () => {
	it('syncs when the signal returns and when the tab is seen again, until it is stopped', async () => {
		const { asked, stop } = await setupSeenTab();

		signalReturns();
		await vi.waitFor(() => expect(asked).toHaveLength(2));
		visibilityChanges();
		await vi.waitFor(() => expect(asked).toHaveLength(3));

		stop();
		signalReturns();
		visibilityChanges();
		await syncDeviceCopy(PRACTICE);
		expect(asked).toHaveLength(4);
	});

	it('asks nothing from a hidden tab, so it renews no session, and syncs once it is seen', async () => {
		const { asked, visibility, stop } = await setupSeenTab();

		visibility.mockReturnValue('hidden');
		visibilityChanges();
		signalReturns();
		await syncDeviceCopy(PRACTICE);
		expect(asked).toHaveLength(2);

		visibility.mockReturnValue('visible');
		visibilityChanges();
		await vi.waitFor(() => expect(asked).toHaveLength(3));
		stop();
	});
});

async function setupHeldCopy() {
	await signedInWith(allowed('staff-1', 'e-1'));
	await didKeepUnsent('draft-1', 'Prefers calls after nine');
}

/**
Ends the session as the BFF does: its answer drops the secret.
*/
const endingSession = (status: number) =>
	vi.fn(async () => {
		if (status === 204) expireSecret();
		return status === 204 ? new Response(undefined, { status }) : jsonResponse({ error: 'refused' }, status);
	});

const deleteLogin = (status: number) =>
	signOutOfSession({ pushOwner: undefined, unregisterPush: vi.fn(), fetcher: endingSession(status), act: DELETE_LOGIN });

describe('every way a session ends', () => {
	it('signing out deletes the copy and what was not sent', async () => {
		await setupHeldCopy();

		await signOutOfSession({ pushOwner: undefined, unregisterPush: vi.fn(), fetcher: endingSession(204) });

		expect(await rawRows('kept')).toEqual([]);
		expect(await rawRows('unsent')).toEqual([]);
	});

	it('a sign-out that fails deletes nothing', async () => {
		await setupHeldCopy();

		await signOutOfSession({ pushOwner: undefined, unregisterPush: vi.fn(), fetcher: endingSession(500) });

		expect(await engagementsKept()).toEqual(['e-1']);
		expect(await rawRows('unsent')).toHaveLength(1);
	});

	it('deleting the login deletes both, and a refusal deletes nothing', async () => {
		await setupHeldCopy();

		await deleteLogin(409);
		expect(await engagementsKept()).toEqual(['e-1']);

		await deleteLogin(204);
		expect(await rawRows('kept')).toEqual([]);
		expect(await rawRows('unsent')).toEqual([]);
	});

	it('a refused session deletes the copy and leaves what was not sent', async () => {
		await setupHeldCopy();

		staffLoginAfterRefusal('/practices/practice-1');

		expect(deviceSecret()).toBeUndefined();
		await vi.waitFor(async () => expect(await rawRows('kept')).toEqual([]));
		expect(await rawRows('unsent')).toHaveLength(1);
	});

	it("a Client's refused session touches neither", async () => {
		await setupHeldCopy();

		portalLoginAfterRefusal('/portal');

		expect(deviceSecret()).toBe(SECRET);
		expect(await engagementsKept()).toEqual(['e-1']);
	});
});
