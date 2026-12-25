import { afterEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse } from '#lib/testResponse.js';
import { load } from './+page.js';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));

const SEARCH = '?assistant=claude&challenge=abc&state=x';
const membership = (practiceId: string, roles: string[], flags?: string[]) => ({
	practiceId,
	practiceName: practiceId,
	roles,
	flags
});

function start(session: unknown, search = SEARCH) {
	const fetcher = vi.fn(() => Promise.resolve(jsonResponse(session)));
	vi.stubGlobal('fetch', fetcher);
	const url = new URL(`https://example.test/connect-assistant${search}`);
	return load({ url, fetch: fetcher as typeof fetch } as Parameters<typeof load>[0]);
}

const staff = (...memberships: unknown[]) => ({ signedInAs: 'staff', staff: { memberships } });

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('/connect-assistant load', () => {
	it('signs a person in first, and comes back with everything the assistant sent', async () => {
		await expect(start({ signedInAs: 'nobody' })).rejects.toMatchObject({
			status: 303,
			location: `/login?returnTo=${encodeURIComponent(`/connect-assistant${SEARCH}`).replaceAll('%20', '+')}`
		});
	});

	it('goes straight to the one Practice the person can connect', async () => {
		const session = staff(
			membership('p1', ['doula'], ['assistants']),
			membership('p2', ['admin'], ['assistants']),
			membership('p3', ['owner'])
		);

		await expect(start(session)).rejects.toMatchObject({
			status: 303,
			location: `/practices/p2/settings/assistants/connect${SEARCH}`
		});
	});

	it('asks which Practice when there are two', async () => {
		const both = [membership('p1', ['owner'], ['assistants']), membership('p2', ['admin'], ['assistants'])];

		await expect(start(staff(...both))).resolves.toMatchObject({ type: 'choose', memberships: both, search: SEARCH });
	});

	it('says why there is no Practice to connect', async () => {
		const doula = staff(membership('p1', ['doula'], ['assistants']));
		const withoutTheFlag = staff(membership('p1', ['owner']));

		await expect(start(doula)).resolves.toMatchObject({ type: 'not-yours' });
		await expect(start(withoutTheFlag)).resolves.toMatchObject({ type: 'not-on' });
	});

	it('refuses a link that is missing a part, before anyone signs in', async () => {
		await expect(start({ signedInAs: 'nobody' }, '?assistant=claude')).resolves.toEqual({ type: 'bad-link' });
	});
});
