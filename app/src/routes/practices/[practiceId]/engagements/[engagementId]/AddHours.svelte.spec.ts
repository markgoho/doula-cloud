import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { AddedHours } from '#lib/addedHours.js';
import type { Contract } from '#lib/contract.js';
import type { EngagementHours } from '#lib/hours.js';
import { noteWrite } from '#lib/heldReads.svelte.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import { jsonResponse } from '#lib/testResponse.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { contractScreen } from '#testing/contractSection.js';
import { sent } from '#testing/sectionCalls.js';
import { sectionFacts } from '#testing/sectionFacts.js';
import { loadFailure } from '#testing/sectionPane.js';
import { ContractSection } from './contractSection.svelte.js';
import HoursPane from './HoursPane.svelte';
import { HoursSection } from './hoursSection.svelte.js';
import { contract, detail, hours, session } from './page.fixture.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('$app/state', () => import('#testing/routePage.js'));

if (!customElements.get('center-l')) registerLayoutPrimitives();

const base = '/api/practices/practice-1/engagements/engagement-1/contract/added-hours';
const byTheHour: Contract = {
	...contract,
	status: 'signed',
	amountCents: 222_000,
	postpartumHours: { minutes: 1200, overnightMinutes: 1440, hourlyCents: 4500, overnightHourlyCents: 5500, included: false }
};
const waiting: AddedHours = {
	id: 'added-1',
	state: 'waiting',
	minutes: 600,
	overnightMinutes: 480,
	hourlyCents: 4500,
	overnightHourlyCents: 5500,
	amountCents: 89_000,
	contractAmountBeforeCents: 222_000,
	contractAmountAfterCents: 311_000,
	added: { at: '2026-12-22T15:00:00Z', by: 'Renata Alvarez' },
	terms: []
};
const agreed: AddedHours = { ...waiting, state: 'agreed', agreed: { at: '2026-12-23T15:00:00Z', by: 'Camille Boyd' } };
const withWaiting: Contract = { ...byTheHour, addedHours: [waiting] };

interface SetupOptions {
	stored?: Contract;
	hoursNow?: EngagementHours;
	roles?: typeof session.roles;
	isClientErased?: boolean;
	write?: () => Response;
}

async function setup({ stored = byTheHour, hoursNow = hours, roles = ['admin'], isClientErased = false, write = () => jsonResponse(withWaiting, 201) }: SetupOptions = {}) {
	const now = { stored };
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		if (init?.method === 'POST') return Promise.resolve(write());
		if (path.endsWith('/hours')) return Promise.resolve(jsonResponse(hoursNow));
		return Promise.resolve(jsonResponse(now.stored));
	});
	const { facts, changed } = sectionFacts({ ...detail, kind: 'postpartum', hasHours: true, hasContract: true });
	const section = new HoursSection({ facts, reference: () => ({ practiceId: 'practice-1', engagementId: 'engagement-1' }) });
	const contractSection = new ContractSection(contractScreen({ facts, session: () => ({ ...session, roles, isContractor: false }) }));
	await page.viewport(1280, 900);
	await render(HoursPane, {
		section,
		timeZone: 'America/New_York',
		isClientErased,
		adding: { section: contractSection, clientName: 'Camille Boyd', firstName: 'Camille' },
		loadFailure
	});
	await Promise.all([section.load(), contractSection.load()]);
	return { changed, now };
}

const button = (name: string | RegExp) => page.getByRole('button', { name });
const add = () => button('Add hours');
const posts = () => sent().filter(([method]) => method === 'POST');
const refusal = (message: string, extra: object = {}) => () => jsonResponse({ code: 'FAILED_PRECONDITION', message, ...extra }, 409);

async function typeHours(daytime: string, overnight: string) {
	await add().click();
	await page.getByLabelText('Hours, daytime').fill(daytime);
	await page.getByLabelText('Hours, overnight').fill(overnight);
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
	noteWrite('/api/practices/practice-1/between-cases');
});

