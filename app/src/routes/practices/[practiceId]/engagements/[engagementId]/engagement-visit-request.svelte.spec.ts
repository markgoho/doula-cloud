import { page as testPage } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import { jsonResponse } from '#lib/testResponse.js';
import '#lib/styles/app.css';
import Page from './EngagementScreen.svelte';
import { toApiResponder, toPageState } from '../../../../routeFixture.js';
import { detail, fixture, session } from './page.fixture.js';
import { goto } from '$app/navigation';
import { pageState } from '#testing/routePage.js';
import { followTheRecordAddress } from '#testing/recordAddress.svelte.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

if (!customElements.get('center-l')) registerLayoutPrimitives();

// jscpd:ignore-start -- the route spec header every route spec repeats over its own fixture
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), afterNavigate: vi.fn() }));
followTheRecordAddress(goto);
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('#lib/pushRefresh.js', () => ({ subscribeToThreadPushMessages: vi.fn(() => vi.fn()) }));
// jscpd:ignore-end

const request = {
	id: 'r1',
	engagementId: detail.engagementId,
	clientId: detail.clientId,
	clientName: detail.clientDisplayName,
	days: ['2099-12-18', '2099-12-21'],
	timesOfDay: ['morning'],
	note: 'Could we go over the birth plan again?',
	requestedAt: '2026-12-14T15:00:00Z',
	doulas: [{ staffId: 'staff-1', name: 'Renata Alvarez' }]
};
const elsewhere = { ...request, id: 'r2', engagementId: 'engagement-other', note: 'Not this care.' };

async function setup(waiting: unknown[] | (() => unknown[]) = [request, elsewhere], answer?: (path: string, init?: RequestInit) => Promise<Response> | undefined) {
	await testPage.viewport(1440, 900);
	const respond = toApiResponder(fixture);
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		if (path.includes('/visit-requests')) return Promise.resolve(jsonResponse({ items: typeof waiting === 'function' ? waiting() : waiting }));
		return answer?.(path, init) ?? respond(path);
	});
	await render(Page, { data: { ...detail, session: { ...session, roles: ['owner', 'doula'], staffId: 'staff-1' } } });
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-12-16T13:00:00Z'));
	apiFetchWithSession.mockReset();
	Object.assign(pageState, toPageState(fixture));
});

afterEach(() => {
	vi.useRealTimers();
});

