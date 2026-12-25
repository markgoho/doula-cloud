import { sentJson } from '#testing/sentRequests.js';
import { defined } from '#testing/defined.js';
import { page as testPage } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import type { PracticeInvoiceGroupsData } from '#lib/invoice.js';
import { CONNECTION_PROBLEM } from '#lib/formErrors.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import Page from './InvoicesScreen.svelte';
import { toPageState } from '../../../routeFixture.js';
import { practiceSession } from '../../../routeFixture.js';
import { goto } from '$app/navigation';
import { closed, data, doulas, fixture, groupsOf, late, owed, pageOf, paid, paidByHand, refundFailed, reopened, writtenOff } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

// jscpd:ignore-start -- the route spec header every route spec repeats over its own fixture
vi.mock('$app/state', () => import('#testing/routePage.js'));
if (!customElements.get('center-l')) registerLayoutPrimitives();
Object.assign(pageState, toPageState(fixture));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), invalidate: vi.fn(), afterNavigate: vi.fn(), beforeNavigate: vi.fn() }));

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
	vi.mocked(goto).mockReset();
	at('');
});

async function setup(shown: PracticeInvoiceGroupsData = data, width = 1440, onRetry = vi.fn(async () => {})) {
	await testPage.viewport(width, 900);
	const screen = await render(Page, { data: shown, onRetry, doulas });
	return { onRetry, screen };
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

});

const signed = (count: number) => ({
	items: Array.from({ length: count }, (_, index) => ({
		contractId: `k${index}`,
		engagementId: `e${index}`,
		clientId: `c${index}`,
		clientName: `Client Number${index}`,
		engagementKind: 'birth',
		status: 'signed',
		steppedOn: '2026-10-21',
		unbilledCents: 120_000
	})),
	hasMore: false,
	total: count
});

async function setupEmpty(contracts: unknown, roles = ['owner']) {
	at('', roles);
	apiFetchWithSession.mockImplementation(async () => jsonResponse(contracts));
	await setup(groupsOf({}));
}

describe('an empty list', () => {
	it('leads each Client with a signed Contract to that record’s Invoices', async () => {
		await setupEmpty(signed(2));

		await expect.element(testPage.getByText('No Invoices yet.')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: /Client Number0/ })).toHaveAttribute('href', `/practices/${practiceId}/engagements/e0#invoice-new`);
		await expect.element(testPage.getByRole('link', { name: /Client Number1/ })).toHaveTextContent('Birth, left to bill');
		expect(testPage.getByRole('link', { name: 'All Contracts' }).elements()).toHaveLength(0);
	});

	it('draws ten and leads to Clients for the rest', async () => {
		await setupEmpty(signed(11));

		await expect.element(testPage.getByRole('link', { name: 'All Clients' })).toBeVisible();
		expect(testPage.getByRole('link', { name: /Client Number/ }).elements()).toHaveLength(10);
	});

	it('leads to Contracts where none is signed', async () => {
		await setupEmpty(signed(0), ['doula']);

		await expect.element(testPage.getByText('No Invoices yet. You can make one once a Client signs a Contract.')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'All Contracts' })).toHaveAttribute('href', `/practices/${practiceId}/contracts`);
	});

	it('draws no Doula filter over a list that holds nothing', async () => {
		await setupEmpty(signed(1));

		await expect.element(testPage.getByText('No Invoices yet.')).toBeVisible();
		await expect.element(testPage.getByRole('combobox', { name: 'Which Invoices' })).not.toBeInTheDocument();
	});

	it('reads nothing while a Doula filter is what empties the list', async () => {
		await setup({ ...groupsOf({}), doula: 'staff-9' });

		await expect.element(testPage.getByText('No Invoices match.')).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('says the plain sentence alone when the read fails', async () => {
		apiFetchWithSession.mockRejectedValue(new TypeError('offline'));
		await setup(groupsOf({}));

		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalled());
		await expect.element(testPage.getByText('No Invoices yet.')).toBeVisible();
		expect(testPage.getByRole('link').elements()).toHaveLength(0);
	});
});

