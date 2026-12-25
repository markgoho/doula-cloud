import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import { jsonResponse } from '#lib/testResponse.js';
import { heldReadState } from '#lib/heldReads.svelte.js';
import Page from './+page.svelte';
// The Skeleton reserves a line of body copy with `var(--text-body-size)`,
// so without the tokens it draws at zero height and reserves nothing --
// the very thing ADR-0020 asks it to do. The real app loads these in the
// root layout.
import '#lib/styles/app.css';
import { toPageState } from '../../routeFixture.js';
import {
	familyPicks,
	fixture,
	practiceName,
	tonightRoster
} from './page.fixture.js';
import { offers } from './offers/openOffer.fixture.js';
import { pageState } from '#testing/routePage.js';
import { inReaderZone } from '#lib/testZone.js';
import { cantDoRequest, onCallPanel } from './engagements/[engagementId]/page.fixture.js';
import { defined } from '#testing/defined.js';
import { apiFetchWithSession, apiFetch } from '#testing/apiMock.js';
import { installPushDevice, removePushDevice } from '#testing/pushDevice.js';
import { REGISTER_WITHIN_MS } from '#lib/staffPush.js';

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
vi.mock('$app/navigation', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

// jscpd:ignore-start -- the module mocks every route spec installs for #lib/api.js
vi.mock('./CoverGap.svelte', () => import('#testing/CoverGapStub.svelte'));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
// jscpd:ignore-end

const registerPushSubscription = vi.hoisted(() => vi.fn());
const isHomeScreenRequiredForPush = vi.hoisted(() => vi.fn(() => false));
vi.mock('#lib/pushRegistration.js', () => ({
	registerPushSubscription,
	requestPushPermission: vi.fn(),
	turnOnPushSubscription: vi.fn(),
	unregisterPushSubscription: vi.fn(),
	isHomeScreenRequiredForPush,
	practicePushSubscriptionsPath: (practiceId: string) =>
		`/api/practices/${practiceId}/push-subscriptions`
}));

function refusal(body: string): Response {
	return jsonResponse(body, 403);
}

const { practiceId } = fixture.params;

const noBillingNeeds = { tasks: [], rejections: [], dates: [], checks: [], charges: [] };
const noneWaiting = { total: 0, datedCount: 0, undatedCount: 0, items: [], hasMore: false };

interface SetupOptions {
	roles?: string[];
	clients?: unknown[];
	// A Promise holds that read open until the test settles it (#2245).
	overrides?: Record<string, Response | Promise<Response>>;
	secondFactor?: boolean;
	isContractor?: boolean;
	hasMultipleDoulas?: boolean;
	hasOtherStaff?: boolean;
	timezone?: string;
	staffId?: string;
}

// An Owner who is also a Doula, the founder of a small agency and the
// demo's Renata: the session that draws every block the hub has.
async function setup({
	roles = ['owner', 'doula'],
	clients = [{ clientId: 'c1' }],
	overrides = {},
	secondFactor,
	isContractor = false,
	hasMultipleDoulas,
	hasOtherStaff,
	timezone = 'America/New_York',
	staffId = 'staff-1'
}: SetupOptions = {}) {
	// The Membership (roles, practiceName) comes off page.data.session
	// (#835), not a fetch this mock has to answer.
	pageState.data = { session: { practiceId, practiceName, roles, isContractor, hasMultipleDoulas, secondFactor, timezone, hasOtherStaff, staffId, flags: ['medicaid-billing'] } };
	const answers: Record<string, Response | Promise<Response>> = {
		// Before `offers`: its path holds `/offers` (#2508).
		'no-doula-yet': jsonResponse({ items: [], hasMore: false }),
		'family-picks-waiting': jsonResponse({ items: [], hasMore: false }),
		'cant-do-requests': jsonResponse({ items: [] }),
		'cant-do': jsonResponse({ canAsk: false, requests: [] }),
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
		// jscpd:ignore-start -- the same two Request inboxes the loader's own spec answers
		'consultation-requests': jsonResponse({ items: [consultation], hasMore: false }),
		'engagement-requests': jsonResponse({
			items: [{ requestId: 'request-1' }, { requestId: 'request-2' }],
			hasMore: false
		}),
		// jscpd:ignore-end
		'awaiting-reply': jsonResponse({ items: [], hasMore: false }),
		invoices: fixture.respond!('/api/practices/practice-1/invoices'),
		contracts: fixture.respond!('/api/practices/practice-1/contracts'),
		visits: fixture.respond!('/api/practices/practice-1/visits?from=x'),
		'my-engagement-requests': jsonResponse({ items: [], hasMore: false }),
		'on-call': jsonResponse(tonightRoster),
		...overrides
	};

	apiFetchWithSession.mockImplementation(async (path: string) => {
		if (/\/engagements\/[^/]+\/on-call/.test(path)) return jsonResponse(onCallPanel);
		const key = Object.keys(answers).find((name) =>
			name === 'connect' ? path.includes('/payments/connect') : path.includes(`/${name}`)
		);
		const answer = await answers[key!];
		return defined(answer).clone();
	});

	await render(Page, {});
}


function needsYou() {
	return testPage.getByRole('region', { name: 'Needs you' });
}

function row(name: string, status: string) {
	return testPage.getByRole('link', { name: `${name} ${status}`, exact: false });
}

const firstRun = {
	clients: jsonResponse({ records: 0 }),
	'consultation-requests': jsonResponse({ items: [], hasMore: false })
};

async function choose(name: string, status: string, overrides: Record<string, Response> = {}, options: SetupOptions = {}) {
	await testPage.viewport(1440, 900);
	await setup({ ...options, overrides });
	const more = testPage.getByRole('button', { name: /^Show \d+ more$/ });
	await expect.element(needsYou()).toBeVisible();
	if (more.elements().length > 0) await more.click();
	await row(name, status).click();
}

	function answerOffers(decisions: Record<string, object>, left: unknown[] = []) {
		const reads = apiFetchWithSession.getMockImplementation()!;
		apiFetchWithSession.mockClear();
		apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
			if (init?.method === 'POST') {
				const offerId = path.split('/').at(-2)!;
				return Promise.resolve(jsonResponse({ offerId, ...decisions[offerId] }));
			}
			return path.endsWith('/offers') ? Promise.resolve(jsonResponse({ items: left })) : reads(path, init);
		});
	}

	async function expectOfferReread() {
		await vi.waitFor(() => expect(apiFetchWithSession.mock.calls.some(([path]) => String(path).endsWith('/offers'))).toBe(true));
	}

	async function decline() {
		await testPage.getByRole('button', { name: 'Decline' }).click();
		await testPage.getByRole('button', { name: 'Decline offer' }).click();
	}

	async function chooseAndRefuseReply(refusalBody: object) {
		await choose('Dana Lead', 'Consultation request', lead);
		const before = apiFetchWithSession.getMockImplementation()!;
		apiFetchWithSession.mockImplementation((path: string) =>
			path.endsWith('/reply') ? Promise.resolve(Response.json(refusalBody, { status: 409 })) : before(path)
		);
		await testPage.getByRole('button', { name: 'Mark as replied' }).click();
	}

	function answerReminder(answer: Response) {
		const reads = apiFetchWithSession.getMockImplementation()!;
		apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) =>
			init?.method === 'POST' && path.endsWith('/remind') ? Promise.resolve(answer) : reads(path, init)
		);
	}

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

const consultation = {
	requestId: 'consultation-1',
	name: 'Wren Castellano',
	email: 'wren@example.org',
	receivedAt: '2026-12-01T10:00:00Z',
	deleteOn: '2027-03-01T10:00:00Z'
};

const picksWaiting = () => ({ 'family-picks-waiting': jsonResponse({ items: familyPicks, hasMore: false }) });

const lead = {
	'consultation-requests': jsonResponse({
		items: [{ requestId: 'consultation-2', name: 'Dana Lead', email: 'dana@example.org', phone: '585-555-0147', message: 'Due in March, first baby.', receivedAt: hoursAgo(4), deleteOn: '2027-03-01T00:00:00Z' }],
		hasMore: false
	})
};

const quiet = {
	invoices: jsonResponse({ items: [], hasMore: false }),
	contracts: jsonResponse({ items: [], hasMore: false }),
	offers: jsonResponse({ items: [] }),
	visits: jsonResponse({ items: [] }),
	'on-call': jsonResponse({ ...tonightRoster, windows: [], doulas: [] })
};

