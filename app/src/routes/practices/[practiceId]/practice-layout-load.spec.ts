import { CONNECTION_PROBLEM } from '#lib/formErrors.js';
import { forgetSessionHeld } from '#lib/sessionEnded.js';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { jsonResponse, urlText } from '#lib/testResponse.js';
import { loadEvent } from '#testing/loadEvent.js';
import { automaticHue, hueOfPerson } from '#lib/personHue.js';
import { forgetSessionRead } from '#lib/practiceSession.js';
import { didFollowSessionRefusal } from '#lib/api.js';
import { errorKindForStatus, refuseRead } from '#lib/errorPage.js';
import { load } from './+layout.js';

// jscpd:ignore-start -- the same fetch stub the root load's spec uses; each spec stubs its own load's reads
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
// jscpd:ignore-end

const unreachable = () => vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

const depends = vi.fn();

const loadArguments = loadEvent(load, {
	params: { practiceId: 'practice-1' },
	url: new URL('https://example.test/practices/practice-1/billing'),
	depends
});

async function holdSession() {
	const body = { staffId: 'staff-9', practiceName: 'Riverside', roles: ['owner'], isContractor: false };
	setup({ '/api/practices/practice-1/session': { status: 200, body } });
	return load(loadArguments);
}

afterEach(() => {
	forgetSessionRead();
	vi.unstubAllGlobals();
});

const argumentsAt = (path: string) => ({ ...loadArguments, url: new URL(`https://example.test/practices/practice-1/${path}`) });