describe('New Invoice (#4728)', () => {
	const press = () => testPage.getByRole('button', { name: 'New Invoice' }).click();
	const drawer = testPage.getByRole('dialog', { name: 'New Invoice' });
	const search = testPage.getByRole('searchbox', { name: 'Find a Client by name' });

	it('lists who has something left to bill, each leading to the form', async () => {
		apiFetchWithSession.mockImplementation(async () => jsonResponse(signed(2)));
		await setup();

		await press();

		const row = drawer.getByRole('link', { name: /Client Number1/ });
		await expect.element(row).toHaveAttribute('href', `/practices/${practiceId}/engagements/e1#invoice-new`);
		await expect.element(row).toHaveTextContent('$1,200.00');
		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/practices/practice-1/contracts?view=billable');
	});

	it('draws five and finds the rest by name', async () => {
		apiFetchWithSession.mockImplementation(async () => jsonResponse(signed(8)));
		await setup();
		await press();
		await expect.element(drawer.getByText('First 5 shown', { exact: true })).toBeVisible();

		apiFetchWithSession.mockImplementation(async () => jsonResponse(signed(1)));
		await search.fill('Number0');
		await expect.element(drawer.getByText('1 result')).toBeInTheDocument();
		expect(sentJson(apiFetchWithSession.mock.lastCall?.[1])).toMatchObject({ view: 'current', search: 'Number0' });

		apiFetchWithSession.mockImplementation(async () => jsonResponse(signed(0)));
		await search.fill('Zed');
		await expect.element(drawer.getByText('No Contracts match').last()).toBeVisible();
		await expect.element(search).toBeVisible();
	});

	it('finds a Client who can\'t be billed yet, says why and leads nowhere, after those who can', async () => {
		apiFetchWithSession.mockImplementation(async () => jsonResponse(signed(1)));
		await setup();
		await press();
		const found = signed(3).items.map((item, index) => ({ ...item, ...[{ unbilledCents: 0 }, { status: 'sent' }, {}][index] }));
		apiFetchWithSession.mockImplementation(async () => jsonResponse({ ...signed(3), items: found }));

		await search.fill('Client');

		const rows = drawer.getByRole('listitem');
		await expect.element(rows.nth(0)).toHaveTextContent(/Client Number2\s*Birth, left to bill\s*\$1,200\.00/);
		await expect.element(rows.nth(1)).toHaveTextContent(/Client Number0\s*Birth, all billed$/);
		await expect.element(rows.nth(2)).toHaveTextContent(/Client Number1\s*Birth, Contract not signed$/);
		expect(rows.getByRole('link').elements()).toHaveLength(1);
		expect(rows.getByRole('button').elements()).toHaveLength(0);
	});

	it('leads to Contracts where nothing is left to bill', async () => {
		apiFetchWithSession.mockImplementation(async () => jsonResponse(signed(0)));
		await setup();

		await press();

		await expect.element(drawer.getByText('Nothing left to bill')).toBeVisible();
		await expect.element(drawer.getByRole('link', { name: 'All Contracts' })).toHaveAttribute('href', `/practices/${practiceId}/contracts`);
	});

	it('reads again after a failure', async () => {
		apiFetchWithSession.mockRejectedValueOnce(new TypeError('offline'));
		await setup();
		await press();
		await expect.element(drawer.getByText("Your Contracts didn't load.")).toBeVisible();

		apiFetchWithSession.mockImplementation(async () => jsonResponse(signed(1)));
		await drawer.getByRole('button', { name: 'Try again' }).click();

		await expect.element(drawer.getByRole('link', { name: /Client Number0/ })).toBeVisible();
	});

	it.each([
		['answers', (slow: PromiseWithResolvers<Response>) => slow.resolve(jsonResponse(signed(4)))],
		['fails', (slow: PromiseWithResolvers<Response>) => slow.reject(new TypeError('offline'))]
	])('keeps the answer to the last thing typed when an earlier read %s late', async (_, settle) => {
		apiFetchWithSession.mockImplementation(async () => jsonResponse(signed(8)));
		await setup();
		await press();
		const slow = Promise.withResolvers<Response>();
		apiFetchWithSession.mockImplementationOnce(() => slow.promise);
		await search.fill('Number');
		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalledTimes(2));
		apiFetchWithSession.mockImplementation(async () => jsonResponse(signed(2)));
		await search.fill('Number1');
		await expect.element(drawer.getByText('2 results')).toBeInTheDocument();

		settle(slow);
		await Promise.allSettled([slow.promise]);

		await expect.element(drawer.getByText('2 results')).toBeInTheDocument();
	});

	it('is not offered to a Doula who is neither Owner nor Admin', async () => {
		at('', ['doula']);
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'All Invoices' })).toBeVisible();
		expect(testPage.getByRole('button', { name: 'New Invoice' }).elements()).toHaveLength(0);
	});

	it('gives each Client their own circle where there is one Doula', async () => {
		pageState.data = { session: { ...practiceSession(['owner']).session, hasMultipleDoulas: false } };
		apiFetchWithSession.mockImplementation(async () => jsonResponse(signed(1)));
		await setup();

		await press();

		await expect.element(drawer.getByRole('link', { name: /Client Number0/ })).toBeVisible();
		expect(drawer.element().querySelector('.avatar')?.getAttribute('style')).toContain('--avatar-bg');
	});

	it('is there over an empty list too', async () => {
		await setupEmpty(signed(1));

		await expect.element(testPage.getByRole('button', { name: 'New Invoice' })).toBeVisible();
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

	it('calls or writes to the Client (#4729)', async () => {
		await setup();

		await expect.element(testPage.getByRole('link', { name: 'Phone: (585) 555-0142' })).toHaveAttribute('href', 'tel:+15855550142');
		await expect.element(testPage.getByRole('link', { name: `Email: ${late.clientEmail}` })).toHaveAttribute('href', `mailto:${late.clientEmail}`);
	});

	it('draws no phone or email where the Client has none', async () => {
		at('?invoice=inv-2');
		await setup();

		await expect.element(testPage.getByRole('article', { name: 'Invoice DC-0092' })).toBeVisible();
		expect(testPage.getByRole('link', { name: /^(Phone|Email):/ }).elements()).toHaveLength(0);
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

	it('says a voided Invoice with its state, who voided it and the day (#4462)', async () => {
		at('?invoice=inv-4');
		await setup();

		await expect.element(testPage.getByRole('article', { name: 'Invoice INV-0031' })).toHaveTextContent('Void');
		await expect.element(testPage.getByText(/^Voided Jun 2(, 2026)? by Persephone Featherstonehaugh-Montgomery$/)).toBeVisible();
	});

	it.each([
		{ why: 'written off', invoice: writtenOff, group: 'closed', said: [/^Written off Jun 4(, 2026)? by Persephone/] },
		{ why: 'paid by hand', invoice: paidByHand, group: 'paid', said: [/^Paid Jul 4(, 2026)?, check$/, /^Payment recorded Jul 6(, 2026)? by Persephone/] },
		{ why: 'open again after a payment was reversed', invoice: reopened, group: 'overdue', said: [/^Due Aug 31/, /^Payment reversed Aug 20(, 2026)? by Persephone/] },
		{ why: 'refunded here and from Stripe', invoice: paid, group: 'paid', said: [/^Refunded Jul 9(, 2026)? by Persephone/, /^Refunded Jul 11(, 2026)?$/] },
		{ why: 'a Refund that failed', invoice: refundFailed, group: 'paid', said: [/^Refund failed Jul 14(, 2026)?$/] }
	])('says who and the day on an Invoice $why (#4515)', async ({ invoice, group, said }) => {
		await setup(groupsOf({ [group]: [invoice] }));

		for (const line of said) await expect.element(testPage.getByText(line)).toBeVisible();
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
	});
});

describe('sending a reminder (#3299)', () => {
	const remindable = groupsOf({ overdue: [{ ...late, canRemind: true }] });

	it('is written once pressed, says so and reads the list again', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({}));
		const { onRetry } = await setup(remindable);

		await testPage.getByRole('button', { name: 'Send a reminder' }).click();

		await expect.element(testPage.getByText(`Reminder on its way to ${late.clientName}.`)).toBeVisible();
		expect(defined(apiFetchWithSession.mock.calls[0])[0]).toBe(`/api/practices/${practiceId}/invoices/inv-1/remind`);
		expect(onRetry).toHaveBeenCalledOnce();
	});

	it.each([
		{ why: 'refused', answer: async () => jsonResponse({ message: 'A reminder for this Invoice is already on its way.' }, 409), said: 'A reminder for this Invoice is already on its way.' },
		{ why: 'sent with no connection', answer: async () => { throw new TypeError('Failed to fetch'); }, said: CONNECTION_PROBLEM }
	])('says why when it is $why', async ({ answer, said }) => {
		apiFetchWithSession.mockImplementation(answer);
		await setup(remindable);

		await testPage.getByRole('button', { name: 'Send a reminder' }).click();

		await expect.element(testPage.getByText(said)).toBeVisible();
	});

	it('is not offered where the BFF would refuse one', async () => {
		await setup(groupsOf({ overdue: [{ ...late, reminded: { at: '2026-10-20T14:00:00Z', by: 'Renata Alvarez', delivery: 'sent' } }] }));

		await expect.element(testPage.getByText(/^Reminded Oct 20(, 2026)? by Renata Alvarez$/)).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: /remind/i })).not.toBeInTheDocument();
	});
});

