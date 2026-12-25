import { SERVICE_PROBLEM } from '#lib/formErrors.js';
import { page as testPage } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { sentJson } from '#testing/sentRequests.js';
import Page from './+page.svelte';
import { toPageState } from '../../../../routeFixture.js';
import { chargeRule } from '#testing/claimRules.js';
import { charges, fixture } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const visitLabel = 'Charge per 15 minutes, T1032 HD TS U7 U8';
const birthLabel = 'Charge per birth, T1033';

async function setup({ load = () => jsonResponse({ charges, rules: [chargeRule] }), put }: { load?: () => Response; put?: () => Response } = {}) {
	const sent: unknown[] = [];
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) => {
		if (init?.method !== 'PUT') return Promise.resolve(load());
		const body = sentJson(init);
		sent.push(body);
		return Promise.resolve(put ? put() : jsonResponse({ ...(body as object), rules: [chargeRule] }));
	});
	await render(Page, {});
	return { sent };
}

const save = () => testPage.getByRole('button', { name: 'Save' }).click();

describe('Claim charges settings screen (#3705)', () => {
	it('names each service by its code and unit, with the charge that is set', async () => {
		await setup();

		await expect.element(testPage.getByLabelText(visitLabel)).toHaveValue('99999.99');
		await expect.element(testPage.getByLabelText(birthLabel)).toHaveDisplayValue('');
	});

	it('opens the rule a charge follows, with its source and the day it was checked', async () => {
		await setup();

		await testPage.getByText('Rule and source for a charge').click();

		await expect.element(testPage.getByRole('link', { name: /General Billing Guidelines/ })).toHaveAttribute('href', chargeRule.sources[0]?.url);
		await expect.element(testPage.getByText('Last checked: Dec 22, 2026')).toBeVisible();
	});

	it('saves on Enter, sends an empty box as no charge, and says what was saved', async () => {
		const { sent } = await setup();

		await testPage.getByLabelText(visitLabel).fill('');
		await testPage.getByLabelText(birthLabel).fill('900');
		testPage.getByLabelText(birthLabel).element().closest('form')!.requestSubmit();

		await expect
			.element(testPage.getByRole('status').filter({ hasText: 'Claim charges saved. T1032 HD TS U7 U8 none, T1033 $900.00.' }))
			.toBeVisible();
		expect(sent).toEqual([
			{
				charges: [
					{ procedureCode: 'T1032', modifiers: ['HD', 'TS', 'U7', 'U8'], unit: '15-minute' },
					{ procedureCode: 'T1033', modifiers: [], unit: 'birth', amountCents: 90_000 }
				]
			}
		]);
	});

	it.each(['0', '0.001', '100000'])('refuses %s in the summary and beside its box, and sends nothing', async (typed) => {
		const { sent } = await setup();

		await testPage.getByLabelText(birthLabel).fill(typed);
		await save();

		const link = testPage.getByRole('link', { name: 'Enter a T1033 charge from $0.01 to $99,999.99, or leave it empty' });
		await expect.element(link).toHaveAttribute('href', '#claim-charge-1');
		await expect.element(testPage.getByLabelText(birthLabel)).toHaveAttribute('aria-invalid', 'true');
		expect(sent).toEqual([]);
	});

	it("puts the server's refusal of a charge beside its box", async () => {
		await setup({
			put: () => jsonResponse({ message: 'Check the claim charges and try again', details: { 'charges[1].amountCents': 'Enter a smaller charge' } }, 400)
		});

		await save();

		await expect.element(testPage.getByRole('link', { name: 'Enter a smaller charge' })).toHaveAttribute('href', '#claim-charge-1');
	});

	it('says the charges could not be loaded, with no form to fill', async () => {
		await setup({ load: () => jsonResponse({ message: 'could not load the charges' }, 500) });

		await expect.element(testPage.getByText(SERVICE_PROBLEM)).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Save' })).not.toBeInTheDocument();
	});
});
