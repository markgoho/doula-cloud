import { SERVICE_PROBLEM } from '#lib/formErrors.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { invoicesScreen } from '#testing/invoicesSection.js';
import { openInvoice } from '#testing/openInvoice.js';
import type { EngagementSummary } from '#lib/engagementDetail.js';
import { triggerBlobDownload } from '#lib/blobDownload.js';
import { noteWrite } from '#lib/heldReads.svelte.js';
import type { Invoice } from '#lib/invoice.js';
import { jsonResponse } from '#lib/testResponse.js';
import type { InvoicePlan } from '#lib/invoicePlan.svelte.js';
import { EngagementFacts } from './engagementFacts.svelte.js';
import { InvoicesSection, type InvoicesScreen } from './invoicesSection.svelte.js';
import { contractorInvoices, detail, session } from './page.fixture.js';
import { sent, settle } from '#testing/sectionCalls.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('#lib/blobDownload.js', { spy: true });
vi.mock('$app/state', () => import('#testing/routePage.js'));

const base = '/api/practices/practice-1';
const list = `${base}/engagements/engagement-1/contract/invoices`;
const terms = `${base}/payments/payment-terms`;
const mode = `${base}/payments/billing-mode`;
const block = `${list}/medicaid-block`;

const contractor = { ...session, roles: ['doula'], isContractor: true };


const moneyRead = {
	items: [openInvoice],
	hasMore: false,
	contractBilling: { contractId: 'contract-1', priceCents: 200_000, billedCents: 50_000, unbilledCents: 150_000 },
	owed: { owedCents: 50_000, overdueCents: 0, nextDueOn: '2099-12-01' }
};

const contractorRead = {
	items: contractorInvoices,
	hasMore: false,
	hasUnbilled: false,
	openCount: 5,
	overdueCount: 2,
	nextDueOn: '2099-12-01'
};

type Answer = (path: string, init?: RequestInit) => Response | Promise<Response> | undefined;

const money: Answer = (path) => {
	if (path === terms) return jsonResponse({ netDays: 30 });
	if (path === mode) return jsonResponse({ billingMode: 'by_hand' });
	if (path === block) return jsonResponse({ blocked: false, canOverride: true });
	if (path === list) return jsonResponse(moneyRead);
};

interface SetupOptions {
	engagement?: Partial<EngagementSummary>;
	answer?: Answer;
	screen?: Partial<InvoicesScreen>;
}

function setup({ engagement, answer, screen }: SetupOptions = {}) {
	apiFetchWithSession.mockImplementation(async (path: string, init?: RequestInit) =>
		(await answer?.(path, init)) ?? money(path) ?? jsonResponse({})
	);
	const current = { ...detail, hasInvoices: true, ...engagement };
	const facts = new EngagementFacts(
		() => current,
		() => Promise.resolve(current)
	);
	const changed = vi.spyOn(facts, 'changed');
	const section = new InvoicesSection(invoicesScreen({ facts, ...screen }));
	return { section, facts, changed };
}

const asked = () => apiFetchWithSession.mock.calls.map(([path]) => path);

beforeEach(() => {
	apiFetchWithSession.mockReset();
	noteWrite(`${base}/between-cases`);
});

