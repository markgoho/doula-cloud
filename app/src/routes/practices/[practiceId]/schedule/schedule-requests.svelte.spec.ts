// jscpd:ignore-start -- specs of one shape: the same drawer or request, arranged and read the same way
import { sentJson } from '#testing/sentRequests.js';
import { page as testPage } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { SvelteURL } from 'svelte/reactivity';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import Page from './ScheduleScreen.svelte';
import { toPageState } from '../../../routeFixture.js';
// jscpd:ignore-end
import { data, fixture } from './page.fixture.js';
import { pageState, type ApiFetchWithSession } from '#testing/routePage.js';
import { jsonResponse } from '#lib/testResponse.js';
import { goto, invalidate } from '$app/navigation';
import { forgetHeldReads } from '#lib/heldReadStore.svelte.js';
import type { StaffVisitRequest } from '#lib/staffVisitRequest.js';
import { defined } from '#testing/defined.js';

// jscpd:ignore-start -- the route spec header every route spec repeats over its own fixture
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

if (!customElements.get('center-l')) registerLayoutPrimitives();

const apiFetchWithSession = vi.hoisted(() => vi.fn<ApiFetchWithSession>());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession }));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), invalidate: vi.fn(), beforeNavigate: vi.fn(), afterNavigate: vi.fn() }));
const loadVisitRequests = vi.hoisted(() => vi.fn());
vi.mock('#lib/staffVisitRequest.js', async (original) => ({ ...(await original<typeof import('#lib/staffVisitRequest.js')>()), loadVisitRequests }));
// jscpd:ignore-end

const { practiceId } = fixture.params;

const request: StaffVisitRequest = {
	id: 'r1',
	engagementId: 'eng-5',
	clientId: 'client-5',
	clientName: 'Millie Boyd',
	days: ['2026-12-18', '2026-12-21'],
	timesOfDay: ['morning'],
	note: 'Could we go over the birth plan again?',
	requestedAt: '2026-12-14T15:00:00Z',
	doulas: [{ staffId: 'staff-2', name: 'Bo Ng' }]
// jscpd:ignore-start -- specs of one shape: the same drawer or request, arranged and read the same way
};

beforeEach(async () => {
	await testPage.viewport(1440, 900);
	vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
	vi.setSystemTime(new Date('2026-12-16T13:00:00Z'));
	apiFetchWithSession.mockReset();
	loadVisitRequests.mockReset();
	loadVisitRequests.mockResolvedValue([request]);
// jscpd:ignore-end
	vi.mocked(goto).mockReset();
	vi.mocked(invalidate).mockReset();
	forgetHeldReads();
	Object.assign(pageState, toPageState(fixture));
	pageState.url = new SvelteURL(`https://example.test/practices/${practiceId}/schedule`);
});

afterEach(() => {
	vi.useRealTimers();
});

const section = () => testPage.getByRole('region', { name: 'Visit requests' });

