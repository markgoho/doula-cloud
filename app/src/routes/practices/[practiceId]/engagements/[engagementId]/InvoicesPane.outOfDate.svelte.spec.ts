import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import type { Invoice } from '#lib/invoice.js';
import { jsonResponse } from '#lib/testResponse.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { componentOf } from '#testing/componentOf.js';
import { invoicesScreen } from '#testing/invoicesSection.js';
import { openInvoice } from '#testing/openInvoice.js';
import { EngagementFacts } from './engagementFacts.svelte.js';
import InvoicesPaneComponent from './InvoicesPane.svelte';
import type { Properties } from './InvoicesPane.types.js';
import { InvoicesSection } from './invoicesSection.svelte.js';
import { contractorInvoices, detail, session } from './page.fixture.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('$app/state', () => import('#testing/routePage.js'));

if (!customElements.get('center-l')) registerLayoutPrimitives();

const InvoicesPane = componentOf<Properties>(InvoicesPaneComponent);

const loadFailure = createRawSnippet((what: () => string) => ({
	render: () => `<button type="button">Couldn't load ${what()}</button>`
}));

const owner = { ...session, roles: ['owner'], isContractor: false };
const contractor = { ...session, roles: ['doula'], isContractor: true };


const paid: Invoice = {
	...openInvoice,
	status: 'paid',
	paidOn: '2026-11-05',
	activePaymentId: 'payment-1',
	activePaymentKind: 'manual',
	activePaymentMethod: 'check',
	refundableCents: 50_000,
	reversible: true
};

interface SetupOptions {
	row?: Invoice;
	reader?: typeof owner;
}

async function setup({ row = openInvoice, reader = owner }: SetupOptions = {}) {
	let isWritten = false;
	let isDown = false;
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation(async (path: string, init?: RequestInit) => {
		if (init?.method === 'POST') {
			isWritten = true;
			isDown = true;
			return jsonResponse({ ...openInvoice, id: 'invoice-2', reference: 'INV-0002' }, 201);
		}
		if (path.endsWith('/payment-terms')) return jsonResponse({ netDays: 30 });
		if (path.endsWith('/billing-mode')) return jsonResponse({ billingMode: 'by_hand' });
		if (path.endsWith('/medicaid-block')) return jsonResponse({ blocked: false, canOverride: true });
		if (isDown) return jsonResponse('down', 500);
		if (reader.isContractor) {
			return jsonResponse({ items: contractorInvoices, hasMore: false, hasUnbilled: true, openCount: 1, overdueCount: 0 });
		}
		return jsonResponse({
			items: [row],
			hasMore: false,
			contractBilling: { contractId: 'contract-1', priceCents: 200_000, billedCents: 50_000, unbilledCents: 150_000 },
			owed: { owedCents: 50_000, overdueCents: 0 }
		});
	});
	const current = { ...detail, hasInvoices: true };
	const section = new InvoicesSection(
		invoicesScreen({
			facts: new EngagementFacts(
				() => current,
				() => Promise.resolve(current)
			),
			session: () => reader
		})
	);
	await page.viewport(1280, 900);
	await render(InvoicesPane, {
		section,
		session: reader,
		reference: { practiceId: 'practice-1', engagementId: 'engagement-1' },
		clientName: 'Millie Boyd',
		clientsCanPay: true,
		engagementKind: 'birth',
		loadFailure
	});
	await section.load();
	return {
		section,
		answerAgain: () => {
			isDown = false;
		},
		isWritten: () => isWritten
	};
}

const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const press = (name: string | RegExp) => button(name).click();
const notice = () => page.getByText("The Invoices may be out of date. They couldn't be refreshed.");
const ACTS = [/Record payment/, /^More acts/, /^(Create|Send) an(other)? Invoice$/, /Refund payment/, /Reverse payment/];

const openCard = () => page.getByText('INV-0001', { exact: true }).click();

const standing = () => page.getByRole('article', { name: /INV-0001/ }).getByText(/^\s*(Owed|Due |Paid|Refunded)/);