describe('adding hours to a signed Contract (#4284)', () => {
	it('shows the new price as the hours are typed, and sends them', async () => {
		const { changed } = await setup();
		await typeHours('10', '8');

		await expect.element(page.getByText('$890.00')).toBeVisible();
		await expect.element(page.getByText('$3,110.00')).toBeVisible();
		await expect.element(page.getByText('Daytime: 19.5 hours left, Overnight: 6 hours left')).toBeVisible();
		await button('Send to Camille').click();

		await expect.element(page.getByRole('status').filter({ hasText: 'Sent to Camille Boyd' })).toHaveFocus();
		expect(posts()).toEqual([['POST', base, { minutes: 600, overnightMinutes: 480, contractAmountCents: 222_000 }]]);
		await expect.element(page.getByText('10 more hours, daytime, and 8 hours overnight')).toBeVisible();
		await expect.element(page.getByText('Sent Dec 22 by Renata Alvarez')).toBeVisible();
		await expect.element(add()).not.toBeInTheDocument();
		expect(changed).toHaveBeenCalledWith('contractChanged');
	});

	it('refuses no hours, and can be canceled', async () => {
		await setup();
		await typeHours('', '');
		await button('Send to Camille').click();

		await expect.element(page.getByRole('link', { name: 'Enter the hours, to the nearest quarter of an hour' })).toBeVisible();
		expect(posts()).toEqual([]);
		await button('Cancel').click();
		await expect.element(add()).toBeVisible();
	});

	it('shows the new figures when the price moved under the form', async () => {
		const conflict: Contract = { ...byTheHour, amountCents: 311_000, addedHours: [agreed] };
		const { changed } = await setup({ write: refusal('The price of this Contract changed.', { code: 'CONTRACT_CHANGED', conflict }) });
		await typeHours('10', '');
		await button('Send to Camille').click();

		await expect.element(page.getByText('The price of this Contract changed.').first()).toBeVisible();
		await expect.element(page.getByText('$3,560.00')).toBeVisible();
		expect(changed).toHaveBeenCalledWith('contractHoursMoved');
		await button('Cancel').click();
		await expect.element(button('Add more hours')).toBeVisible();
	});

	it('shows the hours a colleague sent first', async () => {
		const { now } = await setup({ write: refusal('Hours added to this Contract are already waiting for the Client.') });
		now.stored = withWaiting;
		await typeHours('5', '');
		await button('Send to Camille').click();

		await expect.element(page.getByRole('alert')).toHaveTextContent('already waiting for the Client');
		await expect.element(page.getByText('Waiting for Camille Boyd')).toBeVisible();
	});

	it('withdraws hours that wait', async () => {
		await setup({ stored: withWaiting, write: () => jsonResponse(byTheHour) });
		await button(/^Withdraw/).click();

		await expect.element(page.getByRole('status').filter({ hasText: 'Hours withdrawn' })).toHaveFocus();
		expect(posts()).toEqual([['POST', `${base}/added-1/withdraw`, undefined]]);
		await expect.element(add()).toBeVisible();
	});

	it('says why hours could not be withdrawn, over the Contract as it is now', async () => {
		const { now } = await setup({ stored: withWaiting, write: refusal('These hours are not waiting for the Client.') });
		now.stored = { ...byTheHour, addedHours: [agreed] };
		await button(/^Withdraw/).click();

		await expect.element(page.getByRole('alert')).toHaveTextContent('These hours are not waiting for the Client.');
		await expect.element(button('Add more hours')).toBeVisible();
	});

	it('asks for one kind of hours where there is one rate', async () => {
		await setup({
			stored: { ...byTheHour, postpartumHours: { minutes: 1200, hourlyCents: 4500, included: false } },
			hoursNow: { ...hours, balances: [{ kind: 'any', boughtMinutes: 1200, usedMinutes: 0, leftMinutes: 1200, overMinutes: 0 }] }
		});
		await add().click();

		await expect.element(page.getByRole('dialog', { name: 'Add hours' }).getByLabelText('Hours', { exact: true })).toHaveFocus();
		await expect.element(page.getByText('Hourly rate')).toBeVisible();
	});

	it.each([
		['a Doula who is neither an Owner nor an Admin', { roles: ['doula'] as const }],
		['hours included with a birth', { stored: contract, hoursNow: { ...hours, included: true } }],
		['a voided Contract', { stored: { ...byTheHour, status: 'voided' } }],
		['an erased Client', { isClientErased: true }],
		['care that has ended', { hoursNow: { ...hours, ended: true } }]
	])('offers nothing for %s', async (_name, options) => {
		await setup(options as SetupOptions);

		await expect.element(page.getByRole('heading', { name: 'By Doula' })).toBeVisible();
		expect(add().elements()).toHaveLength(0);
	});

	it('shows a Doula what waits, with no way to withdraw it', async () => {
		const { amountCents: _amount, ...noMoney } = waiting;
		await setup({ stored: { ...byTheHour, addedHours: [noMoney] }, roles: ['doula'] });

		await expect.element(page.getByText('Waiting for Camille Boyd')).toBeVisible();
		expect(button(/^Withdraw/).elements()).toHaveLength(0);
	});
});
