// jscpd:ignore-start -- the route spec's own imports, mocks of the page state, the API and navigation, which a spec file must declare itself
import { SERVICE_PROBLEM } from '#lib/formErrors.js';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import { toApiResponder, toPageState } from '../../../../../../../routeFixture.js';
import { jsonResponse } from '#lib/testResponse.js';
import { completePreview, fixture, hoursPreview, noLengthPreview, noNpiPreview } from './page.fixture.js';
import Page from './+page.svelte';
import type { PageProps as PageProperties } from './$types';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

const fixtureData = fixture.component.props?.data as PageProperties['data'];

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const gotoWithOutcome = vi.hoisted(() => vi.fn());
vi.mock('#lib/outcome.js', () => ({ gotoWithOutcome }));
// jscpd:ignore-end

async function setup(respond: (path: string, init?: RequestInit) => Promise<Response> | Response = toApiResponder(fixture)) {
	apiFetchWithSession.mockReset();
	gotoWithOutcome.mockReset();
	apiFetchWithSession.mockImplementation(respond);
	await render(Page, { data: fixtureData, params: fixture.params });
}

describe('The Superbill check-your-answers screen (#3393)', () => {
	it('lists what is missing, with the NPI line, and still offers to issue', async () => {
		await setup();

		await expect.element(page.getByRole('heading', { level: 1, name: 'Check your answers before issuing' })).toBeVisible();
		await expect.element(page.getByText('has no NPI. An insurer is likely to refuse it.', { exact: false }).first()).toBeVisible();
		await expect.element(page.getByText("The Client's date of birth is missing.")).toBeVisible();
		await expect.element(page.getByText("The Client's address is missing.")).toBeVisible();
		await expect.element(page.getByText("The Practice's billing EIN is missing.")).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Issue Superbill' })).toBeEnabled();
	});

	it('lists nothing as missing when every detail is entered', async () => {
		await setup(() => jsonResponse(completePreview));

		await expect.element(page.getByRole('heading', { level: 1, name: 'Check your answers before issuing' })).toBeVisible();
		await expect.element(page.getByText('Missing details')).not.toBeInTheDocument();
		await expect.element(page.getByText('May 4, 1991')).toBeVisible();
		await expect.element(page.getByText(/Mar \d+, 2027, /).first()).toBeVisible();
		await expect.element(page.getByText(/\d{4}-\d{2}-\d{2}/)).not.toBeInTheDocument();
	});

	it("shows the Contract's price and what is not paid of it when they are included", async () => {
		await setup(() => jsonResponse(completePreview));

		await expect.element(page.getByText('Contract price', { exact: true })).toBeVisible();
		await expect.element(page.getByText('$9,999,999.00')).toBeVisible();
		await expect.element(page.getByText('Contract price not paid', { exact: true })).toBeVisible();
		await expect.element(page.getByText('$9,995,499.00')).toBeVisible();
	});

	it("says the Contract's price is not included when it was not chosen", async () => {
		await setup();

		await expect.element(page.getByText('Not included').first()).toBeVisible();
		await expect.element(page.getByText('$9,999,999.00')).not.toBeInTheDocument();
	});

	it("says why a chosen Contract's price will not be printed", async () => {
		const contractPriceRefusal = "There is no signed Contract, so its price can't be included.";
		await setup(() => jsonResponse({ ...noNpiPreview, draft: { ...noNpiPreview.draft, includeContractPrice: true, contractPrice: undefined, contractPriceRefusal } }));

		await expect.element(page.getByText(contractPriceRefusal)).toBeVisible();
	});

	it('shows the hours, the rate and the date of the birth when they are included', async () => {
		await setup(() => jsonResponse(hoursPreview));

		await expect.element(page.getByText('120 hours 40 minutes, daytime; 88.25 hours overnight')).toBeVisible();
		await expect.element(page.getByText('$1,045.00 an hour, daytime; $1,255.00 an hour overnight')).toBeVisible();
		await expect.element(page.getByText('Date of the birth', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Mar 3, 2027', { exact: true })).toBeVisible();
	});

	it('has no row for the hours or the birth on a Superbill with no postpartum line, nor for a birth not recorded', async () => {
		const [prenatal] = completePreview.draft.lines;
		await setup(() => jsonResponse({ ...completePreview, draft: { ...completePreview.draft, lines: [prenatal] } }));

		await expect.element(page.getByText('Total charges')).toBeVisible();
		await expect.element(page.getByText('Hours', { exact: true })).not.toBeInTheDocument();
		await expect.element(page.getByText('Date of the birth', { exact: true })).not.toBeInTheDocument();
	});

	it('names each line with no hours, opens its Visit, and does not say it can be issued', async () => {
		await setup(() => jsonResponse(noLengthPreview));

		await expect.element(page.getByText('Hours, line 2', { exact: true })).toBeVisible();
		await expect.element(page.getByText('No length recorded for this Visit').first()).toBeVisible();
		const row = page.getByRole('link', { name: 'Change' }).elements().find((link) => link.getAttribute('href')?.endsWith('#visit-visit-2'));
		expect(row).toHaveAccessibleDescription('hours, line 2');
		await expect.element(page.getByText('You can still issue this Superbill.')).not.toBeInTheDocument();
	});

	it('issues and goes back to the Engagement with the reference', async () => {
		await setup((path, init) => (init?.method === 'POST' ? jsonResponse({ reference: 'SB-0001' }) : toApiResponder(fixture)(path)));

		await page.getByRole('button', { name: 'Issue Superbill' }).click();

		await vi.waitFor(() => expect(gotoWithOutcome).toHaveBeenCalled());
		expect(gotoWithOutcome.mock.calls[0]?.[1]).toBe('Superbill SB-0001 issued.');
	});

	it('says why an issue was refused', async () => {
		await setup((path, init) =>
			init?.method === 'POST'
				? jsonResponse({ code: 'FAILED_PRECONDITION', message: 'Add at least one line before issuing this Superbill.', details: { lines: 'Add a line' } }, 409)
				: toApiResponder(fixture)(path)
		);

		await page.getByRole('button', { name: 'Issue Superbill' }).click();

		await expect.element(page.getByText('Add at least one line before issuing this Superbill.').first()).toBeVisible();
		expect(gotoWithOutcome).not.toHaveBeenCalled();
	});

	it.each([
		['lines[1].staffId', 'Choose a doula who can be named, or remove the doula'],
		['lines[1].visitId', "This Visit isn't over yet. Remove this line or, if the Visit has ended, add how long it lasted under Visits"]
	])('names the line an issue was refused for by %s', async (key, detail) => {
		await setup((path, init) =>
			init?.method === 'POST'
				? jsonResponse(
						{ code: 'FAILED_PRECONDITION', message: 'A line was refused.', details: { [key]: detail } },
						409
					)
				: toApiResponder(fixture)(path)
		);

		await page.getByRole('button', { name: 'Issue Superbill' }).click();

		await expect.element(page.getByText(`Line 2: ${detail}`).first()).toBeVisible();
	});

	it('says so when the Superbill cannot be read', async () => {
		await setup(() => jsonResponse({ code: 'INTERNAL', message: 'preview read failed' }, 500));

		await expect.element(page.getByText(SERVICE_PROBLEM)).toBeVisible();
	});
});
