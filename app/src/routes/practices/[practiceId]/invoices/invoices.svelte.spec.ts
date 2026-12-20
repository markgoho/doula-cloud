// jscpd:ignore-start -- the import and mock preamble that specs of this kind share
import { sentJson } from '#testing/sentRequests.js';
import { defined } from '#testing/defined.js';
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import type { PracticeInvoiceGroupsData } from '#lib/invoice.js';
// jscpd:ignore-end
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import Page from './InvoicesScreen.svelte';
import { toPageState } from '../../../routeFixture.js';
import { practiceSession } from '../../../routeFixture.js';
import { closed, data, fixture, groupsOf, late, owed, pageOf, paid } from './page.fixture.js';
import { pageState, type ApiFetchWithSession } from '#testing/routePage.js';

// jscpd:ignore-start -- the route spec header every route spec repeats over its own fixture
vi.mock('$app/state', () => import('#testing/routePage.js'));
if (!customElements.get('center-l')) registerLayoutPrimitives();
Object.assign(pageState, toPageState(fixture));

const apiFetchWithSession = vi.hoisted(() => vi.fn<ApiFetchWithSession>());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession }));

const { practiceId } = fixture.params;
// jscpd:ignore-end

function at(search: string, roles: string[] = ['owner']) {
	Object.assign(
		pageState,
		toPageState({ ...fixture, url: `https://example.test/practices/practice-1/invoices${search}`, pageData: practiceSession(roles) })
	);
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
	at('');
});

async function setup(shown: PracticeInvoiceGroupsData = data, width = 1440, onRetry = vi.fn(async () => {})) {
	await testPage.viewport(width, 900);
	await render(Page, { data: shown, onRetry });
	return { onRetry };
}

describe('the groups', () => {
	it('draws Overdue, Owed, Paid and Closed in that order, each row a link with its name, line and amount', async () => {
		await setup();

		const headings = testPage.getByRole('heading', { level: 2 });
		await expect.element(headings.nth(0)).toHaveTextContent('Overdue');
		await expect.element(headings.nth(1)).toHaveTextContent('Owed');
		await expect.element(headings.nth(2)).toHaveTextContent('Paid');
		await expect.element(headings.nth(3)).toHaveTextContent('Closed');

		const row = testPage.getByRole('link', { name: /Anne-Marie Ochieng-Whitfield/ });
		await expect.element(row).toHaveTextContent('56 days');
		await expect.element(row).toHaveTextContent('$4,500.00');
		await expect.element(testPage.getByRole('link', { name: /Imani Brooks/ })).toHaveTextContent('Payment on its way');
		await expect.element(testPage.getByRole('link', { name: /persephone/ })).toHaveTextContent('Paid Jul 4');
		await expect.element(testPage.getByRole('link', { name: /Odalys Reyes/ })).toHaveTextContent('Void');
	});

	it('leaves a group out that holds nothing', async () => {
		await setup(groupsOf({ owed: [{ ...owed, paymentProcessing: false }] }));

		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Owed' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Overdue' })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('link', { name: /Imani Brooks/ })).toHaveTextContent('Due Sep 19');
	});

	it('says what makes the first Invoice when nothing was ever billed', async () => {
		await setup(groupsOf({}));

		await expect.element(testPage.getByText('No Invoices yet. One appears here as soon as a Contract is billed.')).toBeVisible();
	});
});