// #835: this `load` runs one practice_memberships-backed query per
// navigation and hands the result down as `page.data.session` -- every
// descendant route reads that instead of fetching this endpoint itself.
describe('practices/[practiceId]/+layout.ts load', () => {
	it("fetches the Practice session and returns it as this navigation's Membership", async () => {
		setup({
			'/api/practices/practice-1/session': {
				status: 200,
				body: { staffId: 'staff-9', practiceName: 'Riverside Doula Collective', roles: ['owner'], isContractor: false }
			}
		});

		const result = await load(loadArguments);

		expect(result).toEqual({
			session: {
				practiceId: 'practice-1',
				staffId: 'staff-9',
				practiceName: 'Riverside Doula Collective',
				roles: ['owner'],
				isContractor: false
			}
		});
	});

	it('keeps the colors the Practice picked, and drops them when the next session has none', async () => {
		const body = { staffId: 'staff-9', practiceName: 'Riverside', roles: ['owner'], isContractor: false };
		setup({ '/api/practices/practice-1/session': { status: 200, body: { ...body, colors: [{ staffId: 'staff-9', color: 'plum' }] } } });
		await load(loadArguments);
		expect(hueOfPerson('staff-9')).toBe('plum');

		await holdSession();
		expect(hueOfPerson('staff-9')).toBe(automaticHue('staff-9'));
	});

	// #2590: SvelteKit warns when a load reads through the window's fetch.
	it("reads through the fetch that load is passed, not the window's", async () => {
		const { fetchMock } = setup({});
		const loadFetch = vi.fn(async () =>
			jsonResponse({ staffId: 'staff-9', practiceName: 'Riverside', roles: ['owner'], isContractor: false })
		);

		await load({ ...loadArguments, fetch: loadFetch });

		expect(loadFetch).toHaveBeenCalledWith('/api/practices/practice-1/session', expect.anything());
		expect(fetchMock).not.toHaveBeenCalled();
	});

	// #1532: the five screens whose act needs a second factor read this
	// off the session, so they can say so before she tries.
	it("carries the session's own second-factor fact", async () => {
		setup({
			'/api/practices/practice-1/session': {
				status: 200,
				body: {
					staffId: 'staff-9',
					practiceName: 'Riverside Doula Collective',
					roles: ['owner'],
					isContractor: false,
					secondFactor: false
				}
			}
		});

		const result = await load(loadArguments);

		expect(result).toMatchObject({ session: { secondFactor: false } });
	});

	// #2183: the Staff top bar reads this off the session on every screen.
	it('carries whether the Practice holds any Client yet', async () => {
		setup({
			'/api/practices/practice-1/session': {
				status: 200,
				body: {
					staffId: 'staff-9',
					practiceName: 'Riverside Doula Collective',
					roles: ['owner'],
					isContractor: false,
					hasClients: false
				}
			}
		});

		const result = await load(loadArguments);

		expect(result).toMatchObject({ session: { hasClients: false } });
	});

	// #3122: the Doula and Staff gates read these off the session.
	it('carries whether the Practice has two Doulas and whether anyone else is on Staff', async () => {
		setup({
			'/api/practices/practice-1/session': {
				status: 200,
				body: {
					staffId: 'staff-9',
					practiceName: 'Riverside Doula Collective',
					roles: ['owner'],
					isContractor: false,
					hasMultipleDoulas: true,
					hasOtherStaff: false,
					hasOtherOwnerOrAdmin: false
				}
			}
		});

		const result = await load(loadArguments);

		expect(result).toMatchObject({ session: { hasMultipleDoulas: true, hasOtherStaff: false, hasOtherOwnerOrAdmin: false } });
	});

	// #2293: the Invoices list reads this off the session on its first frame.
	it('carries whether Clients can pay the Practice', async () => {
		setup({
			'/api/practices/practice-1/session': {
				status: 200,
				body: {
					staffId: 'staff-9',
					practiceName: 'Riverside Doula Collective',
					roles: ['owner'],
					isContractor: false,
					clientsCanPay: false
				}
			}
		});

		const result = await load(loadArguments);

		expect(result).toMatchObject({ session: { clientsCanPay: false } });
	});

	// #2200: the Invoices list says nothing about Stripe to a Practice
	// that bills by hand.
	it("carries the Practice's billing mode", async () => {
		setup({
			'/api/practices/practice-1/session': {
				status: 200,
				body: {
					staffId: 'staff-9',
					practiceName: 'Riverside Doula Collective',
					roles: ['owner'],
					isContractor: false,
					clientsCanPay: false,
					billingMode: 'by_hand'
				}
			}
		});

		const result = await load(loadArguments);

		expect(result).toMatchObject({ session: { billingMode: 'by_hand' } });
	});

	// #2183: saving a Practice's first Client invalidates this name, so the
	// session (and with it the top bar) is read again on the way out.
	it('declares the dependency an act invalidates to read the session again', async () => {
		setup({
			'/api/practices/practice-1/session': {
				status: 200,
				body: { staffId: 'staff-9', practiceName: 'Riverside Doula Collective', roles: ['owner'], isContractor: false }
			}
		});

		await load(loadArguments);

		expect(depends).toHaveBeenCalledWith('practice:session');
	});

	describe('with no connection', () => {
		it('keeps the session it last read for this Practice, so the screen stays where it is', async () => {
			const body = { staffId: 'staff-9', practiceName: 'Riverside', roles: ['owner'], isContractor: false };
			setup({ '/api/practices/practice-1/session': { status: 200, body } });
			const online = await load(loadArguments);
			unreachable();

			await expect(load(loadArguments)).resolves.toEqual(online);
		});

		it('keeps the Flags that were on for the Practice', async () => {
			const body = { staffId: 'staff-9', practiceName: 'Riverside', roles: ['owner'], isContractor: false, flags: ['example'] };
			setup({ '/api/practices/practice-1/session': { status: 200, body } });
			await load(loadArguments);
			unreachable();

			await expect(load(loadArguments)).resolves.toMatchObject({ session: { flags: ['example'] } });
		});

		it('still throws when there is no session read for this Practice to keep', async () => {
			unreachable();

			await expect(load(loadArguments)).rejects.toThrow(CONNECTION_PROBLEM);
		});

		it("does not hand over another Practice's session", async () => {
			const body = { staffId: 'staff-9', practiceName: 'Riverside', roles: ['owner'], isContractor: false };
			setup({ '/api/practices/practice-2/session': { status: 200, body } });
			await load(loadEvent(load, { params: { practiceId: 'practice-2' }, url: loadArguments.url, depends }));
			unreachable();

			await expect(load(loadArguments)).rejects.toThrow(CONNECTION_PROBLEM);
		});

		it('forgets the session at sign-out', async () => {
			const body = { staffId: 'staff-9', practiceName: 'Riverside', roles: ['owner'], isContractor: false };
			setup({ '/api/practices/practice-1/session': { status: 200, body } });
			await load(loadArguments);
			forgetSessionRead();
			unreachable();

			await expect(load(loadArguments)).rejects.toThrow(CONNECTION_PROBLEM);
		});
	});

	it('redirects to login on a 401, rather than reaching for goto mid-load', async () => {
		setup({ '/api/practices/practice-1/session': { status: 401, body: 'no session' } });

		forgetSessionHeld();
		await expect(load(loadArguments)).rejects.toMatchObject({
			status: 303,
			location: '/login?returnTo=%2Fpractices%2Fpractice-1%2Fbilling'
		});
	});

	// #606: a live session barred from *this* Practice only -- not a
	// stale Membership, so it must not fall into #748's decideLanding
	// branch below. A real `Response.json`, not the `jsonResponse` fake:
	// `isMFARequired` reads a `.clone()` of the body, which the fake
	// (api.spec.ts's own `isMFARequired` tests use the same real
	// `Response`, for the same reason) does not implement.
	it('redirects to MFA enrollment on a 403 carrying MFA_REQUIRED, carrying returnTo', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () =>
				Response.json({ code: 'MFA_REQUIRED', message: 'This Practice requires two-factor authentication. Set it up to go on.' }, { status: 403 })
			)
		);

		await expect(load(loadArguments)).rejects.toMatchObject({
			status: 303,
			location: '/mfa/enroll?returnTo=%2Fpractices%2Fpractice-1%2Fbilling'
		});
	});

	it('keeps the query on the way to MFA enrollment: an AI assistant puts what it asks for there (#4636)', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json({ code: 'MFA_REQUIRED', message: 'a second factor is needed' }, { status: 403 }))
		);
		const url = new URL('https://example.test/practices/practice-1/settings/assistants/connect?assistant=claude');

		await expect(load({ ...loadArguments, url })).rejects.toMatchObject({
			location: '/mfa/enroll?returnTo=%2Fpractices%2Fpractice-1%2Fsettings%2Fassistants%2Fconnect%3Fassistant%3Dclaude'
		});
	});

	// #748 AC1: removed from every Practice mid-session.
	it('sends her to /no-practice when an ordinary 403 leaves no other Membership standing', async () => {
		setup({
			'/api/practices/practice-1/session': { status: 403, body: "You aren't on this Practice's Staff" },
			'/api/staff/session': { status: 200, body: { memberships: [], lastPracticeId: undefined } }
		});

		await expect(load(loadArguments)).rejects.toMatchObject({ status: 303, location: '/no-practice' });
	});

	// #748 AC2: removed from this Practice, but another Membership still
	// stands -- she lands somewhere she can still work, not /no-practice.
	it('redirects to her one remaining Practice when a 404 leaves exactly one Membership standing', async () => {
		setup({
			'/api/practices/practice-1/session': { status: 404, body: 'No account at a Practice matches this sign-in' },
			'/api/staff/session': {
				status: 200,
				body: { memberships: [{ practiceId: 'practice-2', practiceName: 'Hilltop Doulas', roles: ['doula'] }] }
			}
		});

		await expect(load(loadArguments)).rejects.toMatchObject({ status: 303, location: '/practices/practice-2' });
	});

	it('sends her to the picker at / when several other Memberships remain and none is last-used', async () => {
		setup({
			'/api/practices/practice-1/session': { status: 403, body: "You aren't on this Practice's Staff" },
			'/api/staff/session': {
				status: 200,
				body: {
					memberships: [
						{ practiceId: 'practice-2', practiceName: 'Hilltop Doulas', roles: ['doula'] },
						{ practiceId: 'practice-3', practiceName: 'Finger Lakes Birth Support', roles: ['owner'] }
					],
					lastPracticeId: undefined
				}
			}
		});

		await expect(load(loadArguments)).rejects.toMatchObject({ status: 303, location: '/' });
	});

	it('sends her to /no-practice when her Staff row itself is gone -- there is no session left to decide from', async () => {
		setup({
			'/api/practices/practice-1/session': { status: 404, body: 'No account at a Practice matches this sign-in' },
			'/api/staff/session': { status: 404, body: 'No account at a Practice matches this sign-in' }
		});

		await expect(load(loadArguments)).rejects.toMatchObject({ status: 303, location: '/no-practice' });
	});

	it('redirects to login if the fallback staff-session read itself finds the session ended', async () => {
		setup({
			'/api/practices/practice-1/session': { status: 403, body: "You aren't on this Practice's Staff" },
			'/api/staff/session': { status: 401, body: 'no session' }
		});

		forgetSessionHeld();
		await expect(load(loadArguments)).rejects.toMatchObject({
			status: 303,
			location: '/login?returnTo=%2Fpractices%2Fpractice-1%2Fbilling'
		});
	});

	// #871: a live Membership at a Practice mid-deletion is not a
	// refusal -- .../session succeeds and carries the flag, and this
	// `load` sends every role to the one screen the lockout still lets
	// her reach, rather than falling through to #748's stale-Membership
	// handling below.
	it('redirects to settings/delete when the session response carries pendingDeletion: true', async () => {
		setup({
			'/api/practices/practice-1/session': {
				status: 200,
				body: {
					staffId: 'staff-9',
					practiceName: 'Riverside Doula Collective',
					roles: ['owner'],
					isContractor: false,
					pendingDeletion: true
				}
			}
		});

		await expect(load(loadArguments)).rejects.toMatchObject({
			status: 303,
			location: '/practices/practice-1/settings/delete'
		});
	});

	it('does not redirect when already on settings/delete, returning the Membership so that screen can render', async () => {
		setup({
			'/api/practices/practice-1/session': {
				status: 200,
				body: {
					staffId: 'staff-9',
					practiceName: 'Riverside Doula Collective',
					roles: ['owner'],
					isContractor: false,
					pendingDeletion: true
				}
			}
		});

		const result = await load({
			...loadArguments,
			url: new URL('https://example.test/practices/practice-1/settings/delete')
		});

		expect(result).toEqual({
			session: {
				practiceId: 'practice-1',
				staffId: 'staff-9',
				practiceName: 'Riverside Doula Collective',
				roles: ['owner'],
				isContractor: false,
				pendingDeletion: true
			}
		});
	});

	// #1549: an Owner whose Practice waits on her agreement sees the
	// agreement screen first; the deletion screen stays reachable from it.
	describe('while an agreement is due', () => {
		const due = [{ document: 'terms', name: 'Terms of Service', version: '2026-11-01', change: 'Raises the price of a Credit.' }];
		const ownerSession = {
			staffId: 'staff-9',
			practiceName: 'Riverside Doula Collective',
			roles: ['owner'],
			isContractor: false,
			agreementDue: due
		};

		it('redirects to the agreement screen', async () => {
			setup({ '/api/practices/practice-1/session': { status: 200, body: ownerSession } });

			await expect(load(loadArguments)).rejects.toMatchObject({ status: 303, location: '/practices/practice-1/agreement' });
		});

		it.each(['/practices/practice-1/agreement', '/practices/practice-1/settings/delete'])(
			'lets %s render, carrying what is due',
			async (pathname) => {
				setup({ '/api/practices/practice-1/session': { status: 200, body: ownerSession } });

				const result = await load({ ...loadArguments, url: new URL(`https://example.test${pathname}`) });

				expect(result).toMatchObject({ session: { agreementDue: due } });
			}
		);

		it('reads a refused session read as a wait on the agreement, not a stale Membership', async () => {
			vi.stubGlobal(
				'fetch',
				vi.fn(async () => Response.json({ code: 'TERMS_AGREEMENT_REQUIRED', message: 'agree first' }, { status: 403 }))
			);

			await expect(load(loadArguments)).rejects.toMatchObject({ status: 303, location: '/practices/practice-1/agreement' });
		});
	});

	// #4608: a screen only Medicaid billing uses is not opened by its address.
	describe('a Medicaid billing screen', () => {
		const body = { staffId: 'staff-9', practiceName: 'Riverside Doula Collective', roles: ['owner'], isContractor: false };
		const screens = [
			'claim-payments',
			'enrollment-tasks/task-1',
			'engagements/engagement-1/claims/claim-1',
			'staff/staff-9/program-enrollments',
			'settings/claim-charges'
		];

		it.each(screens)('sends %s to the page that says it is off', async (path) => {
			setup({ '/api/practices/practice-1/session': { status: 200, body } });

			await expect(load(argumentsAt(path))).rejects.toMatchObject({ status: 303, location: '/practices/practice-1/settings/billing-setup' });
		});

		it.each(screens)('opens %s with Medicaid billing on', async (path) => {
			setup({ '/api/practices/practice-1/session': { status: 200, body: { ...body, flags: ['medicaid-billing'] } } });

			await expect(load(argumentsAt(path))).resolves.toMatchObject({ session: { flags: ['medicaid-billing'] } });
		});

		it.each(['engagements/engagement-1/superbills/superbill-1', 'settings/billing-details', 'settings/billing-setup'])(
			'opens %s with it off',
			async (path) => {
				setup({ '/api/practices/practice-1/session': { status: 200, body } });

				await expect(load(argumentsAt(path))).resolves.toMatchObject({ session: { practiceId: 'practice-1' } });
			}
		);
	});

	// #3226: a refused read leaves the page drawn, as no connection does.
	describe('when the read is refused', () => {
		it('keeps the session it last read for this Practice, and says the read was refused', async () => {
			const online = await holdSession();
			setup({ '/api/practices/practice-1/session': { status: 500, body: 'boom' } });

			await expect(load(loadArguments)).resolves.toEqual({ ...online, sessionRefused: true });
		});

		it('with nothing held, builds the session from her Membership, and says the read was refused', async () => {
			setup({
				'/api/practices/practice-1/session': { status: 500, body: 'boom' },
				'/api/staff/session': {
					status: 200,
					body: {
						staffId: 'staff-9',
						secondFactor: false,
						memberships: [
							{ practiceId: 'practice-2', practiceName: 'Hilltop', roles: ['doula'], employmentType: 'employee', timezone: 'America/Denver', onCallChangesAt: '08:00' },
							{ practiceId: 'practice-1', practiceName: 'Riverside', roles: ['doula'], employmentType: 'contractor', timezone: 'America/Chicago', onCallChangesAt: '08:00' }
						]
					}
				}
			});

			await expect(load(loadArguments)).resolves.toEqual({
				session: {
					practiceId: 'practice-1',
					staffId: 'staff-9',
					practiceName: 'Riverside',
					roles: ['doula'],
					isContractor: true,
					secondFactor: false,
					timezone: 'America/Chicago',
					onCallChangesAt: '08:00'
				},
				sessionRefused: true
			});
		});

		it('does not hold a session built from her Membership as the Practice read', async () => {
			setup({
				'/api/practices/practice-1/session': { status: 500, body: 'boom' },
				'/api/staff/session': {
					status: 200,
					body: {
						staffId: 'staff-9',
						memberships: [
							{ practiceId: 'practice-1', practiceName: 'Riverside', roles: ['owner'], employmentType: 'employee', timezone: 'America/New_York', onCallChangesAt: '08:00' }
						]
					}
				}
			});
			await load(loadArguments);
			unreachable();

			await expect(load(loadArguments)).rejects.toThrow(CONNECTION_PROBLEM);
		});

		it.each([
			{ name: 'her Staff session is refused too', staffSession: { status: 500, body: 'boom' } },
			{ name: 'she holds no Membership here', staffSession: { status: 200, body: { staffId: 'staff-9', memberships: [] } } }
		])('throws with the response status when nothing is held and $name', async ({ staffSession }) => {
			setup({ '/api/practices/practice-1/session': { status: 500, body: 'boom' }, '/api/staff/session': staffSession });

			await expect(load(loadArguments)).rejects.toMatchObject({ status: 500 });
		});

		it.each([
			{ status: 401, location: '/login?returnTo=%2Fpractices%2Fpractice-1%2Fbilling' },
			{ status: 403, location: '/no-practice' },
			{ status: 404, location: '/no-practice' }
		])('still sends a $status where it did, with a session held', async ({ status, location }) => {
			await holdSession();
			setup({
				'/api/practices/practice-1/session': { status, body: 'refused' },
				'/api/staff/session': { status: 200, body: { memberships: [] } }
			});

			forgetSessionHeld();
			await expect(load(loadArguments)).rejects.toMatchObject({ status: 303, location });
		});

		// #3237: the BFF refuses every request, read or write, while an agreement is due
		// or the Practice is pending deletion (staffauth.Middleware), so the reused
		// session is not what keeps the screen honest. The refusal of the next read is,
		// and it reads its code, not the session.
		it('sends the next read refused for a due agreement to the agreement screen', async () => {
			await holdSession();
			setup({ '/api/practices/practice-1/session': { status: 500, body: 'boom' } });
			await expect(load(loadArguments)).resolves.toMatchObject({ sessionRefused: true });
			vi.stubGlobal('location', { pathname: '/practices/practice-1/billing', search: '', hash: '' });
			goto.mockClear();

			const refusal = Response.json({ code: 'TERMS_AGREEMENT_REQUIRED', message: 'agree first' }, { status: 403 });

			await expect(didFollowSessionRefusal(refusal)).resolves.toBe(true);
			expect(goto).toHaveBeenCalledWith('/practices/practice-1/agreement');
		});

		it('shows the next read refused for a pending deletion as the Practice being locked', async () => {
			await holdSession();
			setup({ '/api/practices/practice-1/session': { status: 500, body: 'boom' } });
			await expect(load(loadArguments)).resolves.toMatchObject({ sessionRefused: true });

			const refusal = Response.json({ code: 'PRACTICE_PENDING_DELETION', message: 'deletion is pending' }, { status: 403 });

			await expect(refuseRead(refusal)).rejects.toMatchObject({
				status: 403,
				body: { code: 'PRACTICE_PENDING_DELETION' }
			});
			expect(errorKindForStatus(403, 'PRACTICE_PENDING_DELETION')).toBe('practiceLocked');
		});
	});
});
