import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { PRIVACY_LINK_AFTER_MAIN, readPrivacyLink } from '#lib/testPrivacyLink.js';
import { inReaderZone } from '#lib/testZone.js';
import type { SignOutOutcome } from '#lib/signOut.js';
import { heldReadState } from '#lib/heldReads.svelte.js';
import Layout from './+layout.svelte';

// The nav marks the current section off the pathname, so the URL moves per
// test the way the route parameters do. `data` stands in for
// `engagements/[engagementId]/+layout.ts`'s load result (#487): the layout
// now reads the Practice's identity from `page.data` rather than fetching
// it itself, so a refusal there is the load's own responsibility, not
// this component's -- see `still draws the bar when the Practice's
// identity is not yet known` below for what this component still owns.
// `route` is read by `FeedbackForm.svelte` via `#lib/appState.svelte.js`'s
// route getter (#1528, matching #1527's own note) -- unused by anything
// else this layout renders.
const pageState = vi.hoisted(() => ({
	params: { engagementId: 'engagement-1' },
	url: new URL('http://localhost/portal/engagements/engagement-1'),
	data: {} as {
		practiceName?: string;
		practiceTimezone?: string;
		clientName?: string;
		createdAt?: string;
		offersBirthPlan?: boolean;
	},
	route: { id: '/portal/(authenticated)/engagements/[engagementId]' } as { id: string | null }
}));
vi.mock('$app/state', () => ({ page: pageState }));

const goto = vi.hoisted(() => vi.fn());
const refreshAll = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ goto, refreshAll }));

const signOutOfSession = vi.hoisted(() => vi.fn<() => Promise<SignOutOutcome>>());
vi.mock('#lib/signOut.js', () => ({ signOutOfSession }));

const apiFetch = vi.hoisted(() => vi.fn());
const apiFetchWithSession = vi.hoisted(() => vi.fn());
const apiBaseURL = vi.hoisted(() => vi.fn(() => ''));
vi.mock('#lib/api.js', () => ({ apiFetch, apiFetchWithSession, apiBaseURL }));

// Push registration moved up here from the hub page, so a Client who lands
// straight on her Contract is registered too. Mocked rather than exercised:
// it is fire-and-forget by design (#61), and #303 gates it on the stored
// preference through registerPushSubscriptionIfEnabled.
const registerPushSubscriptionIfEnabled = vi.hoisted(() => vi.fn());
vi.mock('#lib/pushRegistration.js', () => ({
	registerPushSubscriptionIfEnabled,
	unregisterPushSubscription: vi.fn(),
	portalPushSubscriptionsPath: (engagementId: string) =>
		`/api/portal/engagements/${engagementId}/push-subscriptions`,
	portalNotificationPreferencePath: (engagementId: string) =>
		`/api/portal/engagements/${engagementId}/notification-preference`
}));

interface SetupOptions {
	outcome?: SignOutOutcome;
	pathname?: string;
	/**
	 * The Practice's identity not yet known -- either the load hasn't
	 * resolved yet, or (before #487) the read had refused. Either way this
	 * component's own job is unchanged: draw the bar regardless.
	 */
	identityUnknown?: boolean;
	/** #311: whether the Engagement calls for a Birth Plan -- true by
	 * default so every existing test here keeps seeing the same five nav
	 * items it always has. */
	offersBirthPlan?: boolean;
}

async function setup({
	outcome = { ok: true },
	pathname = '/portal/engagements/engagement-1',
	identityUnknown = false,
	offersBirthPlan = true
}: SetupOptions = {}) {
	// Wide, where her account is at the foot of the nav; the narrow form is
	// PortalShell's own spec.
	await page.viewport(1440, 900);
	pageState.url = new URL(`http://localhost${pathname}`);
	pageState.data = identityUnknown
		? {}
		: {
				practiceName: 'Riverside Doula Collective',
				practiceTimezone: 'America/New_York',
				clientName: 'Tasha Bell',
				createdAt: '2026-03-12T20:00:00Z',
				offersBirthPlan
			};
	goto.mockReset();
	refreshAll.mockReset();
	registerPushSubscriptionIfEnabled.mockReset();
	signOutOfSession.mockReset();
	signOutOfSession.mockResolvedValue(outcome);
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockResolvedValue(jsonResponse({ signInAddress: 'tasha.bell@example.test', engagements: [] }));
	await render(Layout, {
		children: createRawSnippet(() => ({ render: () => '<p>portal child content</p>' }))
	});
}

async function openAccountMenu() {
	await page.getByRole('button', { name: /^Your account/ }).first().click();
}

