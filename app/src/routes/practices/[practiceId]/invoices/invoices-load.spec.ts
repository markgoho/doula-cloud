import { afterEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse } from '#lib/testResponse.js';
import { settledRead } from '#lib/testStreamedRead.js';
import { load } from './+page.js';

const emptyPage = { items: [], hasMore: false, invoiceCount: 0 };

afterEach(() => {
	vi.unstubAllGlobals();
});

const owner = { session: { roles: ['owner'], isContractor: false, flags: ['medicaid-billing'] } };
const doula: typeof owner = { session: { roles: ['doula'], isContractor: false, flags: ['medicaid-billing'] } };
const withBillingOff: typeof owner = { session: { ...owner.session, flags: [] } };
const run = (parent = owner, query = '') =>
	load({
		url: new URL(`https://example.test/practices/practice-1/invoices${query}`),
		 depends: () => {}, parent: async () => parent, params: { practiceId: 'practice-1' } } as Parameters<typeof load>[0]) as Promise<{
		read: Promise<unknown>;
		doulas?: Promise<unknown>;
	}>;

const payments = { items: [], hasMore: false, totalCents: 100, depositCount: 1, payers: [] };
const answer = async (path: string) => jsonResponse(path.includes('claim-payments') ? payments : emptyPage);

describe('invoices/+page.ts load', () => {
	it('reads the first page of every group, each under its own view', async () => {
		const fetchMock = vi.fn(answer);
		vi.stubGlobal('fetch', fetchMock);

		const settled = await run(doula);
		const read = (await settled.read) as { isLoaded: true; value: { groups: Record<string, unknown> } };

		expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([
			'/api/practices/practice-1/invoices?overdue=true',
			'/api/practices/practice-1/invoices?owed=true',
			'/api/practices/practice-1/invoices?paid=true',
			'/api/practices/practice-1/invoices?closed=true'
		]);
		expect(Object.keys(read.value.groups)).toEqual(['overdue', 'owed', 'paid', 'closed']);
	});

	it('hands the failed read over when any group fails, so a refusal is the screen\'s', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ error: 'No.' }, 403)));

		const settled = await run();
		const read = await settledRead(settled);

		expect(read).toMatchObject({ isLoaded: false });
	});
});

describe('invoices/+page.ts by the day paid (#2895)', () => {
	const paths = async (parent: typeof owner, query: string) => {
		const fetchMock = vi.fn(answer);
		vi.stubGlobal('fetch', fetchMock);
		const settled = await run(parent, query);
		await settled.read;
		return fetchMock.mock.calls.map(([path]) => path).filter((path) => path.includes('paidFrom'));
	};

	it('reads every group and the payer payments between the two days', async () => {
		const read = await paths(owner, '?from=2026-01-01&to=2026-12-31');

		expect(read).toHaveLength(5);
		expect(read).toContain('/api/practices/practice-1/invoices?paid=true&paidFrom=2026-01-01&paidTo=2026-12-31');
		expect(read).toContain('/api/practices/practice-1/claim-payments?paidFrom=2026-01-01&paidTo=2026-12-31');
	});

	it.each([
		['days that are not a period', owner, '?from=2026-12-31&to=2026-01-01'],
		['a Doula', doula, '?from=2026-01-01&to=2026-12-31']
	])('reads no period for %s', async (_who, parent, query) => {
		expect(await paths(parent, query)).toEqual([]);
	});
});

describe('invoices/+page.ts payer payments (#3477)', () => {
	it('reads what payers paid for an Owner, and not for a Doula', async () => {
		vi.stubGlobal('fetch', vi.fn(answer));
		const ownerRun = await run();
		const asOwner = (await ownerRun.read) as { value: { payerPayments?: Promise<unknown> } };
		await expect(asOwner.value.payerPayments).resolves.toEqual(payments);

		const doulaRun = await run(doula);
		const asDoula = (await doulaRun.read) as { value: { payerPayments?: Promise<unknown> } };
		expect(asDoula.value.payerPayments).toBeUndefined();
	});

	it('reads no payer payments with Medicaid billing off (#4608)', async () => {
		const fetchMock = vi.fn(answer);
		vi.stubGlobal('fetch', fetchMock);

		const settled = await run(withBillingOff);
		const read = (await settled.read) as { value: { payerPayments?: Promise<unknown> } };

		expect(read.value.payerPayments).toBeUndefined();
		expect(fetchMock.mock.calls.some(([path]) => path.includes('claim-payments'))).toBe(false);
	});

	it('resolves to nothing when that read fails, so the groups never fail with it', async () => {
		vi.stubGlobal('fetch', vi.fn(async (path: string) => (path.includes('claim-payments') ? jsonResponse({ error: 'No.' }, 500) : jsonResponse(emptyPage))));

		const failedRun = await run();
		const read = (await failedRun.read) as { value: { payerPayments?: Promise<unknown> } };

		await expect(read.value.payerPayments).resolves.toBeUndefined();
	});
});

describe('invoices/+page.ts whose Invoices (#3763)', () => {
	const roster = { members: [{ staffId: 'staff-2', name: 'Priya Raman', roles: ['doula'], employmentType: 'employee' }] };
	function setup() {
		const fetchMock = vi.fn(async (path: string) => (path.endsWith('/staff') ? jsonResponse(roster) : answer(path)));
		vi.stubGlobal('fetch', fetchMock);
		return () => fetchMock.mock.calls.map(([path]) => path);
	}

	it('carries the Doula into every group, and leaves out what payers paid the whole Practice', async () => {
		const called = setup();

		const narrowed = await run(owner, '?doula=staff-2');
		const read = await narrowed.read;

		expect(read).toMatchObject({ value: { isMine: false, doula: 'staff-2', payerPayments: undefined } });
		expect(called().filter((path) => path.includes('/invoices'))).toEqual(
			['overdue', 'owed', 'paid', 'closed'].map((view) => `/api/practices/practice-1/invoices?${view}=true&doula=staff-2`)
		);
		expect(called().some((path) => path.includes('claim-payments'))).toBe(false);
	});

	it('reads the roster for an Owner and not for a Doula, who narrows to their own', async () => {
		const called = setup();

		const asOwner = await run(owner);
		await expect(asOwner.doulas).resolves.toEqual([{ value: 'staff-2', label: 'Priya Raman' }]);
		const before = called().length;

		const asDoula = await run(doula, '?mine=true');
		expect(asDoula.doulas).toBeUndefined();
		await expect(asDoula.read).resolves.toMatchObject({ value: { isMine: true } });
		expect(called().slice(before)).toContain('/api/practices/practice-1/invoices?overdue=true&mine=true');
		expect(called().slice(before)).toHaveLength(4);
	});
});
