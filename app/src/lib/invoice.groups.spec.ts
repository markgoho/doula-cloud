import { describe, expect, it } from 'vitest';
import { jsonResponse } from './testResponse.js';
import {
	INVOICE_GROUPS,
	invoiceGroupOf,
	invoiceRowLine,
	loadInvoiceGroups,
	practiceInvoicesPath,
	type PracticeInvoice
} from './invoice.js';

const invoice: PracticeInvoice = {
	id: 'inv-1',
	engagementId: 'eng-1',
	contractId: 'contract-1',
	clientName: 'Quinn Dunmore',
	engagementKind: 'birth',
	amountCents: 100_000,
	currency: 'usd',
	createdAt: '2026-12-01T00:00:00Z',
	raisedOn: '2026-12-01',
	reference: 'INV-1',
	billingMode: 'by_hand',
	refundedCents: 0,
	status: 'open',
	daysOverdue: 0,
	dueOn: '2026-12-29',
	paymentProcessing: false
};

describe('the group an Invoice is drawn in', () => {
	it.each([
		['open and late', { status: 'open', daysOverdue: 3 }, 'overdue'],
		['open and not late', { status: 'open', daysOverdue: 0 }, 'owed'],
		['paid', { status: 'paid', daysOverdue: 0 }, 'paid'],
		['void', { status: 'void', daysOverdue: 0 }, 'closed'],
		['written off', { status: 'uncollectible', daysOverdue: 0 }, 'closed']
	] as const)('puts an Invoice that is %s in %s', (_name, standing, group) => {
		expect(invoiceGroupOf(standing)).toBe(group);
	});
});

describe('the line under a name', () => {
	it('says how late, when payment is due, when it was paid, or the state', () => {
		expect(invoiceRowLine({ ...invoice, daysOverdue: 1 }, 'overdue', 'UTC')).toBe('1 day');
		expect(invoiceRowLine({ ...invoice, daysOverdue: 62 }, 'overdue', 'UTC')).toBe('62 days');
		expect(invoiceRowLine(invoice, 'owed', 'UTC')).toMatch(/^Due Dec 29/);
		expect(invoiceRowLine({ ...invoice, status: 'paid', paidOn: '2026-11-20' }, 'paid', 'UTC')).toMatch(/^Paid Nov 20/);
		expect(invoiceRowLine({ ...invoice, status: 'void' }, 'closed', 'UTC')).toBe('Void');
		expect(invoiceRowLine({ ...invoice, status: 'uncollectible' }, 'closed', 'UTC')).toBe('Written off');
	});

	it('says a payment on its way before anything else', () => {
		expect(invoiceRowLine({ ...invoice, paymentProcessing: true }, 'owed', 'UTC')).toBe('Payment on its way');
	});
});

describe('reading the groups', () => {
	it('names each group as the BFF\'s view, in the order they are drawn', () => {
		expect(INVOICE_GROUPS.map((group) => practiceInvoicesPath('p-1', undefined, group))).toEqual([
			'/api/practices/p-1/invoices?overdue=true',
			'/api/practices/p-1/invoices?owed=true',
			'/api/practices/p-1/invoices?paid=true',
			'/api/practices/p-1/invoices?closed=true'
		]);
	});

	it('reads every group under the search, in a POST', async () => {
		const calls: [string, RequestInit | undefined][] = [];
		const fetcher = async (path: string, init?: RequestInit) => {
			calls.push([path, init]);
			return jsonResponse({ items: [], hasMore: false });
		};

		const pages = await loadInvoiceGroups(fetcher, 'p-1', '$750');

		expect(Object.keys(pages)).toEqual([...INVOICE_GROUPS]);
		expect(calls.map(([, init]) => JSON.parse(String(init?.body)).view)).toEqual([...INVOICE_GROUPS]);
	});

	it('reads the whole book with no search', async () => {
		const calls: [string, RequestInit | undefined][] = [];
		const fetcher = async (path: string, init?: RequestInit) => {
			calls.push([path, init]);
			return jsonResponse({ items: [], hasMore: false });
		};

		await loadInvoiceGroups(fetcher, 'p-1');

		expect(calls).toHaveLength(4);
		expect(calls[0]![0]).toBe('/api/practices/p-1/invoices?overdue=true');
	});
});
