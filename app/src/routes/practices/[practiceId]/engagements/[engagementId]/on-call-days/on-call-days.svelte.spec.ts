// jscpd:ignore-start -- the route spec's own imports, mocks of the page state, the API and navigation, which a spec file must declare itself
import { page, userEvent } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import { bodyText } from '#lib/testResponse.js';
import { toPageState, type RouteVariant } from '../../../../../routeFixture.js';
import { answering, asDoula, engagement, fixture, noWindow, onCall, persephone, withOne, withThree } from './page.fixture.js';
import Page from './+page.svelte';
import type { PageProps as PageProperties, RouteParams as RouteParameters } from './$types';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

const gotoWithOutcome = vi.hoisted(() => vi.fn());
vi.mock('#lib/outcome.js', () => ({ gotoWithOutcome }));
vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('$app/navigation', () => import('#testing/routePage.js'));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
// jscpd:ignore-end

if (!customElements.get('center-l')) registerLayoutPrimitives();

const ON_CALL = '/practices/practice-1/engagements/engagement-1#on-call';

async function setup(variant: Partial<RouteVariant<RouteParameters>> = {}) {
	const shown = { ...fixture, ...variant };
	Object.assign(pageState, toPageState(shown));
	gotoWithOutcome.mockReset();
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation((path: string) => Promise.resolve(shown.respond!(path)));
	await render(Page, { data: engagement as PageProperties['data'], params: fixture.params });
}

const card = (name: string) => page.getByRole('region', { name });
const chips = (name: string) => card(name).getByRole('listitem');
const chip = (name: string, words: string) => card(name).getByRole('button', { name: `${words}, change for ${name}`, exact: true });
const press = (name: string) => page.getByRole('button', { name, exact: true }).click();
const drawer = () => page.getByRole('dialog');
const saved = () => {
	const put = apiFetchWithSession.mock.calls.find(([path]) => String(path).endsWith('/on-call-days'));
	return put && (JSON.parse(bodyText(put[1])) as { doulas: { staffId: string; stretches: { from?: string; to?: string }[] }[] }).doulas;
};

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2099-10-01T15:00:00Z'));
});

afterEach(() => {
	vi.useRealTimers();
});