const awaitingOne =jsonResponse({
	items: [
		{ engagementId: 'engagement-9', clientId: 'client-9', clientName: 'Priya Natarajan', lastMessageAt: hoursAgo(3), newCount: 2 }
	],
	hasMore: false
});

beforeEach(() => {
	apiFetch.mockReset();
	apiFetchWithSession.mockReset();
	registerPushSubscription.mockReset();
	registerPushSubscription.mockResolvedValue(undefined);
	isHomeScreenRequiredForPush.mockReturnValue(false);
	Object.assign(pageState, toPageState(fixture));
	pageState.url = new URL('https://example.test/practices/practice-1');
});

describe('the Practice landing page', () => {
	it('is titled Overview', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
		expect(document.title).toBe('Overview — DoulaCloud');
	});

	it('registers this device where the browser already allows it', async () => {
		installPushDevice();
		await setup();

		await vi.waitFor(() => expect(registerPushSubscription).toHaveBeenCalledWith({ practiceId }, expect.any(Function), REGISTER_WITHIN_MS));
		removePushDevice();
	});

	it('leaves the permission question to Your account', async () => {
		const notification = installPushDevice({ permission: 'default' });
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
		await new Promise<void>((done) => {
			setTimeout(done, 100);
		});
		expect(registerPushSubscription).not.toHaveBeenCalled();
		expect(notification.requestPermission).not.toHaveBeenCalled();
		removePushDevice();
	});

	it('offers notifications under what needs the reader', async () => {
		installPushDevice({ permission: 'default' });
		await setup();

		const offer = testPage.getByRole('region', { name: 'Notifications' });
		await expect.element(offer).toBeVisible();
		await expect.element(offer.getByText('New messages from your Clients and Clients with no Doula')).toBeVisible();
		const follows = needsYou().element().compareDocumentPosition(offer.element()) & Node.DOCUMENT_POSITION_FOLLOWING;
		expect(follows).toBeTruthy();
		removePushDevice();
	});

	it.each([
		['with no care yet', { roles: ['doula'], overrides: quiet }, 'Nothing needs you.'],
		['with no Client', { clients: [], overrides: firstRun }, 'Adding a Client'],
		['with no Client and a Consultation Request', { clients: [], overrides: { clients: jsonResponse({ records: 0 }) } }, 'Needs you']
	])('offers no notifications on an Overview %s', async (_, options, shown) => {
		installPushDevice({ permission: 'default' });
		await setup(options);

		await expect.element(testPage.getByText(shown).first()).toBeVisible();
		await new Promise<void>((done) => {
			setTimeout(done, 100);
		});
		await expect.element(testPage.getByRole('region', { name: 'Notifications' })).not.toBeInTheDocument();
		removePushDevice();
	});

	it('lists each thing that needs her as its own row, most pressing first', async () => {
		await setup({ overrides: { 'awaiting-reply': awaitingOne } });

		await expect.element(needsYou()).toBeVisible();
		await expect.element(row('Priya Natarajan', '2 new messages')).toBeVisible();
		await expect.element(row('Anne-Marie Ochieng-Whitfield', '339 days overdue')).toBeVisible();
		await testPage.getByRole('button', { name: /^Show \d+ more$/ }).click();
		await expect.element(row('Renata Chiamaka Okonkwo-Adeyemi', 'Contract unsigned')).toBeVisible();
		await expect.element(row('Card payments', '1 detail for Stripe')).toBeVisible();
	});

	it('shows the first row in the panel and a chosen row\'s own facts when it is chosen', async () => {
		await setup({ overrides: { 'awaiting-reply': awaitingOne } });
		await testPage.viewport(1440, 900);

		await row('Anne-Marie Ochieng-Whitfield', '339 days overdue').click();

		await expect.element(testPage.getByRole('link', { name: 'Open record' })).toBeVisible();
		await expect.element(testPage.getByText('$15,000.00', { exact: false }).first()).toBeVisible();
	});

	it('says nothing needs her, with no Activity section, and never reads the activity', async () => {
		await testPage.viewport(1440, 900);
		await setup({ roles: ['doula'], overrides: { ...quiet } });

		await expect.element(testPage.getByText('Nothing needs you.')).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: 'Activity' })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('link', { name: 'See all activity' })).not.toBeInTheDocument();
		expect(apiFetchWithSession.mock.calls.some(([path]) => String(path).includes('/activity'))).toBe(false);
	});

	it('says a read failed instead of hiding it', async () => {
		await setup({ overrides: { 'awaiting-reply': refusal("Who is waiting couldn't be read.") } });

		await expect.element(testPage.getByText("Some of what needs you couldn't load.")).toBeVisible();
	});

	it('says the roster read failed', async () => {
		await setup({ overrides: { 'on-call': refusal('No roster.') } });

		await expect.element(testPage.getByText("Some of what needs you couldn't load.")).toBeVisible();
	});

	it('shows the first eight rows and the rest behind a button', async () => {
		await setup({
			overrides: {
				invoices: jsonResponse({
					items: Array.from({ length: 12 }, (_, index) => ({
						id: `invoice-${index}`,
						engagementId: 'engagement-1',
						clientId: `client-${index}`,
						clientName: `Client ${index}`,
						reference: `INV-${index}`,
						amountCents: 1000,
						raisedOn: '2026-06-01',
						dueOn: '2026-06-15',
						daysOverdue: 30 - index
					})),
					hasMore: false
				})
			}
		});

		await expect.element(testPage.getByRole('button', { name: /^Show \d+ more$/ })).toBeVisible();
		await testPage.getByRole('button', { name: /^Show \d+ more$/ }).click();
		expect(testPage.getByRole('button', { name: /^Show \d+ more$/ }).elements()).toHaveLength(0);
		await expect.element(row('Client 11', '19 days overdue')).toBeVisible();
	});

	it('loads more waiting Clients when more wait than one page holds', async () => {
		let page = 0;
		await setup({
			overrides: {
				'awaiting-reply': jsonResponse({
					items: [{ engagementId: 'engagement-1', clientId: 'client-1', clientName: 'First Waiter', lastMessageAt: hoursAgo(5), newCount: 1 }],
					hasMore: true,
					nextCursor: 'next'
				})
			}
		});
		const reads = apiFetchWithSession.getMockImplementation()!;
		apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
			if (path.includes('awaiting-reply') && path.includes('cursor')) {
				page += 1;
				return Promise.resolve(
					jsonResponse({
						items: [{ engagementId: 'engagement-2', clientId: 'client-2', clientName: 'Second Waiter', lastMessageAt: hoursAgo(2), newCount: 4 }],
						hasMore: false
					})
				);
			}
			return reads(path, init);
		});
		await testPage.viewport(1440, 900);

		await testPage.getByRole('button', { name: 'Show more' }).click();
		const hidden = testPage.getByRole('button', { name: /^Show \d+ more$/ });
		if (hidden.elements().length > 0) await hidden.click();

		await expect.element(row('Second Waiter', '4 new messages')).toBeVisible();
		expect(page).toBe(1);
	});

	describe('rows below Needs you', () => {
		it('shows who is on call tonight, with the Doulas who are free in one row', async () => {
			await setup({ staffId: 'staff-9' });

			await expect.element(testPage.getByRole('heading', { name: 'Tonight' })).toBeVisible();
			await expect.element(testPage.getByRole('link', { name: /Rowan Petrosyan-Abernathy/ }).first()).toBeVisible();
			await expect.element(testPage.getByRole('link', { name: /Doulas free/ })).toBeVisible();
			await expect.element(testPage.getByRole('link', { name: /Doulas free.*Charlene Boateng-Okonkwo/ })).toBeVisible();
		});

		it('shows the reader as You, first, in Free (#3765)', async () => {
			await setup({ staffId: 'staff-2' });

			await expect.element(testPage.getByRole('link', { name: /Doulas free.*You/ })).toBeVisible();
			expect(testPage.getByText('Charlene Boateng-Okonkwo').elements()).toHaveLength(0);
		});

		it('lists each birth by its Client, after the gap, with the reader as You on it (#4352)', async () => {
			await setup({ staffId: 'staff-1' });

			const tonight = testPage.getByRole('region', { name: 'Tonight' });
			await expect.element(tonight.getByRole('link', { name: /^Quinn Estrada.*On call.*You/ })).toBeVisible();
			expect(tonight.getByText('Rowan Petrosyan-Abernathy').elements()).toHaveLength(0);
			const rows = tonight.getByRole('listitem').elements();
			expect(rows.map((item) => item.querySelector('.name')?.textContent)).toEqual([
				'Morgan Grier',
				'Anne-Marie Ochieng-Whitfield',
				'Quinn Estrada',
				'Doulas away',
				'Doulas free'
			]);
		});

		it('names both Doulas on one birth, though they share a name (#4352)', async () => {
			const [first, ...others] = tonightRoster.windows;
			const twins = [
				{ staffId: 'staff-1', name: 'Jo Park' },
				{ staffId: 'staff-2', name: 'Jo Park' }
			];
			await setup({
				staffId: 'staff-9',
				overrides: {
					'on-call': jsonResponse({
						...tonightRoster,
						windows: [{ ...first, tonight: { holders: twins, isNobody: false } }, ...others]
					})
				}
			});

			const tonight = testPage.getByRole('region', { name: 'Tonight' });
			await expect.element(tonight.getByRole('link', { name: /^Anne-Marie.*On call.*Jo Park.*Jo Park/ })).toBeVisible();
		});

		it('names the Doulas away in one row, the reader as You (#3765)', async () => {
			await setup({ staffId: 'staff-3' });

			const tonight = testPage.getByRole('region', { name: 'Tonight' });
			await expect.element(tonight.getByRole('link', { name: /^Doulas away.*You/ })).toBeVisible();
			expect(tonight.getByText('Marisol Terrazas').elements()).toHaveLength(0);
		});

		it.each([
			['an Owner, inside Tonight', { roles: ['owner', 'doula'] }, 'Tonight'],
			['an employed Doula', { roles: ['doula'] }, 'Needs you'],
			['a contractor', { roles: ['doula'], isContractor: true }, 'Needs you']
		])('says once that the reader covers tonight, to %s (#4357)', async (_, session, region) => {
			const [first] = tonightRoster.windows;
			const holders = [{ staffId: 'staff-1', name: 'Rowan Petrosyan-Abernathy', coveringFor: 'Joss Adeyemi' }];
			await setup({
				...session,
				overrides: {
					'on-call': jsonResponse({ ...tonightRoster, windows: [{ ...first, tonight: { holders, isNobody: false } }] })
				}
			});

			const link = testPage.getByRole('link', { name: /Anne-Marie.*Covering tonight, for Joss Adeyemi/ });
			await expect.element(testPage.getByRole('region', { name: region }).getByRole('link', { name: /Covering tonight/ })).toBeVisible();
			expect(testPage.getByRole('link', { name: /Anne-Marie.*Covering tonight/ }).elements()).toHaveLength(1);
			expect(testPage.getByRole('link', { name: /Anne-Marie.*On call/ }).elements()).toHaveLength(0);
			expect(testPage.getByRole('region', { name: 'On call now' }).elements()).toHaveLength(0);
			await link.click();
			await expect
				.element(testPage.getByRole('link', { name: 'Open record' }))
				.toHaveAttribute('href', `/practices/${practiceId}/engagements/engagement-1#on-call`);
		});

		it("answers a Doula's “I can't do this one” from the row (#4358)", async () => {
			const request = { ...cantDoRequest, createdAt: '2026-12-23T22:20:00Z' };
			await choose('Anne-Marie Ochieng-Whitfield', `${request.name} can't do this one`, {
				'cant-do-requests': jsonResponse({ items: [request] }),
				'cant-do': jsonResponse({ canAsk: false, requests: [request] })
			});

			await expect
				.element(testPage.getByRole('link', { name: 'Add a Doula' }))
				.toHaveAttribute('href', `/practices/${practiceId}/engagements/engagement-1#add-doula`);
			await expect
				.element(testPage.getByRole('link', { name: 'Open record' }))
				.toHaveAttribute('href', `/practices/${practiceId}/engagements/engagement-1`);

			const reads = apiFetchWithSession.getMockImplementation()!;
			apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) =>
				init?.method === 'POST' ? Promise.resolve(jsonResponse({ canAsk: false, requests: [] })) : reads(path, init)
			);
			await testPage.getByRole('button', { name: 'Keep on' }).click();

			await expect.element(testPage.getByText(`${request.name} is kept on`)).toBeVisible();
		});

		it('drops the row once an Owner takes their own request back (#4358)', async () => {
			const request = { ...cantDoRequest, isYours: true, canKeepOn: false };
			await choose('Anne-Marie Ochieng-Whitfield', "You said you can't do this one", {
				'cant-do-requests': jsonResponse({ items: [request] }),
				'cant-do': jsonResponse({ canAsk: false, requests: [request] })
			});
			const reads = apiFetchWithSession.getMockImplementation()!;
			apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) =>
				init?.method === 'DELETE' ? Promise.resolve(jsonResponse({ canAsk: true, requests: [] })) : reads(path, init)
			);

			await testPage.getByRole('button', { name: 'Take back' }).click();

			await expect.element(testPage.getByText('Taken back')).toBeVisible();
			await expect.element(row('Anne-Marie Ochieng-Whitfield', "You said you can't do this one")).not.toBeInTheDocument();
		});

		it('links a gap that has no need of its own to the birth’s record', async () => {
			const gap = tonightRoster.windows[2]!;
			await setup({
				overrides: {
					'on-call': jsonResponse({
						...tonightRoster,
						windows: [{ ...gap, uncovered: false, unstaffedDays: [] }]
					})
				}
			});

			await expect
				.element(testPage.getByRole('region', { name: 'Tonight' }).getByRole('link', { name: /^Morgan Grier.*Nobody on call/ }))
				.toHaveAttribute('href', `/practices/${practiceId}/engagements/engagement-3#on-call`);
		});

		it('folds the covered births after the sixth, never a gap, and focuses the first it adds (#4403)', async () => {
			const birth = defined(tonightRoster.windows[0]);
			const gap = defined(tonightRoster.windows[2]);
			const rowsOf = (from: typeof birth, name: string, length: number, tonight: typeof birth.tonight) =>
				Array.from({ length }, (_, index) => ({ ...from, engagementId: `${name}-${index}`, clientName: `${name} ${index}`, tonight }));
			const windows = [
				...rowsOf(birth, 'Client', 8, { holders: birth.tonight.holders, isNobody: false }),
				...rowsOf(gap, 'Gap', 7, { holders: [], isNobody: true })
			];
			await setup({ overrides: { 'on-call': jsonResponse({ ...tonightRoster, windows }) } });
			const tonight = testPage.getByRole('region', { name: 'Tonight' });

			await expect.element(tonight.getByRole('link', { name: /^Client 5/ })).toBeVisible();
			await expect.element(tonight.getByRole('link', { name: /^Gap 6/ })).toBeVisible();
			expect(tonight.getByRole('link', { name: /^Client 6/ }).elements()).toHaveLength(0);
			await expect.element(tonight.getByRole('listitem').first()).toHaveTextContent('Gap 0');

			await tonight.getByRole('button', { name: 'Show 2 more' }).click();

			await expect.element(tonight.getByRole('link', { name: /^Client 6/ })).toHaveFocus();
			await expect.element(tonight.getByRole('link', { name: /^Client 7/ })).toBeVisible();
			expect(tonight.getByRole('button', { name: /^Show \d+ more$/ }).elements()).toHaveLength(0);
		});

		it('names the birth nobody covers inside Tonight, first, and not in Needs you (#3765)', async () => {
			await setup();

			const gap = testPage.getByRole('link', { name: /Morgan Grier.*Nobody on call/ });
			await expect.element(gap).toBeVisible();
			expect(gap.elements()).toHaveLength(1);
			const tonight = testPage.getByRole('region', { name: 'Tonight' });
			await expect.element(tonight.getByRole('link', { name: /Morgan Grier/ })).toBeVisible();
			const rows = tonight.getByRole('listitem').elements();
			expect(rows[0]?.textContent).toContain('Morgan Grier');
			expect(testPage.getByRole('region', { name: 'Needs you' }).getByText('Morgan Grier').elements()).toHaveLength(0);
		});

		it('puts Tonight before Needs you for an Owner when someone is on call (#3765)', async () => {
			await setup();

			await expect.element(testPage.getByRole('heading', { name: 'Tonight' })).toBeVisible();
			const tonight = testPage.getByRole('heading', { name: 'Tonight' }).element();
			const needs = testPage.getByRole('heading', { name: 'Needs you' }).element();
			expect(tonight.compareDocumentPosition(needs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		});

		it('leads with Needs you on a quiet night (#3765)', async () => {
			const emptyNight = {
				...tonightRoster,
				windows: tonightRoster.windows.map((window) => ({ ...window, onCall: [], uncovered: false, tonight: { holders: [], isNobody: false } }))
			};
			await setup({ overrides: { 'on-call': jsonResponse(emptyNight) } });

			await expect.element(testPage.getByRole('heading', { name: 'Needs you' })).toBeVisible();
			await expect.element(testPage.getByRole('heading', { level: 2 }).first()).toHaveTextContent('Needs you');
		});

		it('draws no Practice money and asks for only her Contracts for a member who is only a Doula (#3761)', async () => {
			await setup({ roles: ['doula'] });

			await expect.element(testPage.getByRole('heading', { name: 'Visits' })).toBeVisible();
			expect(testPage.getByText(/overdue/).elements()).toHaveLength(0);
			const paths = apiFetchWithSession.mock.calls.map(([path]) => String(path));
			expect(paths.some((path) => path.includes('/invoices'))).toBe(false);
			expect(paths.some((path) => path.includes('/contracts?') && path.includes('mine=true'))).toBe(true);
		});

		it('names the births on call tonight when the Practice has one Doula', async () => {
			await setup({ roles: ['owner', 'doula'], hasOtherStaff: false, overrides: { 'on-call': jsonResponse({ ...tonightRoster, doulas: [tonightRoster.doulas[2]] }) } });

			await expect.element(testPage.getByRole('heading', { name: 'On call now' })).toBeVisible();
			await expect.element(testPage.getByRole('link', { name: /Quinn Estrada/ }).first()).toBeVisible();
		});

		it('lists only the births a Doula is on call for under On call now (#4503)', async () => {
			const [first] = tonightRoster.windows;
			const windowFor = (engagementId: string, clientName: string, staffId: string) => ({
				...first,
				engagementId,
				clientName,
				uncovered: false,
				tonight: { holders: [{ staffId, name: 'A Doula' }], isNobody: false }
			});
			await setup({
				roles: ['doula'],
				overrides: {
					'on-call': jsonResponse({
						...tonightRoster,
						windows: [windowFor('engagement-7', 'Held By Me', 'staff-1'), windowFor('engagement-8', 'Held By Another', 'staff-2')]
					})
				}
			});

			const onCall = testPage.getByRole('region', { name: 'On call now' });
			await expect.element(onCall.getByRole('link', { name: /Held By Me/ })).toBeVisible();
			expect(onCall.getByRole('link', { name: /Held By Another/ }).elements()).toHaveLength(0);
		});

		it('lists the Visits that still need a Doula', async () => {
			await setup({
				overrides: {
					waiting: jsonResponse({
						total: 5,
						datedCount: 3,
						undatedCount: 2,
						latestScheduledAt: '2026-12-20T15:00:00Z',
						items: [{ engagementId: 'engagement-4', clientName: 'Marisol Terrazas', undatedCount: 2 }],
						hasMore: false
					})
				}
			});

			await expect.element(testPage.getByRole('heading', { name: 'Needs a Doula' })).toBeVisible();
			await expect.element(testPage.getByRole('link', { name: 'Marisol Terrazas 2 Visits, no date' })).toBeVisible();
			await expect.element(testPage.getByRole('link', { name: /Schedule/ }).first()).toBeVisible();
		});

		it('lists the next Visits', async () => {
			await setup();

			await expect.element(testPage.getByRole('heading', { name: 'Visits' })).toBeVisible();
			await expect.element(testPage.getByRole('link', { name: /Anne-Marie Ochieng-Whitfield/ }).first()).toBeVisible();
		});

		it('lists the Doula\'s own Requests with their answer', async () => {
			await setup({
				roles: ['doula'],
				overrides: {
					'my-engagement-requests': jsonResponse({
						items: [
							{ requestId: 'r1', clientId: 'c1', clientName: 'Pending Client', kind: 'birth', state: 'pending', requestedAt: hoursAgo(5), isNew: false },
							{ requestId: 'r2', clientId: 'c2', clientName: 'Approved Client', kind: 'birth', state: 'approved', requestedAt: hoursAgo(5), decidedAt: '2026-12-02T15:00:00Z', isNew: true },
							{ requestId: 'r3', clientId: 'c3', clientName: 'Refused Client', kind: 'birth', state: 'refused', requestedAt: hoursAgo(5), decidedAt: '2026-12-09T15:00:00Z', isNew: true }
						],
						hasMore: false
					})
				}
			});

			await expect.element(testPage.getByRole('heading', { name: 'Your requests' })).toBeVisible();
			await expect.element(testPage.getByRole('link', { name: 'Pending Client Waiting' })).toBeVisible();
			await expect.element(testPage.getByRole('link', { name: /^Approved Client Approved Dec 2/ })).toBeVisible();
			await expect.element(testPage.getByRole('link', { name: /^Refused Client Declined Dec 9/ })).toBeVisible();
		});

		it('says her Requests could not be read', async () => {
			await setup({ roles: ['doula'], overrides: { 'my-engagement-requests': refusal("Your requests couldn't be read.") } });

			await expect.element(testPage.getByText("Your requests couldn't be read.")).toBeVisible();
		});
	});

	describe('the panel', () => {
		it('shows an Offer with Accept and Decline', async () => {
			await choose('P., Rochester, NY', 'Offer to answer');

			await expect.element(testPage.getByRole('button', { name: 'Accept' })).toBeVisible();
		});

		it('keeps the hub drawn when the re-read after answering an Offer fails', async () => {
			await choose('P., Rochester, NY', 'Offer to answer');
			const reads = apiFetchWithSession.getMockImplementation()!;
			apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
				if (init?.method === 'POST') {
					return Promise.resolve(jsonResponse({ offerId: defined(offers[0]).offerId, state: 'accepted', engagementId: 'engagement-1', engagementKind: 'birth', clientName: 'Priya' }));
				}
				if (path.includes('/offers')) return Promise.resolve(jsonResponse({ message: 'Down' }, 503));
				return reads(path, init);
			});

			await testPage.getByRole('button', { name: 'Accept' }).click();

			await expect.element(testPage.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
			await expect.element(testPage.getByText('Down')).toBeVisible();
			await expect.element(testPage.getByRole('status')).toHaveTextContent("Offer accepted, Priya's birth");
			expect(testPage.getByRole('button', { name: 'Accept' }).elements()).toHaveLength(0);
		});

		describe('an answered Offer (#3749)', () => {
			const accepted = { state: 'accepted', engagementId: 'engagement-1', engagementKind: 'birth', clientName: 'Adaeze Nwosu' };

			it.each([
				[390, 844],
				[1280, 800]
			])('says an accept once at %ix%i, after the re-read removed the panel, with a way to the work', async (width, height) => {
				await choose('P., Rochester, NY', 'Offer to answer');
				await testPage.viewport(width, height);
				answerOffers({ [defined(offers[0]).offerId]: accepted });

				await testPage.getByRole('button', { name: 'Accept' }).click();

				await expectOfferReread();
				const status = testPage.getByRole('status');
				await expect.element(status).toHaveTextContent("Offer accepted, Adaeze Nwosu's birth");
				await expect.element(status).toBeVisible();
				await expect.element(status).toHaveFocus();
				await expect
					.element(testPage.getByRole('link', { name: "Open Adaeze Nwosu's birth" }))
					.toHaveAttribute('href', `/practices/${practiceId}/engagements/engagement-1`);
				expect(testPage.getByRole('button', { name: 'Accept' }).elements()).toHaveLength(0);
				expect(row('P., Rochester, NY', 'Offer to answer').elements()).toHaveLength(0);
			});

			it('says a decline, and clears it when another row is chosen', async () => {
				await choose('P., Rochester, NY', 'Offer to answer');
				answerOffers({ [defined(offers[0]).offerId]: { state: 'declined' } });

				await decline();

				await expectOfferReread();
				const status = testPage.getByRole('status');
				await expect.element(status).toHaveTextContent(`Offer declined, visible to ${practiceName}`);
				await expect.element(status).toHaveFocus();

				await needsYou().getByRole('link').first().click();

				await expect.element(testPage.getByText('Offer declined', { exact: false })).not.toBeInTheDocument();
			});

			it('says it once when the next panel is another Offer', async () => {
				const next = { ...defined(offers[0]), offerId: 'offer-9', clientFirstInitial: 'Q' };
				await choose('P., Rochester, NY', 'Offer to answer', { ...quiet, offers: jsonResponse({ items: [...offers, next] }) }, { roles: ['doula'] });
				answerOffers({ [defined(offers[0]).offerId]: accepted }, [next]);

				await testPage.getByRole('button', { name: 'Accept' }).click();

				await expectOfferReread();
				await expect.element(testPage.getByRole('button', { name: 'Accept' })).toBeVisible();
				await expect.element(testPage.getByRole('status')).toHaveTextContent("Offer accepted, Adaeze Nwosu's birth");
			});

			it('says it once to a contractor with no Client, whose last Offer is gone', async () => {
				await setup({ roles: ['doula'], isContractor: true, clients: [], overrides: { ...firstRun } });
				answerOffers({ [defined(offers[0]).offerId]: { state: 'declined' } });

				await decline();

				await expectOfferReread();
				await expect.element(testPage.getByRole('status')).toHaveTextContent(`Offer declined, visible to ${practiceName}`);
				await expect.element(testPage.getByText('You have no offers.')).toBeVisible();
			});
		});

		it('reminds a Client who has not signed and says it was sent', async () => {
			await choose('Renata Chiamaka Okonkwo-Adeyemi', 'Contract unsigned');
			answerReminder(jsonResponse({}, 200));

			await testPage.getByRole('button', { name: 'Remind Renata Chiamaka' }).click();

			await expect.element(testPage.getByText('Reminder sent')).toBeVisible();
			expect(testPage.getByRole('button', { name: /^Remind/ }).elements()).toHaveLength(0);
		});

		it('says why a reminder was not sent', async () => {
			await choose('Renata Chiamaka Okonkwo-Adeyemi', 'Contract unsigned');
			answerReminder(jsonResponse({ message: 'Too soon to remind.' }, 409));

			await testPage.getByRole('button', { name: 'Remind Renata Chiamaka' }).click();

			await expect.element(testPage.getByText('Too soon to remind.')).toBeVisible();
		});

		it('offers no reminder where the Contract withholds it', async () => {
			await choose('Renata Chiamaka Okonkwo-Adeyemi', 'Contract unsigned', {
				contracts: jsonResponse({
					items: [
						{
							contractId: 'contract-1',
							engagementId: 'engagement-1',
							clientId: 'client-1',
							clientName: 'Renata Chiamaka Okonkwo-Adeyemi',
							engagementKind: 'birth',
							steppedOn: '2026-10-01',
							remindedOn: '2026-12-01',
							openedOn: '2026-12-02',
							canRemind: false
						}
					],
					hasMore: false
				})
			});

			await expect.element(testPage.getByRole('link', { name: 'Open contract' })).toBeVisible();
			expect(testPage.getByRole('button', { name: /^Remind/ }).elements()).toHaveLength(0);
		});

		it('opens the Request to approve from a pending Request', async () => {
			await choose('Joanna Ferreira', 'Request to start, birth', {
				'engagement-requests': jsonResponse({
					items: [
						{
							requestId: 'request-1',
							clientName: 'Joanna Ferreira',
							kind: 'birth',
							dueDate: '2027-02-01',
							requestedByName: 'Priya Raman',
							requestedAt: hoursAgo(4)
						}
					],
					hasMore: false
				})
			});

			await expect
				.element(testPage.getByRole('link', { name: 'Review request' }))
				.toHaveAttribute('href', `/practices/${practiceId}/engagement-requests/request-1`);
		});

		it('shows the whole consultation request, with both acts, in the panel', async () => {
			await choose('Dana Lead', 'Consultation request', lead);

			await expect.element(testPage.getByRole('heading', { level: 2, name: 'Dana Lead' })).toBeVisible();
			await expect.element(testPage.getByText('Due in March, first baby.')).toBeVisible();
			await expect.element(testPage.getByRole('link', { name: 'dana@example.org' })).toHaveAttribute('href', 'mailto:dana@example.org');
			await expect.element(testPage.getByRole('link', { name: 'Phone: (585) 555-0147' })).toHaveAttribute('href', 'tel:+15855550147');
			await expect.element(testPage.getByRole('link', { name: 'Add as a Client' })).toHaveAttribute('href', `/practices/${practiceId}/clients/new`);
			expect(testPage.getByRole('link', { name: 'Open request' }).elements()).toHaveLength(0);
		});

		it('takes a request marked as replied off the list, and says so', async () => {
			await choose('Dana Lead', 'Consultation request', lead);
			await testPage.getByRole('button', { name: 'Mark as replied' }).click();

			await expect.element(testPage.getByText('Marked as replied')).toBeVisible();
			expect(needsYou().getByRole('link', { name: /Dana Lead/ }).elements()).toHaveLength(0);
			expect(apiFetchWithSession).toHaveBeenCalledWith(
				`/api/practices/${practiceId}/consultation-requests/consultation-2/reply`,
				expect.objectContaining({ method: 'POST' })
			);
		});

		it('does not bring back a replied request a read still lists', async () => {
			await setup({ overrides: {
				'consultation-requests': jsonResponse({
					items: [{ requestId: 'consultation-2', name: 'Dana Lead', email: 'dana@example.org', receivedAt: hoursAgo(4), deleteOn: '2027-03-01T00:00:00Z', repliedAt: hoursAgo(1), repliedByName: 'Renata Alvarez' }],
					hasMore: false
				})
			} });

			await expect.element(testPage.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
			expect(needsYou().getByRole('link', { name: /Dana Lead/ }).elements()).toHaveLength(0);
		});

		it('says who replied first when another Staff member got there before, and takes the request off the list', async () => {
			const message = 'Renata Alvarez already marked this request as replied';
			await chooseAndRefuseReply({ code: 'CONFLICT', message, details: { repliedByName: 'Renata Alvarez' } });

			await expect.element(testPage.getByText(message)).toBeVisible();
			expect(needsYou().getByRole('link', { name: /Dana Lead/ }).elements()).toHaveLength(0);
		});

		it('says a refusal that is not about a reply, and keeps the request on the list', async () => {
			await chooseAndRefuseReply({ code: 'CONFLICT', message: 'This request was already decided' });

			await expect.element(testPage.getByText('This request was already decided')).toBeVisible();
			await expect.element(needsYou().getByRole('link', { name: /Dana Lead/ })).toBeVisible();
		});

		it('takes a dismissed consultation request off the list and moves to the next need', async () => {
			await choose('Dana Lead', 'Consultation request', lead);
			await testPage.getByRole('button', { name: 'Dismiss', exact: true }).click();
			await testPage.getByRole('radio', { name: 'Not a real request' }).click();
			await testPage.getByRole('button', { name: 'Dismiss request' }).click();

			await expect.element(testPage.getByText('Request dismissed')).toBeVisible();
			expect(needsYou().getByRole('link', { name: /Dana Lead/ }).elements()).toHaveLength(0);
			expect(apiFetchWithSession).toHaveBeenCalledWith(
				`/api/practices/${practiceId}/consultation-requests/consultation-2/dismiss`,
				expect.objectContaining({ method: 'POST' })
			);
		});

		it('names the birth nobody covers tonight, with the weeks along and the way to its record', async () => {
			await choose('Morgan Grier', 'Nobody on call');

			await expect.element(testPage.getByText('Nobody on call', { exact: true }).last()).toBeVisible();
			await expect.element(testPage.getByRole('link', { name: 'Open record' })).toBeVisible();
		});

		it('keeps a birth on the list while another hour of it is still uncovered', async () => {
			await choose('Morgan Grier', 'Nobody on call');
			await testPage.getByRole('button', { name: 'Fill the gap' }).click();

			await expect.element(testPage.getByText('Doula put on call.')).toBeVisible();
			await expect.element(testPage.getByRole('heading', { name: 'Morgan Grier' })).toBeVisible();
			await expect.element(testPage.getByRole('region', { name: 'Tonight' }).getByRole('link', { name: /Morgan Grier/ })).toBeVisible();
		});

		it('takes a birth off the list once nothing of it is uncovered', async () => {
			await choose('Morgan Grier', 'Nobody on call');
			const before = apiFetchWithSession.getMockImplementation()!;
			const covered = { ...tonightRoster, windows: tonightRoster.windows.map((window) => ({ ...window, uncovered: false, tonight: undefined, unstaffedDays: [] })) };
			apiFetchWithSession.mockImplementation((path: string) =>
				path.includes('/on-call') ? Promise.resolve(jsonResponse(covered)) : before(path)
			);
			await testPage.getByRole('button', { name: 'Fill the gap' }).click();

			await expect.element(testPage.getByText('Doula put on call.')).toBeVisible();
			expect(needsYou().getByRole('link', { name: /Morgan Grier/ }).elements()).toHaveLength(0);
		});

		it('names a birth with no Doula and links to its offers', async () => {
			await choose('Anne-Marie Ochieng-Whitfield', 'No Doula, birth, Offer declined', {
				'no-doula-yet': jsonResponse({
					items: [
						{
							reason: 'declined',
							engagementId: 'engagement-4',
							clientName: 'Anne-Marie Ochieng-Whitfield',
							kind: 'birth',
							name: 'Charlene Boateng-Okonkwo',
							at: '2026-10-30T15:00:00Z'
						}
					],
					hasMore: false
				})
			});

			await expect
				.element(testPage.getByRole('link', { name: 'Offer to a Doula' }))
				.toHaveAttribute('href', `/practices/${practiceId}/engagements/engagement-4#offers`);
			await expect.element(testPage.getByText(/^Charlene Boateng-Okonkwo declined, /)).toBeVisible();
		});

		it('says why a birth nobody covers has no Doula, on its one row', async () => {
			const window = tonightRoster.windows.find(({ clientName }) => clientName === 'Morgan Grier')!;
			await choose('Morgan Grier', 'No Doula, account deleted', {
				'no-doula-yet': jsonResponse({
					items: [
						{
							reason: 'login_deleted',
							engagementId: window.engagementId,
							clientName: window.clientName,
							kind: 'birth',
							name: '',
							at: '2026-10-30T15:00:00Z'
						}
					],
					hasMore: false
				})
			});

			await expect.element(testPage.getByText(/^Account deleted, /)).toBeVisible();
			expect(needsYou().getByRole('link', { name: /Morgan Grier/ }).elements()).toHaveLength(0);
		});

		it.each([
			['Guadalupe Villanueva-Castellanos', 'Nobody booked by Dec 20', ['Nobody booked by Dec 20']],
			['Anne-Marie Ochieng-Whitfield', 'Rowan Petrosyan-Abernathy not available', ['Rowan Petrosyan-Abernathy not available']],
			['Camille Boyd', 'Picked Charlene Boateng-Okonkwo', ['Picked Charlene Boateng-Okonkwo']]
		])("says where the family's pick stands for %s and links to those Offers", async (name, status, facts) => {
			const pick = defined(familyPicks.find((each) => each.clientName === name));
			await choose(name, status, picksWaiting());

			await expect.element(testPage.getByRole('heading', { level: 2, name })).toBeVisible();
			for (const fact of facts) await expect.element(testPage.getByText(fact, { exact: true }).last()).toBeVisible();
			await expect
				.element(testPage.getByRole('link', { name: 'Open Offers' }))
				.toHaveAttribute('href', `/practices/${practiceId}/engagements/${pick.engagementId}#offers`);
		});

		it('says the day passed once in the panel, and offers no booking', async () => {
			await choose('Guadalupe Villanueva-Castellanos', 'Nobody booked by Dec 20', picksWaiting());

			await expect.element(testPage.getByRole('link', { name: 'Open Offers' })).toBeVisible();
			expect(testPage.getByText('Nobody booked', { exact: true }).elements()).toHaveLength(0);
			expect(testPage.getByText('Family decides by', { exact: false }).elements()).toHaveLength(0);
			expect(testPage.getByRole('button', { name: /^Book / }).elements()).toHaveLength(0);
		});

		it("books the family's pick from the panel, takes the row away and moves to the next one", async () => {
			await choose('Camille Boyd', 'Picked Charlene Boateng-Okonkwo', {
				...picksWaiting(),
				'engagement-requests': jsonResponse({ items: [], hasMore: false })
			});
			const reads = apiFetchWithSession.getMockImplementation()!;
			const booked = familyPicks.filter((pick) => pick.state !== 'picked');
			apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
				if (init?.method === 'POST') return Promise.resolve(jsonResponse({ offerId: 'offer-9', state: 'accepted' }));
				return path.includes('/family-picks-waiting') ? Promise.resolve(jsonResponse({ items: booked, hasMore: false })) : reads(path, init);
			});
			await testPage.getByRole('button', { name: 'Book Charlene Boateng-Okonkwo' }).click();

			await expect.element(testPage.getByText('Charlene Boateng-Okonkwo booked')).toBeVisible();
			expect(needsYou().getByRole('link', { name: /Picked Charlene/ }).elements()).toHaveLength(0);
			await vi.waitFor(() => expect(document.activeElement?.tagName).toBe('H2'));
			expect(apiFetchWithSession.mock.calls.some(([path]) => String(path).endsWith('/offers/offer-9/book'))).toBe(true);
		});

		it('says why a booking was refused and keeps the row', async () => {
			await choose('Camille Boyd', 'Picked Charlene Boateng-Okonkwo', picksWaiting());
			const reads = apiFetchWithSession.getMockImplementation()!;
			apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) =>
				init?.method === 'POST' ? Promise.resolve(Response.json({ code: 'CONFLICT', message: 'This Doula is not available.' }, { status: 409 })) : reads(path, init)
			);
			await testPage.getByRole('button', { name: 'Book Charlene Boateng-Okonkwo' }).click();

			await expect.element(testPage.getByText('This Doula is not available.')).toBeVisible();
			await expect.element(row('Camille Boyd', 'Picked Charlene Boateng-Okonkwo')).toBeVisible();
		});

		it("says when the family's picks could not load", async () => {
			await setup({ overrides: { 'family-picks-waiting': refusal('nope') } });

			await expect.element(testPage.getByText("Some of what needs you couldn't load.")).toBeVisible();
		});

		it('names the days she is away with no backup', async () => {
			await choose('January 10 and 11', 'Away, no backup', {}, { roles: ['owner', 'doula'] });

			await expect.element(testPage.getByRole('link', { name: 'Find a backup' })).toBeVisible();
		});

		it('opens a drawer to find a backup when she is the only Doula', async () => {
			const withDueDate = {
				...tonightRoster,
				windows: [
					...tonightRoster.windows,
					{
						engagementId: 'engagement-6',
						clientName: 'Pat Lee',
						dueDate: '2027-01-20',
						window: { start: '2027-01-01', end: '2027-02-01' },
						onCall: [],
						gaps: [],
						unstaffedDays: [],
						uncovered: false
					}
				]
			};
			await choose('January 10 and 11', 'Away, no backup', { 'on-call': jsonResponse(withDueDate) }, { hasMultipleDoulas: false });

			await testPage.getByRole('button', { name: 'Find a backup' }).click();

			await expect.element(testPage.getByRole('heading', { name: 'Find a backup' })).toBeVisible();
			await expect.element(testPage.getByRole('checkbox', { name: /Pat Lee/ })).toBeVisible();
		});

		it('records a payment on an overdue Invoice in a drawer', async () => {
			await choose('Anne-Marie Ochieng-Whitfield', '339 days overdue');

			await testPage.getByRole('button', { name: 'Record payment' }).click();

			await expect.element(testPage.getByRole('heading', { name: 'Record payment' })).toBeVisible();
		});

		it('reminds a Client of an overdue Invoice, says it was sent and offers no second one (#3299)', async () => {
			await choose('Anne-Marie Ochieng-Whitfield', '339 days overdue');
			answerReminder(jsonResponse({ reminded: { at: '2026-12-02T15:00:00Z', by: 'Renata Alvarez', delivery: 'queued' }, remindWithheld: 'reminded_today', canRemindOn: '2026-12-03' }));

			await testPage.getByRole('button', { name: 'Remind Anne-Marie' }).click();

			await expect.element(testPage.getByText('Reminder sent')).toBeVisible();
			await expect.element(testPage.getByText(/^Reminded Dec 2(, 2026)? by Renata Alvarez, on its way$/)).toBeVisible();
			expect(testPage.getByRole('button', { name: /^Remind/ }).elements()).toHaveLength(0);
		});

		it('says why a reminder about an Invoice was not sent', async () => {
			await choose('Anne-Marie Ochieng-Whitfield', '339 days overdue');
			answerReminder(jsonResponse({ message: 'A reminder for this Invoice is already on its way.' }, 409));

			await testPage.getByRole('button', { name: 'Remind Anne-Marie' }).click();

			await expect.element(testPage.getByText('A reminder for this Invoice is already on its way.')).toBeVisible();
		});

		it('takes the Invoice off the list once its payment is recorded', async () => {
			await choose('Anne-Marie Ochieng-Whitfield', '339 days overdue');
			await testPage.getByRole('button', { name: 'Record payment' }).click();

			// jscpd:ignore-start -- the record-payment form's own three acts, as its spec drives them
			await testPage.getByRole('radio', { name: 'Check' }).click();
			await testPage.getByRole('button', { name: 'Continue' }).click();
			await testPage.getByRole('button', { name: 'Confirm and record' }).click();
			// jscpd:ignore-end

			await expect.element(testPage.getByText('Payment of $15,000.00 recorded', { exact: false })).toBeVisible();
			expect(needsYou().getByRole('link', { name: /Anne-Marie/ }).elements()).toHaveLength(0);
		});

		it('says what Stripe still wants, and links to Getting paid', async () => {
			await choose('Card payments', '1 detail for Stripe');

			await expect.element(testPage.getByRole('link', { name: 'Getting paid' })).toBeVisible();
		});

		it('asks the Owner to connect Stripe when there is no account', async () => {
			await choose('Card payments', 'Not set up', {
				connect: jsonResponse({ status: 'not_connected', cardPaymentsStatus: 'inactive', payoutsStatus: 'inactive', requirementsDue: [] })
			});

			await expect.element(testPage.getByRole('link', { name: 'Set up card payments' })).toBeVisible();
		});

		it('tells an Admin an Owner has to connect Stripe', async () => {
			await choose(
				'Card payments',
				'Not set up',
				{ connect: jsonResponse({ status: 'not_connected', cardPaymentsStatus: 'inactive', payoutsStatus: 'inactive', requirementsDue: [] }) },
				{ roles: ['admin'] }
			);

			await expect.element(testPage.getByText('A Practice Owner connects Stripe', { exact: false })).toBeVisible();
			expect(testPage.getByRole('link', { name: 'Set up card payments' }).elements()).toHaveLength(0);
		});

		it('links to Manage staff for Invitations that ran out', async () => {
			await choose('Staff invitations', '1 expired');

			await expect.element(testPage.getByRole('link', { name: 'Manage staff' })).toBeVisible();
		});

		it('opens the billing need it names', async () => {
			await choose('New York State Medicaid fee-for-service', 'enrollment task', {
				'billing-needs-you': jsonResponse({
					...noBillingNeeds,
					tasks: [{ id: 'task-1', payerName: 'New York State Medicaid fee-for-service', assignedTo: 'Charlene Boateng-Okonkwo' }]
				})
			});

			await expect.element(testPage.getByRole('link', { name: 'Open', exact: true })).toBeVisible();
		});

		it('opens Claim charges for a service a draft Claim has no charge for', async () => {
			await choose('T1033 per birth', 'No charge set, 1 draft Claim', {
				'billing-needs-you': jsonResponse({
					...noBillingNeeds,
					charges: [{ procedureCode: 'T1033', modifiers: [], unit: 'birth', draftClaims: 1 }]
				})
			});

			await expect.element(testPage.getByRole('link', { name: 'Claim charges', exact: true })).toBeVisible();
			await expect
				.element(testPage.getByRole('link', { name: 'Claim charges', exact: true }))
				.toHaveAttribute('href', `/practices/${practiceId}/settings/claim-charges`);
		});

		it("opens Claims for the group's own Certification Statement", async () => {
			await choose('Your group', 'Certification Statement renewal is due 2027-02-28', {
				'billing-needs-you': jsonResponse({
					...noBillingNeeds,
					dates: [{ kind: 'group_certification_statement', staffId: '', doulaName: '', payerName: '', dueOn: '2027-02-28', daysLeft: 18 }]
				})
			});

			await expect
				.element(testPage.getByRole('link', { name: 'Open', exact: true }))
				.toHaveAttribute('href', `/practices/${practiceId}/settings/billing-setup`);
		});

		it('opens the Payer whose check can run', async () => {
			await choose('Amara Okafor', 'Eligibility check, New York Medicaid', {
				'billing-needs-you': jsonResponse({
					...noBillingNeeds,
					checks: [{ id: 'payer-1', engagementId: 'engagement-7', clientName: 'Amara Okafor', payerName: 'New York Medicaid' }]
				})
			});

			await expect
				.element(testPage.getByRole('link', { name: 'Payer', exact: true }))
				.toHaveAttribute('href', `/practices/${practiceId}/engagements/engagement-7#payer`);
		});
	});

	describe('a Message from a Client', () => {
		const thread = {
			items: [
				{ messageId: 'm2', senderType: 'client', senderId: 'client-9', senderName: 'Priya Natarajan', body: 'Quick question', createdAt: hoursAgo(3) },
				{ messageId: 'm1', senderType: 'staff', senderId: 'staff-1', senderName: 'Priya Raman', body: 'See you Friday', createdAt: hoursAgo(30) }
			],
			hasMore: false
		};

		const reply = { messageId: 'm3', senderType: 'staff', senderId: 'staff-1', senderName: 'Renata Alvarez', body: 'Thanks, see you soon', createdAt: hoursAgo(0) };

		async function chooseMessages(extra: Partial<Record<string, Response | ((init?: RequestInit) => Response)>> = {}) {
			await testPage.viewport(1440, 900);
			await setup({ overrides: { 'awaiting-reply': awaitingOne } });
			const reads = apiFetchWithSession.getMockImplementation()!;
			apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
				if (path.includes('/engagements/engagement-9/messages')) {
					if (init?.method === 'POST') {
						const sent = extra.send;
						return Promise.resolve(typeof sent === 'function' ? sent(init) : (sent ?? jsonResponse(reply)));
					}
					return Promise.resolve(jsonResponse(thread));
				}
				return reads(path, init);
			});
			await row('Priya Natarajan', '2 new messages').click();
		}

		it('shows the thread since her last reply', async () => {
			await chooseMessages();

			await expect.element(testPage.getByText('Quick question')).toBeVisible();
			await expect
				.element(testPage.getByRole('link', { name: 'All messages' }))
				.toHaveAttribute('href', `/practices/${practiceId}/engagements/engagement-9#messages`);
		});

		it('chooses the next row and puts focus on it once she has replied', async () => {
			await chooseMessages();

			await testPage.getByRole('textbox').fill('Thanks, see you soon');
			await testPage.getByRole('button', { name: /Send/ }).click();

			await expect.element(testPage.getByText('Reply sent')).toBeVisible();
			expect(needsYou().getByRole('link', { name: /Priya Natarajan/ }).elements()).toHaveLength(0);
			await vi.waitFor(() => expect(document.activeElement?.tagName).toBe('H2'));
			expect(document.activeElement?.textContent).not.toBe('Priya Natarajan');
			expect(document.activeElement?.closest('[aria-label="Needs you"]')).toBeNull();
		});
	});

	describe('for an Owner with no Client yet', () => {
		it('leads with the first act and facts, not paragraphs', async () => {
			await setup({ clients: [], overrides: { ...firstRun, billing: jsonResponse({ balance: 3, ledger: { items: [{ origin: 'signup_bonus', quantity: 3, createdAt: '2026-10-01T00:00:00Z' }], hasMore: false } }) } });

			await expect
				.element(testPage.getByRole('link', { name: 'Add your first Client' }))
				.toBeVisible();
			await expect.element(testPage.getByText('1 birth, or postpartum care on its own')).toBeVisible();
			await expect.element(testPage.getByText('Free, birth or postpartum')).toBeVisible();
		});

		it('counts the Credits once the balance is not the first three', async () => {
			await setup({ clients: [], overrides: { ...firstRun, billing: jsonResponse({ balance: 7, ledger: { items: [], hasMore: false } }) } });

			await expect.element(testPage.getByText('You have')).toBeVisible();
			await expect.element(testPage.getByText('7 Credits')).toBeVisible();
		});

		it('leaves the balance out when it cannot be read', async () => {
			await setup({ clients: [], overrides: { ...firstRun, billing: refusal('No balance.') } });

			await expect.element(testPage.getByText('1 birth, or postpartum care on its own')).toBeVisible();
			expect(testPage.getByText('You have').elements()).toHaveLength(0);
		});

		it('says every role she holds when she holds all of them', async () => {
			await setup({ roles: ['owner', 'admin', 'doula'], clients: [], overrides: { ...firstRun } });

			await expect.element(testPage.getByText('Owner, Admin, Doula', { exact: true })).toBeVisible();
		});

		it('draws the Offers that wait on a contractor who has no Client of her own', async () => {
			await setup({ roles: ['doula'], isContractor: true, clients: [], overrides: { ...firstRun } });

			await expect.element(testPage.getByRole('button', { name: 'Accept' })).toBeVisible();
			expect(testPage.getByText('Offers to answer').elements()).toHaveLength(0);
			expect(testPage.getByRole('link', { name: 'Add your first Client' }).elements()).toHaveLength(0);
		});

		it('gives a contractor with no work two facts and one next act', async () => {
			await setup({ roles: ['doula'], isContractor: true, clients: [], overrides: { ...firstRun, offers: jsonResponse({ items: [], hasMore: false }) } });

			await expect.element(testPage.getByText('Comes to you as an Offer')).toBeVisible();
			await expect.element(testPage.getByRole('link', { name: 'Open Offers' })).toHaveAttribute('href', `/practices/${practiceId}/offers`);
		});

		it('lists a consultation request instead of the first-run steps', async () => {
			await setup({ clients: [], overrides: { clients: jsonResponse({ records: 0 }) } });

			await expect.element(testPage.getByRole('link', { name: /Consultation request/ }).first()).toBeVisible();
			expect(testPage.getByRole('link', { name: 'Add your first Client' }).elements()).toHaveLength(0);
		});

		it('still lists what needs her when something does', async () => {
			await setup({
				clients: [],
				overrides: {
					...firstRun,
					'awaiting-reply': awaitingOne
				}
			});

			await expect.element(testPage.getByRole('link', { name: 'Add your first Client' })).toBeVisible();
		});
	});

	describe('the zone line', () => {
		inReaderZone('Asia/Tokyo');

		it('names the Practice\'s zone where a time is on the screen', async () => {
			await setup({ overrides: { 'awaiting-reply': awaitingOne } });

			await expect.element(testPage.getByText("Times are in this Practice's time zone, Eastern Time.")).toBeVisible();
		});
	});

	it('chooses the row named in the address', async () => {
		pageState.url = new URL('https://example.test/practices/practice-1?item=invoice-invoice-1');
		await testPage.viewport(1440, 900);
		await setup();

		await expect.element(testPage.getByRole('link', { name: 'Open record' })).toBeVisible();
	});
});

