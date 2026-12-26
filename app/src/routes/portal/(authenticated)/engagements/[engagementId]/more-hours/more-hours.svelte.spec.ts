import { SERVICE_PROBLEM } from '#lib/formErrors.js';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import type { Contract } from '#lib/contract.js';
import { jsonResponse } from '#lib/testResponse.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { pageState } from '#testing/routePage.js';
import { sent } from '#testing/sectionCalls.js';
import { toPageState } from '../../../../../routeFixture.js';
import Page from './+page.svelte';
import { atOnePrice, contract, contractAfter, fixture, waiting } from './page.fixture.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const signPath = '/api/portal/engagements/engagement-1/contract/added-hours/sign';

async function setup(stored: Contract = contract, onSign: () => Response = () => jsonResponse(contractAfter)) {
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation((path: string) => {
		if (path === signPath) return Promise.resolve(onSign());
		return Promise.resolve(path.endsWith('/pdf') ? new Response(new Blob(['PDF'])) : jsonResponse(stored));
	});
	await render(Page);
}

const button = (name: string) => page.getByRole('button', { name });
const consent = () => page.getByRole('checkbox', { name: 'I agree to these hours and this price, and I am signing electronically' });

async function fillIn() {
	await button('I agree to sign electronically').click();
	await page.getByLabelText('Full legal name').fill('Anne-Marie Ochieng-Whitfield');
	await consent().click();
}

const changed = (now: Contract) => () =>
	jsonResponse({ code: 'CONTRACT_CHANGED', message: 'These hours changed since you opened this page.', conflict: now }, 409);

describe('More hours, in the portal (#4284)', () => {
	it('shows the hours, their price and the new total, and signs them', async () => {
		await setup();
		await expect.element(page.getByText('120.25 hours at $45.00 an hour')).toBeVisible();
		await expect.element(page.getByText('$22,262.50')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Send a message' })).toHaveAttribute('href', '/portal/engagements/engagement-1/messages');

		await fillIn();
		await button('Agree').click();

		await expect.element(page.getByRole('status').filter({ hasText: 'Agreed' })).toHaveFocus();
		expect(sent()).toContainEqual(['POST', signPath, { fullLegalName: 'Anne-Marie Ochieng-Whitfield', attestation: true, addedHoursId: 'added-1' }]);
		await button('Download (PDF)').click();
		await vi.waitFor(() => {
			expect(apiFetchWithSession).toHaveBeenCalledWith('/api/portal/engagements/engagement-1/contract/added-hours/added-1/pdf');
		});
	});

	it('asks for care at one price in its own words (ADR-0090)', async () => {
		await setup({ ...contract, addedHours: [atOnePrice] });
		await expect.element(page.getByText('$12,031.25')).toBeVisible();
		await button('I agree to sign electronically').click();
		await expect.element(page.getByRole('checkbox', { name: 'I agree to this care and this price, and I am signing electronically' })).toBeVisible();
		await button('Agree').click();

		await expect.element(page.getByRole('link', { name: 'Confirm that you agree to this care and this price' })).toBeVisible();
	});

	it('refuses an empty form', async () => {
		await setup();
		await button('I agree to sign electronically').click();
		await button('Agree').click();

		await expect.element(page.getByRole('link', { name: 'Confirm that you agree to these hours and this price' })).toBeVisible();
		expect(sent().filter(([method]) => method === 'POST')).toHaveLength(0);
	});

	it('shows the new figures when the hours changed, and asks for consent again', async () => {
		const next = { ...waiting, id: 'added-2', terms: [{ label: 'Your new contract price', value: '$12,000.00' }] };
		await setup(contract, changed({ ...contract, addedHours: [next] }));
		await fillIn();
		await button('Agree').click();

		await expect.element(page.getByText('This changed since you opened the page. Read it again before you agree.')).toBeVisible();
		await expect.element(page.getByText('$12,000.00')).toBeVisible();
		await expect.element(consent()).not.toBeChecked();
	});

	it('says there is nothing to agree to when the hours were withdrawn under the form', async () => {
		await setup(contract, changed({ ...contract, addedHours: [] }));
		await fillIn();
		await button('Agree').click();

		await expect.element(page.getByText('Nothing to agree to.')).toBeVisible();
		await expect.element(button('Agree')).not.toBeInTheDocument();
	});

	it('keeps the form through any other refusal', async () => {
		await setup(contract, () => jsonResponse({ code: 'INTERNAL', message: 'Something went wrong' }, 500));
		await fillIn();
		await button('Agree').click();

		await expect.element(page.getByText(SERVICE_PROBLEM)).toBeVisible();
		await expect.element(page.getByLabelText('Full legal name')).toHaveValue('Anne-Marie Ochieng-Whitfield');
	});

	it('has nothing to sign once nothing waits', async () => {
		await setup(contractAfter);

		await expect.element(page.getByText('Nothing to agree to.')).toBeVisible();
	});
});
