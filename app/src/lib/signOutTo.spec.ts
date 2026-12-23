import { beforeEach, describe, expect, it, vi } from 'vitest';
import { goto, refreshAll } from '#testing/routePage.js';
import { apiFetch } from '#testing/apiMock.js';
import { SIGN_OUT_FAILED_MESSAGE } from './signOut.js';
import { signOutTo } from './signOutTo.js';
import { captureLanding } from './testOutcome.js';

vi.mock('$app/navigation', () => import('#testing/routePage.js'));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

beforeEach(() => {
	for (const mock of [goto, refreshAll, apiFetch]) mock.mockReset();
});

describe('signOutTo (#4110)', () => {
	it.each([
		['/(signed-out)/login', '/login'],
		['/portal/(signed-out)/login', '/portal/login'],
		['/(signed-out)/signup', '/signup']
	] as const)('ends the session and has %s say so', async (door, href) => {
		apiFetch.mockResolvedValue(new Response(undefined, { status: 204 }));
		const landing = captureLanding(goto);

		await expect(signOutTo(door)).resolves.toEqual({ ok: true });

		expect(landing).toEqual({ href, message: 'Signed out' });
		expect(refreshAll).not.toHaveBeenCalled();
	});

	it('reads a stale load again before it leaves', async () => {
		apiFetch.mockResolvedValue(new Response(undefined, { status: 204 }));

		await signOutTo('/portal/(signed-out)/login', { isLoadStale: true });

		expect(refreshAll.mock.invocationCallOrder[0]).toBeLessThan(goto.mock.invocationCallOrder[0]!);
	});

	it.each([
		['the service refused', () => Promise.resolve(new Response(undefined, { status: 503 }))],
		['there was no signal', () => Promise.reject(new TypeError('Failed to fetch'))]
	])('goes nowhere and says so when %s', async (_why, answer) => {
		apiFetch.mockImplementation(answer);

		await expect(signOutTo('/(signed-out)/login', { isLoadStale: true })).resolves.toEqual({
			ok: false,
			message: SIGN_OUT_FAILED_MESSAGE
		});

		expect(goto).not.toHaveBeenCalled();
		expect(refreshAll).not.toHaveBeenCalled();
	});
});
