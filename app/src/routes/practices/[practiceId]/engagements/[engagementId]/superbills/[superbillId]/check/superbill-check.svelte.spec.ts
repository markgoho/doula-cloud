// jscpd:ignore-start -- the route spec's own imports, mocks of the page state, the API and navigation, which a spec file must declare itself
import type { ApiFetchWithSession } from '#testing/routePage.js';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import { toApiResponder, toPageState } from '../../../../../../../routeFixture.js';
import { jsonResponse } from '#lib/testResponse.js';
import { completePreview, fixture } from './page.fixture.js';
import Page from './+page.svelte';
import type { PageProps as PageProperties } from './$types';
import { pageState } from '#testing/routePage.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

const fixtureData = fixture.props?.data as PageProperties['data'];

const apiFetchWithSession = vi.hoisted(() => vi.fn<ApiFetchWithSession>());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession }));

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

	it('names the line an issue was refused for', async () => {
		await setup((path, init) =>
			init?.method === 'POST'
				? jsonResponse(
						{ code: 'FAILED_PRECONDITION', message: 'Choose a doula who can be named on this line, or remove the doula.', details: { 'lines[1].staffId': 'Choose a doula who can be named, or remove the doula' } },
						409
					)
				: toApiResponder(fixture)(path)
		);

		await page.getByRole('button', { name: 'Issue Superbill' }).click();

		await expect.element(page.getByText('Line 2: Choose a doula who can be named, or remove the doula').first()).toBeVisible();
	});

	it('says so when the Superbill cannot be read', async () => {
		await setup(() => jsonResponse({ code: 'INTERNAL', message: 'preview read failed' }, 500));

		await expect.element(page.getByText('preview read failed')).toBeVisible();
	});
});