function signOutButtonOf() {
	return page.getByRole('button', { name: 'Sign out' }).first();
}

// The way back to the portal root is named with the Engagement's
// `createdAt`, an instant printed in the reader's zone: this file names
// the zone that day is true in rather than trusting the runner's (#1982).
inReaderZone('America/New_York');

describe('Client portal authenticated layout', () => {
	it('renders its children', async () => {
		await setup();

		await expect.element(page.getByText('portal child content')).toBeVisible();
	});

	it('gives the page a main landmark and a way to skip to it', async () => {
		await setup();

		await expect.element(page.getByRole('main')).toBeVisible();
		await expect
			.element(page.getByRole('link', { name: 'Skip to main content' }))
			.toHaveAttribute('href', '#main');
	});

	it('names the Practice, which is the portal identity', async () => {
		await setup();

		// `.first()`: the Feedback drawer's own intro, destination and
		// disclosure (#1528) also name the Practice, in DOM order after the
		// bar's own switcher label -- the same reason
		// practices-layout.svelte.spec.ts's equivalent test picks `.first()`.
		await expect.element(page.getByRole('link', { name: /Riverside Doula Collective/ }).first()).toBeVisible();
	});

	/*
	 * #310: reachable from every authenticated screen, not only the hub --
	 * this spec's own `setup` renders the layout at
	 * /portal/engagements/engagement-1/contract by default, and the link
	 * is still there. Its accessible name is engagementLabel's own words
	 * (built from the same `createdAt` `+layout.ts` now loads), so it
	 * reads the same as the root list's and the choosers' link for the
	 * same Engagement.
	 */
	it('offers a persistent way to the portal root, named the way the root list names it', async () => {
		await setup();

		const link = page.getByRole('link', { name: 'Riverside Doula Collective, started Mar 12, 2026' });
		await expect.element(link).toBeVisible();
		expect(link.element()).toHaveAttribute('href', '/');
	});

	/*
	 * Messages is its own destination now (#452). Before this it rendered
	 * inside the hub, and a nav item pointing at a section of another page
	 * is a nav item that lies about where it goes.
	 */
	it.each(['Your care', 'Messages', 'Birth plan', 'Contract', 'Invoices', 'Notifications'])('offers %s', async (label) => {
		await setup();

		await expect.element(page.getByRole('link', { name: label }).first()).toBeVisible();
	});

	// #2697: the only way back to an open Invoice used to be the foot of the hub.
	it('offers Invoices as its own destination, current on its route', async () => {
		await setup({ pathname: '/portal/engagements/engagement-1/invoices' });

		const invoices = page.getByRole('link', { name: 'Invoices' }).first();
		await expect.element(invoices).toHaveAttribute('href', '/portal/engagements/engagement-1/invoices');
		await expect.element(invoices).toHaveAttribute('aria-current', 'page');
	});

	// #311: a postpartum-only Engagement offers no Birth Plan anywhere in
	// the portal -- this persistent nav item included, with no gap left in
	// its place.
	it('offers no Birth plan nav item when the Engagement does not call for one', async () => {
		await setup({ offersBirthPlan: false });

		await expect.element(page.getByRole('link', { name: 'Your care' }).first()).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Contract' }).first()).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Birth plan' })).not.toBeInTheDocument();
	});

	/*
	 * #619's screen is reached from her account at the foot of the nav, not
	 * as a place beside the care she is receiving. This asserts it is
	 * reachable at all, which is the half a route with no affordance fails.
	 */
	it('offers her own account with her name, not as a sixth destination', async () => {
		await setup();

		await expect.element(page.getByText('Tasha Bell').first()).toBeVisible();
		await openAccountMenu();
		const account = page.getByRole('link', { name: 'Account' }).first();
		await expect.element(account).toBeVisible();
		await expect
			.element(account)
			.toHaveAttribute('href', '/portal/engagements/engagement-1/sign-in-address');
	});

	it('consults the stored push preference once, wherever the Client happens to land', async () => {
		await setup({ pathname: '/portal/engagements/engagement-1/contract' });

		expect(registerPushSubscriptionIfEnabled).toHaveBeenCalledWith(
			'/api/portal/engagements/engagement-1/notification-preference',
			'/api/portal/engagements/engagement-1/push-subscriptions',
			expect.any(Function)
		);
	});

	it('signs out of the current Engagement and lands on the portal login screen', async () => {
		await setup();

		await openAccountMenu();
		const signOutButton = signOutButtonOf();
		await signOutButton.click();

		expect(signOutOfSession).toHaveBeenCalledWith(
			expect.objectContaining({
				unsubscribeURL: '/api/portal/engagements/engagement-1/push-subscriptions'
			})
		);
		// The portal door, not the Staff one -- a Client sent to /login
		// would be looking at a screen that is not theirs.
		expect(goto).toHaveBeenCalledWith('/portal/login');
		// Otherwise a Back press to the Engagement URL would reuse the
		// still-signed-in load result instead of re-checking the session
		// (#487).
		expect(refreshAll).toHaveBeenCalled();
	});

	it('stays put and reports a sign-out that failed', async () => {
		await setup({ outcome: { ok: false, message: 'Sign-out failed.' } });

		await openAccountMenu();
		const signOutButton = signOutButtonOf();
		await signOutButton.click();

		await expect.element(page.getByRole('alert')).toHaveTextContent('Sign-out failed.');
		expect(goto).not.toHaveBeenCalled();
	});

	/*
	 * The bar is a fixed height whatever it holds, so it paints before the
	 * Practice's identity arrives and the page below never moves. Since
	 * #487, that identity is preloaded (`engagements/[engagementId]/
	 * +layout.ts`) rather than fetched by this component, so a refusal
	 * there is the load's own responsibility (`redirect`/`error`) --
	 * this component only has to stay resilient to `page.data` not
	 * carrying the identity yet.
	 */
	it("still draws the nav when the Practice's identity is not yet known", async () => {
		await setup({ identityUnknown: true });

		await expect.element(page.getByRole('link', { name: 'Your care', exact: true })).toBeVisible();
		await expect.element(page.getByText('Tasha Bell').first()).not.toBeInTheDocument();
	});
});