describe('the chosen Invoice', () => {
	it('opens on the first overdue Invoice, with its facts and the Invoice drawn as a document', async () => {
		await setup();

		const row = testPage.getByRole('link', { name: /Anne-Marie Ochieng-Whitfield/ });
		await expect.element(row).toHaveAttribute('aria-current', 'true');
		await expect.element(testPage.getByText('56 days overdue')).toBeVisible();
		await expect.element(testPage.getByText('Sent Aug 1')).toBeVisible();
		await expect.element(testPage.getByText('Due Aug 31')).toBeVisible();
		const document = testPage.getByRole('article', { name: 'Invoice INV-0042' });
		await expect.element(document).toHaveTextContent('Postpartum care');
		await expect.element(document).toHaveTextContent('Owed');
		await expect.element(document).toHaveTextContent('$4,500.00');
	});

	it('draws no reminder, which no endpoint sends', async () => {
		await setup();

		await expect.element(testPage.getByRole('button', { name: /remind/i })).not.toBeInTheDocument();
	});

	it('opens the Invoice the address names, and the record it belongs to', async () => {
		at('?invoice=inv-2');
		await setup();

		await expect.element(testPage.getByRole('link', { name: /persephone/ })).toHaveAttribute('aria-current', 'true');
		const document = testPage.getByRole('article', { name: 'Invoice DC-0092' });
		await expect.element(document).toHaveTextContent('Refunded');
		await expect.element(testPage.getByText('Paid Jul 4, card')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Open record' })).toHaveAttribute(
			'href',
			`/practices/${practiceId}/engagements/eng-2#invoice-inv-2`
		);
		await expect.element(testPage.getByRole('button', { name: 'Record payment' })).not.toBeInTheDocument();
	});

	it('opens on the first Invoice there is when the address names one that is gone', async () => {
		at('?invoice=gone');
		await setup(groupsOf({ paid: [paid] }));

		await expect.element(testPage.getByRole('link', { name: /persephone/ })).toHaveAttribute('aria-current', 'true');
	});

	it('says a payment on its way, and offers no record of one', async () => {
		at('?invoice=inv-3');
		await setup();

		await expect.element(testPage.getByRole('article', { name: 'Invoice DC-0101' })).toHaveTextContent('Payment on its way');
		await expect.element(testPage.getByRole('button', { name: 'Record payment' })).not.toBeInTheDocument();
	});

	it('says a closed Invoice with its state', async () => {
		at('?invoice=inv-4');
		await setup();

		await expect.element(testPage.getByRole('article', { name: 'Invoice INV-0031' })).toHaveTextContent('Void');
	});
});

describe('recording a payment', () => {
	it('is offered to an Owner on an Invoice that can be paid, and is written once confirmed', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ id: 'payment-1' }));
		const { onRetry } = await setup();

		await testPage.getByRole('button', { name: 'Record payment' }).click();
		await testPage.getByRole('radio', { name: 'Check' }).click();
		await testPage.getByRole('button', { name: 'Continue' }).click();
		await testPage.getByRole('button', { name: 'Confirm and record' }).click();

		const [path, init] = defined(apiFetchWithSession.mock.calls[0]);
		expect(path).toBe(`/api/practices/${practiceId}/invoices/inv-1/payments`);
		expect(init?.method).toBe('POST');
		await expect.element(testPage.getByText(/Payment of \$4,500\.00 recorded: check, received /)).toBeVisible();
		expect(onRetry).toHaveBeenCalledOnce();
	});

	it('is left to an Owner or an Admin: a Doula reads the Invoice and no more', async () => {
		at('', ['doula']);
		await setup();

		await expect.element(testPage.getByRole('button', { name: 'Record payment' })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('link', { name: 'Open record' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Payer payments' })).not.toBeInTheDocument();
	});
});

const longBook = (): PracticeInvoiceGroupsData => ({
	groups: {
		...groupsOf({}).groups,
		owed: pageOf(Array.from({ length: 11 }, (_, index) => ({ ...owed, id: `inv-${index}`, paymentProcessing: false, clientName: `Client ${index + 1}` })))
	}
});

describe('the search', () => {

	it('is not there for a book of ten or fewer, and is there past ten', async () => {
		await setup();
		await expect.element(testPage.getByRole('searchbox')).not.toBeInTheDocument();

		await render(Page, { data: longBook() });
		await expect.element(testPage.getByRole('searchbox', { name: 'Name, amount or number' })).toBeVisible();
	});

	it('reads every group under what was typed, in a POST that keeps it out of the address', async () => {
		apiFetchWithSession.mockImplementation(async () => jsonResponse(pageOf([late])));
		await setup(longBook());

		await testPage.getByRole('searchbox').fill('$4,500');

		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalledTimes(4));
		const bodies = apiFetchWithSession.mock.calls.map(([path, init]) => ({ path, ...(sentJson(init) as { view: string; search: string }) }));
		expect(bodies.map((body) => body.view)).toEqual(['overdue', 'owed', 'paid', 'closed']);
		expect(bodies.every((body) => body.path === `/api/practices/${practiceId}/invoices/list` && body.search === '$4,500')).toBe(true);
		await expect.element(testPage.getByRole('link', { name: /Anne-Marie/ }).first()).toBeVisible();
	});

	it('says nothing matched, and clears', async () => {
		apiFetchWithSession.mockImplementation(async () => jsonResponse(pageOf([])));
		await setup(longBook());

		await testPage.getByRole('searchbox').fill('nobody');

		await expect.element(testPage.getByText('No Invoices match.')).toBeVisible();
		await testPage.getByRole('button', { name: 'Clear search' }).click();
		await expect.element(testPage.getByRole('link', { name: /^Client 1 / }).first()).toBeVisible();
	});

	it('says when it did not run, and runs again', async () => {
		apiFetchWithSession.mockRejectedValueOnce(new Error('offline'));
		apiFetchWithSession.mockImplementation(async () => jsonResponse(pageOf([late])));
		await setup(longBook());

		// jscpd:ignore-start -- the failed-search retry every list spec asserts the same way
		await testPage.getByRole('searchbox').fill('Anne');

		await expect.element(testPage.getByText('Your search did not run.')).toBeVisible();
		await testPage.getByRole('button', { name: 'Try again' }).click();
		await expect.element(testPage.getByRole('link', { name: /Anne-Marie/ }).first()).toBeVisible();
		// jscpd:ignore-end
	});
});