const longBook = (): PracticeInvoiceGroupsData =>
	groupsOf({ owed: Array.from({ length: 11 }, (_, index) => ({ ...owed, id: `inv-${index}`, paymentProcessing: false, clientName: `Client ${index + 1}` })) });

describe('the count', () => {
	it.each([
		[1, '1 Invoice'],
		[30, '30 Invoices']
	])('says the %i the read matched, not the rows drawn', async (invoiceCount, words) => {
		const shown = groupsOf({ owed: [{ ...owed, paymentProcessing: false }] });
		shown.groups.overdue = { ...shown.groups.overdue, invoiceCount };
		await setup(shown);

		await expect.element(testPage.getByRole('status').getByText(words, { exact: true })).toBeVisible();
	});

	it('says what a search matched in one status, and no other', async () => {
		apiFetchWithSession.mockImplementation(async () => jsonResponse({ ...pageOf([late]), invoiceCount: 3 }));
		await setup(longBook());

		await testPage.getByRole('searchbox').fill('anne');

		await expect.element(testPage.getByRole('status').getByText('3 Invoices', { exact: true })).toBeVisible();
		expect(testPage.getByRole('status').filter({ hasText: /\d Invoices?|Invoices match/ }).elements()).toHaveLength(1);
	});
});

describe('the search', () => {

	it('is not there for a book of ten or fewer, and is there past ten', async () => {
		await setup();
		await expect.element(testPage.getByRole('searchbox')).not.toBeInTheDocument();

		await render(Page, { data: longBook() });
		await expect.element(testPage.getByRole('searchbox', { name: 'Find an Invoice by name, amount or number' })).toBeVisible();
	});

	it('reads every group under what was typed and whose list it is, in a POST that keeps it out of the address', async () => {
		apiFetchWithSession.mockImplementation(async () => jsonResponse(pageOf([late])));
		await setup(narrowedTo({ doula: 'staff-2' }, longBook()));

		await testPage.getByRole('searchbox').fill('$4,500');

		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalledTimes(4));
		const bodies = apiFetchWithSession.mock.calls.map(([path, init]) => ({ path, ...(sentJson(init) as { view: string; search: string; doula: string }) }));
		expect(bodies.map((body) => body.view)).toEqual(['overdue', 'owed', 'paid', 'closed']);
		expect(bodies.every((body) => body.path === `/api/practices/${practiceId}/invoices/list` && body.search === '$4,500' && body.doula === 'staff-2')).toBe(true);
		await expect.element(testPage.getByRole('link', { name: /Anne-Marie/ }).first()).toBeVisible();
	});

	it('says nothing matched, and clears', async () => {
		apiFetchWithSession.mockImplementation(async () => jsonResponse(pageOf([])));
		await setup(longBook());

		await testPage.getByRole('searchbox').fill('nobody');

		await expect.element(testPage.getByRole('paragraph').getByText('No Invoices match.')).toBeVisible();
		await expect.element(testPage.getByRole('status').getByText('No Invoices match')).toBeInTheDocument();
		await testPage.getByRole('button', { name: 'Clear search' }).last().click();
		await expect.element(testPage.getByRole('link', { name: /^Client 1 / }).first()).toBeVisible();
	});
});