async function expectNoSecondAct() {
	await expect.element(notice()).toBeVisible();
	await expect.element(button('Try again')).toBeVisible();
	for (const name of ACTS) expect(button(name).elements()).toHaveLength(0);
	expect(page.getByText(/ paid of /).elements()).toHaveLength(0);
	expect(page.getByRole('button', { name: "Couldn't load the Invoices" }).elements()).toHaveLength(0);
}

describe('the Invoices pane after a write whose re-read fails (#4152)', () => {
	it.each([
		{
			name: 'a recorded Payment',
			row: openInvoice,
			isOvertaken: true,
			said: /Payment of \$500\.00 recorded/,
			act: async () => {
				await press(/Record payment/);
				await page.getByRole('radio', { name: 'Check' }).click();
				await press('Continue');
				await press('Confirm and record');
			}
		},
		{
			name: 'a reversed Payment',
			row: paid,
			isOvertaken: true,
			said: 'Payment reversed.',
			act: async () => {
				await openCard();
				await press(/^More acts/);
				await press('Reverse payment');
				await page.getByLabelText('Reason').fill('The check bounced');
				await press('Continue');
				await press('Confirm and reverse');
			}
		},
		{
			name: 'a Refund',
			row: paid,
			isOvertaken: true,
			said: 'Payment refunded.',
			act: async () => {
				await openCard();
				await press(/^More acts/);
				await press('Refund payment');
				await page.getByLabelText('Amount to refund (USD)').fill('5');
				await page.getByRole('radio', { name: 'Check' }).click();
				await press('Continue');
				await press('Confirm and refund');
			}
		},
		{
			name: 'a void',
			row: openInvoice,
			isOvertaken: true,
			said: /INV-0001 is void/,
			act: async () => {
				await press(/^More acts/);
				await press('Void');
				await press('Void this Invoice');
			}
		},
		{
			name: 'a write-off',
			row: openInvoice,
			isOvertaken: true,
			said: /INV-0001 is written off/,
			act: async () => {
				await press(/^More acts/);
				await press('Write off');
				await press('Write off $500.00');
			}
		},
		{
			name: 'a new Invoice',
			row: openInvoice,
			isOvertaken: false,
			said: 'Invoice sent to Millie Boyd by email.',
			act: async () => {
				await press(/^Send an(other)? Invoice$/);
				await page.getByRole('radio', { name: 'All at once' }).click();
				await press('Continue');
				await page.getByRole('radio', { name: 'In 7 days' }).click();
				await press('Continue');
				await press('Continue');
				await press(/^Send \$.* Invoice$/);
			}
		}
	])('keeps the rows, says $name went through, and offers nothing twice', async ({ row, said, act, isOvertaken }) => {
		const { isWritten } = await setup({ row });

		await act();

		expect(isWritten()).toBe(true);
		await expect.element(page.getByRole('status').filter({ hasText: said })).toBeVisible();
		await expect.element(page.getByRole('article', { name: /INV-0001/ })).toBeVisible();
		await expectNoSecondAct();
		expect(standing().elements().length === 0).toBe(isOvertaken);
	});

	it("keeps a contractor's rows and offers no second Invoice", async () => {
		await setup({ reader: contractor });

		await press(/^Send an(other)? Invoice$/);
		await page.getByRole('radio', { name: 'In 7 days' }).click();
		await press('Continue');
		await press('Continue');
		await press('Send Invoice');

		await expect.element(page.getByRole('status').filter({ hasText: 'Invoice sent to Millie Boyd by email.' })).toBeVisible();
		await expect.element(page.getByText(/^Sent Aug 1(, 2026)?$/).last()).toBeVisible();
		await expectNoSecondAct();
	});

	it('brings the acts and the figures back once a retry reads the list', async () => {
		const { answerAgain } = await setup();
		await press(/^More acts/);
		await press('Void');
		await press('Void this Invoice');
		await expectNoSecondAct();

		await press('Try again');
		await expect.element(notice()).toBeVisible();
		answerAgain();
		await press('Try again');

		await expect.element(button(/Record payment/)).toBeVisible();
		await expect.element(page.getByText(/ paid of /)).toBeVisible();
		expect(notice().elements()).toHaveLength(0);
	});
});
