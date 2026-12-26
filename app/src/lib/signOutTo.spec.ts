import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { goto, refreshAll } from '#testing/routePage.js';
import { signOut as firebaseSignOut } from '#testing/firebaseMock.js';
import { accountRead } from './accountRead.svelte.js';
import { apiFetch, apiFetchWithSession } from './api.js';
import { CONNECTION_PROBLEM, SERVICE_PROBLEM } from './formErrors.js';
import { DELETE_LOGIN } from './loginDeletion.js';
import { forgetSessionHeld } from './sessionEnded.js';
import { SIGN_OUT, SIGN_OUT_FAILED_MESSAGE, SIGN_OUT_OF_EVERY_DEVICE } from './signOut.js';
import { signOutTo } from './signOutTo.js';
import { captureLanding } from './testOutcome.js';

vi.mock('$app/navigation', () => import('#testing/routePage.js'));
const isLeavingUnsent = vi.hoisted(() => vi.fn(async () => true));
vi.mock('./unsentAtSignOut.svelte.js', () => ({ isLeavingUnsent }));
vi.mock('firebase/auth', () => import('#testing/firebaseMock.js'));
vi.mock('./firebase.js', () => import('#testing/firebaseMock.js'));

const STAFF_DOOR = '/(signed-out)/login';
const PORTAL_DOOR = '/portal/(signed-out)/login';
const READ = '/api/portal/engagements/e-1/visits';
const HERE = '/portal/engagements/e-1';
const REFUSED = '/portal/login?sessionEnded=true&returnTo=%2Fportal%2Fengagements%2Fe-1';
const ACTS = [
	['Sign out', SIGN_OUT],
	['Sign out of every device', SIGN_OUT_OF_EVERY_DEVICE],
	['Delete your account', DELETE_LOGIN]
] as const;

const answer = (status: number, body?: string) => new Response(body, { status });

/**
The service: `end` answers what ends the session, and each read waits until it is answered.
*/
async function setup(end: () => Promise<Response> = async () => answer(204)) {
	const reads: ((response: Response) => void)[] = [];
	const sent = vi.fn(async (_path: string, init?: RequestInit): Promise<Response> => {
		if (init?.method === 'DELETE') return end();
		const { promise, resolve } = Promise.withResolvers<Response>();
		reads.push(resolve);
		return promise;
	});
	vi.stubGlobal('fetch', sent);
	vi.stubGlobal('location', { pathname: HERE, search: '', hash: '' });
	for (const mock of [goto, refreshAll]) mock.mockReset();
	firebaseSignOut.mockResolvedValue(undefined);
	forgetSessionHeld();
	const first = apiFetch(READ);
	reads[0]!(answer(200));
	await first;
	return { sent, answerRead: (response: Response) => reads.at(-1)!(response) };
}

beforeEach(() => {
	accountRead.latest = undefined;
});
afterEach(() => vi.unstubAllGlobals());

describe('signOutTo (#4110)', () => {
	it.each([
		[STAFF_DOOR, '/login'],
		[PORTAL_DOOR, '/portal/login'],
		['/(signed-out)/signup', '/signup']
	] as const)('ends the session and has %s say so', async (door, href) => {
		await setup();
		const landing = captureLanding(goto);

		await expect(signOutTo(door)).resolves.toEqual({ ok: true });

		expect(landing).toEqual({ href, message: 'Signed out' });
		expect(refreshAll).not.toHaveBeenCalled();
	});

	it.each(ACTS)('%s ends nothing when the person stays with what is not sent (#1933)', async (_name, act) => {
		const { sent } = await setup();
		sent.mockClear();
		isLeavingUnsent.mockResolvedValueOnce(false);

		await expect(signOutTo(STAFF_DOOR, { act })).resolves.toEqual({ ok: false, message: '' });

		expect(sent).not.toHaveBeenCalled();
		expect(goto).not.toHaveBeenCalled();
	});

	it('reads a stale load again before it leaves', async () => {
		await setup();

		await signOutTo(PORTAL_DOOR, { isLoadStale: true });

		expect(refreshAll.mock.invocationCallOrder[0]).toBeLessThan(goto.mock.invocationCallOrder[0]!);
	});
});

describe('the acts that end more than this session (#4416)', () => {
	it.each([
		[SIGN_OUT_OF_EVERY_DEVICE, PORTAL_DOOR, '/api/portal/sessions', { method: 'DELETE' }, 'Signed out of every device'],
		[
			DELETE_LOGIN,
			STAFF_DOOR,
			'/api/staff/account',
			{ method: 'DELETE', headers: { 'X-Confirmed': 'true' } },
			'Account deleted'
		]
	] as const)('asks for it, and the sign-in page says so', async (act, door, path, init, message) => {
		const { sent } = await setup();
		const landing = captureLanding(goto);

		await signOutTo(door, { act });

		expect(sent).toHaveBeenCalledWith(path, expect.objectContaining(init));
		expect(landing.message).toBe(message);
	});

	it.each(ACTS)('%s leaves nothing that says a session ended, or whose it was', async (_name, act) => {
		const { answerRead } = await setup();
		accountRead.latest = Promise.resolve({ ok: false, message: 'held', isSignedOut: true });

		await signOutTo(PORTAL_DOOR, { act });
		goto.mockClear();
		const back = apiFetchWithSession(READ);
		answerRead(answer(401));
		await back;

		expect(goto).toHaveBeenCalledExactlyOnceWith('/portal/login?returnTo=%2Fportal%2Fengagements%2Fe-1');
		expect(accountRead.latest).toBeUndefined();
	});
});