function expectNextPage(body: Record<string, string>) {
	const [path, init] = defined(apiFetchWithSession.mock.calls.at(-1));
	expect(path).toBe(`/api/practices/${practiceId}/invoices/list`);
	expect(sentJson(init)).toEqual(body);
}

describe('more of a group', () => {
	it('loads the next page of that group alone, under its own view', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse(pageOf([{ ...late, id: 'inv-9', clientName: 'Cleo' }])));
		await setup({ ...data, groups: { ...data.groups, overdue: pageOf([late], true) } });

		await testPage.getByRole('button', { name: 'Load more' }).click();

		await expect.element(testPage.getByRole('link', { name: /Cleo/ })).toBeVisible();
		expectNextPage({ view: 'overdue', search: '', cursor: 'cursor-1' });
	});

	it('says the page did not load, with the rows still there', async () => {
		apiFetchWithSession.mockRejectedValue(new Error('offline'));
		await setup({ ...data, groups: { ...data.groups, closed: pageOf([closed], true) } });

		await testPage.getByRole('button', { name: 'Load more' }).click();

		await expect.element(testPage.getByText("More Invoices didn't load. Try again.")).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: /Odalys Reyes/ })).toBeVisible();
	});
});

describe('a read that failed', () => {
	it('says so beside Try again, and runs the read again', async () => {
		await testPage.viewport(1440, 900);
		const onRetry = vi.fn(async () => {});
		await render(Page, { data: undefined, hasReadFailed: true, onRetry });

		await expect.element(testPage.getByText("Your Invoices didn't load.")).toBeVisible();
		await testPage.getByRole('button', { name: 'Try again' }).click();
		expect(onRetry).toHaveBeenCalledOnce();
	});
});

