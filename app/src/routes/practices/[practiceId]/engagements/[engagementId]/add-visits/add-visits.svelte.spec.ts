// jscpd:ignore-start -- the route spec's own imports, mocks of the page state, the API and navigation, and its setup(), which a spec file must declare itself
import { SERVICE_PROBLEM } from '#lib/formErrors.js';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import { dropSeveralVisits, heldSeveralVisits, holdSeveralVisits } from '#lib/severalVisits.js';
import { toPageState, bindPage, type RouteVariant } from '../../../../../routeFixture.js';
import { asDoula, draft, engagement, erased, fixture, LONG_NAME, PRIYA } from './page.fixture.js';
import Page from './+page.svelte';
import type { PageProps as PageProperties, RouteParams as RouteParameters } from './$types';
import { goto, pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { question } from '#testing/question.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('$app/navigation', () => import('#testing/routePage.js'));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const CHECK = '/practices/practice-1/engagements/engagement-1/add-visits/check';

async function setup(variant: Partial<RouteVariant<RouteParameters>> = {}, isHeld = false) {
	const shown = { ...fixture, ...variant };
	Object.assign(pageState, toPageState(shown));
	goto.mockReset();
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation((path: string) => Promise.resolve(shown.respond!(path)));
	dropSeveralVisits();
	if (isHeld) holdSeveralVisits(draft);
	await render(Page, { data: shown.component.props?.data as PageProperties['data'], params: fixture.params });
}

// jscpd:ignore-end

const day = (name: string) => page.getByRole('checkbox', { name });
const doula = (weekday: string) => question(weekday);
const check = () => page.getByRole('button', { name: 'Check the Visits' }).click();

async function fillWhen(firstDay: string, lastDay: string) {
	await page.getByLabelText('Start time').fill('21:00');
	await page.getByLabelText('End time (optional)').fill('06:00');
	await page.getByLabelText('First day').fill(firstDay);
	await page.getByLabelText('Last day').fill(lastDay);
}

describe('The several Visits screen (#3936)', () => {
	it('asks for a Doula for each day chosen, and holds one Visit for each of those days', async () => {
		await setup();

		await day('Monday').click();
		await day('Friday').click();
		await fillWhen('2099-01-05', '2099-01-16');
		await expect.element(page.getByText('The next day')).toBeVisible();
		await doula('Monday').choose(PRIYA);
		await doula('Friday').choose(LONG_NAME);
		await expect.element(doula('Tuesday').group).not.toBeInTheDocument();
		await check();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(CHECK));
		expect(heldSeveralVisits('engagement-1')?.visits.map((visit) => [visit.day, visit.staffId])).toEqual([
			['2099-01-05', PRIYA],
			['2099-01-09', LONG_NAME],
			['2099-01-12', PRIYA],
			['2099-01-16', LONG_NAME]
		]);
	});

	it('opens each day on the Doula of the birth, and says who else would be added (#4502)', async () => {
		await setup();

		await day('Monday').click();
		await expect.poll(() => doula('Monday').value()).toBe(PRIYA);
		await expect.element(page.getByText(/to this birth/)).not.toBeInTheDocument();
		await doula('Monday').choose(LONG_NAME);

		await expect.element(page.getByText('Adds Anastasia-Konstantinovna Wojciechowska-Featherstonehaugh to this birth')).toBeVisible();
	});

	it('names each problem, and stays', async () => {
		await setup({ component: bindPage(Page, { data: { ...engagement, doulas: [] } }) });

		await day('Monday').click();
		await check();

		for (const name of ['Enter the time the Visits start', 'Enter the last day', 'Monday: Select who this Visit is for']) {
			await expect.element(page.getByRole('link', { name })).toBeVisible();
		}
		expect(goto).not.toHaveBeenCalled();
	});

	it('refuses a contractor with no accepted Offer before anything is sent', async () => {
		await setup();

		await day('Monday').click();
		await fillWhen('2099-01-05', '2099-01-16');
		await doula('Monday').choose('staff-lena');
		await check();

		await expect.element(page.getByRole('link', { name: /^Monday: Lena Vasquez/ })).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});

	it('asks a Doula adding Visits of their own for no one', async () => {
		await setup(asDoula);

		await day('Monday').click();
		await fillWhen('2099-01-05', '2099-01-05');
		await expect.element(doula('Monday').group).not.toBeInTheDocument();
		await check();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(CHECK));
		expect(heldSeveralVisits('engagement-1')?.visits).toHaveLength(1);
	});

	it('shows again what was answered, and keeps the changed list while the answers stay as they were', async () => {
		await setup({}, true);
		const changed = { ...draft, visits: draft.visits.slice(1) };
		holdSeveralVisits(changed);

		await expect.element(day('Wednesday')).toBeChecked();
		await expect.poll(() => doula('Wednesday').value()).toBe(LONG_NAME);
		await check();
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(CHECK));
		expect(heldSeveralVisits('engagement-1')?.visits).toEqual(changed.visits);

		await page.getByLabelText('Last day').fill('2099-01-07');
		await check();
		await vi.waitFor(() => expect(heldSeveralVisits('engagement-1')?.visits).toHaveLength(2));
	});

	it('offers no form for an erased Client', async () => {
		await setup(erased);

		await expect.element(page.getByText('This Client was erased, so no Visit can be added.')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Check the Visits' })).not.toBeInTheDocument();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('says so when who can go cannot be read', async () => {
		await setup({ respond: () => Response.json({ code: 'INTERNAL', message: 'roster read failed' }, { status: 500 }) });

		await expect.element(page.getByText(SERVICE_PROBLEM)).toBeVisible();
	});
});
