// jscpd:ignore-start -- the route spec's imports, which a spec file must declare itself
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import { toApiResponder, toPageState } from '../../../../../../routeFixture.js';
import { jsonResponse } from '#lib/testResponse.js';
import { draft, fixture, readyDraft } from './page.fixture.js';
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

async function setup(respond: (path: string, init?: RequestInit) => Promise<Response> | Response = toApiResponder(fixture)) {
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation(respond);
	await render(Page, { data: fixtureData, params: fixture.params });
}

describe('The Claim draft screen (#3473)', () => {
	it('names the Client, each line with what it was checked against, and the days left', async () => {
		await setup();

		await expect.element(page.getByRole('heading', { level: 1, name: 'Claim for Anne-Marie Ochieng-Whitfield' })).toBeVisible();
		await expect.element(page.getByRole('region', { name: 'Line 1, 2027-03-01' })).toBeVisible();
		await expect.element(page.getByText('T1032').first()).toBeVisible();
		await expect.element(page.getByText('80 days left to send in time').first()).toBeVisible();
		await expect.element(page.getByText('Up to 8 per pregnancy').first()).toBeVisible();
		await expect.element(page.getByText('Not known')).toBeVisible();
	});

	it('names every reason it cannot be sent, the line one belongs to under that line', async () => {
		await setup();

		await expect.element(page.getByText('Your Practice has no live claims enrollment with New York Medicaid yet')).toBeVisible();
		await expect.element(page.getByRole('list', { name: 'Reasons line 2 cannot be sent' })).toBeVisible();
		await expect.element(page.getByText('A visit that is not kept is not reimbursed.')).toBeVisible();
	});

	it('says nothing stands in the way when there is no reason', async () => {
		await setup(() => jsonResponse(readyDraft));

		await expect.element(page.getByText('Nothing stands in the way of sending this Claim.')).toBeVisible();
	});

	it('records the birth attestation and shows who gave it', async () => {
		const attested = {
			...draft,
			lines: draft.lines.map((line) =>
				({
					...line,
					...(line.lineId === 'line-2' && {
						practitionerAttestedAt: '2027-03-20T16:00:00Z',
						practitionerAttestedByName: 'Maya Chen'
					})
				})
			)
		};
		await setup((path, init) => jsonResponse(init?.method === 'PUT' ? attested : draft));

		await page.getByRole('button', { name: 'Attest that a licensed practitioner attended' }).click();

		await expect.element(page.getByText('Maya Chen attested that a licensed practitioner attended the birth.')).toBeVisible();
		expect(apiFetchWithSession.mock.calls.some(([path, init]) => String(path).endsWith('/lines/line-2/practitioner-attestation') && init?.method === 'PUT')).toBe(
			true
		);
	});

	it('shows the refusal when the attestation is not hers to give', async () => {
		await setup((path, init) =>
			init?.method === 'PUT'
				? jsonResponse({ code: 'PERMISSION_DENIED', message: 'Only the Doula who rendered this care can attest to it' }, 403)
				: jsonResponse(draft)
		);

		await page.getByRole('button', { name: 'Attest that a licensed practitioner attended' }).click();

		await expect.element(page.getByText('Only the Doula who rendered this care can attest to it')).toBeVisible();
	});
});