describe('InvoicesSection reads', () => {
	it('reads the terms, the list, how the Practice bills and the Medicaid block, and says what is owed', async () => {
		const { section } = setup();
		expect(section.isReady).toBe(false);

		await section.load();

		expect(asked()).toEqual(expect.arrayContaining([list, block, mode, terms]));
		expect(asked()).toHaveLength(4);
		expect(section.isReady).toBe(true);
		expect(section.invoices).toEqual([openInvoice]);
		expect(section.contractorInvoices).toEqual([]);
		expect(section.billing).toEqual(moneyRead.contractBilling);
		expect(section.owed).toEqual(moneyRead.owed);
		expect(section.billingMode).toBe('by_hand');
		expect(section.paymentTermsDays).toBe(30);
		expect(section.medicaidBlock).toEqual({ blocked: false, canOverride: true });
		expect(section.hasUnbilled).toBe(true);
		expect(section.contractorStateLine).toBeUndefined();
		expect(section.line).toEqual({ words: '$500.00 owed', label: '$500.00 owed, due Dec 1, 2099' });
	});

	it.each([
		[
			{ owedCents: 40_000, overdueCents: 40_000, oldestOverdueOn: '2020-11-01' },
			{ words: '$400.00 overdue', label: '$400.00 overdue since Nov 1, 2020', tone: 'error' }
		],
		[{ owedCents: 0, overdueCents: 0 }, { words: 'Nothing owed' }]
	])('words the line from what is owed: %o', async (owed, line) => {
		const { section } = setup({ answer: (path) => (path === list ? jsonResponse({ ...moneyRead, owed }) : undefined) });

		await section.load();

		expect(section.line).toEqual(line);
	});

	it('says the Invoices could not be read, never nothing owed', async () => {
		const { section } = setup({ answer: (path) => (path === list ? jsonResponse('down', 500) : undefined) });

		await section.load();

		expect(section.error).toBe(SERVICE_PROBLEM);
		expect(section.isReady).toBe(false);
		expect(section.line).toMatchObject({ words: "Couldn't be read" });
	});

	it('says how this Practice bills and its payment terms could not be read', async () => {
		const { section } = setup({
			answer: (path) => (path === mode || path === terms ? jsonResponse('down', 500) : undefined)
		});

		await section.load();

		expect(section.billingModeError).toBe(SERVICE_PROBLEM);
		expect(section.paymentTermsError).toBe(SERVICE_PROBLEM);
		expect(section.isReady).toBe(false);
	});

	it('leaves the Medicaid block unset when it cannot be read', async () => {
		const { section } = setup({ answer: (path) => (path === block ? jsonResponse('down', 500) : undefined) });

		await section.load();

		expect(section.medicaidBlock).toBeUndefined();
		expect(section.isReady).toBe(true);
	});

	it.each([
		[false, undefined, { pending: true }],
		[true, 'draft', { words: 'After the Contract is signed' }],
		[true, 'sent', { words: 'After the Contract is signed' }],
		[true, undefined, { words: 'After the Contract is signed' }]
	])('waits on the Contract: read %s, status %s', (isRead, status, line) => {
		const { section } = setup({ screen: { isContractRead: () => isRead, contractStatus: () => status } });

		expect(section.isContractRead).toBe(isRead);
		expect(section.signedContractStatus).toBeUndefined();
		expect(section.line).toEqual(line);
	});

	it.each([
		[false, { words: 'Nothing owed' }],
		[true, { pending: true }]
	])('words the line while the list is out, with an Invoice on file %s', (hasInvoices, line) => {
		const { section } = setup({ engagement: { hasInvoices } });

		expect(section.signedContractStatus).toBe('signed');
		expect(section.line).toEqual(line);
	});

	it('reads a contractor her own rows and never the money list', async () => {
		const { section } = setup({
			screen: { session: () => contractor },
			answer: (path) => (path === list ? jsonResponse(contractorRead) : undefined)
		});

		await section.load();

		expect(section.canReadMoney).toBe(false);
		expect(section.contractorInvoices).toEqual(contractorInvoices);
		expect(section.invoices).toEqual([]);
		expect(section.owed).toBeUndefined();
		expect(section.billing).toBeUndefined();
		expect(section.hasUnbilled).toBe(false);
		expect(section.line).toEqual({ words: '5 open, 2 overdue', label: '5 open, 2 overdue, due Dec 1, 2099', tone: 'error' });
		expect(section.contractorStateLine).toEqual({
			text: '5 Invoices open, 2 overdue, next due Dec 1, 2099.',
			isOverdue: true
		});
	});

	it.each([
		[{ openCount: 0, overdueCount: 0, nextDueOn: undefined }, 'No Invoice is open.'],
		[{ openCount: 1, overdueCount: 0, nextDueOn: undefined }, '1 Invoice open.']
	])('tells a contractor what is open: %o', async (counts, text) => {
		const { section } = setup({
			screen: { session: () => contractor },
			answer: (path) => (path === list ? jsonResponse({ ...contractorRead, ...counts }) : undefined)
		});

		await section.load();

		expect(section.contractorStateLine).toEqual({ text, isOverdue: false });
	});

	it('gives a contractor no line of counts when her rows could not be read', async () => {
		const { section } = setup({
			screen: { session: () => contractor },
			answer: (path) => (path === list ? jsonResponse('down', 500) : undefined)
		});

		await section.load();

		expect(section.error).toBe(SERVICE_PROBLEM);
		expect(section.contractorStateLine).toBeUndefined();
		expect(section.line).toMatchObject({ words: "Couldn't be read" });
	});

	it('draws what it last read while the new read is out, and drops the answer a write overtook', async () => {
		await setup().section.load();
		const answer = Promise.withResolvers<Response>();
		const { section } = setup({ answer: (path) => (path === list ? answer.promise : undefined) });

		await section.load();
		expect(section.invoices).toEqual([openInvoice]);
		expect(section.owed).toEqual(moneyRead.owed);

		noteWrite(`${base}/invoices/invoice-1/payments`);
		answer.resolve(jsonResponse({ ...moneyRead, items: [] }));
		await settle();

		expect(section.invoices).toEqual([openInvoice]);
	});

	it.each([
		['invoiceClosed' as const, [list, mode, block]],
		['paymentChanged' as const, [list, mode, block]],
		['contractVoided' as const, [list, mode, block]],
		['payerChanged' as const, [block]]
	])('is read again after %s, and never the payment terms', async (change, paths) => {
		const { facts } = setup();

		await facts.changed(change);
		await settle();

		expect(asked()).toEqual(paths);
	});
});

