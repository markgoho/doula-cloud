// jscpd:ignore-start -- the route spec preamble every screen spec declares for itself: imports, the $app/state mock and the fixture's page
import { page as testPage, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import Page from './ClaimPaymentsScreen.svelte';
import { toPageState } from '../../../routeFixture.js';
import { data, fixture, refused } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
if (!customElements.get('center-l')) registerLayoutPrimitives();
Object.assign(pageState, toPageState(fixture));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

beforeEach(() => {
	apiFetchWithSession.mockReset();
	Object.assign(pageState, toPageState(fixture));
});

// jscpd:ignore-end

const TO_BEFORE_FROM = 'Choose a To day that is the same as the From day or later.';

const fromBox = () => testPage.getByLabelText('From', { exact: true });
const toBox = () => testPage.getByLabelText('To', { exact: true });
const summaryLink = (name: string) => testPage.getByRole('link', { name });

async function apply(from: string, to: string) {
	await fromBox().fill(from);
	await toBox().fill(to);
	await testPage.getByRole('button', { name: 'Apply' }).click();
}

async function setupPeriod() {
	const sent: string[] = [];
	const { container } = await render(Page, { data });
	container.addEventListener('submit', (event) => {
		if (event.defaultPrevented) return;
		event.preventDefault();
		const fields = new FormData(event.target as HTMLFormElement).entries();
		sent.push(fields.map(([name, value]) => `${name}=${value as string}`).toArray().join('&'));
	});
	return { sent };
}

describe('the period filter (#3493)', () => {
	it('refuses a To day before the From day, in a summary that takes focus and beside the box, and keeps what was typed', async () => {
		const { sent } = await setupPeriod();

		await apply('2027-03-31', '2027-03-01');

		await expect.element(testPage.getByRole('heading', { name: 'There is a problem' })).toBeVisible();
		await expect.poll(() => document.activeElement?.textContent).toContain(TO_BEFORE_FROM);
		await expect.element(toBox()).toBeInvalid();
		await expect.element(toBox()).toHaveAccessibleDescription(
			`Both days are included. Counted by the day a payer paid. ${TO_BEFORE_FROM}`
		);
		await expect.element(fromBox()).toBeValid();
		await expect.element(fromBox()).toHaveValue('2027-03-31');
		await expect.element(toBox()).toHaveValue('2027-03-01');
		await expect.poll(() => document.title).toMatch(/^Error: /);
		expect(sent).toEqual([]);
		await summaryLink(TO_BEFORE_FROM).click();
		await expect.element(toBox()).toHaveFocus();
	});

	it('says each missing day, and sends the range once it is right', async () => {
		const { sent } = await setupPeriod();

		await apply('2027-03-01', '');
		await expect.element(summaryLink('Enter a To day')).toBeVisible();
		await apply('', '2027-03-31');
		await expect.element(summaryLink('Enter a From day')).toBeVisible();
		await apply('2027-03-01', '2027-03-31');

		await expect.element(testPage.getByRole('heading', { name: 'There is a problem' })).not.toBeInTheDocument();
		expect(sent).toEqual(['from=2027-03-01&to=2027-03-31']);
	});

	it('sends both days blank, which is no period', async () => {
		const { sent } = await setupPeriod();

		await apply('', '');

		expect(sent).toEqual(['from=&to=']);
	});

	it('refuses a day half typed, which the browser reads as blank', async () => {
		const { sent } = await setupPeriod();

		await fromBox().click();
		await userEvent.keyboard('03');
		await testPage.getByRole('button', { name: 'Apply' }).click();

		await expect.element(summaryLink('Enter a From day')).toBeVisible();
		expect(sent).toEqual([]);
	});

	it('refuses days an address brings, with no payments under them and a way to clear them', async () => {
		pageState.url = new URL(refused.url!);
		await render(Page, {});

		await expect.element(summaryLink(TO_BEFORE_FROM)).toBeVisible();
		await expect.element(fromBox()).toHaveValue('2027-03-31');
		await expect.element(toBox()).toHaveValue('2027-03-01');
		await expect.element(testPage.getByRole('link', { name: 'Clear days' })).toHaveAttribute('href', '/practices/practice-1/claim-payments');
		await expect.element(testPage.getByLabelText('Loading your payer payments')).not.toBeInTheDocument();
	});
});

describe('the payer payments screen', () => {
	it('shows each deposit under its payer, day and trace number with the Claims it paid', async () => {
		await render(Page, { data });

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Payer payments' })).toBeVisible();
		await expect.element(testPage.getByText('3 deposits from 2 payers')).toBeVisible();
		await expect.element(testPage.getByText('Trace number TRN-2', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Paid in part')).toBeVisible();
		await expect.element(testPage.getByText('Taken back').first()).toBeVisible();
		await expect.element(testPage.getByText('−$43.75').first()).toBeVisible();
		const link = testPage.getByRole('link', { name: /Nadia Haddad/ });
		await expect.element(link).toHaveAttribute('href', '/practices/practice-1/engagements/engagement-2/claims/claim-2');
	});

	it('marks a payment entered from paper with who entered it and when, and says how much of the total it is', async () => {
		await render(Page, { data });

		const entered = testPage.getByRole('region', { name: 'Mar 9, 2027, New York Medicaid' });
		await expect.element(entered.getByText('Entered from paper by Anneliese-Marguerite Featherstonehaugh-Oyelaran, Mar 15, 2027')).toBeVisible();
		await expect.element(entered.getByText(/Trace number/)).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('table', { name: 'Paid by payer' }).getByText('$43.75 entered from paper')).toBeVisible();
	});

	it('says so when no payer has paid yet', async () => {
		await render(Page, { data: { ...data, items: [], depositCount: 0, payers: [], totalCents: 0 } });

		await expect.element(testPage.getByText(/No payer has paid a Claim yet/)).toBeVisible();
	});

	it('waits with a labeled placeholder while the read runs', async () => {
		await render(Page, { isReading: true });

		await expect.element(testPage.getByLabelText('Loading your payer payments')).toBeVisible();
	});

	it('offers to try a failed read again', async () => {
		const onRetry = vi.fn(async () => {});
		await render(Page, { hasReadFailed: true, onRetry });

		await expect.element(testPage.getByText('Your payer payments did not load.')).toBeVisible();
		await testPage.getByRole('button', { name: 'Try again' }).click();
		expect(onRetry).toHaveBeenCalledOnce();
	});

	it('narrows to the days the address names, and keeps them when it shows more', async () => {
		pageState.url = new URL('https://example.test/practices/practice-1/claim-payments?from=2027-03-01&to=2027-03-31');
		await render(Page, { data: { ...data, hasMore: true, nextCursor: 'c1' } });

		await expect.element(testPage.getByText('Payments made in March 2027.')).toBeVisible();
		await expect.element(testPage.getByLabelText('From', { exact: true })).toHaveValue('2027-03-01');
		await expect.element(testPage.getByRole('link', { name: 'Clear days' })).toHaveAttribute('href', '/practices/practice-1/claim-payments');
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ ...data, items: [], hasMore: false }));
		await testPage.getByRole('button', { name: 'Show more deposits' }).click();
		expect(apiFetchWithSession).toHaveBeenCalledWith(
			'/api/practices/practice-1/claim-payments?paidFrom=2027-03-01&paidTo=2027-03-31&cursor=c1'
		);
	});

	it('says no payer paid in the days chosen', async () => {
		pageState.url = new URL('https://example.test/practices/practice-1/claim-payments?from=2027-03-01&to=2027-03-31');
		await render(Page, { data: { ...data, items: [], depositCount: 0, payers: [], totalCents: 0 } });

		await expect.element(testPage.getByText('No payer paid a Claim in March 2027.')).toBeVisible();
	});

	it('shows more deposits on request, and says when they did not load', async () => {
		await render(Page, { data: { ...data, hasMore: true, nextCursor: 'c1' } });
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({ ...data, items: [{ ...data.items[1], id: 'TRN-9', traceNumber: 'TRN-9' }], hasMore: false })
		);
		await testPage.getByRole('button', { name: 'Show more deposits' }).click();
		await expect.element(testPage.getByText('Trace number TRN-9')).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/practices/practice-1/claim-payments?cursor=c1');

		await render(Page, { data: { ...data, hasMore: true, nextCursor: 'c2' } });
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse('bad', 500));
		await testPage.getByRole('button', { name: 'Show more deposits' }).click();
		await expect.element(testPage.getByText('More deposits did not load. Try again.')).toBeVisible();
	});
});