describe('more of a group', () => {
	it('loads the next page of that group alone, under its own view', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse(pageOf([{ ...late, id: 'inv-9', clientName: 'Cleo' }])));
		await setup({ groups: { ...data.groups, overdue: pageOf([late], true) } });

		await testPage.getByRole('button', { name: 'Load more' }).click();

		await expect.element(testPage.getByRole('link', { name: /Cleo/ })).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith(`/api/practices/${practiceId}/invoices?overdue=true&cursor=cursor-1`);
	});

	it('says the page did not load, with the rows still there', async () => {
		apiFetchWithSession.mockRejectedValue(new Error('offline'));
		await setup({ groups: { ...data.groups, closed: pageOf([closed], true) } });

		await testPage.getByRole('button', { name: 'Load more' }).click();

		await expect.element(testPage.getByText('More Invoices did not load. Try again.')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: /Odalys Reyes/ })).toBeVisible();
	});
});

describe('a read that failed', () => {
	it('says so beside Try again, and runs the read again', async () => {
		await testPage.viewport(1440, 900);
		const onRetry = vi.fn(async () => {});
		await render(Page, { data: undefined, hasReadFailed: true, onRetry });

		await expect.element(testPage.getByText('Your Invoices did not load.')).toBeVisible();
		await testPage.getByRole('button', { name: 'Try again' }).click();
		expect(onRetry).toHaveBeenCalledOnce();
	});
});

describe('what payers paid (#3477)', () => {
	it('says it under the groups, one line per payer, once the read lands', async () => {
		const payments = { items: [], hasMore: false, totalCents: 125_000, depositCount: 1, payers: [{ payerName: 'MEDICAID NY', totalCents: 125_000, claimCount: 2 }] };
		await setup({ ...data, payerPayments: Promise.resolve(payments) });

		const region = testPage.getByRole('region', { name: 'Paid by payers' });
		await expect.element(region).toHaveTextContent('MEDICAID NY');
		await expect.element(region).toHaveTextContent('on 2 Claims');
	});
});

describe('a Practice Clients cannot pay by card', () => {
	it('says so above the list, with the way to fix it for an Owner', async () => {
		Object.assign(
			pageState,
			toPageState({ ...fixture, pageData: { session: { ...practiceSession(['owner']).session, clientsCanPay: false, billingMode: 'stripe' } } })
		);
		await setup();

		await expect.element(testPage.getByRole('link', { name: 'Connect Stripe in Settings' })).toBeVisible();
	});
});

describe('what is owed, and who it is for (#3556)', () => {
	it('says what is owed and what is overdue as two short facts', async () => {
		await setup();

		await expect.element(testPage.getByRole('term').filter({ hasText: 'Owed' }).first()).toBeVisible();
		await expect.element(testPage.getByText('$6,300.00')).toBeVisible();
		await expect.element(testPage.getByRole('term').filter({ hasText: 'Overdue' })).toBeVisible();
	});

	it('leaves Overdue out when none is late', async () => {
		const page = pageOf([owed]);
		await setup({ groups: { ...groupsOf({ owed: [owed] }).groups, overdue: { ...page, items: [], overdueCents: 0 } } });

		await expect.element(testPage.getByRole('term').filter({ hasText: 'Overdue' })).not.toBeInTheDocument();
	});

	it('pages until it finds an Invoice on a later page, and opens it', async () => {
		const later = { ...late, id: 'inv-later', clientName: 'Later Person' };
		apiFetchWithSession.mockResolvedValue(jsonResponse(pageOf([later])));
		at('?invoice=inv-later');

		await setup({ groups: { ...data.groups, closed: pageOf([closed], true) } });

		await expect.element(testPage.getByRole('link', { name: /Later Person/ })).toHaveAttribute('aria-current', 'true');
	});
});