describe('what payers paid (#3477)', () => {
	it('says it under the groups, one line per payer, once the read lands', async () => {
		const payments = { items: [], hasMore: false, totalCents: 125_000, depositCount: 1, payers: [{ payerName: 'MEDICAID NY', totalCents: 125_000, paperCents: 5000, claimCount: 2 }] };
		await setup({ ...data, payerPayments: Promise.resolve(payments) });

		const region = testPage.getByRole('region', { name: 'Paid by payers' });
		await expect.element(region).toHaveTextContent('MEDICAID NY');
		await expect.element(region).toHaveTextContent(/on 2 Claims,\s\$50.00 entered from paper/);
		await expect.element(region.getByRole('link', { name: 'See payer payments' })).toBeVisible();
	});

	it('is not mentioned in a Practice no payer has paid', async () => {
		await setup({ ...data, payerPayments: Promise.resolve({ items: [], hasMore: false, totalCents: 0, depositCount: 0, payers: [] }) });

		await expect.element(testPage.getByRole('button', { name: 'Download CSV' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: /payer payments/i })).not.toBeInTheDocument();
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
		await setup({ ...data, groups: { ...groupsOf({ owed: [owed] }).groups, overdue: { ...page, items: [], overdueCents: 0 } } });

		await expect.element(testPage.getByRole('term').filter({ hasText: 'Overdue' })).not.toBeInTheDocument();
	});

	it('pages until it finds an Invoice on a later page, and opens it', async () => {
		const later = { ...late, id: 'inv-later', clientName: 'Later Person' };
		apiFetchWithSession.mockResolvedValue(jsonResponse(pageOf([later])));
		at('?invoice=inv-later');

		await setup({ ...data, groups: { ...data.groups, closed: pageOf([closed], true) } });

		await expect.element(testPage.getByRole('link', { name: /Later Person/ })).toHaveAttribute('aria-current', 'true');
	});
});

const row = (name: RegExp) => testPage.getByRole('link', { name });
const doulaBox = (name: string) => testPage.getByRole('checkbox', { name, exact: true });
const narrowedTo = (narrowing: { isMine?: boolean; doula?: string }, shown = data) => ({ ...shown, ...narrowing });
function atPracticeOfOne() {
	const { session } = practiceSession(['owner', 'doula']);
	Object.assign(pageState, toPageState({ ...fixture, pageData: { session: { ...session, hasOtherDoulas: false, hasMultipleDoulas: false } } }));
}

