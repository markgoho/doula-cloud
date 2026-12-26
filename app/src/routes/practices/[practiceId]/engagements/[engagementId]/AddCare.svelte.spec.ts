import { page } from 'vitest/browser';
import { createRawSnippet } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { AddedHours } from '#lib/addedHours.js';
import type { Contract } from '#lib/contract.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import type { RatesResponse } from '#lib/rates.js';
import '#lib/styles/app.css';
import { jsonResponse } from '#lib/testResponse.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { contractScreen } from '#testing/contractSection.js';
import { sent } from '#testing/sectionCalls.js';
import { sectionFacts } from '#testing/sectionFacts.js';
import AddCare from './AddCare.svelte';
import { ContractSection } from './contractSection.svelte.js';
import { contract, detail, session } from './page.fixture.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('$app/state', () => import('#testing/routePage.js'));

if (!customElements.get('center-l')) registerLayoutPrimitives();

const path = '/api/practices/practice-1/engagements/engagement-1/contract/added-hours';
const birth: Contract = { ...contract, status: 'signed', amountCents: 240_000 };
const waiting: AddedHours = {
	id: 'added-1',
	state: 'waiting',
	description: '5 more visits',
	amountCents: 90_000,
	added: { at: '2026-12-22T15:00:00Z', by: 'Renata Alvarez' },
	terms: []
};
const sellsBothWays: RatesResponse = {
	rates: [{ kind: 'postpartum', amountCents: 90_000 }],
	postpartumHours: { hourlyCents: 4500 }
};

interface SetupOptions {
	stored?: Contract;
	rates?: () => Response;
	roles?: typeof session.roles;
	canAdd?: boolean;
	isPostpartum?: boolean;
	write?: () => Response;
}

async function setup({ stored = birth, rates = () => jsonResponse(sellsBothWays), roles = ['admin'], canAdd = true, isPostpartum = false, write = () => jsonResponse({ ...birth, addedHours: [waiting] }, 201) }: SetupOptions = {}) {
	apiFetchWithSession.mockImplementation((called: string, init?: RequestInit) => {
		if (init?.method === 'POST') return Promise.resolve(write());
		return Promise.resolve(called.endsWith('/rates') ? rates() : jsonResponse(stored));
	});
	const { facts } = sectionFacts({ ...detail, kind: 'birth', hasContract: true });
	const section = new ContractSection(contractScreen({ facts, session: () => ({ ...session, roles, isContractor: false }) }));
	await page.viewport(1280, 900);
	await render(AddCare, {
		section,
		clientName: 'Camille Boyd',
		firstName: 'Camille',
		timeZone: 'America/New_York',
		canAdd,
		isPostpartum,
		children: createRawSnippet(() => ({ render: () => '<p>Agreed care</p>' }))
	});
	await section.load();
}

const button = (name: string | RegExp) => page.getByRole('button', { name });
const add = () => button('Add postpartum care');
const posts = () => sent().filter(([method]) => method === 'POST');

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

describe('postpartum care added to a signed birth Contract (ADR-0090)', () => {
	it('offers more care where the Contract already sells postpartum care (#4903)', async () => {
		await setup({ isPostpartum: true });

		await expect.element(button('Add more care')).toBeVisible();
		expect(add().elements()).toHaveLength(0);
	});

	it('sends a package at one price, over the new Contract price', async () => {
		await setup();
		await add().click();
		await page.getByRole('radio', { name: 'One price' }).click();
		await expect.element(page.getByLabelText('Price, in dollars')).toHaveValue('900.00');
		await expect.element(page.getByText('$3,300.00')).toBeVisible();
		await page.getByLabelText('What are you adding?').fill('5 more visits');
		await button('Send to Camille').click();

		await expect.element(page.getByRole('status').filter({ hasText: 'Sent to Camille Boyd' })).toHaveFocus();
		expect(posts()).toEqual([['POST', path, { description: '5 more visits', amountCents: 90_000, contractAmountCents: 240_000 }]]);
		await expect.element(page.getByText('Waiting for Camille Boyd')).toBeVisible();
		await expect.element(add()).not.toBeInTheDocument();
	});

	it('sends hours at the rates typed', async () => {
		await setup();
		await add().click();
		await page.getByRole('radio', { name: 'By the hour' }).click();
		await page.getByLabelText('Hours', { exact: true }).fill('10');
		await expect.element(page.getByText('$2,850.00')).toBeVisible();
		await button('Send to Camille').click();

		await vi.waitFor(() => {
			expect(posts()).toEqual([['POST', path, { minutes: 600, hourlyCents: 4500, contractAmountCents: 240_000 }]]);
		});
	});

	it('refuses care it does not describe, and still offers one price with the rates unread', async () => {
		await setup({ rates: () => jsonResponse({ code: 'INTERNAL', message: 'no' }, 500) });
		await add().click();
		await button('Send to Camille').click();

		await expect.element(page.getByRole('link', { name: "Enter what you're adding" })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Enter a price greater than $0' })).toBeVisible();
		expect(posts()).toEqual([]);
	});

	it('withdraws what waits', async () => {
		await setup({ stored: { ...birth, addedHours: [waiting] }, write: () => jsonResponse(birth) });
		await button('Withdraw 5 more visits').click();

		await expect.element(page.getByRole('status').filter({ hasText: 'Added care withdrawn' })).toHaveFocus();
		expect(posts()).toEqual([['POST', `${path}/added-1/withdraw`, undefined]]);
	});

	it('offers more once some was agreed', async () => {
		await setup({ stored: { ...birth, addedHours: [{ ...waiting, state: 'agreed', agreed: { at: '2026-12-23T15:00:00Z', by: 'Camille Boyd' } }] } });

		await expect.element(button('Add more care')).toBeVisible();
	});

	it.each([
		['a Doula who is neither an Owner nor an Admin', { roles: ['doula'] as const }],
		['care that has ended', { canAdd: false }]
	])('offers nothing for %s', async (_name, options) => {
		await setup(options as SetupOptions);

		await expect.element(page.getByText('Agreed care')).toBeVisible();
		expect(add().elements()).toHaveLength(0);
	});
});
