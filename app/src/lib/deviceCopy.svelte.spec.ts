import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepDeviceCopyCurrent, syncDeviceCopy } from './deviceCopy.js';
import { deviceSecret, didKeepUnsent, practicesKept } from './deviceStore.js';
import {
	LATER_SECRET,
	PRACTICE,
	SECRET,
	allowed,
	emptyDevice,
	engagementsKept,
	expireSecret,
	giveSecret,
	rawRows,
	signedInWith
} from '#testing/deviceStore.js';
import { deleteOwnLogin } from './loginDeletion.js';
import { portalLoginAfterRefusal, staffLoginAfterRefusal } from './sessionEnded.js';
import { signOutOfSession } from './signOut.js';
import { jsonResponse } from './testResponse.js';

const OTHER_PRACTICE = 'practice-2';

/**
Answers each Practice's read as the BFF would, and says which were asked.
*/
function bff(answers: Record<string, () => Response | Promise<Response>>) {
	const asked: string[] = [];
	vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
		const practiceId = /practices\/([^/]+)\/device-copy$/.exec(input as string)![1]!;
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
	await emptyDevice();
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
	});

	it('deletes everything, and asks no more, once the BFF says the session is over', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		await signedInWith(allowed('staff-1', 'e-2'), { practiceId: OTHER_PRACTICE });
		const asked = bff({ [PRACTICE]: refused(401) });

		await syncDeviceCopy(PRACTICE);

		expect(asked).toEqual([PRACTICE]);
		expect(await rawRows('kept')).toEqual([]);
		expect(deviceSecret()).toBeUndefined();
	});

	it.each([
		['the service fails', refused(503)],
		[
			'there is no signal',
			() => {
				throw new TypeError('Failed to fetch');
			}
		]
	])('changes nothing when %s', async (_, answer) => {
		await signedInWith(allowed('staff-1', 'e-1'));
		bff({ [PRACTICE]: answer });

		await syncDeviceCopy(PRACTICE);

		expect(await engagementsKept()).toEqual(['e-1']);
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

		await expect(deleteOwnLogin(endingSession(409))).rejects.toThrow('refused');
		expect(await engagementsKept()).toEqual(['e-1']);

		await deleteOwnLogin(endingSession(204));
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
