// jscpd:ignore-start -- the route spec's own imports, mocks of the page state, the API and navigation, which a spec file must declare itself
import { SERVICE_PROBLEM } from '#lib/formErrors.js';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import { dropSchedule, heldSchedule, holdSchedule } from '#lib/paymentSchedule.js';
import { toPageState, bindPage, type RouteVariant } from '../../../../../routeFixture.js';
import { answers, asDoula, cannotPay, draft, engagement, firstEver, fixture } from './page.fixture.js';
import Page from './+page.svelte';
import type { PageProps as PageProperties, RouteParams as RouteParameters } from './$types';
import { goto, pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('$app/navigation', () => import('#testing/routePage.js'));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
// jscpd:ignore-end

const CHECK = '/practices/practice-1/engagements/engagement-1/payment-schedule/check';

async function setup(variant: Partial<RouteVariant<RouteParameters>> = {}, isHeld = false) {
	const shown = { ...fixture, ...variant };
	Object.assign(pageState, toPageState(shown));
	goto.mockReset();
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation((path: string) => Promise.resolve(shown.respond!(path)));
	dropSchedule();
	if (isHeld) holdSchedule(draft);
	await render(Page, { data: shown.component.props?.data as PageProperties['data'], params: fixture.params });
}

const invoice = (number: number) => page.getByRole('region', { name: `Invoice ${number}` });
const amount = (number: number) => invoice(number).getByLabelText('Amount (USD)');
const review = () => page.getByRole('button', { name: 'Review the schedule' }).click();

async function fillEqual(count: string) {
	await page.getByLabelText('Number of equal Invoices (optional)').fill(count);
	await page.getByRole('button', { name: 'Fill in equal amounts' }).click();
}

function noContract(path: string): Response {
	if (path.endsWith('/contract')) return Response.json({}, { status: 404 });
	return path.endsWith('/contract/invoices') ? Response.json({ items: [], hasMore: false }) : answers()(path);
}

describe('The payment schedule screen (#3939)', () => {
	it('fills in equal parts with the odd cents in the last, and keeps each one editable', async () => {
		await setup();

		await fillEqual('3');

		await expect.element(amount(1)).toHaveValue('41666.67');
		await expect.element(amount(2)).toHaveValue('41666.67');
		await expect.element(amount(3)).toHaveValue('41666.67');
		await expect.element(page.getByText('3 equal Invoices filled in.')).toBeVisible();

		await fillEqual('2');
		await expect.element(amount(1)).toHaveValue('62500.00');
		await expect.element(amount(2)).toHaveValue('62500.01');

		await amount(1).fill('100');
		await expect.element(page.getByText('$62,600.01')).toBeVisible();
		await expect.element(page.getByText('$62,400.00')).toBeVisible();
	});

	it('refuses a number of Invoices outside 2 to 12', async () => {
		await setup();

		for (const count of ['1', '13', 'two']) {
			await fillEqual(count);
			await expect.element(page.getByText('Enter a number from 2 to 12')).toBeVisible();
		}
		await expect.element(page.getByText('equal Invoices filled in.')).not.toBeInTheDocument();
	});

	it('takes a date or a week of pregnancy for each Invoice, and holds them for the check page', async () => {
		await setup();

		await amount(1).fill('100');
		await invoice(1).getByLabelText('Due on').fill('2099-01-05');
		await amount(2).fill('200.50');
		await invoice(2).getByRole('radio', { name: 'At a week of pregnancy' }).click();
		await invoice(2).getByLabelText('Week of pregnancy', { exact: true }).fill('37');
		await expect.element(invoice(2).getByText('Week 37 is Nov 29, 2099.')).toBeVisible();
		await review();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(CHECK));
		expect(heldSchedule('engagement-1')?.parts).toEqual([
			{ amount: '100', dueWay: 'date', dueOn: '2099-01-05', week: '' },
			{ amount: '200.50', dueWay: 'week', dueOn: '', week: '37' }
		]);
	});

	it('names the Invoice each problem is about, and stays', async () => {
		await setup();

		await review();

		await expect.element(page.getByRole('link', { name: 'Invoice 1: Enter an amount to bill greater than $0.00' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Invoice 2: Enter the day this Invoice is due' })).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});

	it('adds an Invoice and removes one, moving focus to an amount, and never goes under two', async () => {
		await setup();
		await expect.element(amount(2)).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Remove Invoice 1' })).not.toBeInTheDocument();

		await page.getByRole('button', { name: 'Add an Invoice' }).click();
		await expect.element(amount(3)).toHaveFocus();
		await amount(3).fill('30');

		await page.getByRole('button', { name: 'Remove Invoice 2' }).click();
		await expect.element(amount(2)).toHaveFocus();
		await expect.element(amount(2)).toHaveValue('30');
		await expect.element(page.getByRole('button', { name: 'Remove Invoice 1' })).not.toBeInTheDocument();
	});

	it('offers no thirteenth Invoice', async () => {
		await setup();

		await fillEqual('12');

		await expect.element(amount(12)).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Add an Invoice' })).not.toBeInTheDocument();
	});

	it('shows again what was typed when the reader comes back', async () => {
		await setup({}, true);

		await expect.element(amount(3)).toHaveValue('41666.67');
		await expect.element(invoice(2).getByLabelText('Week of pregnancy', { exact: true })).toHaveValue(37);
	});

	it('opens on the Invoice whose Change was pressed', async () => {
		await setup({ url: `${fixture.url}#invoice-3-amount` }, true);

		await expect.element(amount(3)).toHaveFocus();
	});

	it('asks how the Practice bills when it has not said, and offers only a date without a due date', async () => {
		await setup(firstEver);

		await review();
		await expect.element(page.getByRole('link', { name: 'Select how this Practice bills Clients' })).toBeVisible();
		await expect.element(page.getByRole('radio', { name: 'At a week of pregnancy' })).not.toBeInTheDocument();

		await page.getByRole('radio', { name: /Card or bank/ }).click();
		await review();
		await expect
			.element(page.getByRole('link', { name: 'Connect Stripe in Settings before Clients can pay by card' }))
			.toHaveAttribute('href', '/practices/practice-1/settings/payments');

		await page.getByRole('radio', { name: /By hand/ }).click();
		await amount(1).fill('1');
		await amount(2).fill('1');
		await invoice(1).getByLabelText('Due on').fill('2099-01-05');
		await invoice(2).getByLabelText('Due on').fill('2099-02-05');
		await review();
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(CHECK));
		expect(heldSchedule('engagement-1')?.billingMode).toBe('by_hand');
	});

	it('offers a Doula no form', async () => {
		await setup(asDoula);

		await expect.element(page.getByText('Only a Practice Owner or Admin can set up a payment schedule.')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Review the schedule' })).not.toBeInTheDocument();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('says why nothing can be billed, with no form', async () => {
		const erased = bindPage(Page, { data: { ...engagement, clientStanding: 'erased' } });
		const cases: [Partial<RouteVariant<RouteParameters>>, string][] = [
			[{ respond: answers({ unbilledCents: 0 }) }, 'Nothing is left to bill on this Contract.'],
			[{ respond: answers({ contractStatus: 'sent' }) }, 'Invoicing is unavailable until the Client signs this Contract.'],
			[{ respond: answers({ isMedicaid: true }) }, "Medicaid pays for this Client's care"],
			[{ component: erased }, 'This Client was erased, so no Invoice can be created.']
		];
		for (const [variant, words] of cases) {
			await setup(variant);
			await expect.element(page.getByText(words).last()).toBeVisible();
			await expect.element(page.getByRole('button', { name: 'Review the schedule' })).not.toBeInTheDocument();
		}
	});

	it('links an Owner to Settings while Clients cannot pay by card', async () => {
		await setup(cannotPay);

		await expect.element(page.getByRole('link', { name: 'Connect Stripe in Settings' })).toHaveAttribute('href', '/practices/practice-1/settings/payments');
	});

	it('says so when what is left cannot be read', async () => {
		await setup({ respond: () => Response.json({ code: 'INTERNAL', message: 'billing read failed' }, { status: 500 }) });

		await expect.element(page.getByText(SERVICE_PROBLEM)).toBeVisible();
	});

	it('reads an Engagement with no Contract as nothing to bill', async () => {
		await setup({ respond: noContract });

		await expect.element(page.getByText('Invoicing is unavailable until the Client signs this Contract.')).toBeVisible();
	});
});
