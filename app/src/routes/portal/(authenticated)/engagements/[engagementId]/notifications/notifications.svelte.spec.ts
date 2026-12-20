import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Page from './+page.svelte';
import { toApiResponder, toPageState } from '../../../../../routeFixture.js';
import { fixture } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

/*
 * The `page` this route reads comes from its own fixture (#596), so what
 * this spec renders and what the continuum sweep measures are one
 * description. `vi.mock` is hoisted above every import, so `pageState` is
 * declared empty and filled from the fixture once the imports have run --
 * the route reads `page.params.engagementId` inside its own functions
 * rather than at module scope, so the later write is seen. Same
 * installation, through the same `toPageState`, as
 * `route-continuum.svelte.spec.ts`.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

// registerPushSubscription/unregisterPushSubscription/isPushPermissionGranted
// touch the real Service Worker/PushManager/Notification browser APIs
// (registerPushSubscription/unregisterPushSubscription are `istanbul ignore`d in
// pushRegistration.ts for exactly that reason) -- mocked here so this spec
// proves what the route does with the durable preference and the
// device-level signal, not whether a headless browser happens to grant a
// subscription.
const registerPushSubscription = vi.hoisted(() => vi.fn(() => Promise.resolve(true)));
const unregisterPushSubscription = vi.hoisted(() => vi.fn(() => Promise.resolve()));
const isPushPermissionGranted = vi.hoisted(() => vi.fn(() => true));
const isHomeScreenRequiredForPush = vi.hoisted(() => vi.fn(() => false));
vi.mock('#lib/pushRegistration.js', () => ({
	isHomeScreenRequiredForPush,
	registerPushSubscription,
	unregisterPushSubscription,
	isPushPermissionGranted,
	portalPushSubscriptionsPath: (engagementId: string) =>
		`/api/portal/engagements/${engagementId}/push-subscriptions`,
	portalNotificationPreferencePath: (engagementId: string) =>
		`/api/portal/engagements/${engagementId}/notification-preference`
}));

function jsonResponse(body: unknown, status = 200): Response {
	return { ok: status < 400, status, json: () => Promise.resolve(body), text: () => Promise.resolve(JSON.stringify(body)) } as Response;
}

function refusal(status: number, message: string): Response {
	return { ok: false, status, text: () => Promise.resolve(message) } as Response;
}

interface MockOptions {
	loadResponse?: Response;
	putResponse?: Response;
}

function mockApi({ loadResponse = jsonResponse({ enabled: false }), putResponse }: MockOptions = {}) {
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		if (init?.method === 'PUT') return Promise.resolve(putResponse ?? loadResponse);
		return Promise.resolve(loadResponse);
	});
}

interface SetupOptions extends MockOptions {
	// The fixture's own path-matching respond, for the happy path this
	// screen shares with the continuum check -- `mockApi` above answers
	// every path alike, which only coincidentally matches it.
	respond?: (path: string, init?: RequestInit) => Promise<Response>;
}

async function setup({ respond, ...options }: SetupOptions = {}) {
	if (respond) apiFetchWithSession.mockImplementation(respond);
	else mockApi(options);
	await render(Page, {});
}

const toggleButton = (label: string) => page.getByRole('button', { name: label });

const DEVICE_BLOCKED_CAVEAT =
	"Notifications are turned on, but this device is not receiving them. To fix this, allow notifications for this site in your browser's own settings.";

const { engagementId } = fixture.params;

beforeEach(() => {
	apiFetchWithSession.mockReset();
	registerPushSubscription.mockClear();
	registerPushSubscription.mockResolvedValue(true);
	unregisterPushSubscription.mockClear();
	isPushPermissionGranted.mockClear();
	isPushPermissionGranted.mockReturnValue(true);
	isHomeScreenRequiredForPush.mockReturnValue(false);
});

describe('the Client portal Notifications settings screen', () => {
	it('says how to add DoulaCloud to the Home Screen where an iPhone in Safari needs it', async () => {
		isHomeScreenRequiredForPush.mockReturnValue(true);
		await setup({ respond: toApiResponder(fixture) });
		await expect.element(page.getByText('add DoulaCloud to your Home Screen', { exact: false })).toBeVisible();
	});

	it('says nothing about the Home Screen where push already works', async () => {
		await setup({ respond: toApiResponder(fixture) });
		await expect.element(page.getByText('What a notification shows')).toBeVisible();
		expect(page.getByText('Home Screen', { exact: false }).elements()).toHaveLength(0);
	});

	it('explains what a notification is and is not, before any action', async () => {
		// This screen's happy path (GET only, no toggle clicked) is exactly
		// the fixture's own response.
		await setup({ respond: toApiResponder(fixture) });

		await expect.element(page.getByText(/Do not rely on it for anything urgent/)).toBeVisible();
		await page.getByText('What a notification shows').click();
		await expect.element(page.getByText(/Never who sent the message or what it says/)).toBeVisible();
	});

	it('reports notifications as off when the Client has never decided', async () => {
		await setup({ respond: toApiResponder(fixture) });

		await expect.element(page.getByText('Notifications are currently off.')).toBeVisible();
		await expect.element(toggleButton('Turn on notifications')).toBeVisible();
	});

	it('reports notifications as on when she has already turned them on', async () => {
		await setup({ loadResponse: jsonResponse({ enabled: true }) });

		await expect
			.element(page.getByText('Notifications are currently on for this device.'))
			.toBeVisible();
		await expect.element(toggleButton('Turn off notifications')).toBeVisible();
	});

	// #715: the durable preference has no device dimension, so a device
	// whose permission was revoked (or never worked) since it last turned
	// notifications on needs its own, independent check on every mount --
	// not only right after a toggle.
	it('shows a device-level caveat when the preference is on but this device cannot receive pushes', async () => {
		isPushPermissionGranted.mockReturnValue(false);
		await setup({ loadResponse: jsonResponse({ enabled: true }) });

		await expect.element(page.getByText(DEVICE_BLOCKED_CAVEAT)).toBeVisible();
		await expect
			.element(page.getByText('Notifications are currently on for this device.'))
			.not.toBeInTheDocument();
	});

	// #303 AC3/AC4: turning it on persists the choice (so the next mount
	// registers) and only then asks the browser to subscribe -- the
	// explanation above has already been read by the time this fires.
	it('turns notifications on: persists the choice, then registers this device', async () => {
		await setup({ loadResponse: jsonResponse({ enabled: false }), putResponse: jsonResponse({ enabled: true }) });

		await toggleButton('Turn on notifications').click();

		expect(apiFetchWithSession).toHaveBeenCalledWith(`/api/portal/engagements/${engagementId}/notification-preference`, {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ enabled: true })
		});
		expect(registerPushSubscription).toHaveBeenCalledWith(
			`/api/portal/engagements/${engagementId}/push-subscriptions`,
			apiFetchWithSession
		);
		expect(unregisterPushSubscription).not.toHaveBeenCalled();
		await expect
			.element(page.getByRole('status'))
			.toHaveTextContent('Notifications are on for this device.');
	});

	// #715 AC2: a failed subscribe attempt must never show the success
	// notice -- the persistent status area's caveat is the only thing she
	// sees, not a false "on for this device."
	it('turns notifications on but the subscribe attempt fails: shows the caveat, not the success notice', async () => {
		registerPushSubscription.mockResolvedValue(false);
		await setup({ loadResponse: jsonResponse({ enabled: false }), putResponse: jsonResponse({ enabled: true }) });

		await toggleButton('Turn on notifications').click();

		await expect.element(page.getByText(DEVICE_BLOCKED_CAVEAT)).toBeVisible();
		await expect
			.element(page.getByText('Notifications are on for this device.'))
			.not.toBeInTheDocument();
	});

	// #303 AC3/AC4: turning it off persists the mute first (the send-path
	// filter reads that row regardless of any subscription's fate), then
	// takes this device off push.
	it('turns notifications off: persists the choice, then unregisters this device', async () => {
		await setup({ loadResponse: jsonResponse({ enabled: true }), putResponse: jsonResponse({ enabled: false }) });

		await toggleButton('Turn off notifications').click();

		expect(apiFetchWithSession).toHaveBeenCalledWith(`/api/portal/engagements/${engagementId}/notification-preference`, {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ enabled: false })
		});
		expect(unregisterPushSubscription).toHaveBeenCalledWith(
			`/api/portal/engagements/${engagementId}/push-subscriptions`,
			apiFetchWithSession
		);
		expect(registerPushSubscription).not.toHaveBeenCalled();
		await expect.element(page.getByRole('status')).toHaveTextContent('Notifications are off.');
	});

	it("shows the server's own words when the toggle is refused", async () => {
		await setup({
			loadResponse: jsonResponse({ enabled: false }),
			putResponse: refusal(429, 'too many requests -- try again later')
		});

		await toggleButton('Turn on notifications').click();

		await expect.element(page.getByRole('alert')).toHaveTextContent('too many requests -- try again later');
	});

	it("shows the server's own words when the read is refused", async () => {
		await setup({ loadResponse: refusal(403, 'You cannot see this Engagement') });

		await expect.element(page.getByRole('alert')).toHaveTextContent('You cannot see this Engagement');
	});

	// A read that never answered set neither flag, so the Skeleton stood
	// for good. It is the page failing, in the service's words.
	it('reports a read that never reached the server, rather than loading for good', async () => {
		apiFetchWithSession.mockRejectedValue(new TypeError('Failed to fetch'));
		await render(Page, {});

		await expect
			.element(page.getByRole('alert'))
			.toHaveTextContent('There is a problem with the service. Try again in a few minutes.');
		expect(page.getByRole('status', { name: 'Loading your notification settings' }).query()).toBeNull();
	});
});