describe('the Privacy Policy link (#1558)', () => {
	it('carries the link in the footer, after the main content, on every screen this layout wraps', async () => {
		await setup({ pathname: '/portal/engagements/engagement-1/contract' });

		expect(await readPrivacyLink()).toEqual(PRIVACY_LINK_AFTER_MAIN);
	});
});

async function openFeedbackFromMenu() {
	await openAccountMenu();
	await page.getByRole('button', { name: 'Tell us what you think' }).first().click();
}

describe('the Feedback drawer (#1528, #3441)', () => {
	it('draws no bar under the nav, and reaches the drawer through her account alone', async () => {
		await setup();

		await expect.element(page.getByText('This care portal is new.', { exact: false })).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: /what is not working/ })).not.toBeInTheDocument();
		await openFeedbackFromMenu();
		await expect.element(page.getByRole('dialog', { name: 'Send feedback about this portal' })).toBeVisible();
	});

	it('gives focus back to the button that opened the drawer when it closes', async () => {
		await setup();

		await openFeedbackFromMenu();
		await page.getByRole('button', { name: 'Close' }).click();

		await expect.element(page.getByRole('button', { name: /^Your account/ }).first()).toHaveFocus();
	});

	it('names the Practice in the drawer intro once the identity is known', async () => {
		await setup();

		await openFeedbackFromMenu();

		await expect
			.element(
				page.getByText(
					'Riverside Doula Collective uses DoulaCloud to run this portal. The DoulaCloud team reads every piece of feedback.'
				)
			)
			.toBeVisible();
	});

	it("posts a send to /api/portal/feedback with the route's own engagementId, closes the drawer, and shows a Notice naming the sign-in address", async () => {
		await setup();

		await openFeedbackFromMenu();
		await page.getByLabelText('Something is not working').click();
		await page.getByRole('button', { name: 'Send feedback' }).click();

		await expect
			.poll(() => apiFetchWithSession.mock.calls.some((call: unknown[]) => call[0] === '/api/portal/feedback'))
			.toBe(true);
		const [, init] = apiFetchWithSession.mock.calls.find(
			(call: unknown[]) => call[0] === '/api/portal/feedback'
		) as [string, RequestInit];
		expect(JSON.parse(init.body as string)).toMatchObject({ kind: 'not_working', engagementId: 'engagement-1' });
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
		await expect
			.element(
				page.getByText(
					'Feedback sent. Thank you. If a reply would help, the DoulaCloud team will email you at tasha.bell@example.test.'
				)
			)
			.toBeVisible();
	});

	it('says a page may be out of date when its refresh failed, (#3610)', async () => {
		await setup();
		heldReadState.isOutOfDate = true;

		await expect.element(page.getByText('This page may be out of date. It could not be refreshed.')).toBeVisible();
	});

	it('says nothing while a refresh is running (#3633)', async () => {
		await setup();

		expect(page.getByText(/refreshing|out of date/i).elements()).toHaveLength(0);
	});
});