describe('InvoicesSection raising an Invoice', () => {
	const plan: InvoicePlan = { invoices: [{ due: { dueOn: '2099-12-01' } }] };
	const raised: Invoice = { ...openInvoice, id: 'invoice-2', amountCents: 100_000 };

	const raising =
		(reread: () => Response): Answer =>
		(path, init) => {
			if (path !== list) return;
			if (init?.method === 'POST') return jsonResponse(raised, 201);
			return reread();
		};

	it('sends the amount, adds the row and what it billed, and reads what is owed again', async () => {
		let isRaised = false;
		const { section, changed } = setup({
			answer: raising(() =>
				jsonResponse(isRaised ? { ...moneyRead, items: [raised, openInvoice], owed: { owedCents: 150_000, overdueCents: 0 } } : moneyRead)
			)
		});
		await section.load();
		apiFetchWithSession.mockClear();
		isRaised = true;

		await section.create({ billingMode: 'by_hand', invoices: [{ amountCents: 100_000, due: { dueOn: '2099-12-01' } }], reminders: ['before'] });

		expect(sent()[0]).toEqual(['POST', list, { billingMode: 'by_hand', amountCents: 100_000, reminders: ['before'], dueOn: '2099-12-01' }]);
		expect(section.lastReminders).toEqual(['before']);
		expect(section.invoices).toEqual([raised, openInvoice]);
		expect(section.billing).toEqual({ contractId: 'contract-1', priceCents: 200_000, billedCents: 150_000, unbilledCents: 50_000 });
		expect(changed).toHaveBeenCalledWith('invoiceRaised');
		await vi.waitFor(() => expect(section.owed).toEqual({ owedCents: 150_000, overdueCents: 0 }));
	});

	it('raises several together, and bills them all', async () => {
		const second = { ...raised, id: 'invoice-3', amountCents: 50_000 };
		const { section } = setup({
			answer: (path) => {
				if (path === `${base}/engagements/engagement-1/contract/payment-schedule`) return jsonResponse({ invoices: [raised, second] }, 201);
			}
		});
		await section.load();
		apiFetchWithSession.mockClear();
		const invoices = [
			{ amountCents: 100_000, due: { dueOn: '2099-12-01' } },
			{ amountCents: 50_000, due: { gestationalWeek: 37 } }
		];

		await section.create({ billingMode: 'by_hand', invoices, reminders: [] });

		expect(sent()[0]).toEqual([
			'POST',
			`${base}/engagements/engagement-1/contract/payment-schedule`,
			{
				billingMode: 'by_hand',
				reminders: [],
				parts: [
					{ amountCents: 100_000, dueOn: '2099-12-01' },
					{ amountCents: 50_000, gestationalWeek: 37 }
				]
			}
		]);
		expect(section.invoices).toEqual([raised, second, openInvoice]);
		expect(section.billing).toEqual({ contractId: 'contract-1', priceCents: 200_000, billedCents: 200_000, unbilledCents: 0 });
	});

	it('still reports the Invoice as raised when what is owed cannot be read again, and keeps no stale figure', async () => {
		let isRaised = false;
		const { section } = setup({
			answer: raising(() => (isRaised ? jsonResponse('down', 500) : jsonResponse(moneyRead)))
		});
		await section.load();
		isRaised = true;

		await expect(section.create(plan)).resolves.toBeUndefined();

		await vi.waitFor(() => expect(section.isOutOfDate).toBe(true));
		expect(section.owed).toBeUndefined();
		expect(section.billing).toBeUndefined();
		expect(section.invoices).toEqual([raised, openInvoice]);
		expect(section.line).toMatchObject({ words: "Couldn't be read" });
	});

	it('splices a row in with no billing to add it to', async () => {
		const { section } = setup({
			answer: raising(() => jsonResponse({ ...moneyRead, contractBilling: undefined }))
		});
		await section.load();

		await section.create(plan);

		expect(section.invoices).toEqual([raised, openInvoice]);
		expect(section.billing).toBeUndefined();
	});

	it("reads a contractor's rows back, since the answer names no amount", async () => {
		const { section } = setup({
			screen: { session: () => contractor },
			answer: (path, init) => {
				if (path !== list) return;
				if (init?.method === 'POST') return jsonResponse({ id: 'invoice-9', status: 'open', billingMode: 'stripe' }, 201);
				return jsonResponse(contractorRead);
			}
		});
		await section.load();
		apiFetchWithSession.mockClear();

		await section.create(plan);

		expect(sent().map(([method, path]) => [method, path])).toEqual([
			['POST', list],
			['GET', list],
			['GET', mode],
			['GET', block]
		]);
		expect(section.invoices).toEqual([]);
	});

	it('sends the service an Owner says Medicaid does not cover', async () => {
		const { section } = setup({ answer: raising(() => jsonResponse(moneyRead)) });

		await section.createNotCovered('Lactation visit');

		expect(sent()[0]).toEqual(['POST', list, { notCoveredService: 'Lactation visit' }]);
	});

	it('sends the Visits and hours an Invoice is filled in from, and says a Contract is sold by the hour', async () => {
		const { section } = setup({
			answer: (path, init) => {
				if (path === `${list}/hours`) return jsonResponse({ visits: [], missing: [], totals: [] });
				if (path !== list) return;
				return init?.method === 'POST' ? jsonResponse(raised, 201) : jsonResponse({ ...moneyRead, soldByTheHour: true });
			}
		});
		await section.load();
		expect(section.isSoldByTheHour).toBe(true);
		apiFetchWithSession.mockClear();
		const hours = { from: '2026-11-01', visits: [{ visitId: 'v1', kind: 'any' as const, minutes: 60 }] };

		await expect(section.loadHours({ from: '2026-11-01' })).resolves.toEqual({ visits: [], missing: [], totals: [] });
		await section.create({ invoices: [{ amountCents: 5000, due: { dueOn: '2099-12-01' } }], hours });

		expect(sent().slice(0, 2)).toEqual([
			['POST', `${list}/hours`, { from: '2026-11-01' }],
			['POST', list, { amountCents: 5000, hours, dueOn: '2099-12-01' }]
		]);
	});

	it('throws a refusal and reads nothing', async () => {
		const { section, changed } = setup({
			answer: (path, init) =>
				path === list && init?.method === 'POST'
					? jsonResponse({ code: 'failed_precondition', message: 'No Contract is signed.' }, 409)
					: undefined
		});

		await expect(section.create(plan)).rejects.toThrow('No Contract is signed.');

		expect(changed).not.toHaveBeenCalled();
		expect(sent()).toHaveLength(1);
	});
});

