import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import { toApiResponder, toPageState } from '../../../../../../routeFixture.js';
import { jsonResponse } from '#lib/testResponse.js';
import { draft, fixture } from './page.fixture.js';
import Page from './+page.svelte';
import type { PageProps as PageProperties } from './$types';
import { pageState } from '#testing/routePage.js';

// jscpd:ignore-start -- the route spec's own mocks of the page state, the API and navigation, which a spec file must declare itself
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

const fixtureData = fixture.props?.data as PageProperties['data'];

const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession }));

const goto = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ goto }));
// jscpd:ignore-end

async function setup(respond: (path: string, init?: RequestInit) => Promise<Response> | Response = toApiResponder(fixture)) {
	apiFetchWithSession.mockReset();
	goto.mockReset();
	apiFetchWithSession.mockImplementation(respond);
	await render(Page, { data: fixtureData, params: fixture.params });
}

describe('The Superbill prepare screen (#3392)', () => {
	it('names the Client, links back to the Invoices, and shows each line as a card', async () => {
		await setup();

		await expect.element(page.getByRole('heading', { level: 1, name: 'Superbill for Anne-Marie Ochieng-Whitfield' })).toBeVisible();
		await expect
			.element(page.getByRole('link', { name: 'Anne-Marie', exact: true }))
			.toHaveAttribute('href', `/practices/${fixture.params.practiceId}/engagements/${fixture.params.engagementId}#invoices`);
		for (const number of [1, 2, 3]) {
			await expect.element(page.getByRole('region', { name: new RegExp(`^Line ${number}`) })).toBeVisible();
		}
		await expect.element(page.getByText('Paid so far')).toBeVisible();
		await expect.element(page.getByText('On lines')).toBeVisible();
		await expect.element(page.getByText('Left', { exact: true })).toBeVisible();
	});

	it('warns when the lines come to more than has been paid', async () => {
		await setup();

		await expect.element(page.getByText('The lines come to more than has been paid.', { exact: false })).toBeVisible();
	});

	it('saves the lines as typed, charge in cents and blank units left for the server to work out', async () => {
		await setup((path, init) => (init?.method === 'PUT' ? jsonResponse(draft) : toApiResponder(fixture)(path)));

		await page.getByLabelText('Units').first().clear();
		await page.getByLabelText('Charge').first().fill('50.5');
		await page.getByRole('button', { name: 'Save lines' }).click();

		await expect.element(page.getByText('Lines saved.')).toBeVisible();
		const put = apiFetchWithSession.mock.calls.find(([, init]) => init?.method === 'PUT');
		const body = JSON.parse(put![1].body as string) as { lines: { units?: number; chargeCents: number; procedureCode: string }[] };
		expect(body.lines).toHaveLength(3);
		expect(body.lines[0]).toMatchObject({ chargeCents: 5050, procedureCode: 'T1032' });
		expect(body.lines[0]).not.toHaveProperty('units');
	});

	it('saves, then goes on to check the answers', async () => {
		await setup((path, init) => (init?.method === 'PUT' ? jsonResponse(draft) : toApiResponder(fixture)(path)));

		await page.getByRole('button', { name: 'Save and check your answers' }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(expect.stringMatching(/\/superbills\/superbill-1\/check$/)));
	});

	it('stays on the lines when the save is refused', async () => {
		await setup((path, init) => (init?.method === 'PUT' ? jsonResponse({ code: 'INVALID_ARGUMENT', message: 'A line is not valid.' }, 400) : toApiResponder(fixture)(path)));

		await page.getByRole('button', { name: 'Save and check your answers' }).click();

		await expect.element(page.getByRole('alert')).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});

	it('shows what the server refused in words', async () => {
		await setup((path, init) =>
			init?.method === 'PUT'
				? jsonResponse({ code: 'INVALID_ARGUMENT', message: 'A line is not valid.', details: { 'lines[0].serviceDate': 'The date of service cannot be in the future' } }, 400)
				: toApiResponder(fixture)(path)
		);

		await page.getByRole('button', { name: 'Save lines' }).click();

		await expect.element(page.getByRole('alert')).toHaveTextContent('The date of service cannot be in the future');
	});

	it('adds a line and removes one', async () => {
		await setup();

		await page.getByRole('button', { name: 'Add a line' }).click();
		await expect.element(page.getByRole('region', { name: /^Line 4/ })).toBeVisible();
		await page.getByRole('button', { name: 'Remove line 4' }).click();
		expect(page.getByRole('region', { name: /^Line 4/ }).elements()).toHaveLength(0);
	});

	it('deletes the draft after asking, then returns to the Invoices', async () => {
		await setup((path, init) => (init?.method === 'DELETE' ? new Response(undefined, { status: 204 }) : toApiResponder(fixture)(path)));

		await page.getByRole('button', { name: 'Delete this draft' }).click();
		await page.getByRole('button', { name: 'Keep the draft' }).click();
		expect(goto).not.toHaveBeenCalled();
		await page.getByRole('button', { name: 'Delete this draft' }).click();
		await page.getByRole('button', { name: 'Yes, delete this draft' }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(expect.stringContaining('#invoices')));
	});

	it('says why a delete was refused', async () => {
		await setup((path, init) =>
			init?.method === 'DELETE'
				? jsonResponse({ code: 'FAILED_PRECONDITION', message: 'This Superbill is no longer a draft, so its lines cannot be changed.' }, 409)
				: toApiResponder(fixture)(path)
		);

		await page.getByRole('button', { name: 'Delete this draft' }).click();
		await page.getByRole('button', { name: 'Yes, delete this draft' }).click();

		await expect.element(page.getByRole('alert')).toHaveTextContent('no longer a draft');
	});

	it('reports a failed load in words', async () => {
		await setup(() => jsonResponse({ code: 'INTERNAL', message: 'draft read failed' }, 500));

		await expect.element(page.getByRole('alert')).toHaveTextContent('draft read failed');
	});
});