describe('Visit requests on the Schedule (#3687)', () => {
	it('are the first section, one card each, with who asked, when and the note', async () => {
		await render(Page, { data });

		await expect.element(section().getByRole('heading', { name: 'Visit requests' })).toBeVisible();
		await expect.element(section().getByText('Fri Dec 18 or Mon Dec 21, morning')).toBeVisible();
		await expect.element(section().getByText('Could we go over the birth plan again?')).toBeVisible();
		await expect.element(section().getByText('Bo Ng')).toBeVisible();
		await expect.element(section().getByRole('link', { name: 'Millie Boyd' })).toHaveAttribute('href', `/practices/${practiceId}/engagements/eng-5`);
	});

	it('are not drawn when none waits', async () => {
		loadVisitRequests.mockResolvedValue([]);
		await render(Page, { data });

		await expect.element(testPage.getByRole('heading', { name: 'Schedule' })).toBeVisible();
		await expect.element(section()).not.toBeInTheDocument();
	});

	it('are narrowed by the Doula filter', async () => {
		pageState.url = new SvelteURL(`https://example.test/practices/${practiceId}/schedule?doula=staff-2`);
		await render(Page, { data: { ...data, view: { ...data.view, doula: 'staff-2' } } });

		await vi.waitFor(() => expect(loadVisitRequests).toHaveBeenCalledWith(expect.anything(), practiceId, { staffId: 'staff-2' }));
	});

	it('say so when they did not load, and are read again on Try again', async () => {
		loadVisitRequests.mockRejectedValueOnce(new Error('down'));
		await render(Page, { data });

		await expect.element(testPage.getByText('Visit requests did not load.')).toBeVisible();
		await testPage.getByRole('button', { name: 'Try again' }).click();

		await expect.element(section().getByText('Millie Boyd')).toBeVisible();
	});

	it('are answered with a Visit: the drawer is the usual one with the Client, the note and the asked days', async () => {
		apiFetchWithSession.mockImplementation(async (url: string, init?: RequestInit) =>
			url.endsWith('/visits') && init?.method === 'POST'
				? jsonResponse({ visitId: 'v-new', notifiedStaffIds: [] }, 201)
				: jsonResponse({ items: [{ staffId: 'staff-1', name: 'Persephone', employmentType: 'employee', nameable: true }] })
		);
		await render(Page, { data });

		await section().getByRole('button', { name: 'Add a Visit for Millie Boyd' }).click();
		const drawer = testPage.getByRole('dialog', { name: 'Add a Visit' });
		await expect.element(drawer.getByText('Could we go over the birth plan again?')).toBeVisible();
		await expect.element(drawer.getByRole('radio', { name: 'Fri Dec 18' })).toBeChecked();
		await drawer.getByLabelText('Time', { exact: true }).fill('10:00');
		loadVisitRequests.mockResolvedValue([]);
		await drawer.getByRole('button', { name: 'Add Visit' }).click();

		await vi.waitFor(() => expect(vi.mocked(goto).mock.calls.length + vi.mocked(invalidate).mock.calls.length).toBeGreaterThan(0));
		const [, init] = apiFetchWithSession.mock.calls.find(([, call]) => call?.method === 'POST')!;
		expect(sentJson(init)).toMatchObject({ visitRequestId: 'r1' });
		await expect.element(section()).not.toBeInTheDocument();
	});

	it('are replied to, and closed with the reply', async () => {
// jscpd:ignore-start -- specs of one shape: the same drawer or request, arranged and read the same way
		apiFetchWithSession.mockResolvedValue(jsonResponse({ messageId: 'm1' }, 201));
		await render(Page, { data });

		await section().getByRole('button', { name: 'Reply to Millie Boyd' }).click();
		const drawer = testPage.getByRole('dialog', { name: 'Reply to Millie Boyd' });
		await drawer.getByLabelText('Message').fill('Friday works.');
		await drawer.getByRole('checkbox', { name: 'Close the request' }).click();
		loadVisitRequests.mockResolvedValue([]);
		await drawer.getByRole('button', { name: 'Send the reply' }).click();

		await expect.element(testPage.getByText('Reply sent, request closed')).toBeVisible();
		await expect.element(section()).not.toBeInTheDocument();
		expect(sentJson(defined(apiFetchWithSession.mock.calls[0])[1])).toEqual({ body: 'Friday works.', closesVisitRequestId: 'r1' });
	});

	it('say so and go when someone answered first, keeping the reply typed', async () => {
		apiFetchWithSession.mockResolvedValue(
			jsonResponse({ message: 'Someone already answered that request', code: 'VISIT_REQUEST_NOT_WAITING' }, 409)
		);
		await render(Page, { data });

		await section().getByRole('button', { name: 'Reply to Millie Boyd' }).click();
		const drawer = testPage.getByRole('dialog', { name: 'Reply to Millie Boyd' });
		await drawer.getByLabelText('Message').fill('Friday works.');
		loadVisitRequests.mockResolvedValue([]);
		await drawer.getByRole('button', { name: 'Send the reply' }).click();

		await expect.element(drawer.getByText('Someone already answered that request')).toBeVisible();
		await expect.element(drawer.getByLabelText('Message')).toHaveValue('Friday works.');
		await expect.element(section()).not.toBeInTheDocument();
// jscpd:ignore-end
	});
});
