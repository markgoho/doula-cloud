// jscpd:ignore-start -- the route spec's own imports, mocks of the page state, the API and navigation, which a spec file must declare itself
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import { dropSeveralVisits, heldSeveralVisits, holdSeveralVisits, type SeveralVisitsDraft } from '#lib/severalVisits.js';
import { jsonResponse } from '#lib/testResponse.js';
import { toPageState } from '../../../../../../routeFixture.js';
import { draft, engagement, LONG_NAME, PRIYA } from '../page.fixture.js';
import { fixture } from './page.fixture.js';
import Page from './+page.svelte';
import type { PageProps as PageProperties } from './$types';
import { goto, pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { sentJson } from '#testing/sentRequests.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('$app/navigation', () => import('#testing/routePage.js'));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
Object.assign(pageState, toPageState(fixture));

const gotoWithOutcome = vi.hoisted(() => vi.fn());
vi.mock('#lib/outcome.js', () => ({ gotoWithOutcome }));
// jscpd:ignore-end

const DAYS = '/practices/practice-1/engagements/engagement-1/add-visits';
const three: SeveralVisitsDraft = { ...draft, visits: draft.visits.slice(0, 3) };
const added = (notifiedStaffIds: string[] = [], isClientEmailed = false) => jsonResponse({ visits: [], notifiedStaffIds, clientEmailed: isClientEmailed }, 201);

async function setup({ held = three, respond = () => added() }: { held?: SeveralVisitsDraft | 'none'; respond?: () => Response } = {}) {
	goto.mockReset();
	gotoWithOutcome.mockReset();
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation(async () => respond());
	dropSeveralVisits();
	if (held !== 'none') holdSeveralVisits(held);
	await render(Page, { data: engagement as PageProperties['data'], params: fixture.params });
}

const button = (name: string | RegExp) => page.getByRole('button', { name });
const sent = (call: number) => sentJson(apiFetchWithSession.mock.calls[call]?.[1]) as { visits: object[]; allowOverlap?: true };
const heldDays = () => heldSeveralVisits('engagement-1')?.visits.map((visit) => visit.day);

describe('The several Visits check screen (#3936)', () => {
	it('lists every Visit under its week, and what the Client gets, before sending anything', async () => {
		await setup({ held: draft });

		expect(button(/^Change /).elements()).toHaveLength(18);
		expect(page.getByRole('heading', { name: /^Week of / }).elements()).toHaveLength(6);
		await expect.element(page.getByText('1 email now, for all 18 Visits')).toBeVisible();
		await expect.element(button('Add 18 Visits')).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('says before adding them who the Visits put on the birth, each person once (#4502)', async () => {
		await setup({ held: draft });

		await expect.element(page.getByText(/to this birth/)).toHaveTextContent('Adds Anastasia-Konstantinovna Wojciechowska-Featherstonehaugh to this birth');
	});

	it('sends all of them in one request, then says so and who was emailed', async () => {
		await setup({ respond: () => added([PRIYA], true) });

		await button('Add 3 Visits').click();

		await vi.waitFor(() =>
			expect(gotoWithOutcome).toHaveBeenCalledWith(
				'/practices/practice-1/engagements/engagement-1#visits',
				'3 Visits added. We emailed Priya Raman and the Client to say so.'
			)
		);
		expect(apiFetchWithSession).toHaveBeenCalledTimes(1);
		expect(sent(0)).toEqual({
			visits: [
				{ scheduledAt: '2099-01-06T02:00:00.000Z', scheduledEndAt: '2099-01-06T11:00:00.000Z', staffId: PRIYA },
				{ scheduledAt: '2099-01-08T02:00:00.000Z', scheduledEndAt: '2099-01-08T11:00:00.000Z', staffId: LONG_NAME },
				{ scheduledAt: '2099-01-10T02:00:00.000Z', scheduledEndAt: '2099-01-10T11:00:00.000Z', staffId: PRIYA }
			]
		});
		expect(heldSeveralVisits('engagement-1')).toBeUndefined();
	});

	it('changes one Visit in its row, puts it where its new day belongs, and returns to its Change', async () => {
		await setup();

		await button(/^Change .*Jan 5/).click();
		await expect.element(button('Add 3 Visits')).toBeDisabled();
		await page.getByLabelText('Day', { exact: true }).fill('');
		await button('Save changes').click();
		await expect.element(page.getByRole('link', { name: 'Enter the day of the Visit' })).toBeVisible();

		await page.getByLabelText('Day', { exact: true }).fill('2099-01-08');
		await page.getByLabelText('Time', { exact: true }).fill('20:00');
		await page.getByLabelText('End time (optional)').fill('05:00');
		await page.getByRole('combobox', { name: 'Doula' }).selectOptions('staff-lena');
		await button('Save changes').click();
		await expect.element(page.getByRole('link', { name: /^Lena Vasquez/ })).toBeVisible();

		await page.getByRole('combobox', { name: 'Doula' }).selectOptions(LONG_NAME);
		await button('Save changes').click();
		await expect.element(button(/^Change .*Jan 8/)).toHaveFocus();
		expect(heldDays()).toEqual(['2099-01-07', '2099-01-08', '2099-01-09']);
		expect(heldSeveralVisits('engagement-1')?.visits[1]).toMatchObject({ time: '20:00', endTime: '05:00', staffId: LONG_NAME });
	});

	it('leaves a Visit as it was on Cancel', async () => {
		await setup();

		await button(/^Change .*Jan 7/).click();
		await page.getByLabelText('Day', { exact: true }).fill('2099-01-30');
		await button('Cancel').click();

		await expect.element(button(/^Change .*Jan 7/)).toHaveFocus();
		expect(heldDays()).toEqual(['2099-01-05', '2099-01-07', '2099-01-09']);
	});

	it('takes a Visit out, says so, and keeps focus in the list until none is left', async () => {
		await setup();

		await button(/^Remove .*Jan 9/).click();
		await expect.element(page.getByText(/Jan 9.* removed\. 2 Visits left\./)).toBeInTheDocument();
		expect(document.activeElement?.textContent).toContain('Jan 7');
		await button(/^Remove .*Jan 5/).click();
		await expect.element(button('Add 1 Visit')).toBeVisible();
		await expect.element(page.getByText('1 email now', { exact: true })).toBeVisible();
		await button(/^Remove .*Jan 7/).click();

		await expect.element(page.getByText('No Visits to add.')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Choose the days' })).toHaveFocus();
		await expect.element(page.getByRole('link', { name: 'Choose the days' })).toHaveAttribute('href', DAYS);
		await expect.element(button(/^Add /)).not.toBeInTheDocument();
	});

	it('marks each Visit that overlaps another, and adds them anyway on the second press', async () => {
		const overlaps = [
			{ visitIndex: 1, staffId: LONG_NAME, staffName: 'A', scheduledAt: '2099-01-08T03:00:00Z' },
			{ visitIndex: 1, staffId: LONG_NAME, staffName: 'A', scheduledAt: '2099-01-08T05:00:00Z' },
			{ visitIndex: 2, staffId: PRIYA, staffName: 'P', scheduledAt: '2099-01-10T03:00:00Z' }
		];
		let answer = () => jsonResponse({ code: 'VISIT_OVERLAP', message: 'Already has a Visit then', overlaps }, 409);
		await setup({ respond: () => answer() });

		await button('Add 3 Visits').click();
		await expect.element(page.getByText('2 Visits overlap another Visit')).toHaveFocus();
		await expect.element(page.getByText(/Overlaps another Visit: .*10:00pm; .*12:00am/)).toBeVisible();

		await button(/^Remove .*Jan 7/).click();
		await expect.element(button('Add 2 Visits')).toBeVisible();
		await expect.element(page.getByText(/Overlaps another Visit/)).not.toBeInTheDocument();
		overlaps.splice(0, 3, { visitIndex: 1, staffId: PRIYA, staffName: 'P', scheduledAt: '2099-01-10T03:00:00Z' });
		await button('Add 2 Visits').click();
		await expect.element(page.getByText('1 Visit overlaps another Visit')).toBeVisible();

		answer = () => added();
		await button('Add anyway').click();
		await vi.waitFor(() => expect(gotoWithOutcome).toHaveBeenCalledWith(expect.any(String), '2 Visits added.'));
		expect(sent(0).allowOverlap).toBeUndefined();
		expect(sent(2).allowOverlap).toBe(true);
	});

	it('names the Visit a refusal is about, on its row too, and keeps the list', async () => {
		await setup({
			respond: () => jsonResponse({ code: 'INVALID_ARGUMENT', message: 'Refused.', details: { 'visits[1].staffId': 'No accepted Offer' } }, 400)
		});

		await button('Add 3 Visits').click();

		await expect.element(page.getByRole('link', { name: /Jan 7.*: No accepted Offer$/ })).toBeVisible();
		await expect.element(page.getByRole('listitem').getByRole('alert')).toBeVisible();
		expect(gotoWithOutcome).not.toHaveBeenCalled();
		expect(heldDays()).toHaveLength(3);
	});

	it('asks a Doula adding Visits of their own for no one', async () => {
		await setup({ held: { ...three, assignees: undefined, visits: three.visits.map((visit) => ({ ...visit, staffId: '' })) } });

		await button(/^Change .*Jan 5/).click();
		await expect.element(page.getByLabelText('Day', { exact: true })).toBeVisible();
		await expect.element(page.getByRole('combobox', { name: 'Doula' })).not.toBeInTheDocument();
		await button('Cancel').click();
		await button('Add 3 Visits').click();

		await vi.waitFor(() => expect(sent(0).visits[0]).toEqual({ scheduledAt: '2099-01-06T02:00:00.000Z', scheduledEndAt: '2099-01-06T11:00:00.000Z' }));
	});

	it('goes back to the days when no list is held', async () => {
		await setup({ held: 'none' });

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(DAYS, { replaceState: true }));
		await expect.element(page.getByRole('heading', { level: 1 })).not.toBeInTheDocument();
	});
});