describe('InvoicesSection acts on an Invoice', () => {
	const invoice = `${base}/invoices/invoice-1`;
	const acts = [
		{
			name: 'records a Payment',
			change: 'paymentChanged',
			act: (section: InvoicesSection) => section.recordPayment('invoice-1', { method: 'check', paidOn: '2026-11-20' }),
			request: ['POST', `${invoice}/payments`, { method: 'check', paidOn: '2026-11-20' }]
		},
		{
			name: 'reminds the Client',
			change: 'invoiceReminded',
			act: (section: InvoicesSection) => section.remind('invoice-1'),
			request: ['POST', `${invoice}/remind`, undefined]
		},
		{
			name: 'turns a reminder on',
			change: 'invoiceReminded',
			act: (section: InvoicesSection) => section.setReminders('invoice-1', ['after']),
			request: ['PUT', `${invoice}/reminders`, { reminders: ['after'] }]
		},
		{
			name: 'reverses a Payment',
			change: 'paymentChanged',
			act: (section: InvoicesSection) => section.reversePayment('invoice-1', 'payment-1', 'The check bounced'),
			request: ['POST', `${invoice}/payments/payment-1/reverse`, { reason: 'The check bounced' }]
		},
		{
			name: 'refunds a Payment',
			change: 'paymentChanged',
			act: (section: InvoicesSection) => section.refundPayment('invoice-1', 'payment-1', { amountCents: 500 }),
			request: ['POST', `${invoice}/payments/payment-1/refund`, { amountCents: 500 }]
		},
		{
			name: 'voids an Invoice',
			change: 'invoiceClosed',
			act: (section: InvoicesSection) => section.voidInvoice('invoice-1'),
			request: ['POST', `${invoice}/void`, {}]
		},
		{
			name: 'writes off an Invoice',
			change: 'invoiceClosed',
			act: (section: InvoicesSection) => section.writeOffInvoice('invoice-1'),
			request: ['POST', `${invoice}/write-off`, {}]
		}
	];

	it.each(acts)('$name, then reads the list again', async ({ change, act, request }) => {
		const { section, changed } = setup();

		await act(section);

		expect(sent()[0]).toEqual(request);
		expect(changed).toHaveBeenCalledWith(change);
		expect(asked()).toContain(list);
	});

	it.each(acts)('$name, and reports it done when the list cannot be read again', async ({ act }) => {
		const { section } = setup({
			answer: (path, init) => (path === list && !init?.method ? jsonResponse('down', 500) : undefined)
		});

		await expect(act(section)).resolves.toBeUndefined();

		expect(section.isOutOfDate).toBe(false);
		expect(section.error).toBe(SERVICE_PROBLEM);
		expect(apiFetchWithSession.mock.calls.filter(([, init]) => init?.method)).toHaveLength(1);
	});

	it.each(acts)('$name, keeps the rows last read and no figure when the next read fails', async ({ act }) => {
		let isDown = false;
		const { section } = setup({
			answer: (path, init) => {
				if (init?.method) isDown = true;
				else if (path === list && isDown) return jsonResponse('down', 500);
			}
		});
		await section.load();

		await act(section);

		expect(section.isOutOfDate).toBe(true);
		expect(section.error).toBe('');
		expect(section.isReady).toBe(true);
		expect(section.invoices).toEqual([openInvoice]);
		expect(section.owed).toBeUndefined();
		expect(section.billing).toBeUndefined();
		expect(section.line).toMatchObject({ words: "Couldn't be read" });

		isDown = false;
		await section.reload();

		expect(section.isOutOfDate).toBe(false);
		expect(section.owed).toEqual(moneyRead.owed);
	});

	it.each(acts)('throws the refusal and reads nothing when it $name and is refused', async ({ act }) => {
		const { section, changed } = setup({
			answer: (_path, init) =>
				init?.method ? jsonResponse({ code: 'permission_denied', message: 'Not yours.' }, 403) : undefined
		});

		await expect(act(section)).rejects.toThrow('Not yours.');

		expect(changed).not.toHaveBeenCalled();
		expect(sent()).toHaveLength(1);
	});
});

it('hands an Invoice to the browser as a PDF named for it', async () => {
	vi.mocked(triggerBlobDownload).mockReturnValue();
	const { section } = setup({ answer: (path) => (path === `${list}/${openInvoice.id}/pdf` ? new Response('%PDF') : undefined) });

	await section.downloadPdf(openInvoice);

	expect(triggerBlobDownload).toHaveBeenCalledExactlyOnceWith(expect.any(Blob), `invoice-${openInvoice.reference}.pdf`);
});
