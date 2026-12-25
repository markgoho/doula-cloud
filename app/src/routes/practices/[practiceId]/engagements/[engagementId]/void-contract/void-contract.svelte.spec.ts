// jscpd:ignore-start -- the route spec's own imports, mocks of the page state, the API and navigation, which a spec file must declare itself
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import { jsonResponse } from '#lib/testResponse.js';
import { toPageState, type RouteVariant } from '../../../../../routeFixture.js';
import { answering, asDoula, balance, fixture, onItsWay, retainer, withNoneOpen } from './page.fixture.js';
import Page from './+page.svelte';
import type { PageProps as PageProperties, RouteParams as RouteParameters } from './$types';
import { goto, pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('$app/navigation', () => import('#testing/routePage.js'));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const CONTRACT = '/api/practices/practice-1/engagements/engagement-1/contract';

async function setup(variant: Partial<RouteVariant<RouteParameters>> = {}, voided: () => Response = answering([], 'voided')) {
	const shown = { ...fixture, ...variant };
	Object.assign(pageState, toPageState(shown));
	goto.mockReset();
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation((path: string) =>
		Promise.resolve(path === `${CONTRACT}/void` ? voided() : shown.respond!(path))
	);
	// jscpd:ignore-end
	await render(Page, { data: shown.component.props?.data as PageProperties['data'], params: fixture.params });
}

const box = (reference: string) => page.getByRole('checkbox', { name: reference });
const voidIt = () => page.getByRole('button', { name: 'Void this Contract' }).click();
const sent = () =>
	apiFetchWithSession.mock.calls.filter(([path]) => path === `${CONTRACT}/void`).map(([, init]) => (init as RequestInit).body);

const changed = (conflict: object) => () =>
	jsonResponse({ code: 'INVOICES_CHANGED', message: 'An Invoice you chose changed.', conflict }, 409);

describe('The void Contract screen (#4433)', () => {
	it('lists each open Invoice unticked, with what is owed and when, and the total that stays owed', async () => {
		await setup();

		await expect.element(page.getByRole('group', { name: 'Invoices to void too' })).toBeVisible();
		await expect.element(box(retainer.reference)).not.toBeChecked();
		await expect.element(box(retainer.reference)).toHaveAccessibleDescription('$125,000.01, due Jan 15, 2099');
		await expect.element(box(balance.reference)).not.toBeChecked();
		await expect.element(page.getByText('3 Invoices, $125,700.01')).toBeVisible();
	});

	it('shows an Invoice with a payment on its way, and offers no checkbox for it', async () => {
		await setup();

		await expect.element(page.getByText('$200.00, due Mar 15, 2099')).toBeVisible();
		await expect.element(page.getByText('Payment on its way')).toBeVisible();
		await expect.element(box(onItsWay.reference)).not.toBeInTheDocument();
	});

	it('voids the Contract with the ticked Invoices, and says so on the record', async () => {
		await setup();

		await box(balance.reference).click();
		await expect.element(page.getByText('1 Invoice, $500.00')).toBeVisible();
		await expect.element(page.getByText('2 Invoices, $125,200.01')).toBeVisible();
		await voidIt();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/practices/practice-1/engagements/engagement-1#contract'));
		expect(sent()).toEqual([JSON.stringify({ invoiceIds: [balance.id] })]);
	});

	it('says nothing stays owed once every Invoice is ticked', async () => {
		await setup({ respond: answering([retainer]) });

		await expect.element(page.getByText('1 Invoice, $125,000.01')).toBeVisible();
		await box(retainer.reference).click();

		await expect.element(page.getByText('Nothing', { exact: true })).toBeVisible();
	});

	it('voids the Contract alone where nothing is ticked', async () => {
		await setup();

		await voidIt();

		await vi.waitFor(() => expect(goto).toHaveBeenCalled());
		expect(sent()).toEqual([undefined]);
	});

	it('names each Invoice that changed, lists them again and keeps the ticks that still stand', async () => {
		await setup(
			{},
			changed({
				changed: [{ ...retainer, status: 'paid' }, onItsWay],
				openInvoices: [balance, onItsWay]
			})
		);
		await box(retainer.reference).click();
		await box(balance.reference).click();

		await voidIt();

		await expect.element(page.getByRole('alert')).toBeVisible();
		await expect.element(page.getByText('An Invoice you chose changed.')).toBeVisible();
		await expect.element(page.getByText('INV-0001: Already paid')).toBeVisible();
		await expect.element(page.getByText('INV-0003: Payment on its way')).toBeVisible();
		await expect.element(box(retainer.reference)).not.toBeInTheDocument();
		await expect.element(box(balance.reference)).toBeChecked();
		expect(goto).not.toHaveBeenCalled();
	});

	it('says any other refusal in its own words', async () => {
		await setup({}, () => jsonResponse('The Contract is not signed.', 409));

		await voidIt();

		await expect.element(page.getByText('The Contract is not signed.')).toBeVisible();
	});

	it('draws no list where no Invoice is open', async () => {
		await setup(withNoneOpen);

		await expect.element(page.getByRole('button', { name: 'Void this Contract' })).toBeVisible();
		await expect.element(page.getByRole('group')).not.toBeInTheDocument();
		await expect.element(page.getByText('Stays owed')).not.toBeInTheDocument();
	});

	it.each([
		['voided', 'This Contract is void.'],
		['sent', 'Only a signed Contract can be voided.']
	])('offers no void of a %s Contract', async (status, words) => {
		await setup({ respond: answering([], status) });

		await expect.element(page.getByText(words)).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Void this Contract' })).not.toBeInTheDocument();
	});

	it('offers a Doula no void, and reads nothing', async () => {
		await setup(asDoula);

		await expect.element(page.getByText('Only a Practice Owner or Admin can void a Contract.')).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});
});