describe('whose Invoices the list shows (#3763)', () => {
	it('names every Doula on the care in the short line, the reader first, and says when there is none', async () => {
		await setup();

		await expect.element(row(/Anne-Marie/)).toHaveTextContent(/56 days\s*Persephone Featherstonehaugh-Montgomery,\s*Priya Raman/);
		await expect.element(row(/Imani Brooks/)).toHaveTextContent(/Payment on its way\s*You,\s*Priya Raman/);
		await expect.element(row(/Odalys Reyes/)).toHaveTextContent(/Void\s*No Doula/);
	});

	it('holds the names inside the row at 320px', async () => {
		await setup(data, 320);

		const line = row(/persephone/).getByText('Persephone Featherstonehaugh-Montgomery').element();
		const box = row(/persephone/).element().getBoundingClientRect();
		expect(line.getBoundingClientRect().right).toBeLessThanOrEqual(box.right);
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
	});

	it('names nobody and offers no filter where one Doula does all the work', async () => {
		atPracticeOfOne();
		await setup(groupsOf({ owed: [{ ...owed, paymentProcessing: false, doulaNames: ['Renata Alvarez'], doulaIds: ['staff-1'] }] }));

		await expect.element(row(/Imani Brooks/)).toBeVisible();
		await expect.element(row(/Imani Brooks/)).not.toHaveTextContent('You');
		await expect.element(testPage.getByRole('checkbox')).not.toBeInTheDocument();
	});

	it('adds the Doula an Owner chooses, and takes one off', async () => {
		await setup(narrowedTo({ doula: 'staff-2' }));

		await expect.element(doulaBox('Persephone Featherstonehaugh-Montgomery')).toBeChecked();
		await doulaBox('Priya Raman').click();
		expect(goto).toHaveBeenLastCalledWith(`/practices/${practiceId}/invoices?doula=staff-2%2Cstaff-3`);
		await doulaBox('Persephone Featherstonehaugh-Montgomery').click();
		expect(goto).toHaveBeenLastCalledWith(`/practices/${practiceId}/invoices`);
	});

	it('offers an employed Doula "You" alone', async () => {
		at('', ['doula']);
		await setup();

		await expect.element(testPage.getByRole('checkbox')).toHaveLength(1);
		await doulaBox('You').click();
		expect(goto).toHaveBeenLastCalledWith(`/practices/${practiceId}/invoices?mine=true`);
	});

	it('keeps the Doula on the rows, the next page and the way back', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse(pageOf([{ ...late, id: 'inv-9', clientName: 'Cleo' }])));
		at('?doula=staff-2&invoice=inv-1');
		await setup(narrowedTo({ doula: 'staff-2' }, { ...data, groups: { ...data.groups, overdue: pageOf([late], true) } }), 320);

		await expect.element(testPage.getByRole('link', { name: 'Invoices', exact: true })).toHaveAttribute('href', `/practices/${practiceId}/invoices?doula=staff-2`);

		await testPage.viewport(1440, 900);
		await expect.element(row(/persephone/)).toHaveAttribute('href', `/practices/${practiceId}/invoices?doula=staff-2&invoice=inv-2`);
		await testPage.getByRole('button', { name: 'Load more' }).click();
		await expect.element(row(/Cleo/)).toBeVisible();
		expectNextPage({ view: 'overdue', search: '', cursor: 'cursor-1', doula: 'staff-2' });
	});

	it('says nothing matched, with the way to every Invoice, and keeps the filter', async () => {
		await setup(narrowedTo({ doula: 'staff-2' }, groupsOf({})));

		await expect.element(testPage.getByText('No Invoices match.')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Show all Invoices' })).toHaveAttribute('href', `/practices/${practiceId}/invoices`);
		await expect.element(doulaBox('Persephone Featherstonehaugh-Montgomery')).toBeChecked();
	});

	it('runs a typed search again when the Doula changes', async () => {
		apiFetchWithSession.mockImplementation(async () => jsonResponse(pageOf([late])));
		const { screen } = await setup(longBook());
		await testPage.getByRole('searchbox').fill('Anne');
		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalledTimes(4));

		await screen.rerender({ data: narrowedTo({ doula: 'staff-2' }, longBook()) });

		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalledTimes(8));
		expect(sentJson(defined(apiFetchWithSession.mock.calls[7])[1])).toMatchObject({ search: 'Anne', doula: 'staff-2' });
	});

	it('downloads what the narrowed list shows', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse('no', 500));
		await setup(narrowedTo({ isMine: true }));

		const button = testPage.getByRole('button', { name: 'Download CSV' });
		await expect.element(button).toHaveAccessibleDescription('A spreadsheet of every Invoice this list shows.');
		await button.click();

		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalledOnce());
		expect(sentJson(defined(apiFetchWithSession.mock.calls[0])[1])).toEqual({ view: 'all', search: '', mine: true });
	});
});

const picker = () => testPage.getByRole('combobox', { name: 'When paid' });
const term = (text: string) => testPage.getByRole('term').filter({ hasText: text });

