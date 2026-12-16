import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import { jsonResponse } from '#lib/testResponse.js';
import { CONNECT_STATUS_BADGES } from '#lib/payments.js';
import Page from './+page.svelte';
// The Skeleton reserves a line of body copy with `var(--text-body-size)`,
// so without the tokens it draws at zero height and reserves nothing --
// the very thing ADR-0020 asks it to do. The real app loads these in the
// root layout.
import '#lib/styles/app.css';
import { toApiResponder, toPageState } from '../../routeFixture.js';
import {
	asContractorWithNoClient,
	asOwner,
	asOwnerWithNoClient,
	fixture,
	offers,
	practiceName,
	tonightRoster
} from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
import { inReaderZone } from '#lib/testZone.js';

// Rendering `+page.svelte` directly bypasses `+layout.svelte`, which is the
// only place that calls this in the real app -- without it every layout
// primitive (`center-l`'s own `max="none"`, included) sits unregistered and
// inert, matching clients-list.svelte.spec.ts's own reason for the same line.
if (!customElements.get('center-l')) registerLayoutPrimitives();

/*
 * The `page` this route reads comes from its own fixture (#596), so what
 * this spec renders and what the continuum sweep measures are one
 * description. `vi.mock` is hoisted above every import, so `pageState` is
 * declared empty and filled from the fixture once the imports have run --
 * the route reads `page.params.practiceId` inside its own functions
 * rather than at module scope, so the later write is seen. Same
 * installation, through the same `toPageState`, as
 * `route-continuum.svelte.spec.ts`. `pageData.session` carries the
 * Membership `practices/[practiceId]/+layout.ts` resolves (#835); the
 * fixture's own `respond` answers the Owner's four reads as well as what
 * a Doula fetches, since #928 gave this route an Owner variant and
 * `block()` swallows an unanswered path into a "Could not load" line. The variant for an Owner with no Client (#1621) has a
 * `respond` of its own, which answers `/clients/count` with no record and hands
 * each other path to that same function, so those answers are still
 * written once. `setup()` below still installs its own answers rather than
 * the fixture's, because most of these tests are about a *particular*
 * one of those blocks failing or arriving empty -- content that is not
 * the happy path, which svelte-tests.md leaves to the spec (#596).
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

const apiFetch = vi.hoisted(() => vi.fn());
const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({
	apiFetch,
	apiFetchWithSession
}));

const registerPushSubscription = vi.hoisted(() => vi.fn());
const isHomeScreenRequiredForPush = vi.hoisted(() => vi.fn(() => false));
vi.mock('#lib/pushRegistration.js', () => ({
	registerPushSubscription,
	isHomeScreenRequiredForPush,
	practicePushSubscriptionsPath: (practiceId: string) =>
		`/api/practices/${practiceId}/push-subscriptions`
}));

function refusal(body: string): Response {
	return jsonResponse(body, 403);
}

const { practiceId } = fixture.params;

const noBillingNeeds = { tasks: [], rejections: [], dates: [] };
const noneWaiting = { total: 0, datedCount: 0, undatedCount: 0, items: [], hasMore: false };

interface SetupOptions {
	roles?: string[];
	clients?: unknown[];
	// A Promise holds that read open until the test settles it (#2245).
	overrides?: Record<string, Response | Promise<Response>>;
	secondFactor?: boolean;
	isContractor?: boolean;
	hasOtherStaff?: boolean;
	timezone?: string;
}

// An Owner who is also a Doula, the founder of a small agency and the
// demo's Renata: the session that draws every block the hub has.
async function setup({
	roles = ['owner', 'doula'],
	clients = [{ clientId: 'c1' }],
	overrides = {},
	secondFactor,
	isContractor = false,
	hasOtherStaff,
	timezone
}: SetupOptions = {}) {
	// The Membership (roles, practiceName) comes off page.data.session
	// (#835), not a fetch this mock has to answer.
	pageState.data = { session: { practiceId, practiceName, roles, isContractor, secondFactor, timezone, hasOtherStaff } };
	const answers: Record<string, Response | Promise<Response>> = {
		// Before `offers`: its path holds `/offers` (#2508).
		'no-doula-yet': jsonResponse({ items: [], hasMore: false }),
		waiting: jsonResponse(noneWaiting),
		// The declined Offer has no counterpart in the fixture, which
		// answers `/offers` with only the still-open one -- so it is
		// written as a spread onto that same Offer rather than a second
		// object restating its fields (#596).
		offers: jsonResponse({ items: [...offers, { ...offers[0], offerId: 'offer-2', state: 'declined' }] }),
		// `/clients/count` (#2095): every Client here is in active care.
		clients: jsonResponse({ records: clients.length }),
		staff: jsonResponse({
			members: [{ staffId: 's1' }, { staffId: 's2' }],
			invitations: { items: [{ expired: true }], hasMore: false }
		}),
		// Before `billing`: its path holds `/billing` (#3471).
		'billing-needs-you': jsonResponse(noBillingNeeds),
		// Before `billing`: its path holds `/billing` (#1589).
		'billing-mode': jsonResponse({}),
		billing: jsonResponse({ balance: 12, ledger: { items: [], hasMore: false } }),
		connect: jsonResponse({
			status: 'onboarding_incomplete',
			cardPaymentsStatus: 'restricted',
			payoutsStatus: 'restricted',
			requirementsDue: ['individual.dob']
		}),
		'consultation-requests': jsonResponse({ items: [{ requestId: 'consultation-1' }], hasMore: false }),
		'engagement-requests': jsonResponse({
			items: [{ requestId: 'request-1' }, { requestId: 'request-2' }],
			hasMore: false
		}),
		'awaiting-reply': jsonResponse({ items: [], hasMore: false }),
		'my-engagement-requests': jsonResponse({ items: [], hasMore: false }),
		'on-call': jsonResponse(tonightRoster),
		activity: jsonResponse({ items: [], hasMore: false }),
		'second-factor-recommendation': jsonResponse({ recommended: true }),
		...overrides
	};

	apiFetchWithSession.mockImplementation((path: string) => {
		const key = Object.keys(answers).find((name) =>
			name === 'connect' ? path.includes('/payments/connect') : path.includes(`/${name}`)
		);
		return Promise.resolve(answers[key!]);
	});

	await render(Page, {});
}

// The Offers inbox's heading.
function inboxHeading() {
	return testPage.getByRole('heading', { name: 'Offers awaiting your answer' });
}

// #2234's block, found by its heading.
function tonight() {
	return testPage.getByRole('heading', { name: 'Who is free tonight' });
}

// #2874's line, found by its heading.
function heading() {
	return testPage.getByRole('heading', { name: 'Visits that need a new Doula' });
}

// #1533's notice, found by its heading.
function notice() {
	return testPage.getByRole('region', { name: 'Add a second step when you sign in' });
}

beforeEach(() => {
	apiFetch.mockReset();
	apiFetchWithSession.mockReset();
	registerPushSubscription.mockReset();
	registerPushSubscription.mockResolvedValue(undefined);
	isHomeScreenRequiredForPush.mockReturnValue(false);
	// setup() overwrites pageState.data per test; reset it back to the
	// fixture's own Doula session (#835) for the one test that bypasses
	// setup() and reads straight off the fixture.
	Object.assign(pageState, toPageState(fixture));
});

describe('the Practice landing page', () => {
	it('says how to add DoulaCloud to the Home Screen where an iPhone in Safari needs it', async () => {
		isHomeScreenRequiredForPush.mockReturnValue(true);
		await setup();

		await expect.element(testPage.getByText('add DoulaCloud to your Home Screen', { exact: false })).toBeVisible();
	});

	it('says nothing about the Home Screen where push already works', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { name: 'Offers awaiting your answer' })).toBeVisible();
		expect(testPage.getByText('Home Screen', { exact: false }).elements()).toHaveLength(0);
	});

	it('leads with the Offers still awaiting an answer, and drops the decided ones', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('heading', { name: 'Offers awaiting your answer' }))
			.toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Accept' })).toBeVisible();
		expect(testPage.getByText('Declined').elements()).toHaveLength(0);
	});

	// The answer went through; only the hub's re-read after it failed.
	// That re-read used to replace the whole hub with its load error.
	it('keeps the hub drawn when the re-read after answering an Offer fails', async () => {
		await setup();
		await expect.element(testPage.getByRole('button', { name: 'Accept' })).toBeVisible();
		const reads = apiFetchWithSession.getMockImplementation()!;
		apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
			if (init?.method === 'POST') return Promise.resolve(jsonResponse({ offerId: offers[0]!.offerId, state: 'accepted', engagementId: 'engagement-1', engagementKind: 'birth', clientName: 'Priya' }));
			if (path.includes('/offers')) return Promise.resolve(jsonResponse({ message: 'Down' }, 503));
			return reads(path, init);
		});

		await testPage.getByRole('button', { name: 'Accept' }).click();

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
		await expect.element(testPage.getByText('Down')).toBeVisible();
	});

	// #2141: the page is named for the nav item that opens it, not a
	// welcome to the Practice the top bar already names.
	it('is titled Overview', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
		expect(document.title).toBe('Overview — DoulaCloud');
	});

	describe('with nobody else on Staff (#3129)', () => {

		it('draws no Offers inbox while she holds no Offer', async () => {
			await setup({ hasOtherStaff: false, overrides: { offers: jsonResponse({ items: [] }) } });

			await expect.element(testPage.getByRole('heading', { name: 'Clients waiting on a reply' })).toBeVisible();
			expect(inboxHeading().elements()).toHaveLength(0);
		});

		it('keeps the inbox while she holds an Offer, even a decided one', async () => {
			await setup({ hasOtherStaff: false, overrides: { offers: jsonResponse({ items: [{ ...offers[0], state: 'declined' }] }) } });

			await expect.element(inboxHeading()).toBeVisible();
		});
	});

	// #2141: an Offer goes to a Doula, so a Staff member without the role
	// has no inbox to answer.
	it.each([
		['an Admin who is not a Doula', ['admin']],
		['an Owner who is not a Doula', ['owner']]
	])('draws no Offers inbox for %s', async (_who, roles) => {
		await setup({ roles });

		await expect.element(testPage.getByRole('heading', { name: 'Clients waiting on a reply' })).toBeVisible();
		expect(testPage.getByRole('heading', { name: 'Offers awaiting your answer' }).elements()).toHaveLength(0);
		expect(testPage.getByText('You have no offers.').elements()).toHaveLength(0);
	});

	// #455: the roll-up of Engagements whose thread's latest Message came
	// from the Client, in the primary column alongside Offers -- "who is
	// waiting on me" is the same question, for any Staff role.
	it('shows the Clients waiting on a reply, linking through to each one', async () => {
		await setup({
			overrides: {
				'awaiting-reply': jsonResponse({
					items: [{ engagementId: 'engagement-9', clientName: 'Priya', lastMessageAt: new Date().toISOString() }],
					hasMore: false
				})
			}
		});

		await expect
			.element(testPage.getByRole('heading', { name: 'Clients waiting on a reply' }))
			.toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Priya' }))
			.toHaveAttribute('href', `/practices/${practiceId}/engagements/engagement-9`);
	});

	describe('Your requests (#3157)', () => {
		const asked = {
			requestId: 'r1',
			clientId: 'client-9',
			clientName: 'Priscilla Okoye',
			kind: 'birth',
			state: 'pending',
			requestedAt: '2026-12-08T15:00:00Z',
			isNew: false
		};
		const refused = {
			...asked,
			requestId: 'r2',
			clientId: 'client-8',
			clientName: 'Lucia Montague',
			state: 'refused',
			decidedAt: '2026-12-09T15:00:00Z',
			decidedByName: 'Renata Alvarez',
			reason: 'Another Doula already holds this Client',
			isNew: true
		};

		it('shows each waiting and decided Request, with who decided, why, and a link to the Client', async () => {
			await setup({
				roles: ['doula'],
				timezone: 'America/New_York',
				overrides: {
					'my-engagement-requests': jsonResponse({ items: [asked, refused], hasMore: false })
				}
			});

			await expect.element(testPage.getByRole('heading', { name: 'Your requests' })).toBeVisible();
			await expect
				.element(testPage.getByRole('link', { name: 'Priscilla Okoye' }))
				.toHaveAttribute('href', `/practices/${practiceId}/clients/client-9`);
			await expect
				.element(testPage.getByText('Birth work. You asked Dec 8, and nobody has answered yet.'))
				.toBeVisible();
			await expect.element(testPage.getByText('Birth work. Renata Alvarez refused it Dec 9.')).toBeVisible();
			await expect
				.element(testPage.getByText('Reason: Another Doula already holds this Client'))
				.toBeVisible();
			await expect.element(testPage.getByText('New', { exact: true })).toBeVisible();
		});

		it('tells the BFF which decision she has now read', async () => {
			await setup({
				roles: ['doula'],
				overrides: { 'my-engagement-requests': jsonResponse({ items: [asked, refused], hasMore: false }) }
			});

			await expect.element(testPage.getByRole('heading', { name: 'Your requests' })).toBeVisible();
			expect(apiFetch).toHaveBeenCalledWith(
				`/api/practices/${practiceId}/my-engagement-requests/seen`,
				expect.objectContaining({ method: 'PUT', body: JSON.stringify({ through: refused.decidedAt }) })
			);
		});

		it('draws nothing when she has asked for nothing', async () => {
			await setup({ roles: ['doula'] });

			await expect.element(testPage.getByRole('heading', { name: 'Clients waiting on a reply' })).toBeVisible();
			expect(testPage.getByRole('heading', { name: 'Your requests' }).elements()).toHaveLength(0);
		});

		it('says so when the read fails', async () => {
			await setup({ roles: ['doula'], overrides: { 'my-engagement-requests': jsonResponse('no', 500) } });

			await expect.element(testPage.getByRole('heading', { name: 'Your requests' })).toBeVisible();
		});

		it.each([
			['an Owner', ['owner', 'doula'], false],
			['an Admin', ['admin'], false],
			['a contractor Doula', ['doula'], true]
		])('does not ask for them for %s', async (_who, roles, isContractor) => {
			await setup({ roles, isContractor });

			await expect.element(testPage.getByRole('heading', { name: 'Clients waiting on a reply' })).toBeVisible();
			expect(apiFetchWithSession.mock.calls.some(([path]) => String(path).includes('my-engagement-requests'))).toBe(
				false
			);
		});
	});

	it('tells a doula nobody is waiting on a reply, rather than drawing an empty block', async () => {
		// DataTable's table view needs a frame wider than its content floor
		// (55rem) to render, same reason the activity-feed empty-state
		// test below sets this -- otherwise the narrow record view's own
		// <p>{emptyMessage}</p> and the table's <td> both match a bare text
		// query.
		await testPage.viewport(1440, 900);
		await setup();

		await expect
			.element(testPage.getByText('Nobody is waiting on a reply.'))
			.toBeVisible();
	});

	it('shows an Owner the expired invitations and what Stripe still wants', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { name: 'Your people' })).toBeVisible();
		await expect.element(testPage.getByText('1 invitation expired')).toBeVisible();
		await expect.element(testPage.getByText('Onboarding incomplete')).toBeVisible();
		await expect
			.element(testPage.getByText('Stripe is waiting on 1 more detail.'))
			.toBeVisible();
	});

	/*
	 * #2228: the Overview shows what needs her. On a day when nothing in
	 * the Practice does, the blocks that would only repeat the top bar's
	 * Staff, Credits and Settings are not drawn, and neither is a rail to
	 * hold them.
	 */
	it('draws only what needs her on a day when nothing in the Practice does', async () => {
		await setup({
			overrides: {
				staff: jsonResponse({
					members: [{ staffId: 's1' }],
					invitations: { items: [{ expired: false }], hasMore: false }
				}),
				'billing-mode': jsonResponse({ billingMode: 'stripe' }),
				connect: jsonResponse({
					status: 'active',
					cardPaymentsStatus: 'active',
					payoutsStatus: 'active',
					requirementsDue: []
				}),
				'engagement-requests': jsonResponse({ items: [], hasMore: false })
			}
		});

		await expect.element(testPage.getByRole('heading', { name: 'Recent activity' })).toBeVisible();
		for (const heading of ['Your people', 'Credits', 'Getting paid', 'Requests awaiting approval']) {
			expect(testPage.getByRole('heading', { name: heading }).elements()).toHaveLength(0);
		}
		expect(testPage.getByRole('complementary').elements()).toHaveLength(0);
	});

	describe('visits that need a new Doula (#2874)', () => {
		const waiting = {
			total: 3,
			datedCount: 2,
			undatedCount: 1,
			latestScheduledAt: '2099-03-01T03:00:00Z',
			items: [{ engagementId: 'engagement-4', clientName: 'Anne-Marie Ochieng-Whitfield', undatedCount: 1 }],
			hasMore: false
		};

		it('links the dated Visits to the Schedule narrowed to them, over days that hold the last, and names each Engagement holding an undated one', async () => {
			await setup({ overrides: { waiting: jsonResponse(waiting) } });

			await expect.element(heading()).toBeVisible();
			const dated = testPage.getByRole('link', { name: '2 Visits on the Schedule' });
			await expect.element(dated).toBeVisible();
			const href = dated.element().getAttribute('href')!;
			expect(href).toContain(`/practices/${practiceId}/schedule?`);
			expect(href).toContain('needsDoula=true');
			expect(href).toMatch(/to=2099-(02-28|03-01)/);
			await expect.element(testPage.getByText('1 Visit with no date yet:')).toBeVisible();
			const engagement = testPage.getByRole('link', { name: 'Anne-Marie Ochieng-Whitfield' });
			await expect.element(engagement).toBeVisible();
			expect(engagement.element().getAttribute('href')).toBe(
				`/practices/${practiceId}/engagements/engagement-4`
			);
		});

		it('keeps to the default days when the last Visit is within them, and says how many each Engagement holds', async () => {
			const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
			const pat = { engagementId: 'engagement-4', clientName: 'Pat Lee', undatedCount: 3 };
			await setup({
				overrides: {
					waiting: jsonResponse({ ...waiting, latestScheduledAt: tomorrow, undatedCount: 3, items: [pat] })
				}
			});

			const dated = testPage.getByRole('link', { name: '2 Visits on the Schedule' });
			await expect.element(dated).toBeVisible();
			expect(dated.element().getAttribute('href')).toBe(`/practices/${practiceId}/schedule?needsDoula=true`);
			await expect.element(testPage.getByRole('link', { name: 'Pat Lee, 3 Visits' })).toBeVisible();
		});

		it('draws only the Schedule link when every Visit has a date, and only the names when none has', async () => {
			await setup({ overrides: { waiting: jsonResponse({ ...waiting, total: 2, undatedCount: 0, items: [] }) } });
			await expect.element(testPage.getByRole('link', { name: '2 Visits on the Schedule' })).toBeVisible();
			expect(testPage.getByText('with no date yet', { exact: false }).elements()).toHaveLength(0);
		});

		it('names the undated Engagements when nothing is dated, and says when there are more of them', async () => {
			await setup({
				overrides: { waiting: jsonResponse({ ...waiting, total: 1, datedCount: 0, latestScheduledAt: undefined, hasMore: true }) }
			});

			await expect.element(testPage.getByText('1 Visit with no date yet:')).toBeVisible();
			await expect.element(testPage.getByText('Showing the first 1 Clients.')).toBeVisible();
			expect(testPage.getByRole('link', { name: 'Visits on the Schedule', exact: false }).elements()).toHaveLength(0);
		});

		it('is not drawn when no Visit waits', async () => {
			await setup();

			await expect.element(testPage.getByRole('heading', { name: 'Recent activity' })).toBeVisible();
			expect(heading().elements()).toHaveLength(0);
		});

		it('says so when the Visits cannot be read', async () => {
			await setup({ overrides: { waiting: refusal('nope') } });

			await expect.element(testPage.getByText('Could not load the Visits that need a new Doula just now.')).toBeVisible();
		});

		it('is never asked for a Doula without Owner or Admin', async () => {
			await setup({ roles: ['doula'] });

			await expect.element(testPage.getByRole('heading', { name: 'Clients waiting on a reply' })).toBeVisible();
			expect(apiFetchWithSession).not.toHaveBeenCalledWith(`/api/practices/${practiceId}/visits/waiting`);
			expect(heading().elements()).toHaveLength(0);
		});
	});

	describe('who is free tonight (#2234)', () => {
		it('says who is free, who is on call for which birth, what needs cover and who cannot be reached', async () => {
			await setup();

			await expect.element(tonight()).toBeVisible();
			await expect.element(testPage.getByText('Charlene Boateng-Okonkwo and Joss Adeyemi')).toBeVisible();
			await expect.element(testPage.getByText('Rowan Petrosyan-Abernathy')).toBeVisible();
			await expect
				.element(testPage.getByText('On call for Anne-Marie Ochieng-Whitfield and Quinn Estrada'))
				.toBeVisible();
			await expect.element(testPage.getByText('Needs cover')).toBeVisible();
			await expect.element(testPage.getByText('Morgan Grier')).toBeVisible();
			await expect.element(testPage.getByText('Cannot be reached')).toBeVisible();
			await expect.element(testPage.getByText('Marisol Terrazas')).toBeVisible();
		});

		it('says nobody is free and no birth is on call, and leaves out the lines with nothing in them', async () => {
			await setup({
				overrides: {
					'on-call': jsonResponse({
						...tonightRoster,
						windows: [],
						doulas: tonightRoster.doulas.map((doula) => ({ ...doula, unreachable: [], isOnCallTonight: true }))
					})
				}
			});

			await expect.element(tonight()).toBeVisible();
			await expect.element(testPage.getByText('Nobody', { exact: true })).toBeVisible();
			await expect.element(testPage.getByText('No birth tonight')).toBeVisible();
			expect(testPage.getByText('Needs cover').elements()).toHaveLength(0);
			expect(testPage.getByText('Cannot be reached').elements()).toHaveLength(0);
		});

		it('is not drawn for a Practice of one Doula', async () => {
			await setup({
				overrides: { 'on-call': jsonResponse({ ...tonightRoster, windows: [], doulas: tonightRoster.doulas.slice(0, 1) }) }
			});

			await expect.element(testPage.getByRole('heading', { name: 'Recent activity' })).toBeVisible();
			expect(tonight().elements()).toHaveLength(0);
		});

		it('says so when the roster cannot be read', async () => {
			await setup({ overrides: { 'on-call': refusal('no') } });

			await expect.element(testPage.getByText('Could not load who is on call just now.')).toBeVisible();
		});

		it('is not drawn for a Doula, who reads On call itself', async () => {
			await setup({ roles: ['doula'] });

			await expect.element(testPage.getByRole('heading', { name: 'Recent activity' })).toBeVisible();
			expect(tonight().elements()).toHaveLength(0);
		});
	});

	// #2228: the balance is on the Credits screen the top bar opens, so a
	// block that says it again, with a link to the same screen, is not
	// drawn.
	it('draws no Credits block', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { name: 'Your people' })).toBeVisible();
		expect(testPage.getByRole('heading', { name: 'Credits' }).elements()).toHaveLength(0);
		expect(testPage.getByRole('link', { name: 'Buy credits' }).elements()).toHaveLength(0);
	});

	// #2398: the founder dropped the Quick links on 2026-10-31. They only
	// repeated the top bar's destinations, so no role is drawn them.
	it.each([
		['an Owner who is Admin and Doula', ['owner', 'admin', 'doula']],
		['an Admin', ['admin']],
		['a Doula', ['doula']]
	])('draws no Quick links for %s', async (_who, roles) => {
		await setup({ roles });

		await expect.element(testPage.getByRole('heading', { name: 'Recent activity' })).toBeVisible();
		expect(testPage.getByRole('navigation', { name: 'Quick links' }).elements()).toHaveLength(0);
		for (const label of ['Clients', 'Plan Templates', 'Contract Template']) {
			expect(testPage.getByRole('link', { name: label, exact: true }).elements()).toHaveLength(0);
		}
	});

	// #503: a pending Request stops a Doula from working, so the hub whose
	// question is "what needs me today" counts them and hands off to the
	// inbox, where the decision is actually made.
	it('counts the Requests waiting on a decision and points at the inbox', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('heading', { name: 'Requests awaiting approval' }))
			.toBeVisible();
		await expect.element(testPage.getByText('2 waiting')).toBeVisible();
		// Waiting is accent app-wide; amber is for what is owed or needs someone to act.
		await expect.element(testPage.getByText('2 waiting')).toHaveClass('accent');
		await expect
			.element(testPage.getByRole('link', { name: 'Review requests' }))
			.toHaveAttribute('href', `/practices/${practiceId}/engagement-requests`);
	});

	it('reads a full page of waiting Requests as a floor, not an exact count', async () => {
		await setup({
			overrides: {
				'engagement-requests': jsonResponse({ items: [{ requestId: 'request-1' }], hasMore: true })
			}
		});

		await expect.element(testPage.getByText('1+ waiting')).toBeVisible();
	});

	// #2032 took away the link to an inbox with nothing in it; #2228 takes
	// the block with it, which then asked nothing of her.
	it('draws no Requests block when nobody is waiting', async () => {
		await setup({ overrides: { 'engagement-requests': jsonResponse({ items: [], hasMore: false }) } });

		await expect.element(testPage.getByRole('heading', { name: 'Your people' })).toBeVisible();
		expect(testPage.getByRole('heading', { name: 'Requests awaiting approval' }).elements()).toHaveLength(0);
		expect(testPage.getByText('Nobody is waiting on you.').elements()).toHaveLength(0);
		expect(testPage.getByRole('link', { name: 'Review requests' }).elements()).toHaveLength(0);
	});

	// #3177: a Consultation Request is a stranger's ask, so it has its own
	// block, named so it cannot be read as the approval queue above it.
	it('counts the Consultation Requests waiting and points at their inbox', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { name: 'Consultation requests waiting' })).toBeVisible();
		await expect.element(testPage.getByText('1 to answer')).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Read consultation requests' }))
			.toHaveAttribute('href', `/practices/${practiceId}/consultation-requests`);
	});

	it('reads a full page of Consultation Requests as a floor, not an exact count', async () => {
		await setup({
			overrides: {
				'consultation-requests': jsonResponse({ items: [{ requestId: 'consultation-1' }], hasMore: true })
			}
		});

		await expect.element(testPage.getByText('1+ to answer')).toBeVisible();
	});

	it('counts the Consultation Requests on a Practice with no Client yet', async () => {
		await setup({ clients: [] });

		await expect.element(testPage.getByRole('link', { name: 'Add your first Client' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: 'Consultation requests waiting' })).toBeVisible();
		await expect.element(testPage.getByText('1 to answer')).toBeVisible();
	});

	it('draws no Consultation Requests block when none is waiting', async () => {
		await setup({ overrides: { 'consultation-requests': jsonResponse({ items: [], hasMore: false }) } });

		await expect.element(testPage.getByRole('heading', { name: 'Your people' })).toBeVisible();
		expect(testPage.getByRole('heading', { name: 'Consultation requests waiting' }).elements()).toHaveLength(0);
	});

	it('says so when the Consultation Requests cannot be read', async () => {
		await setup({ overrides: { 'consultation-requests': refusal('nope') } });

		await expect.element(testPage.getByText('Could not load consultation requests just now.')).toBeVisible();
	});

	// #2508: a decline mails nobody, so the Owner and Admin read it here.
	it('lists each declined Offer on work nobody has, linking to its Offers', async () => {
		await setup({
			overrides: {
				'no-doula-yet': jsonResponse({
					items: [
						{ id: 'o1', reason: 'declined', engagementId: 'e1', clientName: 'Adaeze Nwosu', kind: 'birth', name: 'Lena Vasquez', at: '2026-10-30T15:00:00Z' },
						{ id: 'o2', reason: 'declined', engagementId: 'e2', clientName: 'Pat Lee', kind: 'postpartum', name: 'Fern Ode', at: '2026-10-29T15:00:00Z' },
						{ id: 'a1', reason: 'taken_off', engagementId: 'e3', clientName: 'Camille Boyd', kind: 'birth', name: 'Lena Vasquez', at: '2026-10-28T15:00:00Z' }
					],
					hasMore: false
				})
			}
		});

		await expect.element(testPage.getByRole('heading', { name: 'No Doula yet' })).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Adaeze Nwosu, birth: Lena Vasquez declined' }))
			.toHaveAttribute('href', `/practices/${practiceId}/engagements/e1#offers`);
		await expect
			.element(testPage.getByRole('link', { name: 'Pat Lee, postpartum: Fern Ode declined' }))
			.toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Camille Boyd, birth: Lena Vasquez was taken off' }))
			.toBeVisible();
		expect(testPage.getByText(/Showing the newest/).elements()).toHaveLength(0);
	});

	it('says only the newest are shown when more declines lie past the page', async () => {
		await setup({
			overrides: {
				'no-doula-yet': jsonResponse({
					items: [{ id: 'o1', reason: 'declined', engagementId: 'e1', clientName: 'Adaeze Nwosu', kind: 'birth', name: 'Lena Vasquez', at: '2026-10-30T15:00:00Z' }],
					hasMore: true
				})
			}
		});

		await expect.element(testPage.getByText('Showing the newest 1.')).toBeVisible();
	});

	// #3471: derived by the BFF on every read; the Owner or Admin sees it only
	// while something needs her.
	it('lists what billing needs, each line opening where the work is done', async () => {
		await setup({
			overrides: {
				'billing-needs-you': jsonResponse({
					tasks: [{ id: 't1', payerName: 'NY Medicaid', assignedTo: 'Priya Raman' }],
					rejections: [{ id: 'r1', payerName: 'NY Medicaid', transactionType: 'claims', note: '' }],
					dates: [
						{ kind: 'certification_statement', staffId: 's9', doulaName: 'Priya Raman', payerName: '', dueOn: '2027-04-01', daysLeft: 20 },
						{ kind: 'revalidation', staffId: 's9', doulaName: 'Priya Raman', payerName: 'NY Medicaid', dueOn: '2027-03-01', daysLeft: -1 }
					]
				})
			}
		});

		await expect.element(testPage.getByRole('heading', { name: 'Billing needs you' })).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'NY Medicaid enrollment task, waiting on Priya Raman' }))
			.toHaveAttribute('href', `/practices/${practiceId}/enrollment-tasks/t1`);
		await expect
			.element(testPage.getByRole('link', { name: 'NY Medicaid turned down enrolling for claims' }))
			.toHaveAttribute('href', `/practices/${practiceId}/settings/billing-setup`);
		await expect
			.element(testPage.getByRole('link', { name: 'Priya Raman: Certification Statement renewal is due 2027-04-01, in 20 days' }))
			.toHaveAttribute('href', `/practices/${practiceId}/staff/s9/program-enrollments`);
		await expect
			.element(testPage.getByRole('link', { name: 'Priya Raman: NY Medicaid revalidation was due 2027-03-01' }))
			.toBeVisible();
	});

	it('words an unassigned task, a date due today and a date due tomorrow', async () => {
		await setup({
			overrides: {
				'billing-needs-you': jsonResponse({
					tasks: [{ id: 't1', payerName: 'NY Medicaid', assignedTo: '' }],
					rejections: [{ id: 'r1', payerName: 'NY Medicaid', transactionType: 'bespoke', note: '' }],
					dates: [
						{ kind: 'revalidation', staffId: 's9', doulaName: 'Priya Raman', payerName: 'NY Medicaid', dueOn: '2027-03-10', daysLeft: 0 },
						{ kind: 'revalidation', staffId: 's8', doulaName: 'Lena Vasquez', payerName: 'NY Medicaid', dueOn: '2027-03-11', daysLeft: 1 }
					]
				})
			}
		});

		await expect.element(testPage.getByRole('link', { name: 'NY Medicaid enrollment task, nobody has it yet' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'NY Medicaid turned down enrolling for bespoke' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Priya Raman: NY Medicaid revalidation is due today' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: /in 1 day$/ })).toBeVisible();
	});

	it('draws no billing block when nothing needs her, and says so when it cannot be read', async () => {
		await setup();
		await expect.element(testPage.getByRole('heading', { name: 'Your people' })).toBeVisible();
		expect(testPage.getByRole('heading', { name: 'Billing needs you' }).elements()).toHaveLength(0);
	});

	it('says so when what billing needs cannot be read', async () => {
		await setup({ overrides: { 'billing-needs-you': refusal('nope') } });

		await expect.element(testPage.getByText('Could not load what billing needs just now.')).toBeVisible();
	});

	it('draws no declined block when nothing waits', async () => {
		await setup();
		await expect.element(testPage.getByRole('heading', { name: 'Your people' })).toBeVisible();
		expect(testPage.getByRole('heading', { name: 'No Doula yet' }).elements()).toHaveLength(0);
	});

	it('says so when the declined Offers cannot be read', async () => {
		await setup({ overrides: { 'no-doula-yet': refusal('nope') } });

		await expect.element(testPage.getByText('Could not load the work without a Doula just now.')).toBeVisible();
	});

	it('never asks a Doula without Owner or Admin for the declined Offers', async () => {
		await setup({ roles: ['doula'] });

		await expect.element(testPage.getByRole('heading', { name: 'Clients waiting on a reply' })).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalledWith(`/api/practices/${practiceId}/no-doula-yet`);
		expect(testPage.getByRole('heading', { name: 'No Doula yet' }).elements()).toHaveLength(0);
	});

	it('says so when the pending Requests cannot be read', async () => {
		await setup({ overrides: { 'engagement-requests': refusal('nope') } });

		await expect.element(testPage.getByText('Could not load pending requests just now.')).toBeVisible();
	});

	// #267 gave Stripe Connect state to the Admin as well as the Owner --
	// ADR-0008's read table puts it beside the Invoice history it is the
	// payment rail for -- so her Overview carries the block the endpoint
	// now answers for her.
	it('shows an Admin the Stripe block, the same as the Owner', async () => {
		await setup({ roles: ['admin'] });

		await expect.element(testPage.getByRole('heading', { name: 'Your people' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: 'Getting paid' })).toBeVisible();
	});

	/*
	 * #1589: the Getting paid card is the first moment the product asks an
	 * Owner to connect Stripe (#1495). The words are the decided ones.
	 */
	describe('the Getting paid card', () => {
		const notConnected = jsonResponse({
			status: 'not_connected',
			cardPaymentsStatus: 'inactive',
			payoutsStatus: 'inactive',
			requirementsDue: []
		});
		const ownerWords =
			'Clients cannot pay you by card yet. To take card payments, connect Stripe. It takes about fifteen minutes, and then Stripe reviews your details. If you collect payment yourself, you do not need Stripe.';
		const ownerWordsWithStripe =
			'Clients cannot pay you by card yet. To take card payments, connect Stripe. It takes about fifteen minutes, and then Stripe reviews your details.';
		const adminWords = 'Clients cannot pay this Practice by card yet. A Practice Owner has to connect Stripe.';

		function setupCard(overrides: Record<string, Response>, roles = ['owner']) {
			return setup({ roles, overrides: { connect: notConnected, ...overrides } });
		}

		it('asks an Owner with no Stripe account and no billing mode to set up card payments', async () => {
			await setupCard({});

			await expect.element(testPage.getByText(ownerWords, { exact: true })).toBeVisible();
			await expect
				.element(testPage.getByRole('link', { name: 'Set up card payments' }))
				.toHaveAttribute('href', `/practices/${practiceId}/settings/payments`);
			expect(testPage.getByText('Not connected').elements()).toHaveLength(0);
		});

		it('leaves out the sentence about collecting payment herself once the mode is Stripe', async () => {
			await setupCard({ 'billing-mode': jsonResponse({ billingMode: 'stripe' }) });

			await expect.element(testPage.getByText(ownerWordsWithStripe, { exact: true })).toBeVisible();
			expect(testPage.getByText(/collect payment yourself/).elements()).toHaveLength(0);
		});

		it('tells an Admin, who cannot connect Stripe, who can', async () => {
			await setupCard({}, ['admin']);

			await expect.element(testPage.getByText(adminWords, { exact: true })).toBeVisible();
			await expect
				.element(testPage.getByRole('link', { name: 'Getting paid' }))
				.toHaveAttribute('href', `/practices/${practiceId}/settings/payments`);
			expect(testPage.getByText('Not connected').elements()).toHaveLength(0);
		});

		it('is shown when the billing mode cannot be loaded', async () => {
			await setupCard({ 'billing-mode': refusal('nope') });

			await expect.element(testPage.getByText(ownerWords, { exact: true })).toBeVisible();
		});

		it.each(['not_connected', 'onboarding_incomplete', 'pending', 'payouts_restricted', 'active'])(
			'is not drawn for a Practice that bills by hand, whatever Stripe says (%s)',
			async (status) => {
				await setup({
					overrides: {
						'billing-mode': jsonResponse({ billingMode: 'by_hand' }),
						connect: jsonResponse({
							status,
							cardPaymentsStatus: 'inactive',
							payoutsStatus: 'inactive',
							requirementsDue: []
						})
					}
				});

				// The blocks have drawn: another of them is the proof the page
				// is loaded, so the absence below is not just a slow render.
				await expect.element(testPage.getByRole('heading', { name: 'Your people' })).toBeVisible();
				expect(testPage.getByRole('heading', { name: 'Getting paid' }).elements()).toHaveLength(0);
			}
		);

		it.each(['onboarding_incomplete', 'pending', 'payouts_restricted', 'active'] as const)(
			'keeps its Badge for %s, in the words the Getting paid screen shares',
			async (status) => {
				await setup({
					overrides: {
						connect: jsonResponse({
							status,
							cardPaymentsStatus: 'inactive',
							payoutsStatus: 'inactive',
							// An active account is drawn only while Stripe wants
							// something more (#2228).
							requirementsDue: status === 'active' ? ['individual.dob'] : []
						})
					}
				});

				await expect
					.element(testPage.getByText(CONNECT_STATUS_BADGES[status].label, { exact: true }))
					.toBeVisible();
			}
		);

		it('draws no Getting paid card on the empty Practice', async () => {
			await setup({ clients: [], overrides: { connect: notConnected } });

			await expect.element(testPage.getByRole('link', { name: 'Add your first Client' })).toBeVisible();
			expect(testPage.getByRole('heading', { name: 'Getting paid' }).elements()).toHaveLength(0);
		});
	});

	// #1533: the notice that recommends a second factor.
	describe('the second-factor recommendation', () => {
		const closePath = `/api/practices/${practiceId}/second-factor-recommendation/close`;

		it('is shown to an Owner with no second factor when the BFF recommends it', async () => {
			await setup({ secondFactor: false });

			await expect.element(notice()).toBeVisible();
			await expect
				.element(testPage.getByRole('link', { name: 'Set up two-factor authentication' }))
				.toHaveAttribute('href', `/mfa/enroll?returnTo=${encodeURIComponent(`/practices/${practiceId}`)}`);
		});

		it('is not shown when the BFF does not recommend it', async () => {
			await setup({
				secondFactor: false,
				overrides: { 'second-factor-recommendation': jsonResponse({ recommended: false }) }
			});

			await expect.element(testPage.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
			expect(notice().elements()).toHaveLength(0);
		});

		it.each([
			['an Owner with a second factor', ['owner'], true],
			['an Admin', ['admin'], false],
			['a Doula', ['doula'], false]
		])('is not shown to %s', async (_name, roles, secondFactor) => {
			await setup({ roles, secondFactor });

			await expect.element(testPage.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
			expect(notice().elements()).toHaveLength(0);
		});

		it('is not shown on the empty Practice', async () => {
			await setup({ secondFactor: false, clients: [] });

			await expect.element(testPage.getByRole('link', { name: 'Add your first Client' })).toBeVisible();
			expect(notice().elements()).toHaveLength(0);
		});

		it('closes, records the close, and leaves the rest of the page', async () => {
			await setup({ secondFactor: false });
			const answer = apiFetchWithSession.getMockImplementation()!;
			apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) =>
				path === closePath ? Promise.resolve(new Response(undefined, { status: 204 })) : answer(path, init)
			);

			await testPage.getByRole('button', { name: 'Close' }).click();

			await expect.element(notice()).not.toBeInTheDocument();
			expect(apiFetchWithSession).toHaveBeenCalledWith(closePath, { method: 'POST' });
			await expect.element(testPage.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
		});
	});

	it('shows a Doula her Offers and none of the Owner blocks', async () => {
		// A Doula is exactly the fixture's own happy path (see the comment
		// above `pageState`), so this is the one test in the file that reads
		// its content straight from the fixture instead of `setup()`'s own.
		apiFetchWithSession.mockImplementation(toApiResponder(fixture));
		await render(Page, {});

		await expect.element(testPage.getByRole('button', { name: 'Accept' })).toBeVisible();
		expect(testPage.getByRole('heading', { name: 'Your people' }).elements()).toHaveLength(0);
		expect(testPage.getByRole('heading', { name: 'Credits' }).elements()).toHaveLength(0);
	});

	/*
	 * The other half of the same pair, and the one guard the continuum
	 * sweep cannot be (#928). The sweep mounts `asOwner` and measures it,
	 * but `block()` in `practiceLanding.ts` swallows a thrown `respond`
	 * into "Could not load ..." -- so a fixture that stopped answering one
	 * of the Owner's reads would draw fewer blocks and stay green there.
	 * This asserts the fixture's own answers actually draw every one of
	 * them (#2228: the three that ask something of her).
	 */
	it('draws every Owner block from the fixture that sweeps her', async () => {
		Object.assign(pageState, toPageState({ ...fixture, ...asOwner }));
		apiFetchWithSession.mockImplementation(toApiResponder(fixture));
		await render(Page, {});

		await expect.element(testPage.getByRole('heading', { name: 'Your people' })).toBeVisible();
		await expect.element(testPage.getByText('4 invitations expired')).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: 'Who is free tonight' })).toBeVisible();
		await expect.element(testPage.getByText('30+ waiting')).toBeVisible();
		await expect.element(testPage.getByText('Onboarding incomplete')).toBeVisible();
		await expect
			.element(testPage.getByText('Stripe is waiting on 3 more details.'))
			.toBeVisible();
	});

	/*
	 * The third subject, and the same guard for it (#1621). The sweep mounts
	 * `asOwnerWithNoClient` and measures it, but it cannot tell an empty
	 * Practice from a populated one: the two fit, so a variant that drew
	 * the populated hub under the empty Practice's name would stay green
	 * there. This asserts which tree the fixture's own answers draw.
	 *
	 * The realized fixture goes to `toApiResponder` as well as to
	 * `toPageState`. The Owner test above hands `fixture` to
	 * `toApiResponder`, which is correct there because `asOwner` inherits
	 * `respond`. This variant restates it, so the base's `respond` here
	 * would answer `/clients` with a Client and mount the populated hub.
	 */
	it('draws the empty Practice for an Owner with no Client from the fixture that sweeps her', async () => {
		const realized = { ...fixture, ...asOwnerWithNoClient };
		Object.assign(pageState, toPageState(realized));
		apiFetchWithSession.mockImplementation(toApiResponder(realized));
		await render(Page, {});

		await expect
			.element(testPage.getByRole('heading', { level: 1, name: 'Overview' }))
			.toBeVisible();
		await expect
			.element(
				testPage.getByText(
					"Nothing is here yet, because no Client is. Add one and this becomes the Client's Birth Plan, the Visits with the Client, and the Contract and Invoices between the Client and your Practice.",
					{ exact: true }
				)
			)
			.toBeVisible();
		// #1612: the fixture's Practice holds the signup bonus alone, so the
		// sentence is in its "Welcome credits" form, the longer of the two.
		await expect
			.element(
				testPage.getByText(
					'Adding a Client is free. Starting work with a Client uses 1 Credit, and this Practice has 3 Welcome credits.',
					{ exact: true }
				)
			)
			.toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Add your first Client' }))
			.toBeVisible();
		expect(testPage.getByRole('heading', { name: 'Offers awaiting your answer' }).elements()).toHaveLength(0);
		expect(testPage.getByRole('heading', { name: 'Your people' }).elements()).toHaveLength(0);
	});

	it('says so when a block fails, rather than letting it vanish', async () => {
		await setup({ overrides: { staff: refusal('nope') } });

		await expect.element(testPage.getByText('Could not load the roster just now.')).toBeVisible();
	});

	it('names doula work and offers one action on a Practice with no Clients', async () => {
		await setup({ clients: [], overrides: { 'consultation-requests': jsonResponse({ items: [], hasMore: false }) } });

		// #1599: the whole sentence, not a fragment of it. Signup gives a
		// solo Owner and an agency Owner the same three roles and nothing
		// asks her which she is before this screen, so the words must be
		// true for the two of them -- "your visits" was not, for an Owner
		// who attends no births.
		await expect
			.element(
				testPage.getByText(
					"Nothing is here yet, because no Client is. Add one and this becomes the Client's Birth Plan, the Visits with the Client, and the Contract and Invoices between the Client and your Practice.",
					{ exact: true }
				)
			)
			.toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Add your first Client' }))
			.toBeVisible();
		// #1609: a Practice with no Client record has nobody to search for,
		// so the one action opens the name question, and its Back comes here.
		await expect
			.element(testPage.getByRole('link', { name: 'Add your first Client' }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients/new?from=overview`);
		// The abandon point was a menu of administration. One action, not
		// eight (ADR-0048: the empty Practice asks for one act and nothing
		// else) -- and an action is a link or a button, so both are counted.
		expect(testPage.getByRole('link').elements()).toHaveLength(1);
		expect(testPage.getByRole('button').elements()).toHaveLength(0);
	});

	/*
	 * #2273: a contractor who holds neither Owner nor Admin originates
	 * nothing (ADR-0017), so the BFF refuses her a Client of her own. Her
	 * empty Overview says how work reaches her instead, offers no act she
	 * is refused, says nothing of the agency's Credits, and never hides
	 * an Offer that waits on her.
	 */
	const offerSentence = 'Work at this Practice reaches you as an Offer. Once you accept one, your work with the Client is here.';

	it('tells a contractor with no Client that work reaches her as an Offer, and offers no Client to add', async () => {
		await setup({
			roles: ['doula'],
			isContractor: true,
			clients: [],
			overrides: { offers: jsonResponse({ items: [] }) }
		});

		await expect.element(testPage.getByText(offerSentence, { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('You have no offers.')).toBeVisible();
		expect(testPage.getByRole('link', { name: 'Add your first Client' }).elements()).toHaveLength(0);
		expect(testPage.getByText(/Nothing is here yet/).elements()).toHaveLength(0);
		expect(testPage.getByText(/Credit/).elements()).toHaveLength(0);
		expect(testPage.getByText(/your Practice/).elements()).toHaveLength(0);
	});

	it('shows a contractor with no Client her open Offer, with Accept and Decline', async () => {
		await setup({ roles: ['doula'], isContractor: true, clients: [] });

		await expect.element(testPage.getByText(offerSentence, { exact: true })).toBeVisible();
		await expect
			.element(testPage.getByRole('heading', { level: 2, name: 'Offers awaiting your answer' }))
			.toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Accept' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Decline' })).toBeVisible();
	});

	it('draws the contractor empty Overview from the fixture that sweeps her', async () => {
		const realized = { ...fixture, ...asContractorWithNoClient };
		Object.assign(pageState, toPageState(realized));
		apiFetchWithSession.mockImplementation(toApiResponder(realized));
		await render(Page, {});

		await expect.element(testPage.getByText(offerSentence, { exact: true })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Accept' })).toBeVisible();
		expect(testPage.getByRole('link', { name: 'Add your first Client' }).elements()).toHaveLength(0);
	});

	/*
	 * #1612: what uses a Credit, and how many the Practice has, said at the
	 * start point -- its own paragraph below the words and before the one
	 * link. The balance is the one on the ledger at that moment.
	 */
	const costSentence = 'Adding a Client is free. Starting work with a Client uses 1 Credit, and this Practice has';
	const noNumberSentence = "Adding a Client is free. Starting work with a Client uses 1 of the Practice's Credits.";

	it('tells an Owner on an empty Practice what uses a Credit, and how many the Practice has', async () => {
		// `setup()`'s balance has no signup bonus on its ledger, so it reads
		// "N Credits", the form for a founding grant or a purchase.
		await setup({ clients: [] });

		const sentence = testPage.getByText(`${costSentence} 12 Credits.`, { exact: true });
		await expect.element(sentence).toBeVisible();
		// Its own paragraph, after the words and before the link, and not
		// a live region: it is a fact on the page, not an announcement.
		// The DOM is read here because the order of siblings and the absence
		// of a live region have no accessible query of their own.
		const paragraph = sentence.element();
		expect(paragraph.tagName).toBe('P');
		expect(paragraph.previousElementSibling?.textContent).toContain('Nothing is here yet');
		expect(paragraph.nextElementSibling?.textContent?.trim()).toBe('Add your first Client');
		expect(paragraph.closest('[aria-live], [role="status"], [role="alert"]')).toBeNull();
		// No price: the Credits screen is the one place that says one (#285).
		expect(testPage.getByText(/costs|\$/).elements()).toHaveLength(0);
	});

	// #290, moved from signup by #2049: the person who set the Practice up
	// holds every role, and is told so on its first screen.
	const everyRole =
		'You hold every role — Owner, Admin and Doula. Anyone you invite holds only the roles you choose.';

	it('tells the person who holds every role so, first, on the empty Practice', async () => {
		await setup({ roles: ['owner', 'admin', 'doula'], clients: [] });

		const sentence = testPage.getByText(everyRole, { exact: true });
		await expect.element(sentence).toBeVisible();
		expect(sentence.element().nextElementSibling?.textContent).toContain('Nothing is here yet');
	});

	it('says nothing about roles to a person who holds only some', async () => {
		await setup({ roles: ['owner'], clients: [] });

		await expect.element(testPage.getByText(/Nothing is here yet/)).toBeVisible();
		expect(testPage.getByText(everyRole).elements()).toHaveLength(0);
	});

	it('gives an Admin the same sentence', async () => {
		await setup({ roles: ['admin'], clients: [] });

		await expect.element(testPage.getByText(`${costSentence} 12 Credits.`, { exact: true })).toBeVisible();
	});

	it('says one Credit in the singular', async () => {
		await setup({
			clients: [],
			overrides: { billing: jsonResponse({ balance: 1, ledger: { items: [], hasMore: false } }) }
		});

		await expect.element(testPage.getByText(`${costSentence} 1 Credit.`, { exact: true })).toBeVisible();
	});

	it('gives a Doula, who cannot read the balance, the sentence with no number', async () => {
		await setup({ roles: ['doula'], clients: [] });

		await expect.element(testPage.getByText(noNumberSentence, { exact: true })).toBeVisible();
		expect(testPage.getByText(costSentence).elements()).toHaveLength(0);
	});

	it('leaves the balance out, and the link working, where the balance cannot be loaded', async () => {
		await setup({
			clients: [],
			overrides: { billing: refusal('nope'), 'consultation-requests': jsonResponse({ items: [], hasMore: false }) }
		});

		await expect.element(testPage.getByText(noNumberSentence, { exact: true })).toBeVisible();
		expect(testPage.getByText(costSentence).elements()).toHaveLength(0);
		// The empty Practice keeps one action, and says nothing of a failed
		// read: no block that would say so is drawn here.
		expect(testPage.getByText(/Could not load/).elements()).toHaveLength(0);
		await expect
			.element(testPage.getByRole('link', { name: 'Add your first Client' }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients/new?from=overview`);
		expect(testPage.getByRole('link').elements()).toHaveLength(1);
	});

	it('reserves the page while it loads, rather than flashing empty', async () => {
		apiFetchWithSession.mockReturnValue(new Promise(() => {}));
		await render(Page, {});

		await expect
			.element(testPage.getByRole('status', { name: 'Loading your Practice' }))
			.toBeVisible();
	});

	it('surfaces a failure of the critical path in place', async () => {
		await setup({ overrides: { offers: refusal('your session has expired') } });

		await expect.element(testPage.getByText('your session has expired')).toBeVisible();
	});

	// #486 AC1/AC3: the practice-wide feed, low on the page, rendered
	// through OverviewHub's own `feed` slot as the day-grouped log (#3058).
	it('renders the practice-wide activity feed low on the page', async () => {
		await testPage.viewport(1440, 900);
		await setup({
			overrides: {
				activity: jsonResponse({
					items: [
						{
							subjectKind: 'engagement',
							subjectId: 'e1',
							subjectName: 'Amara',
							action: 'invoice_raised',
							actorKind: 'staff',
							actorName: 'Mark Goho',
							createdAt: new Date().toISOString()
						}
					],
					hasMore: false
				})
			}
		});

		await expect.element(testPage.getByRole('heading', { name: 'Recent activity' })).toBeVisible();
		await expect.element(testPage.getByText('Invoice created for Amara')).toBeVisible();
		await expect.element(testPage.getByText('Mark Goho', { exact: true })).toBeVisible();
	});

	// #2006: the Overview shows the newest few rows and sends the reader to
	// the whole ledger for the rest, at every width -- at 390px the whole
	// first page stacked into 6,250px of rows.
	it('shows the newest eight rows and links to the whole ledger', async () => {
		await testPage.viewport(1440, 900);
		const items = Array.from({ length: 12 }, (_, index) => ({
			subjectKind: 'engagement',
			subjectId: `e${index}`,
			subjectName: `Client ${index + 1}`,
			action: 'visit_logged',
			actorKind: 'staff',
			actorName: 'Mark Goho',
			createdAt: new Date().toISOString()
		}));
		await setup({ overrides: { activity: jsonResponse({ items, hasMore: true, nextCursor: 'c1' }) } });

		await expect.element(testPage.getByText('Visit added for Client 8', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Visit added for Client 9', { exact: true })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('button', { name: /load more/i })).not.toBeInTheDocument();
		await expect
			.element(testPage.getByRole('link', { name: 'See all activity' }))
			.toHaveAttribute('href', `/practices/${practiceId}/activity`);
	});

	it('says so when the activity feed cannot be read', async () => {
		await setup({ overrides: { activity: refusal('nope') } });

		await expect.element(testPage.getByText('nope')).toBeVisible();
	});

	it('shows the empty-feed message when there is no activity yet', async () => {
		await testPage.viewport(1440, 900);
		await setup();

		await expect.element(testPage.getByText('Nothing has happened yet.')).toBeVisible();
	});

	it('still registers this device for push once it has landed', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { name: 'Your people' })).toBeVisible();
		expect(registerPushSubscription).toHaveBeenCalledWith(
			`/api/practices/${practiceId}/push-subscriptions`,
			apiFetch
		);
	});
});

