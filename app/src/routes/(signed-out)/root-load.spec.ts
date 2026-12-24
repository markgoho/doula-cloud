import { describe, expect, it, vi, afterEach } from 'vitest';
import { jsonResponse, urlText } from '#lib/testResponse.js';
import { CONNECTION_PROBLEM } from '#lib/formErrors.js';
import { forgetSignal, noteNoSignal } from '#lib/signalState.svelte.js';
import { load } from './+page.js';

const goto = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ goto }));

function setup(byPath: Record<string, { status: number; body: unknown } | undefined>) {
	const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
		const path = urlText(input);
		const entry = byPath[path];
		if (!entry) throw new Error(`unexpected fetch: ${path}`);
		return jsonResponse(entry.body, entry.status);
	});
	vi.stubGlobal('fetch', fetchMock);
	return { fetchMock };
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('/+page.ts load', () => {
	it('redirects a signed-in Staff visitor to her only Practice', async () => {
		setup({
			'/api/session': {
				status: 200,
				body: {
					signedInAs: 'staff',
					staff: { memberships: [{ practiceId: 'practice-1', practiceName: 'Riverside Doulas', roles: ['owner'] }] }
				}
			}
		});

		await expect(load({} as Parameters<typeof load>[0])).rejects.toMatchObject({
			status: 303,
			location: '/practices/practice-1'
		});
	});

	it('opens on the Clients when the device answered with no signal', async () => {
		setup({
			'/api/session': {
				status: 200,
				body: { signedInAs: 'staff', staff: { memberships: [{ practiceId: 'practice-1', practiceName: 'Riverside Doulas', roles: ['doula'] }] } }
			}
		});
		noteNoSignal();

		await expect(load({} as Parameters<typeof load>[0])).rejects.toMatchObject({ location: '/practices/practice-1/clients' });

		forgetSignal();
	});

	it('hands back a Practice picker for a Staff visitor with several memberships and no last-used one', async () => {
		const memberships = [
			{ practiceId: 'practice-1', practiceName: 'Riverside Doulas', roles: ['owner'] },
			{ practiceId: 'practice-2', practiceName: 'Hilltop Doulas', roles: ['doula'] }
		];
		setup({
			'/api/session': {
				status: 200,
				body: {
					signedInAs: 'staff',
					staff: {
						memberships,
						lastPracticeId: undefined,
						firstName: 'Priya',
						lastName: 'Raman',
						email: 'priya@example.test',
						workState: 'NY'
					}
				}
			}
		});

		const result = await load({} as Parameters<typeof load>[0]);

		expect(result).toEqual({
			type: 'staff-picker',
			memberships,
			person: { firstName: 'Priya', lastName: 'Raman', email: 'priya@example.test' }
		});
	});

	// #745: a Staff member whose last Membership was removed holds a
	// session that resolves to a person and to no Practice. That is a
	// state with two ways out of it, not a picker with nothing in it.
	it('sends a Staff visitor with no Membership to the no-Practice screen', async () => {
		setup({
			'/api/session': { status: 200, body: { signedInAs: 'staff', staff: { memberships: [], lastPracticeId: undefined } } }
		});

		await expect(load({} as Parameters<typeof load>[0])).rejects.toMatchObject({
			status: 303,
			location: '/no-practice'
		});
	});

	// The other half of #745: a live credential that resolves to no staff
	// row at all -- a signup whose second half failed. It is not "signed
	// out", and offering her the sign-up and sign-in links is offering the
	// two things that have already stopped working for her.
	it('sends a Staff session with no Staff row to the no-Practice screen', async () => {
		setup({
			'/api/session': { status: 200, body: { signedInAs: 'staff' } }
		});

		await expect(load({} as Parameters<typeof load>[0])).rejects.toMatchObject({
			status: 303,
			location: '/no-practice'
		});
	});

	it('redirects a signed-in Client-portal visitor to her only Engagement', async () => {
		setup({
			'/api/session': {
				status: 200,
				body: {
					signedInAs: 'client',
					client: { engagements: [{ engagementId: 'engagement-1', practiceName: 'Riverside Doulas', status: 'active' }] }
				}
			}
		});

		await expect(load({} as Parameters<typeof load>[0])).rejects.toMatchObject({
			status: 303,
			location: '/portal/engagements/engagement-1'
		});
	});

	it('hands back an Engagement picker for a Client-portal visitor with several Engagements', async () => {
		const engagements = [
			{ engagementId: 'engagement-1', practiceName: 'Riverside Doulas', status: 'active' },
			{ engagementId: 'engagement-2', practiceName: 'Hilltop Doulas', status: 'active' }
		];
		setup({
			'/api/session': {
				status: 200,
				body: { signedInAs: 'client', client: { signInAddress: 'tasha.bell@example.test', engagements } }
			}
		});

		const result = await load({} as Parameters<typeof load>[0]);

		expect(result).toEqual({ type: 'portal-picker', engagements, signInAddress: 'tasha.bell@example.test' });
	});

	it('lands a visitor with neither session on the signed-out page, in one read', async () => {
		const { fetchMock } = setup({
			'/api/session': { status: 200, body: { signedInAs: 'nobody' } }
		});

		const result = await load({} as Parameters<typeof load>[0]);

		expect(result).toEqual({ type: 'signed-out' });
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(goto).not.toHaveBeenCalled();
	});

	it('lands a Client session that reaches no Client on the signed-out page', async () => {
		setup({ '/api/session': { status: 200, body: { signedInAs: 'client' } } });

		await expect(load({} as Parameters<typeof load>[0])).resolves.toEqual({ type: 'signed-out' });
	});

	it('says it could not reach the service, and offers no sign-in, when the read never arrives (#1929)', async () => {
		const fetchMock = vi.fn(async () => {
			throw new TypeError('Failed to fetch');
		});
		vi.stubGlobal('fetch', fetchMock);

		await expect(load({} as Parameters<typeof load>[0])).rejects.toThrow(CONNECTION_PROBLEM);
	});

	it.each([
		['a failure', () => new Response('', { status: 500 })],
		['no JSON', () => new Response('<!doctype html>')]
	])('lands on the signed-out page when the answer is %s', async (_, answer) => {
		vi.stubGlobal('fetch', vi.fn(async () => answer()));

		await expect(load({} as Parameters<typeof load>[0])).resolves.toEqual({ type: 'signed-out' });
	});
});
