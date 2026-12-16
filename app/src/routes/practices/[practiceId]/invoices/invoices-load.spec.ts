import { afterEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse } from '#lib/testResponse.js';
import { settledRead } from '#lib/testStreamedRead.js';
import { load } from './+page.js';

const emptyPage = { items: [], hasMore: false, invoiceCount: 0 };

afterEach(() => {
	vi.unstubAllGlobals();
});

const owner = { session: { roles: ['owner'], isContractor: false } };
const doula = { session: { roles: ['doula'], isContractor: false } };
const run = (parent = owner) =>
	load({ depends: () => {}, parent: async () => parent, params: { practiceId: 'practice-1' } } as Parameters<typeof load>[0]) as Promise<{
		read: Promise<unknown>;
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

	it('resolves to nothing when that read fails, so the groups never fail with it', async () => {
		vi.stubGlobal('fetch', vi.fn(async (path: string) => (path.includes('claim-payments') ? jsonResponse({ error: 'No.' }, 500) : jsonResponse(emptyPage))));

		const failedRun = await run();
		const read = (await failedRun.read) as { value: { payerPayments?: Promise<unknown> } };

		await expect(read.value.payerPayments).resolves.toBeUndefined();
	});
});