// #3603: a return to the Overview draws what it held at once, and reads again behind it.
describe('the Overview opened again', () => {
	it('draws what it last read in its first frame, while it reads again', async () => {
		await setup({ overrides: { 'awaiting-reply': awaitingOne } });
		await expect.element(row('Priya Natarajan', '2 new messages')).toBeVisible();
		cleanup();
		apiFetchWithSession.mockImplementation(() => new Promise(() => {}));

		await render(Page, {});

		await expect.element(row('Priya Natarajan', '2 new messages')).toBeVisible();
		expect(testPage.getByRole('status', { name: 'Loading your Practice' }).elements()).toHaveLength(0);
	});

	it('keeps what it held, said to be out of date, when the read behind it fails', async () => {
		await setup({ overrides: { 'awaiting-reply': awaitingOne } });
		await expect.element(row('Priya Natarajan', '2 new messages')).toBeVisible();
		cleanup();

		await setup({ overrides: { 'awaiting-reply': jsonResponse({ title: 'Unavailable' }, 503), invoices: jsonResponse({ title: 'Unavailable' }, 503) } });

		await vi.waitFor(() => expect(heldReadState.isOutOfDate).toBe(true));
		await expect.element(row('Priya Natarajan', '2 new messages')).toBeVisible();
		expect(testPage.getByText(/Couldn't load/).elements()).toHaveLength(0);
	});

	it('draws the shape of the Overview on a first visit: the day, the sections, the panel', async () => {
		apiFetchWithSession.mockImplementation(() => new Promise(() => {}));
		pageState.data = { session: { practiceId: 'practice-1', practiceName: 'Riverside', roles: ['owner'], timezone: 'America/New_York', onCallChangesAt: '08:00', staffId: 's-1' } };

		await render(Page, {});

		await expect.element(testPage.getByRole('status', { name: 'Loading your Practice' })).toBeInTheDocument();
		await expect.element(testPage.getByText(/^[A-Z][a-z]+day, [A-Z][a-z]+ \d+$/)).toBeVisible();
	});
});

const asked = (id: string, clientName: string, doulas: { staffId: string; name: string }[]) => ({
	id,
	engagementId: `engagement-${id}`,
	clientId: `client-${id}`,
	clientName,
	days: ['2026-12-18'],
	timesOfDay: ['morning'],
	note: '',
	requestedAt: '2026-12-14T15:00:00Z',
	doulas
});
const requests = () =>
	jsonResponse({
		items: [
			asked('1', 'Quinn Bishop', [{ staffId: 'staff-1', name: 'Renata' }]),
			asked('2', 'Jordan Client', []),
			asked('3', 'Someone Else', [{ staffId: 'staff-9', name: 'Priya' }])
		]
	});

describe('Visit requests on the Overview (#3687)', () => {
	it('lists, for an Owner, the requests with her on them or nobody, each leading to the Schedule', async () => {
		await setup({ overrides: { 'visit-requests': requests() } });

		const section = testPage.getByRole('region', { name: 'Visit requests' });
		await expect.element(section.getByRole('link', { name: /Quinn Bishop/ })).toHaveAttribute('href', `/practices/${practiceId}/schedule`);
		await expect.element(section.getByRole('link', { name: /Jordan Client/ })).toBeVisible();
		expect(section.getByRole('link', { name: /Someone Else/ }).elements()).toHaveLength(0);
	});

	it('reads only a Doula’s own, and lists every one it gets', async () => {
		await setup({ roles: ['doula'], overrides: { 'visit-requests': requests() } });

		await expect.element(testPage.getByRole('link', { name: /Someone Else/ })).toBeVisible();
		expect(apiFetchWithSession.mock.calls.some(([path]) => String(path).endsWith('/visit-requests?staffId=staff-1'))).toBe(true);
	});

	it('draws nothing when none waits', async () => {
		await setup({ overrides: { 'visit-requests': jsonResponse({ items: [] }) } });

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
		expect(testPage.getByRole('region', { name: 'Visit requests' }).elements()).toHaveLength(0);
	});
});

const sendButton = () => testPage.getByRole('button', { name: 'Send', exact: true });
const feedbackCalls = () => apiFetchWithSession.mock.calls.filter(([path]) => path === '/api/staff/feedback');

describe('the question a new Practice is asked (ADR-0088)', () => {
	const QUESTION = 'What was going on when you went looking for something like DoulaCloud?';
	const box = () => testPage.getByRole('textbox', { name: QUESTION });
	const newPractice = { clients: [], overrides: { ...quiet, ...firstRun, feedback: new Response(undefined, { status: 204 }) } };

	it('sends an Owner\'s answer as Feedback, with the question it answers, and thanks them', async () => {
		Object.assign(pageState, { route: { id: '/practices/[practiceId]' } });
		await setup(newPractice);

		await box().fill('I lost a birth plan in my email.');
		await sendButton().click();

		await expect.element(testPage.getByText('Sent. Thank you.')).toBeVisible();
		await expect.element(box()).not.toBeInTheDocument();
		const body = JSON.parse((feedbackCalls()[0]![1] as RequestInit).body as string) as Record<string, unknown>;
		expect(body).toMatchObject({
			kind: 'something_else',
			text: `${QUESTION}\n\nI lost a birth plan in my email.`,
			practiceId
		});
	});

	it('asks for an answer before it sends one', async () => {
		await setup(newPractice);

		await sendButton().click();

		await expect.element(testPage.getByRole('link', { name: 'Enter your answer' })).toBeVisible();
		expect(feedbackCalls()).toEqual([]);
	});

	it('is not asked of anyone but the Owner', async () => {
		await setup({ ...newPractice, roles: ['doula'] });
		await expect.element(testPage.getByText('Adding a Client')).toBeVisible();
		expect(box().elements()).toEqual([]);
	});

	it('goes with the first Client', async () => {
		await setup();
		await expect.element(needsYou()).toBeVisible();
		expect(box().elements()).toEqual([]);
	});
});