describe('what was paid between two days (#2895)', () => {
	const year = { from: '2026-01-01', to: '2026-12-31' };

	beforeEach(() => {
		vi.setSystemTime(new Date('2026-08-29T16:00:00Z'));
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it('says the total by the day paid, and what of it was refunded, in place of what is owed', async () => {
		await setup({ ...groupsOf({ paid: [paid] }), days: year });

		await expect.element(term('Paid in 2026, by the day paid')).toBeVisible();
		await expect.element(testPage.getByRole('definition').filter({ hasText: '$2,500.00' }).first()).toBeVisible();
		await expect.element(term('Refunded from these')).toBeVisible();
		await expect.element(picker()).toHaveValue('this-year');
		expect(term('Owed').query()).toBeNull();
	});

	it('goes to the days a named period holds, keeping whose care it is, and back to any time', async () => {
		await setup({ ...groupsOf({ paid: [paid] }), doula: 'staff-2' });
		await picker().selectOptions('Paid last month');
		expect(goto).toHaveBeenLastCalledWith('/practices/practice-1/invoices?doula=staff-2&from=2026-07-01&to=2026-07-31');

		await picker().selectOptions('Any time');
		expect(goto).toHaveBeenLastCalledWith('/practices/practice-1/invoices?doula=staff-2');
	});

	it('asks for two days, refuses what is not a period, and goes to one that is', async () => {
		await setup();
		await picker().selectOptions('Paid between two days');
		await testPage.getByLabelText('From').fill('2026-04-01');
		await testPage.getByRole('button', { name: 'Show' }).click();
		await expect.element(testPage.getByRole('alert')).toHaveTextContent('Enter a To day');
		expect(goto).not.toHaveBeenCalled();

		await testPage.getByLabelText('To', { exact: true }).fill('2026-06-30');
		await testPage.getByRole('button', { name: 'Show' }).click();
		expect(goto).toHaveBeenCalledExactlyOnceWith('/practices/practice-1/invoices?from=2026-04-01&to=2026-06-30');
	});

	it('opens on days of its own, and says when nothing was paid on them', async () => {
		await setup({ ...groupsOf({}), days: { from: '2026-04-01', to: '2026-06-30' } });

		await expect.element(testPage.getByText('Nothing paid Apr 1 to Jun 30, 2026.')).toBeVisible();
		await expect.element(testPage.getByLabelText('From')).toHaveValue('2026-04-01');
		await expect.element(testPage.getByRole('link', { name: 'Show all Invoices' })).toHaveAttribute('href', '/practices/practice-1/invoices');
	});

	it('downloads the same days', async () => {
		apiFetchWithSession.mockResolvedValue(new Response('Client', { headers: { 'Invoice-Count': '1' } }));
		await setup({ ...groupsOf({ paid: [paid] }), days: year });
		await testPage.getByRole('button', { name: 'Download CSV' }).click();

		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalled());
		expect(sentJson(apiFetchWithSession.mock.lastCall![1] as RequestInit)).toMatchObject({ paidFrom: '2026-01-01', paidTo: '2026-12-31' });
	});

	it('is left to an Owner or an Admin', async () => {
		at('', ['doula']);
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Overdue' })).toBeVisible();
		expect(picker().query()).toBeNull();
	});
});

describe('the Owed and Overdue totals under a search (#2924)', () => {
	it.each([
		['with no Doula picked', ''],
		['with a Doula picked', 'staff-2']
	])('are what the search finds, %s', async (_which, doula) => {
		apiFetchWithSession.mockImplementation(async () => jsonResponse({ ...pageOf([late]), outstandingCents: 450_000, overdueCents: 12_300 }));
		await setup({ ...longBook(), doula });
		await expect.element(testPage.getByRole('definition').filter({ hasText: '$6,300.00' })).toBeVisible();

		await testPage.getByRole('searchbox').fill('anne');

		await expect.element(testPage.getByRole('definition').filter({ hasText: '$123.00' })).toBeVisible();
		expect(testPage.getByRole('definition').filter({ hasText: '$6,300.00' }).query()).toBeNull();
	});
});

it('says how an Invoice is paid, and never "Billed" (#2924)', async () => {
	await setup();

	await expect.element(testPage.getByRole('term').filter({ hasText: 'How paid' })).toBeInTheDocument();
	expect(testPage.getByText('Billed', { exact: true }).query()).toBeNull();
});