describe('a Visit request on the Client’s page (#3687)', () => {
	it('is read for this Client and shown for this care only', async () => {
		await setup();

		await expect.element(testPage.getByText('Could we go over the birth plan again?')).toBeVisible();
		expect(testPage.getByText('Not this care.').elements()).toHaveLength(0);
		expect(apiFetchWithSession.mock.calls.some(([path]) => String(path).endsWith(`/visit-requests?clientId=${detail.clientId}`))).toBe(true);
	});

	it('is not drawn when none waits', async () => {
		await setup([]);

		await expect.element(testPage.getByRole('heading', { level: 1, name: detail.clientDisplayName })).toBeVisible();
		expect(testPage.getByText('Could we go over the birth plan again?').elements()).toHaveLength(0);
	});

	it('has an address of its own, and takes focus there (#4547)', async () => {
		pageState.url = new URL('#visit-requests', pageState.url);
		await setup();

		await expect.element(testPage.getByRole('heading', { name: 'Visit requests' })).toHaveFocus();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Messages' })).toBeVisible();
	});

	it('opens the record, not Visits, at that address when none waits', async () => {
		pageState.url = new URL('#visit-requests', pageState.url);
		await setup([]);

		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Messages' })).toBeVisible();
		await expect.element(testPage.getByRole('region', { name: 'Visits', exact: true })).not.toBeVisible();
	});

	it('is answered with a Visit from the same drawer', async () => {
		pageState.url = new URL('#visit-requests', pageState.url);
		let isAnswered = false;
		await setup(() => (isAnswered ? [] : [request]), (path, init) => {
			if (!path.endsWith('/visits') || init?.method !== 'POST') return;
			isAnswered = true;
			return Promise.resolve(jsonResponse({ visitId: 'v-new', notifiedStaffIds: [], clientEmailed: true }, 201));
		});

		await testPage.getByRole('button', { name: `Add a Visit for ${detail.clientDisplayName}` }).click();
		const drawer = testPage.getByRole('dialog', { name: 'Add a Visit' });
		await expect.element(drawer.getByText('Could we go over the birth plan again?')).toBeVisible();
		await drawer.getByRole('radio', { name: 'Another day' }).click();
		await drawer.getByLabelText('Day', { exact: true }).fill('2099-12-29');
		await drawer.getByLabelText('Time', { exact: true }).fill('10:00');
		await drawer.getByRole('button', { name: 'Add a Visit', exact: true }).click();

		await vi.waitFor(() => {
			const call = apiFetchWithSession.mock.calls.find(([path, init]) => String(path).endsWith('/visits') && init?.method === 'POST');
			expect(JSON.parse((call![1] as RequestInit).body as string)).toMatchObject({ visitRequestId: 'r1' });
		});
		await expect.element(testPage.getByRole('heading', { name: 'Visit requests' })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('status').getByText('Visit added, Client emailed')).toHaveFocus();
	});

	it('is replied to, closing the request with the Message', async () => {
		await setup([request], (path, init) =>
// jscpd:ignore-start -- specs of one shape: the same drawer or request, arranged and read the same way
			path.endsWith('/messages') && init?.method === 'POST' ? Promise.resolve(jsonResponse({ messageId: 'm-new' }, 201)) : undefined
		);

		await testPage.getByRole('button', { name: `Reply to ${detail.clientDisplayName}` }).click();
		const drawer = testPage.getByRole('dialog', { name: `Reply to ${detail.clientDisplayName}` });
		await drawer.getByLabelText('Message').fill('Friday works.');
		await drawer.getByRole('checkbox', { name: 'Close the request' }).click();
		await drawer.getByRole('button', { name: 'Send the reply' }).click();

		await vi.waitFor(() => {
			const call = apiFetchWithSession.mock.calls.find(([path, init]) => String(path).endsWith('/messages') && init?.method === 'POST');
			expect(JSON.parse((call![1] as RequestInit).body as string)).toEqual({ body: 'Friday works.', closesVisitRequestId: 'r1' });
		});
		await expect.element(testPage.getByText('Reply sent, request closed')).toHaveFocus();
	});

	it('is replied to and kept waiting', async () => {
		await setup([request], (path, init) =>
			path.endsWith('/messages') && init?.method === 'POST' ? Promise.resolve(jsonResponse({ messageId: 'm-new' }, 201)) : undefined
		);

		await testPage.getByRole('button', { name: `Reply to ${detail.clientDisplayName}` }).click();
		const drawer = testPage.getByRole('dialog', { name: `Reply to ${detail.clientDisplayName}` });
		await drawer.getByLabelText('Message').fill('Let me look.');
		await drawer.getByRole('button', { name: 'Send the reply' }).click();

		await expect.element(testPage.getByText('Reply sent', { exact: true })).toHaveFocus();
	});

	it('reads the list again, and keeps the reply, when someone answered first', async () => {
		await setup([request], (path, init) =>
			path.endsWith('/messages') && init?.method === 'POST'
				? Promise.resolve(jsonResponse({ message: 'Someone already answered that request', code: 'VISIT_REQUEST_NOT_WAITING' }, 409))
				: undefined
		);

		await testPage.getByRole('button', { name: `Reply to ${detail.clientDisplayName}` }).click();
		const drawer = testPage.getByRole('dialog', { name: `Reply to ${detail.clientDisplayName}` });
		await drawer.getByLabelText('Message').fill('Friday works.');
		await drawer.getByRole('button', { name: 'Send the reply' }).click();

		await expect.element(drawer.getByText('Someone already answered that request')).toBeVisible();
		await expect.element(drawer.getByLabelText('Message')).toHaveValue('Friday works.');
		expect(apiFetchWithSession.mock.calls.filter(([path]) => String(path).includes('/visit-requests')).length).toBeGreaterThan(1);
// jscpd:ignore-end
	});
});