describe('an act that fails', () => {
	it.each([
		['Sign out', SIGN_OUT, SIGN_OUT_FAILED_MESSAGE, SIGN_OUT_FAILED_MESSAGE],
		['Sign out of every device', SIGN_OUT_OF_EVERY_DEVICE, SERVICE_PROBLEM, CONNECTION_PROBLEM],
		['Delete your account', DELETE_LOGIN, SERVICE_PROBLEM, CONNECTION_PROBLEM]
	] as const)('%s goes nowhere and says so', async (_name, act, refused, dropped) => {
		await setup(async () => answer(503));
		await expect(signOutTo(STAFF_DOOR, { act, isLoadStale: true })).resolves.toEqual({ ok: false, message: refused });

		await setup(() => Promise.reject(new TypeError('Failed to fetch')));
		await expect(signOutTo(STAFF_DOOR, { act, isLoadStale: true })).resolves.toEqual({ ok: false, message: dropped });

		expect(goto).not.toHaveBeenCalled();
		expect(refreshAll).not.toHaveBeenCalled();
	});

	it('names the Practices a login cannot leave', async () => {
		await setup(async () => answer(409, JSON.stringify({ message: 'only Owner of Rochester Birth Collective' })));

		await expect(signOutTo(STAFF_DOOR, { act: DELETE_LOGIN })).resolves.toEqual({
			ok: false,
			message: 'only Owner of Rochester Birth Collective'
		});
	});

	it('says the session ended when it had ended before the act was asked for', async () => {
		await setup(async () => answer(401));

		await expect(signOutTo(PORTAL_DOOR, { act: SIGN_OUT_OF_EVERY_DEVICE })).resolves.toMatchObject({ ok: false });

		expect(goto).toHaveBeenCalledExactlyOnceWith(REFUSED);
	});
});

describe('a read in flight at a sign-out (#854, #4416)', () => {
	it.each(ACTS)('refused after %s landed, it moves nobody', async (_name, act) => {
		const { answerRead } = await setup();
		const landing = captureLanding(goto);
		const read = apiFetchWithSession(READ);

		await signOutTo(PORTAL_DOOR, { act });
		answerRead(answer(401));
		await read;

		expect(landing).toEqual({ href: '/portal/login', message: act.said });
		expect(goto).toHaveBeenCalledOnce();
	});

	it('refused before the sign-out is answered, it waits and moves nobody', async () => {
		const end = Promise.withResolvers<Response>();
		const { answerRead } = await setup(() => end.promise);
		const read = apiFetchWithSession(READ);

		const signingOut = signOutTo(PORTAL_DOOR);
		const refusal = answer(401);
		const waited = vi.spyOn(refusal, 'status', 'get');
		answerRead(refusal);
		await vi.waitFor(() => expect(waited).toHaveBeenCalled());
		expect(goto).not.toHaveBeenCalled();
		end.resolve(answer(204));
		await Promise.all([signingOut, read]);

		expect(goto).toHaveBeenCalledExactlyOnceWith('/portal/login');
	});

	it('sent by the screen being left, it moves nobody', async () => {
		const { answerRead } = await setup();
		refreshAll.mockImplementationOnce(async () => {
			const read = apiFetchWithSession(READ);
			answerRead(answer(401));
			await read;
		});

		await signOutTo(PORTAL_DOOR, { isLoadStale: true });

		expect(goto).toHaveBeenCalledExactlyOnceWith('/portal/login');
	});

	it('answered after it, it does not count as a session held', async () => {
		const { answerRead } = await setup();
		const read = apiFetchWithSession(READ);

		await signOutTo(PORTAL_DOOR);
		answerRead(answer(200));
		await read;
		goto.mockClear();
		const back = apiFetchWithSession(READ);
		answerRead(answer(401));
		await back;

		expect(goto).toHaveBeenCalledExactlyOnceWith('/portal/login?returnTo=%2Fportal%2Fengagements%2Fe-1');
	});

	it('still says the session ended when the sign-out fails', async () => {
		const { answerRead } = await setup(async () => answer(503));
		const read = apiFetchWithSession(READ);

		const signingOut = signOutTo(PORTAL_DOOR);
		answerRead(answer(401));
		await Promise.all([signingOut, read]);

		expect(goto).toHaveBeenCalledExactlyOnceWith(REFUSED);
	});

	it('still says the session ended to the next person signed in here', async () => {
		const { answerRead } = await setup();
		await signOutTo(PORTAL_DOOR);
		goto.mockClear();
		const next = apiFetchWithSession(READ);
		answerRead(answer(200));
		await next;

		const expired = apiFetchWithSession(READ);
		answerRead(answer(401));
		await expired;

		expect(goto).toHaveBeenCalledExactlyOnceWith(REFUSED);
	});
});