/*
 * #2245, the Staff sibling of #2218: each list started as an empty array
 * and drew its empty line until its read answered, so the Overview said
 * nothing had happened and nobody was waiting while both were still on
 * the wire. The page holds its loading state until both lists have
 * answered, so neither empty line paints before the data does and no row
 * arriving later moves the cards under it (ADR-0020). A read that fails
 * says so in place of the list, never with the empty line under it.
 */
const NOTHING_HAPPENED = 'Nothing has happened yet.';
const NOBODY_WAITING = 'Nobody is waiting on a reply.';

function heldOpen(): { read: Promise<Response>; answer: (response: Response) => void } {
	const { promise, resolve } = Promise.withResolvers<Response>();
	return { read: promise, answer: resolve };
}

function loadingStatus() {
	return testPage.getByRole('status', { name: 'Loading your Practice' });
}

describe('the Practice landing page while its lists are loading (#2245)', () => {
	it('holds Recent activity until its read answers, then shows the rows', async () => {
		await testPage.viewport(1440, 900);
		const activity = heldOpen();
		await setup({ overrides: { activity: activity.read } });

		await expect.element(loadingStatus()).toBeVisible();
		expect(testPage.getByText(NOTHING_HAPPENED).elements()).toHaveLength(0);
		expect(testPage.getByText(NOBODY_WAITING).elements()).toHaveLength(0);

		activity.answer(
			jsonResponse({
				items: [
					{
						subjectKind: 'engagement',
						subjectId: 'e1',
						subjectName: 'Amara',
						action: 'invoice_raised',
						actorKind: 'staff',
						actorName: 'Mark Goho',
						createdAt: new Date().toISOString()
					}
				],
				hasMore: false
			})
		);

		await expect.element(testPage.getByText('Invoice created for Amara')).toBeVisible();
		expect(loadingStatus().elements()).toHaveLength(0);
	});

	it('holds Clients waiting on a reply until its read answers, then shows who is waiting', async () => {
		await testPage.viewport(1440, 900);
		const waiting = heldOpen();
		await setup({ overrides: { 'awaiting-reply': waiting.read } });

		await expect.element(loadingStatus()).toBeVisible();
		expect(testPage.getByText(NOBODY_WAITING).elements()).toHaveLength(0);
		expect(testPage.getByText(NOTHING_HAPPENED).elements()).toHaveLength(0);

		waiting.answer(
			jsonResponse({
				items: [{ engagementId: 'engagement-9', clientName: 'Priya', lastMessageAt: new Date().toISOString() }],
				hasMore: false
			})
		);

		await expect
			.element(testPage.getByRole('link', { name: 'Priya' }))
			.toHaveAttribute('href', `/practices/${practiceId}/engagements/engagement-9`);
		expect(loadingStatus().elements()).toHaveLength(0);
	});

	it('says the activity read failed, and not that nothing has happened', async () => {
		await testPage.viewport(1440, 900);
		await setup({ overrides: { activity: refusal('The activity could not be read.') } });

		await expect.element(testPage.getByText('The activity could not be read.')).toBeVisible();
		expect(testPage.getByText(NOTHING_HAPPENED).elements()).toHaveLength(0);
	});

	it('says the waiting read failed, and not that nobody is waiting', async () => {
		await testPage.viewport(1440, 900);
		await setup({ overrides: { 'awaiting-reply': refusal('Who is waiting could not be read.') } });

		await expect.element(testPage.getByText('Who is waiting could not be read.')).toBeVisible();
		expect(testPage.getByText(NOBODY_WAITING).elements()).toHaveLength(0);
	});
});

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

