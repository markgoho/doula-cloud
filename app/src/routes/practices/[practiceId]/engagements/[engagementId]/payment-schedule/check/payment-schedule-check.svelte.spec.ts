// jscpd:ignore-start -- the route spec's own imports, mocks of the page state, the API and navigation, which a spec file must declare itself
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import { dropSchedule, heldSchedule, holdSchedule } from '#lib/paymentSchedule.js';
import { jsonResponse } from '#lib/testResponse.js';
import { toPageState } from '../../../../../../routeFixture.js';
import { draft, engagement } from '../page.fixture.js';
import { fixture } from './page.fixture.js';
import Page from './+page.svelte';
import type { PageProps as PageProperties } from './$types';
import { goto, pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('$app/navigation', () => import('#testing/routePage.js'));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
Object.assign(pageState, toPageState(fixture));

const gotoWithOutcome = vi.hoisted(() => vi.fn());
vi.mock('#lib/outcome.js', () => ({ gotoWithOutcome }));
// jscpd:ignore-end

const PARTS = '/practices/practice-1/engagements/engagement-1/payment-schedule';

async function setup({ respond = () => jsonResponse({ invoices: [{}, {}, {}] }, 201), isHeld = true, data = engagement }: { respond?: () => Response; isHeld?: boolean; data?: typeof engagement } = {}) {
	goto.mockReset();
	gotoWithOutcome.mockReset();
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation(async () => respond());
	dropSchedule();
	if (isHeld) holdSchedule(draft);
	await render(Page, { data: data as PageProperties['data'], params: fixture.params });
}

const create = () => page.getByRole('button', { name: 'Send 3 Invoices' }).click();

describe('The payment schedule check screen (#3939)', () => {
	it('says every Invoice, the total, and what the Client gets and when, before sending anything', async () => {
		await setup();

		await expect.element(page.getByText('$41,666.67, due Sep 30, 2099')).toBeVisible();
		await expect.element(page.getByText('$41,666.67, due Nov 29, 2099, week 37')).toBeVisible();
		await expect.element(page.getByText('$125,000.01, $0.00 left to bill')).toBeVisible();
		await expect.element(page.getByText('1 email now, for all 3 Invoices')).toBeVisible();
		await expect.element(page.getByText('All 3 Invoices from now, each with its due day')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Change' }).nth(1)).toHaveAttribute('href', `${PARTS}#invoice-2-amount`);
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('sends one request for all of them, then says so on the Engagement', async () => {
		await setup();

		await create();

		await vi.waitFor(() =>
			expect(gotoWithOutcome).toHaveBeenCalledWith('/practices/practice-1/engagements/engagement-1#invoices', `3 Invoices sent to ${engagement.clientName} by email.`)
		);
		expect(apiFetchWithSession).toHaveBeenCalledTimes(1);
		expect(heldSchedule('engagement-1')).toBeUndefined();
	});

	it('promises no email to a Client none reaches (#4758)', async () => {
		await setup({ data: { ...engagement, clientHasEmail: false } });

		await page.getByRole('button', { name: 'Create 3 Invoices' }).click();

		await vi.waitFor(() => expect(gotoWithOutcome).toHaveBeenCalledWith(expect.any(String), '3 Invoices created, not emailed. No email address on file.'));
	});

	it('names the Invoice a refusal is about, links back to it, and keeps what was typed', async () => {
		await setup({
			respond: () => jsonResponse({ code: 'INVALID_ARGUMENT', message: 'Refused.', details: { 'parts[1].dueOn': "Due day can't be before today" } }, 400)
		});

		await create();

		await expect.element(page.getByRole('link', { name: "Invoice 2: Due day can't be before today" })).toHaveAttribute('href', `${PARTS}#invoice-2-due-on`);
		expect(gotoWithOutcome).not.toHaveBeenCalled();
		expect(heldSchedule('engagement-1')).toEqual(draft);
	});

	it('goes back to the parts when none are held', async () => {
		await setup({ isHeld: false });

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(PARTS, { replaceState: true }));
		await expect.element(page.getByRole('heading', { level: 1 })).not.toBeInTheDocument();
	});
});