describe('The on-call days screen (#4242)', () => {
	it('shows each night a Doula holds, how many, and the days nobody holds', async () => {
		await setup();

		await expect.element(card(persephone.name).getByText('18 days')).toBeVisible();
		expect(chips(persephone.name).elements()).toHaveLength(18);
		await expect.element(card('Bo Ng').getByText('16 days')).toBeVisible();
		await expect.element(card('Bo Ng').getByText('Outside the on-call days')).toBeVisible();
		await expect.element(chip('Bo Ng', 'Sep 30')).toBeVisible();
		await expect.element(page.getByText('Nov 11', { exact: true }).first()).toBeVisible();
	});

	it('fills in alternating nights for three Doulas, two of them chosen, and saves only those two', async () => {
		await setup(withThree);

		await press('Fill in days');
		await expect.element(page.getByRole('link', { name: 'Select who is on call first' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Select who is on call next' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Select every other night or every other week' })).toBeVisible();

		await page.getByLabelText('On call first').selectOptions('Bo Ng');
		await page.getByLabelText('On call next').selectOptions('Jordan Reyes');
		await page.getByRole('radio', { name: 'Every other night' }).click();
		await press('Fill in days');

		await expect.element(page.getByText('35 days filled in, not saved')).toBeVisible();
		await expect.element(chip('Bo Ng', 'Oct 9')).toBeVisible();
		await expect.element(chip('Jordan Reyes', 'Oct 10')).toBeVisible();
		await press('Save days');

		await vi.waitFor(() => expect(gotoWithOutcome).toHaveBeenCalledWith(ON_CALL, 'On-call days saved.'));
		expect(saved()?.map(({ staffId, stretches }) => [staffId, stretches.length, stretches[0]])).toEqual([
			['staff-2', 18, { from: '2099-10-09', to: '2099-10-09' }],
			['staff-3', 17, { from: '2099-10-10', to: '2099-10-10' }]
		]);
	});

	it('takes the other Doula of two as next, from today when on call has started', async () => {
		vi.setSystemTime(new Date('2099-10-20T15:00:00Z'));
		await setup();

		await expect.element(page.getByLabelText('Starting')).toHaveValue('2099-10-20');
		expect(page.getByLabelText('On call next').query()).toBeNull();
		await page.getByLabelText('On call first').selectOptions('Bo Ng');
		await page.getByRole('radio', { name: 'Every other week' }).click();
		await page.getByLabelText('Starting').fill('2099-11-20');
		await press('Fill in days');
		await expect.element(page.getByRole('link', { name: 'Enter a day from Oct 9 to Nov 12' })).toBeVisible();
		await page.getByLabelText('Starting').fill('2099-10-20');
		await press('Fill in days');

		await expect.element(chip('Bo Ng', 'Oct 20 to Oct 26')).toBeVisible();
		await expect.element(chip(persephone.name, 'Oct 27 to Nov 2')).toBeVisible();
		await expect.element(chip(persephone.name, 'Oct 19')).toBeVisible();
	});

	it('changes one night from the keyboard, and puts focus back on it', async () => {
		await setup();

		await expect.element(chip('Bo Ng', 'Oct 10')).toBeVisible();
		chip('Bo Ng', 'Oct 10').element().focus();
		await userEvent.keyboard('{Enter}');
		await expect.element(drawer().getByLabelText('First day')).toHaveFocus();
		await drawer().getByLabelText('Last day').fill('2099-10-12');
		await press('Done');
		await expect.element(drawer().getByRole('link', { name: 'These days overlap Oct 12' })).toBeVisible();

		await drawer().getByLabelText('Last day').fill('2099-10-09');
		await press('Done');
		await expect.element(drawer().getByRole('link', { name: 'The last day must be on or after the first day' })).toBeVisible();

		await drawer().getByLabelText('Last day').fill('2099-10-11');
		await press('Done');

		await expect.element(chip('Bo Ng', 'Oct 10 to Oct 11')).toHaveFocus();
		await press('Save days');
		await vi.waitFor(() => expect(saved()?.map(({ staffId }) => staffId)).toEqual(['staff-2']));
	});

	it('removes a stretch and adds one, moving focus each time', async () => {
		await setup(withOne);

		await expect.element(page.getByRole('button', { name: 'Fill in days' })).not.toBeInTheDocument();
		await chip(persephone.name, 'Oct 9 to Oct 20').click();
		await press('Remove');
		await expect.element(card(persephone.name).getByText('35 days, all on-call days')).toBeVisible();
		await expect.element(page.getByRole('button', { name: `Choose days for ${persephone.name}` })).toHaveFocus();

		await press(`Choose days for ${persephone.name}`);
		await expect.element(drawer().getByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
		await drawer().getByLabelText('First day').fill('2099-11-12');
		await press('Done');
		await expect.element(chip(persephone.name, 'Nov 12')).toHaveFocus();
		await expect.element(card(persephone.name).getByText('1 day', { exact: true })).toBeVisible();
	});

	it('closes the drawer with nothing changed', async () => {
		await setup();

		await chip('Bo Ng', 'Oct 10').click();
		await press('Close');
		await expect.element(drawer()).not.toBeInTheDocument();
		await press('Save days');

		await vi.waitFor(() => expect(gotoWithOutcome).toHaveBeenCalledWith(ON_CALL, 'No days changed.'));
		expect(saved()).toBeUndefined();
	});

	it('stays with the reason when the save is refused', async () => {
		await setup({
			respond: (path) =>
				path.endsWith('/on-call-days') ? Response.json({ code: 'not_found', message: 'This doula is not on this birth.' }, { status: 404 }) : answering(onCall)(path)
		});

		await chip('Bo Ng', 'Oct 10').click();
		await press('Remove');
		await press('Save days');

		await expect.element(page.getByText('This doula is not on this birth.')).toBeVisible();
		await expect.element(chip('Bo Ng', 'Oct 12')).toBeVisible();
		expect(gotoWithOutcome).not.toHaveBeenCalled();
	});

	it.each([
		['a Doula who is not an Owner or Admin', asDoula, 'Only a Practice Owner or Admin can change on-call days.'],
		['a birth with no due date', noWindow, 'Add a due date to see on-call days.'],
		['a birth with no Doula', { respond: answering({ ...onCall, doulas: [] }) }, 'No Doula on this birth.']
	] as const)('offers %s no form', async (_, variant, words) => {
		await setup(variant);

		await expect.element(page.getByText(words)).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Save days' })).not.toBeInTheDocument();
	});
});
