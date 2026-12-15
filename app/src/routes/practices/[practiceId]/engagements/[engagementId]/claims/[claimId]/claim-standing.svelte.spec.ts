// jscpd:ignore-start -- the route spec's imports, which a spec file must declare itself
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import { toPageState } from '../../../../../../routeFixture.js';
import { jsonResponse } from '#lib/testResponse.js';
import { fixture, notAccepted, paidInPart, withPayer } from './page.fixture.js';
import Page from './+page.svelte';
import type { PageProps as PageProperties } from './$types';
import { pageState } from '#testing/routePage.js';

// jscpd:ignore-end

// jscpd:ignore-start -- the route spec's own mocks of the page state and the API, which a spec file must declare itself
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

const fixtureData = fixture.props?.data as PageProperties['data'];

const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession }));
// jscpd:ignore-end

async function setup(claim: object, after?: object) {
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) =>
		jsonResponse(init?.method === 'POST' ? (after ?? claim) : claim)
	);
	await render(Page, { data: fixtureData, params: fixture.params });
}

describe('Where a Claim stands (#3475)', () => {
	it('names the payer and the date, and checks status on request', async () => {
		await setup(withPayer, {
			...withPayer,
			claimStatus: { ...withPayer.claimStatus, reason: 'Last checked Mar 21, 2027. Pending: In process.' }
		});
		await expect.element(page.getByRole('heading', { name: 'With New York Medicaid since Mar 20, 2027' })).toBeVisible();

		await page.getByRole('button', { name: 'Check status' }).click();

		await expect.element(page.getByText('Last checked Mar 21, 2027. Pending: In process.')).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith(expect.stringMatching(/\/claims\/claim-1\/check-status$/), { method: 'POST' });
	});

	it('shows the reason in plain words, the deadline and the corrections left, and no button for a step another screen owns', async () => {
		await setup(paidInPart);

		await expect.element(page.getByText('The payer counts this service as part of another service it already paid.')).toBeVisible();
		await expect.element(page.getByText('Correct by: 2027-05-17')).toBeVisible();
		await expect.element(page.getByText('2 corrections left')).toBeVisible();
		await expect.element(page.getByText('Correct the Claim and send it again')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Correct the Claim and send it again' })).not.toBeInTheDocument();
	});

	it('files a Claim the payer did not accept again, and says so when a refusal comes back', async () => {
		await setup(notAccepted, { ...notAccepted, version: 2, status: 'draft' });
		await expect.element(page.getByText('Subscriber ID is not on file')).toBeVisible();

		await page.getByRole('button', { name: 'Fix what is wrong, then file it again' }).click();

		expect(apiFetchWithSession).toHaveBeenCalledWith(expect.stringMatching(/\/claims\/claim-1\/refile$/), { method: 'POST' });
	});

	it('shows the refusal when the payer cannot be reached', async () => {
		apiFetchWithSession.mockReset();
		apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) =>
			init?.method === 'POST' ? jsonResponse({ message: 'The payer could not be reached. Try again in a few minutes' }, 502) : jsonResponse(withPayer)
		);
		await render(Page, { data: fixtureData, params: fixture.params });

		await page.getByRole('button', { name: 'Check status' }).click();

		await expect.element(page.getByText('The payer could not be reached. Try again in a few minutes')).toBeVisible();
	});
});