describe('the zone line on the Overview (#2864)', () => {
	inReaderZone('Asia/Tokyo');

	const ZONE_NOTE = "Times are in this Practice's time zone, Eastern Time.";
	const waiting = (lastMessageAt: string) =>
		jsonResponse({ items: [{ engagementId: 'engagement-9', clientName: 'Priya', lastMessageAt }], hasMore: false });
	const noOffers = jsonResponse({ items: [] });

	it('says nothing to a reader in another zone while every time is "just now" or "2 hours ago"', async () => {
		await setup({
			timezone: 'America/New_York',
			overrides: { offers: noOffers, 'awaiting-reply': waiting(hoursAgo(2)) }
		});

		await expect.element(testPage.getByRole('link', { name: 'Priya' })).toBeVisible();
		await expect.element(testPage.getByText('2 hours ago').first()).toBeVisible();
		expect(testPage.getByText(/time zone/).elements()).toHaveLength(0);
	});

	it('says the zone once a time on the screen is a clock time', async () => {
		await setup({
			timezone: 'America/New_York',
			overrides: { offers: noOffers, 'awaiting-reply': waiting(hoursAgo(72)) }
		});

		await expect.element(testPage.getByText(ZONE_NOTE)).toBeVisible();
	});

	it('says the zone while an Offer awaits an answer, which names the minute it was sent', async () => {
		await setup({ timezone: 'America/New_York', overrides: { 'awaiting-reply': waiting(hoursAgo(2)) } });

		await expect.element(testPage.getByText(ZONE_NOTE)).toBeVisible();
	});

	it('says the zone for a recent activity row that is days old', async () => {
		await setup({
			timezone: 'America/New_York',
			overrides: {
				offers: noOffers,
				activity: jsonResponse({
					items: [
						{
							subjectKind: 'engagement',
							subjectId: 'e1',
							subjectName: 'Amara',
							action: 'invoice_raised',
							actorKind: 'staff',
							actorName: 'Mark Goho',
							createdAt: hoursAgo(72)
						}
					],
					hasMore: false
				})
			}
		});

		await expect.element(testPage.getByText(ZONE_NOTE)).toBeVisible();
	});

	it('says nothing to a reader in the Practice’s own zone', async () => {
		await setup({ timezone: 'Asia/Tokyo', overrides: { offers: noOffers, 'awaiting-reply': waiting(hoursAgo(72)) } });

		await expect.element(testPage.getByRole('link', { name: 'Priya' })).toBeVisible();
		expect(testPage.getByText(/time zone/).elements()).toHaveLength(0);
	});
});
