import { page, userEvent } from 'vitest/browser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import InvoiceSection from './InvoiceSection.svelte';
import {
	MEDICAID_REFUSAL,
	paymentOnItsWayLine,
	type MedicaidBlock,
	type BillingMode,
	type ContractBilling,
	type ContractorInvoice,
	type Invoice,
	type OwedSummary,
	type PaymentMethod,
	type RefundPaymentInput
} from '#lib/invoice.js';
import { CONNECTION_PROBLEM, RefusalError } from '#lib/formErrors.js';
import type { InvoicePlan, ReminderTiming } from '#lib/invoicePlan.svelte.js';
import type { HoursDays, InvoiceHours } from '#lib/invoiceHours.js';
import { question } from '#testing/question.js';

interface SetupOptions {
	medicaidBlock?: MedicaidBlock;
	onCreateNotCovered?: (service: string) => Promise<void>;
	invoices?: Invoice[];
	contractStatus?: string;
	// 'unset' rather than leaving this undefined: a destructuring default
	// only applies when a key is *absent* or its value is exactly
	// `undefined`, so `setup({ billingMode: undefined })` would silently
	// fall through to the 'stripe' default below instead of exercising
	// InvoiceSection's own not-yet-chosen state.
	billingMode?: BillingMode | 'unset';
	clientsCanPay?: boolean;
	isOwner?: boolean;
	isOwnerOrAdmin?: boolean;
	canReadInvoiceMoney?: boolean;
	contractorInvoices?: ContractorInvoice[];
	billing?: ContractBilling | 'unset';
	hasUnbilled?: boolean;
	practiceTimezone?: string;
	landOnInvoiceId?: string;
	isRaising?: boolean;
	paymentTermsDays?: number;
	engagementKind?: string;
	engagementDueDate?: string;
	clientName?: string;
	notEmailed?: string;
	lastReminders?: ReminderTiming[];
	onCreate?: (plan: InvoicePlan) => Promise<void>;
	onSetReminders?: (invoiceId: string, reminders: ReminderTiming[]) => Promise<void>;
	isSoldByTheHour?: boolean;
	onLoadHours?: (days: HoursDays) => Promise<InvoiceHours>;
	onRecordPayment?: (
		invoiceId: string,
		input: { method: PaymentMethod; note?: string; paidOn: string }
	) => Promise<void>;
	onRemind?: (invoiceId: string) => Promise<void>;
	onDownloadPdf?: (invoice: Invoice) => Promise<void>;
	onVoidInvoice?: (invoiceId: string) => Promise<void>;
	onWriteOffInvoice?: (invoiceId: string) => Promise<void>;
	onReversePayment?: (invoiceId: string, paymentId: string, reason: string) => Promise<void>;
	onRefundPayment?: (invoiceId: string, paymentId: string, input: RefundPaymentInput) => Promise<void>;
	isMenusOpened?: boolean;
	owed?: OwedSummary;
}

/*
 * Every Invoice's card and "More acts" menu opened at once. A popover that light-dismisses
 * closes its sibling, so each is made manual first; the menu's own opening and
 * closing are specified below with the real control.
 */
function openCards() {
	for (const card of document.querySelectorAll('details')) card.open = true;
}

async function openMenus() {
	openCards();
	for (const menu of document.querySelectorAll<HTMLElement>('[popover]')) {
		menu.setAttribute('popover', 'manual');
		if (!menu.matches(':popover-open')) menu.showPopover();
	}
	await Promise.resolve();
}

const paymentsSettingsHref = 'https://example.test/practices/practice-1/settings/payments';

const cannotPayByCard = "Clients can't pay this Practice by card yet. A Practice Owner has to connect Stripe.";

const invoiceOpen: Invoice = {
	id: 'inv-1',
	contractId: 'contract-1',
	status: 'open',
	amountCents: 15_000,
	currency: 'usd',
	createdAt: '2026-01-01T00:00:00Z',
	raisedOn: '2026-01-01',
	dueOn: '2026-01-31',
	reference: 'STRIPE-in_1',
	refundedCents: 0,
	refundableCents: 0,
	reversible: false,
	daysOverdue: 0,
	paymentProcessing: false,
	billingMode: 'stripe'
};

const invoicePaid: Invoice = {
	id: 'inv-2',
	contractId: 'contract-1',
	status: 'paid',
	amountCents: 20_000,
	currency: 'usd',
	createdAt: '2026-01-02T00:00:00Z',
	raisedOn: '2026-01-02',
	paidOn: '2026-01-05',
	dueOn: '2026-02-01',
	reference: 'STRIPE-in_2',
	refundedCents: 0,
	refundableCents: 0,
	reversible: false,
	daysOverdue: 0,
	paymentProcessing: false,
	billingMode: 'stripe'
};

// A paid Stripe-backed Invoice covered by a card Payment (#1009): Return
// money is offered, Reverse payment never is (a card Payment is refunded, never reversed).
const invoicePaidByCard: Invoice = {
	...invoicePaid,
	id: 'inv-4',
	activePaymentId: 'payment-card',
	activePaymentKind: 'stripe',
	refundableCents: 20_000
};

// A paid by-hand Invoice with an active Payment (#945) -- the one state
// that renders the "Reverse payment" action. A paid Invoice covered by a
// card Payment (invoicePaid above) is not reversible, since
// a card Payment is refunded, never reversed.
const invoicePaidByHand: Invoice = {
	id: 'inv-3',
	contractId: 'contract-1',
	status: 'paid',
	amountCents: 25_000,
	currency: 'usd',
	createdAt: '2026-01-03T00:00:00Z',
	raisedOn: '2026-01-03',
	paidOn: '2026-01-06',
	dueOn: '2026-02-02',
	reference: 'INV-0003',
	refundedCents: 0,
	refundableCents: 25_000,
	reversible: true,
	daysOverdue: 0,
	paymentProcessing: false,
	billingMode: 'by_hand',
	activePaymentId: 'payment-1',
	activePaymentKind: 'manual'
};

async function setup({
	invoices = [],
	contractStatus = 'signed',
	billingMode = 'stripe',
	clientsCanPay = true,
	isOwner = false,
	isOwnerOrAdmin = false,
	canReadInvoiceMoney = true,
	contractorInvoices,
	// The seeded Contract's whole price, none of it billed yet.
	billing = { contractId: 'contract-1', priceCents: 15_000, billedCents: 0, unbilledCents: 15_000 },
	hasUnbilled = true,
	// America/New_York, the same fixture zone the repo's other timezone
	// tests use (ADR-0036) -- a zone behind UTC, which is the case the
	// future-date boundary tests below exercise.
	practiceTimezone = 'America/New_York',
	paymentTermsDays = 30,
	engagementKind = 'birth',
	engagementDueDate = '2027-03-14',
	clientName,
	notEmailed,
	lastReminders,
	landOnInvoiceId,
	isRaising,
	owed,
	medicaidBlock,
	onCreateNotCovered = vi.fn().mockResolvedValue(undefined),
	onCreate = vi.fn().mockResolvedValue(undefined),
	isSoldByTheHour = false,
	onLoadHours,
	onRecordPayment = vi.fn().mockResolvedValue(undefined),
	onRemind = vi.fn().mockResolvedValue(undefined),
	onDownloadPdf = vi.fn().mockResolvedValue(undefined),
	onSetReminders = vi.fn().mockResolvedValue(undefined),
	onVoidInvoice = vi.fn().mockResolvedValue(undefined),
	onWriteOffInvoice = vi.fn().mockResolvedValue(undefined),
	onReversePayment = vi.fn().mockResolvedValue(undefined),
	onRefundPayment = vi.fn().mockResolvedValue(undefined),
	// The quiet acts sit behind each row's menu; most specs here are
	// about the acts, so they start with every menu open.
	isMenusOpened = true
}: SetupOptions = {}) {
	const { rerender } = await render(InvoiceSection, {
		invoices,
		contractStatus,
		billingMode: billingMode === 'unset' ? undefined : billingMode,
		clientsCanPay,
		isOwner,
		isOwnerOrAdmin,
		canReadInvoiceMoney,
		contractorInvoices,
		billing: billing === 'unset' ? undefined : billing,
		hasUnbilled,
		practiceTimezone,
		paymentTermsDays,
		engagementKind,
		engagementDueDate,
		clientName,
		notEmailed,
		paymentsSettingsHref,
		lastReminders,
		landOnInvoiceId,
		isRaising,
		owed,
		medicaidBlock,
		onCreateNotCovered,
		onCreate,
		isSoldByTheHour,
		onLoadHours,
		onRecordPayment,
		onRemind,
		onDownloadPdf,
		onSetReminders,
		onVoidInvoice,
		onWriteOffInvoice,
		onReversePayment,
		onRefundPayment
	});
	if (isMenusOpened) await openMenus();
	return { rerender, onCreate, onRecordPayment, onRemind, onDownloadPdf, onSetReminders, onVoidInvoice, onWriteOffInvoice, onReversePayment, onRefundPayment };
}

afterEach(() => {
	vi.useRealTimers();
});

/*
 * One fact of an Invoice, in its card.
 */
function invoiceFact(text: string | RegExp) {
	return page.getByText(text).last();
}

/* The words that title a card: an Owner's Invoice number, a contractor's
 * day sent, in a span with no role of its own. */
function invoiceTitle(text: string | RegExp) {
	return page.getByText(text, { exact: typeof text === 'string' }).last();
}

const voidIt = () => page.getByRole('button', { name: 'Void this Invoice' });
const writeOffIt = () => page.getByRole('button', { name: 'Write off $', exact: false });


describe('InvoiceSection.svelte', () => {
	it('shows "No Invoices yet." when the list is empty', async () => {
		await setup();

		await expect.element(page.getByText('No Invoices yet.')).toBeInTheDocument();
	});

	// #2059, #3299: a card per Invoice: its amount, where it stands and its number, then its days.
	it('lists an Invoice by its amount, where it stands and its number, with the days it goes through', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-01-15T15:00:00Z'));
		await setup({ invoices: [invoiceOpen] });

		const card = page.getByRole('article', { name: 'Invoice STRIPE-in_1, $150.00' });
		await expect.element(card.getByText('$150', { exact: true })).toBeVisible();
		await expect.element(card.getByText('Due Jan 31', { exact: true }).first()).toBeVisible();
		await expect.element(card.getByRole('list', { name: 'STRIPE-in_1, day by day' })).toHaveTextContent(/Jan 1 Sent.*Jan 31 Due/);
	});

	it('runs the cards in the order they are due, opening the ones still owed', async () => {
		await setup({ invoices: [{ ...invoiceOpen, dueOn: '2026-03-01' }, invoicePaid], isMenusOpened: false });

		await expect.element(page.getByText('STRIPE-in_2', { exact: true })).toBeVisible();
		const cards = [...document.querySelectorAll('details.invoice')] as HTMLDetailsElement[];
		expect(cards.map((card) => [card.querySelector('.reference')!.textContent, card.open])).toEqual([
			['STRIPE-in_2', false],
			['STRIPE-in_1', true]
		]);
	});

	// #2122: the Owner's row reads Overdue from the BFF's count, the same
	// word a contractor and the Practice-wide list read for this Invoice,
	// and still offers the Payment it is waiting on.
	it('says how many days overdue once the BFF counts an open Invoice late', async () => {
		await setup({ invoices: [{ ...invoiceOpen, daysOverdue: 12, paymentProcessing: false }], isOwnerOrAdmin: true });

		await expect.element(invoiceFact('12 days overdue')).toBeVisible();
		await expect.element(invoiceFact('Owed')).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Record payment' })).toBeVisible();
	});

	// #2991: the form takes focus when it opens, and Cancel gives it back to the opener.
	// A dialog that asks fields opens on the first (#2755).
	it('moves focus into the Record payment form, and Cancel returns it to Record payment', async () => {
		await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: true });
		const opener = page.getByRole('button', { name: 'Record payment' });

		await opener.click();
		await expect.element(page.getByLabelText('Date received')).toHaveFocus();
		await page.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(opener).toHaveFocus();
	});

	// The same words on every row, so each action names its Invoice.
	it('describes each action by the Invoice it acts on', async () => {
		await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: true });

		await expect
			.element(page.getByRole('button', { name: 'Record payment' }))
			.toHaveAccessibleDescription('Invoice STRIPE-in_1, $150.00');
	});

	// #1958, #1965: paidOn is the day the BFF read in the Practice's own
	// timezone, and it prints as that day in any reader zone, behind UTC
	// or ahead of it.
	it('shows a paid Invoice on the day its Payment was recorded, month first', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-06-15T15:00:00Z'));
		await setup({ invoices: [invoicePaid] });

		await expect.element(invoiceFact('Paid')).toBeVisible();
		await expect.element(invoiceFact(/Paid Jan 5$/)).toBeVisible();
	});

	it('falls back to the raw status string for a status with no known label', async () => {
		await setup({ invoices: [{ ...invoiceOpen, status: 'unknown_status' }] });

		await expect.element(invoiceFact('unknown_status')).toBeVisible();
	});

	it('shows the Create Invoice button when the Contract is billable, Clients can pay, and the Client has an email', async () => {
		await setup();

		await expect.element(page.getByRole('button', { name: 'Send an Invoice' })).toBeInTheDocument();
	});

	// #270: clientsCanPay is a standing fact read before the form ever
	// shows, replacing the old post-submit connectRequired/isOwner gate.
	// #2200: what she reads turns on what she can do about it.
	it('asks an Owner to connect Stripe, with a link to Settings, when Clients cannot pay by card', async () => {
		await setup({ clientsCanPay: false, isOwner: true, isOwnerOrAdmin: true });

		await expect
			.element(page.getByText("Clients can't pay you by card yet. To take card payments, connect Stripe."))
			.toBeVisible();
		await expect
			.element(page.getByRole('link', { name: 'Connect Stripe in Settings' }))
			.toHaveAttribute('href', paymentsSettingsHref);
		await expect.element(page.getByRole('button', { name: /^(Create|Send) an(other)? Invoice$/ })).not.toBeInTheDocument();
	});

	it('tells an Admin who connects Stripe, with a link to Settings, when Clients cannot pay by card', async () => {
		await setup({ clientsCanPay: false, isOwner: false, isOwnerOrAdmin: true });

		await expect.element(page.getByText(cannotPayByCard)).toBeVisible();
		await expect
			.element(page.getByRole('link', { name: 'Go to Settings' }))
			.toHaveAttribute('href', paymentsSettingsHref);
		await expect.element(page.getByRole('button', { name: /^(Create|Send) an(other)? Invoice$/ })).not.toBeInTheDocument();
	});

	it('tells a Doula who connects Stripe, with no link, when Clients cannot pay by card', async () => {
		await setup({ clientsCanPay: false, isOwner: false, isOwnerOrAdmin: false });

		await expect.element(page.getByText(cannotPayByCard)).toBeVisible();
		expect(page.getByRole('link').elements()).toHaveLength(0);
		await expect.element(page.getByRole('button', { name: /^(Create|Send) an(other)? Invoice$/ })).not.toBeInTheDocument();
	});

	// #275: a Contract that cannot be billed hides Create Invoice and says
	// why, taking priority over the clientsCanPay check --
	// a voided Contract at a Practice Clients cannot pay must not show the
	// cannot-pay Notice first.
	it('shows why billing is unavailable instead of the form on a draft Contract', async () => {
		await setup({ contractStatus: 'draft' });

		await expect
			.element(page.getByText('Invoicing is unavailable until the Client signs this Contract.'))
			.toBeVisible();
		await expect.element(page.getByRole('button', { name: /^(Create|Send) an(other)? Invoice$/ })).not.toBeInTheDocument();
	});

	it('shows why billing is unavailable instead of the form on a sent (unsigned) Contract', async () => {
		await setup({ contractStatus: 'sent' });

		await expect
			.element(page.getByText('Invoicing is unavailable until the Client signs this Contract.'))
			.toBeVisible();
		await expect.element(page.getByRole('button', { name: /^(Create|Send) an(other)? Invoice$/ })).not.toBeInTheDocument();
	});

	it('shows a voided-specific message instead of the form on a voided Contract', async () => {
		await setup({ contractStatus: 'voided' });

		await expect
			.element(page.getByText('This Contract is voided. To invoice again, send a new Contract.'))
			.toBeVisible();
		await expect.element(page.getByRole('button', { name: /^(Create|Send) an(other)? Invoice$/ })).not.toBeInTheDocument();
	});

	it('draws the reason Create Invoice is unavailable under the figures, never inside the Left to bill cell', async () => {
		await setup({
			contractStatus: 'voided',
			owed: { owedCents: 0, overdueCents: 0, openCount: 1, overdueCount: 0 }
		});

		const notice = page.getByText(/This Contract is voided/);
		await expect.element(notice).toBeVisible();
		await expect.element(page.getByRole('definition').filter({ hasText: /This Contract is voided/ })).not.toBeInTheDocument();
	});


	it("puts the Medicaid refusal in Create Invoice's place (#3478)", async () => {
		const onCreateNotCovered = vi.fn().mockResolvedValue(undefined);
		await setup({ isOwner: true, medicaidBlock: { blocked: true, canOverride: true, notCovered: ['Childcare'] }, onCreateNotCovered });

		await expect.element(page.getByText(MEDICAID_REFUSAL)).toBeVisible();
		await expect.element(page.getByRole('button', { name: /^(Create|Send) an(other)? Invoice$/ })).not.toBeInTheDocument();

		await question('Service').choose('Childcare');
		await page.getByRole('button', { name: 'Send Invoice for this service' }).click();

		expect(onCreateNotCovered).toHaveBeenCalledWith('Childcare');
		await expect.element(page.getByText('Invoice sent to the Client by email.')).toHaveFocus();
	});

	it('takes priority over the cannot-pay Notice on an unbillable Contract', async () => {
		await setup({ contractStatus: 'voided', clientsCanPay: false, isOwner: true });

		await expect.element(page.getByRole('link', { name: 'Connect Stripe in Settings' })).not.toBeInTheDocument();
		await expect.element(page.getByText(/This Contract is voided/)).toBeVisible();
	});

	// #271: the cannot-pay check never applies to a by-hand Invoice.
	it('shows the Create Invoice button directly on the by-hand rail even when Clients cannot pay', async () => {
		await setup({ billingMode: 'by_hand', clientsCanPay: false });

		await expect.element(page.getByRole('button', { name: 'Send an Invoice' })).toBeVisible();
		await expect.element(page.getByText(/Clients can't pay/)).not.toBeInTheDocument();
	});

	describe('recording a Payment (#271)', () => {
		it('offers Record payment for an Owner/Admin on an open Invoice, and not on a paid one', async () => {
			await setup({ invoices: [invoiceOpen, invoicePaid], isOwnerOrAdmin: true });

			expect(page.getByRole('button', { name: 'Record payment' }).all()).toHaveLength(1);
		});

		it('offers no Record payment while a payment on the Invoice is on its way (#2381)', async () => {
			await setup({ invoices: [{ ...invoiceOpen, paymentProcessing: true }], isOwnerOrAdmin: true });

			await expect.element(page.getByText('Payment on its way').last()).toBeVisible();
			await expect.element(page.getByText(paymentOnItsWayLine).last()).toBeVisible();
			await expect.element(page.getByRole('button', { name: 'Record payment' })).not.toBeInTheDocument();
		});

		it('offers no Record payment action for a Doula', async () => {
			await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: false });

			await expect.element(page.getByRole('button', { name: 'Record payment' })).not.toBeInTheDocument();
		});

		it('walks Continue then Confirm and record through to onRecordPayment, then closes the form', async () => {
			const { onRecordPayment } = await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: true });

			await page.getByRole('button', { name: 'Record payment' }).click();
			await page.getByLabelText('Bank transfer').click();
			await page.getByLabelText('Note (optional)').fill('Zelle, screenshot on file');
			await page.getByLabelText('Date received').fill('2026-01-02');
			await page.getByRole('button', { name: 'Continue' }).click();

			await expect.element(page.getByText('Bank transfer')).toBeVisible();
			await expect.element(page.getByText('Zelle, screenshot on file')).toBeVisible();
			// The day typed, month first (#1958), never one day earlier.
			await expect.element(page.getByText('Jan 2, 2026', { exact: true })).toBeVisible();

			await page.getByRole('button', { name: 'Confirm and record' }).click();

			expect(onRecordPayment).toHaveBeenCalledWith(invoiceOpen.id, {
				method: 'bank_transfer',
				note: 'Zelle, screenshot on file',
				paidOn: '2026-01-02'
			});
			await expect.element(page.getByRole('button', { name: 'Confirm and record' })).not.toBeInTheDocument();
		});

		// #2241: the form is gone once it works, so a focused status says
		// what was written: how much, how, and on what day.
		it('says the Payment was recorded, for how much, by what and when, and takes focus', async () => {
			await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: true });

			await page.getByRole('button', { name: 'Record payment' }).click();
			await page.getByLabelText('Bank transfer').click();
			await page.getByLabelText('Date received').fill('2026-01-02');
			await page.getByRole('button', { name: 'Continue' }).click();
			await page.getByRole('button', { name: 'Confirm and record' }).click();

			const recorded = page.getByRole('status').filter({ hasText: 'Payment of $150.00 recorded' });
			await expect.element(recorded).toHaveTextContent('Payment of $150.00 recorded: bank transfer, received Jan 2, 2026.');
			await expect.element(page.getByText('Payment of $150.00 recorded', { exact: false })).toHaveFocus();
		});

		it('says nothing was recorded when the record is refused', async () => {
			await setup({
				invoices: [invoiceOpen],
				isOwnerOrAdmin: true,
				onRecordPayment: vi.fn().mockRejectedValue(new Error('This Invoice is already paid'))
			});

			await page.getByRole('button', { name: 'Record payment' }).click();
			await page.getByLabelText('Cash').click();
			await page.getByRole('button', { name: 'Continue' }).click();
			await page.getByRole('button', { name: 'Confirm and record' }).click();

			await expect.element(page.getByText('This Invoice is already paid')).toBeVisible();
			await expect.element(page.getByText(/recorded:/)).not.toBeInTheDocument();
		});

		it('clears the recorded line when the next act on the section starts', async () => {
			await setup({ invoices: [invoiceOpen, invoicePaidByHand], isOwnerOrAdmin: true });

			await page.getByRole('button', { name: 'Record payment' }).click();
			await page.getByLabelText('Check').click();
			await page.getByRole('button', { name: 'Continue' }).click();
			await page.getByRole('button', { name: 'Confirm and record' }).click();
			await expect.element(page.getByText(/recorded: check/)).toBeVisible();

			await openMenus();
			await page.getByRole('button', { name: 'Reverse payment' }).click();
			await expect.element(page.getByText(/recorded: check/)).not.toBeInTheDocument();

			await page.getByRole('button', { name: 'Cancel' }).click();
			await page.getByRole('button', { name: 'Record payment' }).click();
			await page.getByLabelText('Check').click();
			await page.getByRole('button', { name: 'Continue' }).click();
			await page.getByRole('button', { name: 'Confirm and record' }).click();
			await openMenus();
			await page.getByRole('button', { name: 'Refund payment' }).click();
			await expect.element(page.getByText(/recorded: check/)).not.toBeInTheDocument();

			await page.getByRole('button', { name: 'Cancel' }).click();
			await page.getByRole('button', { name: 'Record payment' }).click();
			await expect.element(page.getByText(/recorded: check/)).not.toBeInTheDocument();
		});

		it('reads how a by-hand Payment was made, and its note, on the paid Invoice', async () => {
			await setup({
				invoices: [
					{ ...invoicePaidByHand, activePaymentMethod: 'bank_transfer', activePaymentNote: 'Reference IB-0950' }
				],
				isOwnerOrAdmin: true
			});

			await expect.element(invoiceFact('Bank transfer')).toBeVisible();
			await expect.element(invoiceFact('Reference IB-0950')).toBeVisible();
		});

		it('Change returns from the review step to the form without losing what was entered', async () => {
			await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: true });

			await page.getByRole('button', { name: 'Record payment' }).click();
			await page.getByRole('radio', { name: 'Check' }).click();
			await page.getByLabelText('Date received').fill('2026-01-02');
			await page.getByRole('button', { name: 'Continue' }).click();
			await page.getByLabelText('Record payment').getByRole('button', { name: 'Change' }).click();

			await expect.element(page.getByLabelText('Date received')).toHaveValue('2026-01-02');
		});

		it('Cancel closes the form without calling onRecordPayment', async () => {
			const { onRecordPayment } = await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: true });

			await page.getByRole('button', { name: 'Record payment' }).click();
			await page.getByRole('button', { name: 'Cancel' }).click();

			expect(onRecordPayment).not.toHaveBeenCalled();
			await expect.element(page.getByLabelText('Date received')).not.toBeInTheDocument();
		});

		// #1913, ADR-0055: how a Client paid is a question, so it opens
		// with nothing chosen. The date is pre-filled on purpose (#1923).
		it('opens with no method chosen, and today as the date received', async () => {
			vi.useFakeTimers();
			vi.setSystemTime(new Date('2026-06-15T15:00:00Z'));
			await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: true, practiceTimezone: 'America/New_York' });

			await page.getByRole('button', { name: 'Record payment' }).click();

			for (const name of ['Check', 'Bank transfer', 'Cash', 'Other']) {
				await expect.element(page.getByRole('radio', { name })).not.toBeChecked();
			}
			await expect.element(page.getByLabelText('Date received')).toHaveValue('2026-06-15');
		});

		it('refuses Continue with no method chosen, names the question, and does not reach the review step', async () => {
			const { onRecordPayment } = await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: true });

			await page.getByRole('button', { name: 'Record payment' }).click();
			await page.getByRole('button', { name: 'Continue' }).click();

			await expect
				.element(page.getByRole('link', { name: 'Select how the payment was made' }))
				.toHaveAttribute('href', '#record-payment-method-check');
			await expect
				.element(page.getByRole('group', { name: 'Method' }))
				.toHaveTextContent('Select how the payment was made');
			await expect.element(page.getByRole('button', { name: 'Continue' })).toBeVisible();
			expect(page.getByRole('button', { name: 'Confirm and record' }).all()).toHaveLength(0);
			expect(onRecordPayment).not.toHaveBeenCalled();
		});

		it('opens with no method chosen again when the form is closed and opened', async () => {
			await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: true });

			await page.getByRole('button', { name: 'Record payment' }).click();
			await page.getByRole('radio', { name: 'Cash' }).click();
			await page.getByRole('button', { name: 'Cancel' }).click();
			await page.getByRole('button', { name: 'Record payment' }).click();

			await expect.element(page.getByRole('radio', { name: 'Cash' })).not.toBeChecked();
		});

		// #1038: the message is wired into the Note field itself -- marked
		// invalid via LabeledField's own error slot -- not only a detached
		// role="alert" paragraph.
		it('requires a note when the method is Other, wired into the Note field', async () => {
			await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: true });

			await page.getByRole('button', { name: 'Record payment' }).click();
			await page.getByLabelText('Other').click();
			await page.getByLabelText('Date received').fill('2026-01-02');
			await page.getByRole('button', { name: 'Continue' }).click();

			// .first() -- #1228's ErrorSummary repeats every message as a
			// link, so the wording now appears twice on screen, same as the
			// established pattern elsewhere in this suite (fillFacts, etc).
			await expect.element(page.getByText('Enter a note for "Other"').first()).toBeVisible();
			await expect.element(page.getByLabelText('Note (optional)')).toHaveAttribute('aria-invalid', 'true');
			await expect.element(page.getByLabelText('Date received')).toHaveAttribute('aria-invalid', 'false');
		});

		// #1038: wired into the Date received field, not a detached alert.
		it('rejects a date in the future, wired into the Date received field', async () => {
			await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: true });

			const future = new Date();
			future.setDate(future.getDate() + 1);

			await page.getByRole('button', { name: 'Record payment' }).click();
			await page.getByRole('radio', { name: 'Check' }).click();
			await page.getByLabelText('Date received').fill(future.toISOString().slice(0, 10));
			await page.getByRole('button', { name: 'Continue' }).click();

			await expect.element(page.getByText("The date can't be in the future").first()).toBeVisible();
			await expect.element(page.getByLabelText('Date received')).toHaveAttribute('aria-invalid', 'true');
		});

		// #1280: the same boundary #1167 already fixed server-side. 02:30
		// UTC on the 16th is 22:30 on the 15th in America/New_York -- a
		// zone behind UTC -- so the Practice's own "today" is the 15th,
		// not the 16th `toISOString().slice(0, 10)` used to read. June,
		// not the real run date, and past DST's spring-forward edge (no
		// ambiguity from the clock change itself) -- a date matching
		// whatever day this suite happens to run on would pass whether or
		// not `vi.setSystemTime` actually reaches the component's own
		// `new Date()` in the browser realm, which is exactly the thing
		// this test has to prove.
		it("reads today in the Practice's own zone, not UTC's, for both the default date and the future-date ceiling", async () => {
			vi.useFakeTimers();
			vi.setSystemTime(new Date('2026-06-16T02:30:00Z'));
			await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: true, practiceTimezone: 'America/New_York' });

			await page.getByRole('button', { name: 'Record payment' }).click();
			await page.getByRole('radio', { name: 'Check' }).click();
			// The default -- today in the Practice zone feeds paymentDate's own initial
			// value (startRecordingPayment).
			await expect.element(page.getByLabelText('Date received')).toHaveValue('2026-06-15');

			// UTC's own "today" is the zone's tomorrow, still refused.
			await page.getByLabelText('Date received').fill('2026-06-16');
			await page.getByRole('button', { name: 'Continue' }).click();
			await expect.element(page.getByText("The date can't be in the future").first()).toBeVisible();

			// The zone's own "today" clears the same ceiling.
			await page.getByLabelText('Date received').fill('2026-06-15');
			await page.getByRole('button', { name: 'Continue' }).click();
			await expect.element(page.getByRole('button', { name: 'Confirm and record' })).toBeVisible();
			await expect.element(page.getByText("The date can't be in the future")).not.toBeInTheDocument();
		});

		// #1228: `Date received`'s own `required` was the only refusal this
		// field had; StackedForm's `novalidate` (ADR-0021) took it away, so
		// `reviewPayment` covers emptiness itself now. The field defaults
		// to today's date, so this clears it first --
		// otherwise there is nothing empty to refuse.
		it('rejects an empty date, wired into the Date received field, without calling onRecordPayment', async () => {
			const { onRecordPayment } = await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: true });

			await page.getByRole('button', { name: 'Record payment' }).click();
			await page.getByRole('radio', { name: 'Check' }).click();
			await page.getByLabelText('Date received').fill('');
			await page.getByRole('button', { name: 'Continue' }).click();

			expect(onRecordPayment).not.toHaveBeenCalled();
			await expect.element(page.getByText('Enter the date the payment was received').first()).toBeVisible();
			await expect.element(page.getByLabelText('Date received')).toHaveAttribute('aria-invalid', 'true');
		});

		it('shows an error when onRecordPayment throws', async () => {
			const onRecordPayment = vi
				.fn()
				.mockRejectedValue(new Error("This Invoice isn't open, so nothing can be recorded or changed against it."));
			await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: true, onRecordPayment });

			await page.getByRole('button', { name: 'Record payment' }).click();
			await page.getByRole('radio', { name: 'Check' }).click();
			await page.getByLabelText('Date received').fill('2026-01-02');
			await page.getByRole('button', { name: 'Continue' }).click();
			await page.getByRole('button', { name: 'Confirm and record' }).click();

			await expect
				.element(page.getByText("This Invoice isn't open, so nothing can be recorded or changed against it."))
				.toBeVisible();
		});

		it('falls back to a generic message when onRecordPayment rejects with a non-Error', async () => {
			const onRecordPayment = vi.fn().mockRejectedValue('boom');
			await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: true, onRecordPayment });

			await page.getByRole('button', { name: 'Record payment' }).click();
			await page.getByRole('radio', { name: 'Check' }).click();
			await page.getByLabelText('Date received').fill('2026-01-02');
			await page.getByRole('button', { name: 'Continue' }).click();
			await page.getByRole('button', { name: 'Confirm and record' }).click();

			await expect.element(page.getByText('There is a problem with the service. Try again in a few minutes.').first()).toBeVisible();
		});

		// #1038: PostManualPaymentHandler's own `details` map (#1037) --
		// each of the three keys read onto the field it names, per
		// formErrors.ts's GOV.UK rules, rather than a detached alert.
		it('wires a note refusal from the BFF onto the Note field', async () => {
			const onRecordPayment = vi
				.fn()
				.mockRejectedValue(
					new RefusalError('Enter a note for "Other"', {
						note: 'Enter a note for "Other"'
					})
				);
			await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: true, onRecordPayment });

			await page.getByRole('button', { name: 'Record payment' }).click();
			await page.getByRole('radio', { name: 'Check' }).click();
			await page.getByLabelText('Date received').fill('2026-01-02');
			await page.getByRole('button', { name: 'Continue' }).click();
			await page.getByRole('button', { name: 'Confirm and record' }).click();

			await expect.element(page.getByText('Enter a note for "Other"').first()).toBeVisible();
			await expect.element(page.getByLabelText('Note (optional)')).toHaveAttribute('aria-invalid', 'true');
		});

		it('wires a paidOn refusal from the BFF onto the Date received field', async () => {
			const onRecordPayment = vi
				.fn()
				.mockRejectedValue(
					new RefusalError('Enter the date received as a real date, like 2027-04-23', {
						paidOn: 'Enter the date received as a real date, like 2027-04-23'
					})
				);
			await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: true, onRecordPayment });

			await page.getByRole('button', { name: 'Record payment' }).click();
			await page.getByRole('radio', { name: 'Check' }).click();
			await page.getByLabelText('Date received').fill('2026-01-02');
			await page.getByRole('button', { name: 'Continue' }).click();
			await page.getByRole('button', { name: 'Confirm and record' }).click();

			await expect
				.element(page.getByText('Enter the date received as a real date, like 2027-04-23').first())
				.toBeVisible();
			await expect.element(page.getByLabelText('Date received')).toHaveAttribute('aria-invalid', 'true');
		});

		it('wires a method refusal from the BFF onto the Method group', async () => {
			const onRecordPayment = vi.fn().mockRejectedValue(
				new RefusalError('Select how the payment was made', {
					method: 'Select how the payment was made'
				})
			);
			await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: true, onRecordPayment });

			await page.getByRole('button', { name: 'Record payment' }).click();
			await page.getByRole('radio', { name: 'Check' }).click();
			await page.getByLabelText('Date received').fill('2026-01-02');
			await page.getByRole('button', { name: 'Continue' }).click();
			await page.getByRole('button', { name: 'Confirm and record' }).click();

			await expect.element(page.getByText('Select how the payment was made').first()).toBeVisible();
		});

		// #1038's second shape: a refusal naming no field of this form --
		// a Stripe-side failure -- still falls back to the untargeted
		// role="alert" summary, per docs/api-design.md section 7.
		it('falls back to the untargeted summary for a RefusalError with no details at all', async () => {
			const onRecordPayment = vi
				.fn()
				.mockRejectedValue(
					new RefusalError('Stripe would not mark this Invoice paid, so nothing was recorded.')
				);
			await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: true, onRecordPayment });

			await page.getByRole('button', { name: 'Record payment' }).click();
			await page.getByRole('radio', { name: 'Check' }).click();
			await page.getByLabelText('Date received').fill('2026-01-02');
			await page.getByRole('button', { name: 'Continue' }).click();
			await page.getByRole('button', { name: 'Confirm and record' }).click();

			await expect
				.element(page.getByText('Stripe would not mark this Invoice paid, so nothing was recorded.'))
				.toBeVisible();
			// Stays on the review step: an untargeted refusal has no field
			// to send the reader back to, unlike the targeted refusals above.
			await expect.element(page.getByLabelText('Note (optional)')).not.toBeInTheDocument();
		});

		it('says the BFF\'s own words when a RefusalError\'s details name no field of this form', async () => {
			const onRecordPayment = vi
				.fn()
				.mockRejectedValue(new RefusalError('refused', { someUnrelatedField: 'The Invoice moved on while this was open' }));
			await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: true, onRecordPayment });

			await page.getByRole('button', { name: 'Record payment' }).click();
			await page.getByRole('radio', { name: 'Check' }).click();
			await page.getByLabelText('Date received').fill('2026-01-02');
			await page.getByRole('button', { name: 'Continue' }).click();
			await page.getByRole('button', { name: 'Confirm and record' }).click();

			await expect.element(page.getByText('The Invoice moved on while this was open').first()).toBeVisible();
		});
	});

	describe('void and write off an open Invoice (#271, #3426)', () => {
		const openByHand: Invoice = { ...invoiceOpen, id: 'inv-3', billingMode: 'by_hand', reference: 'INV-0003' };

		it('offers Void and Write off for an open Invoice of either mode', async () => {
			await setup({ invoices: [invoiceOpen, openByHand], isOwnerOrAdmin: true });

			expect(page.getByRole('button', { name: 'Void' }).all()).toHaveLength(2);
			expect(page.getByRole('button', { name: 'Write off' }).all()).toHaveLength(2);
		});

		it('offers no Void or Write off while a payment on the Invoice is on its way (#3426)', async () => {
			await setup({ invoices: [{ ...invoiceOpen, paymentProcessing: true }], isOwnerOrAdmin: true });

			expect(page.getByRole('button', { name: 'Void' }).all()).toHaveLength(0);
			expect(page.getByRole('button', { name: 'Write off' }).all()).toHaveLength(0);
		});

		it('asks first when Void is pressed, saying what it does, and sends nothing', async () => {
			const { onVoidInvoice } = await setup({ invoices: [openByHand], isOwnerOrAdmin: true, clientName: 'Camille Boyd' });

			await page.getByRole('button', { name: 'Void', exact: true }).click();

			expect(onVoidInvoice).not.toHaveBeenCalled();
			await expect.element(page.getByRole('heading', { name: 'Void INV-0003?' })).toHaveFocus();
			await expect.element(page.getByText(/Camille Boyd no longer owes this\. The \$[\d,.]+ is left to bill again/)).toBeVisible();
		});

		it('calls onVoidInvoice once Void this Invoice is pressed', async () => {
			const { onVoidInvoice } = await setup({ invoices: [openByHand], isOwnerOrAdmin: true });

			await page.getByRole('button', { name: 'Void', exact: true }).click();
			await voidIt().click();

			expect(onVoidInvoice).toHaveBeenCalledWith(openByHand.id);
			await expect.element(page.getByText('INV-0003 is void.', { exact: false })).toHaveFocus();
		});

		it('asks first when Write off is pressed, then calls onWriteOffInvoice', async () => {
			const { onWriteOffInvoice } = await setup({ invoices: [openByHand], isOwnerOrAdmin: true });

			await page.getByRole('button', { name: 'Write off', exact: true }).click();
			await expect.element(page.getByRole('heading', { name: 'Write off INV-0003?' })).toHaveFocus();
			expect(onWriteOffInvoice).not.toHaveBeenCalled();
			await writeOffIt().click();

			expect(onWriteOffInvoice).toHaveBeenCalledWith(openByHand.id);
			await expect.element(page.getByText('INV-0003 is written off.', { exact: false })).toHaveFocus();
		});

		it('says the Client in the plainest words when no name is given', async () => {
			await setup({ invoices: [openByHand], isOwnerOrAdmin: true });

			await page.getByRole('button', { name: 'Void', exact: true }).click();

			await expect.element(page.getByText(/The Client no longer owes this\./)).toBeVisible();
		});

		it('Cancel sends nothing and hands focus back to the menu that asked', async () => {
			const { onVoidInvoice, onWriteOffInvoice } = await setup({ invoices: [openByHand], isOwnerOrAdmin: true });

			await page.getByRole('button', { name: 'Void', exact: true }).click();
			await page.getByRole('button', { name: 'Cancel' }).click();
			await expect.element(page.getByRole('button', { name: 'More acts, INV-0003' })).toHaveFocus();

			await openMenus();
			await page.getByRole('button', { name: 'Write off', exact: true }).click();
			await page.getByRole('button', { name: 'Cancel' }).click();
			await expect.element(page.getByRole('button', { name: 'More acts, INV-0003' })).toHaveFocus();

			expect(onVoidInvoice).not.toHaveBeenCalled();
			expect(onWriteOffInvoice).not.toHaveBeenCalled();
		});

		it('shows an error when onWriteOffInvoice throws', async () => {
			const onWriteOffInvoice = vi.fn().mockRejectedValue(new Error('This Invoice is not open.'));
			await setup({ invoices: [openByHand], isOwnerOrAdmin: true, onWriteOffInvoice });

			await page.getByRole('button', { name: 'Write off', exact: true }).click();
			await writeOffIt().click();

			await expect.element(page.getByText('This Invoice is not open.')).toBeVisible();
		});

		it('shows an error when onVoidInvoice throws', async () => {
			const onVoidInvoice = vi.fn().mockRejectedValue(new Error('This Invoice is not open.'));
			await setup({ invoices: [openByHand], isOwnerOrAdmin: true, onVoidInvoice });

			await page.getByRole('button', { name: 'Void', exact: true }).click();
			await voidIt().click();

			await expect.element(page.getByText('This Invoice is not open.')).toBeVisible();
		});

		it('falls back to a generic message when onVoidInvoice rejects with a non-Error', async () => {
			const onVoidInvoice = vi.fn().mockRejectedValue('boom');
			await setup({ invoices: [openByHand], isOwnerOrAdmin: true, onVoidInvoice });

			await page.getByRole('button', { name: 'Void', exact: true }).click();
			await voidIt().click();

			await expect.element(page.getByText("We couldn't void this Invoice. Try again.")).toBeVisible();
		});

		it('falls back to a generic message when onWriteOffInvoice rejects with a non-Error', async () => {
			const onWriteOffInvoice = vi.fn().mockRejectedValue('boom');
			await setup({ invoices: [openByHand], isOwnerOrAdmin: true, onWriteOffInvoice });

			await page.getByRole('button', { name: 'Write off', exact: true }).click();
			await writeOffIt().click();

			await expect.element(page.getByText("We couldn't write off this Invoice. Try again.")).toBeVisible();
		});

		it('says the connection’s words when the request never reached the service', async () => {
			const onVoidInvoice = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
			await setup({ invoices: [openByHand], isOwnerOrAdmin: true, onVoidInvoice });

			await page.getByRole('button', { name: 'Void', exact: true }).click();
			await voidIt().click();

			await expect.element(page.getByText("We couldn't reach the service. Check your connection and try again.")).toBeVisible();
		});
	});

	describe('reverse a manually recorded Payment (#945)', () => {
		it('offers Reverse payment for a paid Invoice with an active by-hand Payment, but not for a card Payment', async () => {
			await setup({ invoices: [invoicePaid, invoicePaidByHand], isOwnerOrAdmin: true });

			await expect.element(page.getByRole('button', { name: 'Reverse payment' })).toBeVisible();
			expect(page.getByRole('button', { name: 'Reverse payment' }).all()).toHaveLength(1);
		});

		it('hides Reverse payment from anyone but Owner or Admin', async () => {
			await setup({ invoices: [invoicePaidByHand], isOwnerOrAdmin: false });

			expect(page.getByRole('button', { name: 'Reverse payment' }).all()).toHaveLength(0);
		});

		// #1038: wired into the Reason field itself, not a detached alert.
		it('blocks Continue with a blank reason, wired into the Reason field', async () => {
			await setup({ invoices: [invoicePaidByHand], isOwnerOrAdmin: true });

			await page.getByRole('button', { name: 'Reverse payment' }).click();
			await page.getByRole('button', { name: 'Continue' }).click();

			await expect.element(page.getByText('Enter a reason for reversing this payment').first()).toBeVisible();
			await expect.element(page.getByLabelText('Reason')).toHaveAttribute('aria-invalid', 'true');
			expect(page.getByRole('button', { name: 'Confirm and reverse' }).all()).toHaveLength(0);
		});

		it('calls onReversePayment with the Invoice id, Payment id, and reason once confirmed', async () => {
			const { onReversePayment } = await setup({ invoices: [invoicePaidByHand], isOwnerOrAdmin: true });

			await page.getByRole('button', { name: 'Reverse payment' }).click();
			await page.getByLabelText('Reason').fill('Logged against the wrong Invoice');
			await page.getByRole('button', { name: 'Continue' }).click();
			await expect.element(page.getByText('Logged against the wrong Invoice')).toBeVisible();
			await page.getByRole('button', { name: 'Confirm and reverse' }).click();

			expect(onReversePayment).toHaveBeenCalledWith(
				invoicePaidByHand.id,
				invoicePaidByHand.activePaymentId,
				'Logged against the wrong Invoice'
			);
		});

		it('returns to the form on Change', async () => {
			await setup({ invoices: [invoicePaidByHand], isOwnerOrAdmin: true });

			await page.getByRole('button', { name: 'Reverse payment' }).click();
			await page.getByLabelText('Reason').fill('Logged against the wrong Invoice');
			await page.getByRole('button', { name: 'Continue' }).click();
			await page.getByLabelText('Reverse this payment').getByRole('button', { name: 'Change' }).click();

			await expect.element(page.getByRole('button', { name: 'Continue' })).toBeVisible();
		});

		it('shows an error when onReversePayment throws', async () => {
			const onReversePayment = vi.fn().mockRejectedValue(new Error('This Payment has already been reversed.'));
			await setup({ invoices: [invoicePaidByHand], isOwnerOrAdmin: true, onReversePayment });

			await page.getByRole('button', { name: 'Reverse payment' }).click();
			await page.getByLabelText('Reason').fill('reason');
			await page.getByRole('button', { name: 'Continue' }).click();
			await page.getByRole('button', { name: 'Confirm and reverse' }).click();

			await expect.element(page.getByText('This Payment has already been reversed.')).toBeVisible();
		});

		it('falls back to a generic message when onReversePayment rejects with a non-Error', async () => {
			const onReversePayment = vi.fn().mockRejectedValue('boom');
			await setup({ invoices: [invoicePaidByHand], isOwnerOrAdmin: true, onReversePayment });

			await page.getByRole('button', { name: 'Reverse payment' }).click();
			await page.getByLabelText('Reason').fill('reason');
			await page.getByRole('button', { name: 'Continue' }).click();
			await page.getByRole('button', { name: 'Confirm and reverse' }).click();

			await expect.element(page.getByText('There is a problem with the service. Try again in a few minutes.').first()).toBeVisible();
		});

		// #1038: PostReversePaymentHandler's own `reason` details key
		// (#945) is read onto the Reason field, per formErrors.ts's
		// GOV.UK rules, rather than a detached alert.
		it('wires a reason refusal from the BFF onto the Reason field', async () => {
			const onReversePayment = vi
				.fn()
				.mockRejectedValue(
					new RefusalError("reason can't be blank", {
						reason: 'Enter a reason for reversing this payment'
					})
				);
			await setup({ invoices: [invoicePaidByHand], isOwnerOrAdmin: true, onReversePayment });

			await page.getByRole('button', { name: 'Reverse payment' }).click();
			await page.getByLabelText('Reason').fill('reason');
			await page.getByRole('button', { name: 'Continue' }).click();
			await page.getByRole('button', { name: 'Confirm and reverse' }).click();

			await expect.element(page.getByText('Enter a reason for reversing this payment').first()).toBeVisible();
			await expect.element(page.getByLabelText('Reason')).toHaveAttribute('aria-invalid', 'true');
		});

		// #1038's second shape: an already-reversed conflict names no
		// field of this form, so it still falls back to the untargeted
		// role="alert" summary, per docs/api-design.md section 7.
		it('falls back to the untargeted summary for a RefusalError with no details at all', async () => {
			const onReversePayment = vi
				.fn()
				.mockRejectedValue(new RefusalError('This Payment has already been reversed.'));
			await setup({ invoices: [invoicePaidByHand], isOwnerOrAdmin: true, onReversePayment });

			await page.getByRole('button', { name: 'Reverse payment' }).click();
			await page.getByLabelText('Reason').fill('reason');
			await page.getByRole('button', { name: 'Continue' }).click();
			await page.getByRole('button', { name: 'Confirm and reverse' }).click();

			await expect.element(page.getByText('This Payment has already been reversed.')).toBeVisible();
			// Stays on the review step: an untargeted refusal has no field
			// to send the reader back to, unlike the targeted refusal above.
			await expect.element(page.getByLabelText('Reason')).not.toBeInTheDocument();
		});

		it('says the BFF\'s own words when a RefusalError\'s details name no field of this form', async () => {
			const onReversePayment = vi
				.fn()
				.mockRejectedValue(new RefusalError('refused', { someUnrelatedField: 'The Invoice moved on while this was open' }));
			await setup({ invoices: [invoicePaidByHand], isOwnerOrAdmin: true, onReversePayment });

			await page.getByRole('button', { name: 'Reverse payment' }).click();
			await page.getByLabelText('Reason').fill('reason');
			await page.getByRole('button', { name: 'Continue' }).click();
			await page.getByRole('button', { name: 'Confirm and reverse' }).click();

			await expect.element(page.getByText('The Invoice moved on while this was open').first()).toBeVisible();
		});
	});

	describe('refund payment to the Client (#1009)', () => {
		it('offers Refund payment on a paid Invoice on either rail, and Reverse payment only on the by-hand one', async () => {
			await setup({ invoices: [invoicePaidByCard, invoicePaidByHand], isOwnerOrAdmin: true });

			expect(page.getByRole('button', { name: 'Refund payment' }).all()).toHaveLength(2);
			expect(page.getByRole('button', { name: 'Reverse payment' }).all()).toHaveLength(1);
		});

		it('hides Refund payment from anyone but Owner or Admin', async () => {
			await setup({ invoices: [invoicePaidByCard, invoicePaidByHand], isOwnerOrAdmin: false });

			expect(page.getByRole('button', { name: 'Refund payment' }).all()).toHaveLength(0);
		});

		it('says how much went back on a partly refunded Invoice, keeps it Paid, and stops offering Reverse payment', async () => {
			const partlyRefunded: Invoice = {
				...invoicePaidByHand,
				refundedCents: 10_000,
				refundableCents: 15_000,
				reversible: false
			};
			await setup({ invoices: [partlyRefunded], isOwnerOrAdmin: true });

			await expect.element(invoiceFact('$100.00')).toBeVisible();
			await expect.element(invoiceFact('$100.00 refunded')).toBeVisible();
			await expect.element(page.getByRole('button', { name: 'Refund payment' })).toBeVisible();
			expect(page.getByRole('button', { name: 'Reverse payment' }).all()).toHaveLength(0);
		});

		it('stops offering Refund payment once everything has gone back', async () => {
			const fullyRefunded: Invoice = {
				...invoicePaidByHand,
				refundedCents: invoicePaidByHand.amountCents,
				refundableCents: 0,
				reversible: false
			};
			await setup({ invoices: [fullyRefunded], isOwnerOrAdmin: true });

			await expect.element(invoiceTitle(fullyRefunded.reference)).toBeVisible();
			expect(page.getByRole('button', { name: 'Refund payment' }).all()).toHaveLength(0);
		});

		it('calls onRefundPayment with the Invoice id, Payment id, and what was entered, then closes the form', async () => {
			const { onRefundPayment } = await setup({ invoices: [invoicePaidByHand], isOwnerOrAdmin: true });

			await page.getByRole('button', { name: 'Refund payment' }).click();
			await page.getByRole('radio', { name: 'Check' }).click();
			await page.getByLabelText('Amount to refund (USD)').fill('100');
			await page.getByRole('button', { name: 'Continue' }).click();
			await page.getByRole('button', { name: 'Confirm and refund' }).click();

			expect(onRefundPayment).toHaveBeenCalledWith(invoicePaidByHand.id, invoicePaidByHand.activePaymentId, {
				amountCents: 10_000,
				method: 'check',
				note: undefined
			});
			await expect.element(page.getByRole('region', { name: 'Refund payment' })).not.toBeInTheDocument();
		});

		it('keeps the form open and shows why when onRefundPayment throws', async () => {
			const onRefundPayment = vi.fn().mockRejectedValue(new Error('That is more than is left to refund on this Payment.'));
			await setup({ invoices: [invoicePaidByHand], isOwnerOrAdmin: true, onRefundPayment });

			await page.getByRole('button', { name: 'Refund payment' }).click();
			await page.getByRole('radio', { name: 'Check' }).click();
			await page.getByLabelText('Amount to refund (USD)').fill('100');
			await page.getByRole('button', { name: 'Continue' }).click();
			await page.getByRole('button', { name: 'Confirm and refund' }).click();

			await expect.element(page.getByText('That is more than is left to refund on this Payment.')).toBeVisible();
		});

		it('opens each act in its own dialog, one at a time, and Cancel closes it', async () => {
			const openByHand: Invoice = { ...invoiceOpen, id: 'inv-5', billingMode: 'by_hand', reference: 'INV-0005' };
			await setup({ invoices: [openByHand, invoicePaidByHand], isOwnerOrAdmin: true });

			await page.getByRole('button', { name: 'Refund payment' }).click();
			await expect.element(page.getByRole('dialog', { name: 'Refund payment' })).toBeVisible();
			await page.getByRole('button', { name: 'Cancel' }).click();
			await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();

			await openMenus();
			await page.getByRole('button', { name: 'Reverse payment' }).click();
			await expect.element(page.getByRole('dialog', { name: 'Reverse this payment' })).toBeVisible();
			await page.getByRole('button', { name: 'Cancel' }).click();

			await page.getByRole('button', { name: 'Record payment' }).click();
			await expect.element(page.getByRole('dialog', { name: 'Record payment' })).toBeVisible();
			await page.getByRole('button', { name: 'Cancel' }).click();
			await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
		});

		it('closes the dialog on Escape and gives focus back to the button that opened it', async () => {
			await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: true });
			const opener = page.getByRole('button', { name: 'Record payment' });

			await opener.click();
			await expect.element(page.getByRole('dialog', { name: 'Record payment' })).toBeVisible();
			await userEvent.keyboard('{Escape}');

			await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
			await expect.element(opener).toHaveFocus();
		});
	});
});

// A contractor Doula reads each Invoice's date and status and never its
// money (#2094, ADR-0008's amendment of 2026-10-26), and may still raise an
// Invoice (its write table). Her rows come in a shape of their own, so the
// section draws them from `contractorInvoices`, never from `invoices`.
const contractorLate: ContractorInvoice = {
	id: 'inv-late',
	status: 'open',
	raisedOn: '2026-08-01',
	dueOn: '2026-08-31',
	daysOverdue: 12,
	paymentProcessing: false
};

const contractorPaid: ContractorInvoice = {
	id: 'inv-paid',
	status: 'paid',
	raisedOn: '2026-07-01',
	dueOn: '2026-07-31',
	paidOn: '2026-07-20',
	daysOverdue: 0,
	paymentProcessing: false
};

describe('InvoiceSection.svelte for a contractor Doula (#2002, #2094)', () => {
	it('says in one short line what she sees and what she does not, and no Notice', async () => {
		await setup({ canReadInvoiceMoney: false });

		await expect.element(page.getByText("These are the Client's bills from this Practice. You see when each is due and where it stands, not amounts.")).toBeVisible();
		await expect.element(page.getByRole('status')).not.toBeInTheDocument();
		await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
	});

	it('lists each Invoice by the day it was sent and where it stands, the days overdue once it is late', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-12-10T15:00:00Z'));
		await setup({ canReadInvoiceMoney: false, contractorInvoices: [contractorLate, contractorPaid] });

		await expect.element(invoiceTitle('Sent Aug 1')).toBeVisible();
		await expect.element(invoiceFact('12 days overdue')).toBeVisible();
		await expect.element(invoiceFact('Due Aug 31')).toBeVisible();
		await expect.element(invoiceTitle('Sent Jul 1')).toBeVisible();
		await expect.element(invoiceFact('Paid')).toBeVisible();
		await expect.element(invoiceFact('Paid Jul 20')).toBeVisible();
	});

	it('names a day far from today with its year', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2027-06-05T15:00:00Z'));
		await setup({ canReadInvoiceMoney: false, contractorInvoices: [contractorLate] });

		await expect.element(invoiceTitle('Sent Aug 1, 2026')).toBeVisible();
	});

	it('drops the year from a day that is near', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2027-01-05T15:00:00Z'));
		await setup({ canReadInvoiceMoney: false, contractorInvoices: [contractorLate] });

		await expect.element(invoiceTitle('Sent Aug 1')).toBeVisible();
	});

	it('draws no money and no Invoice action, even when money-bearing Invoices are passed', async () => {
		await setup({
			canReadInvoiceMoney: false,
			isOwnerOrAdmin: true,
			invoices: [invoiceOpen, invoicePaid],
			contractorInvoices: [contractorLate]
		});

		await expect.element(invoiceTitle(/Sent Aug 1/)).toBeVisible();
		await expect.element(page.getByText(/\$/)).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Record payment' })).not.toBeInTheDocument();
	});

	it('says "No Invoices yet." when there are none', async () => {
		await setup({ canReadInvoiceMoney: false });

		await expect.element(page.getByText('No Invoices yet.')).toBeVisible();
	});
});

// #2240: a row on the Practice's Invoices list links to its Invoice here,
// and the Invoices arrive after the page does.
function isFocusOn(title: string): boolean {
	return document.activeElement?.contains(invoiceTitle(title).element()) ?? false;
}

describe('InvoiceSection.svelte when the Invoices are read again under an open form', () => {
	it('closes the record-payment form when its Invoice is no longer listed', async () => {
		const { rerender } = await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: true });
		await page.getByRole('button', { name: 'Record payment' }).click();
		await expect.element(page.getByRole('dialog', { name: 'Record payment' })).toBeVisible();

		await rerender({ invoices: [] });

		await expect.element(page.getByRole('dialog', { name: 'Record payment' })).not.toBeInTheDocument();
	});

	it('closes the reverse-payment form when its Invoice is no longer listed', async () => {
		const { rerender } = await setup({ invoices: [invoicePaidByHand], isOwnerOrAdmin: true });
		await page.getByRole('button', { name: 'Reverse payment' }).click();
		await expect.element(page.getByRole('dialog', { name: 'Reverse this payment' })).toBeVisible();

		await rerender({ invoices: [] });

		await expect.element(page.getByRole('dialog', { name: 'Reverse this payment' })).not.toBeInTheDocument();
	});

	it('closes the refund form when its Invoice is no longer listed', async () => {
		const { rerender } = await setup({ invoices: [invoicePaidByCard], isOwnerOrAdmin: true });
		await page.getByRole('button', { name: 'Refund payment' }).click();
		await expect.element(page.getByRole('button', { name: 'Cancel' })).toBeVisible();

		await rerender({ invoices: [] });

		expect(page.getByRole('button', { name: 'Cancel' }).all()).toHaveLength(0);
	});
});

describe('InvoiceSection.svelte landing on a linked Invoice (#2240)', () => {
	it('moves focus to that Invoice once it arrives', async () => {
		const { rerender } = await setup({ isOwnerOrAdmin: true, landOnInvoiceId: invoicePaidByHand.id });

		await rerender({ invoices: [invoiceOpen, invoicePaidByHand] });

		await expect.poll(() => isFocusOn('INV-0003')).toBe(true);
		expect(isFocusOn('STRIPE-in_1')).toBe(false);
	});

	it('does not take focus back when the Invoices are read again', async () => {
		const { rerender } = await setup({
			isOwnerOrAdmin: true,
			invoices: [invoicePaidByHand],
			landOnInvoiceId: invoicePaidByHand.id,
			isMenusOpened: false
		});
		await expect.poll(() => isFocusOn('INV-0003')).toBe(true);
		await openMenus();

		const returnMoney = page.getByRole('button', { name: 'Refund payment' });
		(returnMoney.element() as HTMLElement).focus();
		await rerender({ invoices: [{ ...invoicePaidByHand }] });

		await expect.element(returnMoney).toHaveFocus();
	});

	it('leaves focus where it is when the linked Invoice is not in this section', async () => {
		await setup({ isOwnerOrAdmin: true, invoices: [invoiceOpen], landOnInvoiceId: 'inv-elsewhere', isMenusOpened: false });

		await expect.element(invoiceTitle('STRIPE-in_1')).toBeVisible();
		expect(document.activeElement).toBe(document.body);
	});

	it('lands a contractor on her own row', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-12-10T15:00:00Z'));
		await setup({
			canReadInvoiceMoney: false,
			contractorInvoices: [contractorLate, contractorPaid],
			landOnInvoiceId: contractorPaid.id
		});

		await expect.poll(() => isFocusOn('Sent Jul 1')).toBe(true);
	});
});

const moreActs = (reference: string) => page.getByRole('button', { name: `More acts, ${reference}` });

describe('InvoiceSection.svelte Invoice cards and their menu (#3556)', () => {
	const closed = { isMenusOpened: false, isOwnerOrAdmin: true } as const;

	it('draws an Invoice still owed with its days showing, and Record payment beside the menu', async () => {
		await setup({ ...closed, invoices: [invoiceOpen] });

		await expect.element(page.getByRole('button', { name: 'Record payment' })).toBeVisible();
		await expect.element(page.getByRole('list', { name: 'STRIPE-in_1, day by day' })).toBeVisible();
		await expect.element(moreActs('STRIPE-in_1')).toBeVisible();
	});

	it('keeps the quiet acts behind the menu, opens it on a press and closes it on an act', async () => {
		const byHand: Invoice = { ...invoiceOpen, billingMode: 'by_hand' };
		await setup({ ...closed, invoices: [byHand] });
		const voidAct = page.getByRole('button', { name: 'Void', exact: true });
		await expect.element(voidAct).not.toBeInTheDocument();

		await moreActs('STRIPE-in_1').click();
		await expect.element(voidAct).toBeVisible();
		await voidAct.click();

		await expect.element(voidAct).not.toBeInTheDocument();
		await expect.element(voidIt()).toBeVisible();
	});

	it('returns focus to the menu when a confirmation is canceled', async () => {
		const byHand: Invoice = { ...invoiceOpen, billingMode: 'by_hand' };
		await setup({ ...closed, invoices: [byHand] });

		await moreActs('STRIPE-in_1').click();
		await page.getByRole('button', { name: 'Write off', exact: true }).click();
		await page.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(moreActs('STRIPE-in_1')).toHaveFocus();
	});

	it('says a payment is on its way, and offers a by-hand record to no one', async () => {
		await setup({ ...closed, invoices: [{ ...invoiceOpen, paymentProcessing: true }] });

		await expect.element(page.getByText(`Payment on its way. ${paymentOnItsWayLine}`)).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Record payment' })).not.toBeInTheDocument();
	});

	it('tells a Doula that a payment is on its way without the by-hand line', async () => {
		await setup({ isMenusOpened: false, isOwnerOrAdmin: false, invoices: [{ ...invoiceOpen, paymentProcessing: true }] });

		await expect.element(page.getByText('Payment on its way.', { exact: true })).toBeVisible();
	});

	it('says who sent an Invoice and the day (#4606)', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-02-01T15:00:00Z'));
		await setup({ ...closed, invoices: [{ ...invoiceOpen, sent: { at: '2026-01-01T15:00:00Z', by: 'Dee Whitlock' } }] });

		await expect.element(page.getByText('Jan 1 Sent by Dee Whitlock')).toBeVisible();
	});

	it('says who voided an Invoice and the day, in the Practice’s zone, and nothing of it on an open one (#4462)', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-02-01T15:00:00Z'));
		await setup({
			...closed,
			practiceTimezone: 'America/New_York',
			invoices: [{ ...invoiceOpen, id: 'inv-9', status: 'void', voided: { at: '2026-01-10T02:00:00Z', by: 'Dee Whitlock' } }, invoiceOpen]
		});

		openCards();
		await expect.element(page.getByText('Voided Jan 9 by Dee Whitlock')).toBeVisible();
		expect(page.getByRole('term').filter({ hasText: 'Voided' }).elements()).toHaveLength(1);
	});

	it('says who wrote off, recorded, reversed and refunded, and the day, on each Invoice it happened to (#4515)', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-02-01T15:00:00Z'));
		const stamp = { at: '2026-01-10T02:00:00Z', by: 'Dee Whitlock' };
		await setup({
			...closed,
			practiceTimezone: 'America/New_York',
			invoices: [
				{ ...invoiceOpen, id: 'inv-9', status: 'uncollectible', writtenOff: stamp },
				{ ...invoiceOpen, id: 'inv-10', paymentReversed: stamp },
				{ ...invoicePaidByHand, refundedCents: 5000, paymentRecorded: stamp, refunds: [stamp, { ...stamp, by: '' }] },
				{ ...invoicePaidByHand, id: 'inv-11', refundedCents: 7500, refunds: [stamp] },
				{ ...invoicePaidByCard, id: 'inv-12', refundFailed: { ...stamp, by: '' } }
			]
		});

		openCards();
		for (const said of ['Written off', 'Payment reversed', 'Payment recorded', 'Refunded']) {
			await expect.element(page.getByText(`${said} Jan 9 by Dee Whitlock`, { exact: true })).toBeVisible();
		}
		await expect.element(page.getByText('Refunded Jan 9', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Refund failed Jan 9', { exact: true })).toBeVisible();
		await expect.element(page.getByText('$50.00 refunded', { exact: true })).toBeVisible();
		await expect.element(page.getByText('$75.00 refunded Jan 9 by Dee Whitlock', { exact: true })).toBeVisible();
	});

	it('reads the refunded sum and the Payment’s note on the card', async () => {
		await setup({
			...closed,
			invoices: [{ ...invoicePaidByHand, refundedCents: 5000, refundableCents: 20_000, activePaymentNote: 'Check 2041' }]
		});

		openCards();
		await expect.element(page.getByText('$50.00 refunded', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Check 2041')).toBeVisible();
	});

	it('names how a paid Invoice was paid: Card for Stripe, the method by hand', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-02-01T15:00:00Z'));
		await setup({
			...closed,
			invoices: [invoicePaidByCard, { ...invoicePaidByHand, activePaymentMethod: 'check' }]
		});

		openCards();
		await expect.element(page.getByText('Jan 5 Paid by card')).toBeVisible();
		await expect.element(page.getByText('Jan 6 Paid by check')).toBeVisible();
	});

	it('voids and writes off by hand from the menu, asking first in place and not in a dialog', async () => {
		const byHand: Invoice = { ...invoiceOpen, billingMode: 'by_hand' };
		const { onVoidInvoice, onWriteOffInvoice } = await setup({ ...closed, invoices: [byHand] });

		await moreActs('STRIPE-in_1').click();
		await page.getByRole('button', { name: 'Void', exact: true }).click();
		await voidIt().click();
		await moreActs('STRIPE-in_1').click();
		await page.getByRole('button', { name: 'Write off', exact: true }).click();
		await writeOffIt().click();

		expect(onVoidInvoice).toHaveBeenCalledWith('inv-1');
		expect(onWriteOffInvoice).toHaveBeenCalledWith('inv-1');
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
	});

	it('names a refund in the drawer without repeating its heading, and says what it means', async () => {
		await setup({ ...closed, invoices: [invoicePaidByCard], clientName: 'Camille Boyd' });

		openCards();
		await moreActs('STRIPE-in_2').click();
		await page.getByRole('button', { name: 'Refund payment' }).click();

		await expect.element(page.getByText('The money goes back to Camille Boyd. The Invoice stays paid.')).toBeVisible();
		expect(page.getByRole('heading', { name: /^Refund a payment of/ }).all()).toHaveLength(0);
	});

	it('says what a reversal means under the Reverse drawer’s heading', async () => {
		await setup({ ...closed, invoices: [invoicePaidByHand] });

		openCards();
		await moreActs('INV-0003').click();
		await page.getByRole('button', { name: 'Reverse payment' }).click();

		await expect
			.element(page.getByText('Use this when the money never arrived, like a check that bounced. The Client owes this Invoice again.'))
			.toBeVisible();
	});

	it('draws no acts and no menu for someone who may not make them, only the days', async () => {
		await setup({ isMenusOpened: false, isOwnerOrAdmin: false, invoices: [invoiceOpen] });

		await expect.element(page.getByRole('list', { name: 'STRIPE-in_1, day by day' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Record payment' })).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: /More acts/ })).not.toBeInTheDocument();
	});
});

const sendOne = () => page.getByRole('button', { name: 'Send an Invoice' });
const go = () => page.getByRole('button', { name: 'Continue' }).click();

describe('InvoiceSection.svelte sending an Invoice (#3299)', () => {
	const today = '2026-11-10';

	async function setupSending(options: SetupOptions = {}) {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date(`${today}T15:00:00Z`));
		return setup({ isOwnerOrAdmin: true, clientName: 'Millie Boyd', ...options });
	}

	it('asks its questions in place of the Invoices, sends the answers and says so', async () => {
		const { onCreate } = await setupSending({ invoices: [invoiceOpen] });

		await page.getByRole('button', { name: 'Send another Invoice' }).click();
		await expect.element(page.getByRole('heading', { name: 'How should Millie Boyd pay the $150?' })).toHaveFocus();
		await expect.element(page.getByRole('article')).not.toBeInTheDocument();

		await page.getByRole('radio', { name: 'All at once' }).click();
		await go();
		await page.getByRole('radio', { name: 'In 7 days' }).click();
		await go();
		await go();
		await page.getByRole('button', { name: 'Send $150 Invoice' }).click();

		expect(onCreate).toHaveBeenCalledExactlyOnceWith({
			billingMode: undefined,
			invoices: [{ amountCents: 15_000, due: { dueOn: '2026-11-17' } }],
			hours: undefined,
			reminders: []
		});
		await expect.element(page.getByText('Invoice sent to Millie Boyd by email.')).toHaveFocus();
		await expect.element(page.getByRole('article')).toBeVisible();
	});

	it('says how many were sent where the price was split', async () => {
		await setupSending();

		await sendOne().click();
		await page.getByRole('radio', { name: '2 payments of $75' }).click();
		await go();
		await page.getByRole('radio', { name: 'In 7 days' }).click();
		await go();
		await page.getByRole('radio', { name: '30 days later' }).click();
		await go();
		await go();
		await page.getByRole('button', { name: 'Send 2 Invoices, $150' }).click();

		await expect.element(page.getByText('2 Invoices sent to Millie Boyd by email.')).toHaveFocus();
	});

	it('goes back to the Invoices on Cancel, with focus on the button that asked', async () => {
		const { onCreate } = await setupSending();

		await sendOne().click();
		await page.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(sendOne()).toHaveFocus();
		expect(onCreate).not.toHaveBeenCalled();
	});

	it('offers the hours worked beside it on a Contract sold by the hour, and gives that button focus back', async () => {
		const onLoadHours = vi.fn().mockResolvedValue(worked);
		await setupSending({ isSoldByTheHour: true, onLoadHours });
		const bill = page.getByRole('button', { name: 'Bill hours worked' });

		await bill.click();
		await expect.element(page.getByRole('heading', { name: 'Which hours?' })).toHaveFocus();
		await expect.element(page.getByText('4 hours, daytime')).toBeVisible();
		await page.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(bill).toHaveFocus();
	});

	it('is not offered the hours on a Contract with one price', async () => {
		await setupSending();

		await expect.element(sendOne()).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Bill hours worked' })).not.toBeInTheDocument();
	});

	it('asks a contractor nothing about money, and says when it worked', async () => {
		const { onCreate } = await setupSending({ canReadInvoiceMoney: false, isOwnerOrAdmin: false, billing: 'unset', clientName: '' });

		await sendOne().click();
		await expect.element(page.getByRole('heading', { name: 'When is it due?' })).toBeVisible();
		await page.getByRole('radio', { name: 'In 7 days' }).click();
		await go();
		await go();
		await page.getByRole('button', { name: 'Send Invoice' }).click();

		expect(vi.mocked(onCreate).mock.calls[0]?.[0].invoices).toEqual([{ amountCents: undefined, due: { dueOn: '2026-11-17' } }]);
		await expect.element(page.getByText('Invoice sent to the Client by email.')).toHaveFocus();
	});

	it('promises no email to a Client none reaches', async () => {
		await setupSending({ notEmailed: 'No email address on file' });

		await expect.element(page.getByRole('button', { name: 'Create an Invoice' })).toBeVisible();
		await page.getByRole('button', { name: 'Create an Invoice' }).click();
		await page.getByRole('radio', { name: 'All at once' }).click();
		await go();
		await page.getByRole('radio', { name: 'In 7 days' }).click();
		await go();
		await expect.element(page.getByText('No email. No email address on file')).toBeVisible();
		await page.getByRole('button', { name: 'Create $150 Invoice' }).click();

		await expect.element(page.getByText('Invoice created, not emailed. No email address on file.')).toHaveFocus();
	});

	it('is the one primary button until something is owed', async () => {
		await setupSending({ owed: { owedCents: 0, overdueCents: 0, openCount: 1, overdueCount: 0 } });
		expect(sendOne().element().classList.contains('primary')).toBe(true);
	});

	it('gives way to Record payment while an Invoice is owed', async () => {
		await setupSending({ invoices: [invoiceOpen], owed: { owedCents: 15_000, overdueCents: 0, openCount: 1, overdueCount: 0 } });

		expect(page.getByRole('button', { name: 'Send another Invoice' }).element().classList.contains('secondary')).toBe(true);
		expect(document.querySelectorAll('button.primary')).toHaveLength(1);
	});

	it.each([
		{ why: 'to an Owner', options: { billing: { contractId: 'contract-1', priceCents: 15_000, billedCents: 15_000, unbilledCents: 0 } } },
		{ why: 'to a contractor', options: { canReadInvoiceMoney: false, hasUnbilled: false, billing: 'unset' as const } }
	])('is not offered $why once everything is billed', async ({ options }) => {
		await setupSending(options);

		await expect.element(page.getByText('No Invoices yet.')).toBeVisible();
		await expect.element(sendOne()).not.toBeInTheDocument();
	});
});

describe('InvoiceSection.svelte for a reader who came to raise an Invoice (#4728)', () => {
	it('opens on the first question, and stays closed once canceled', async () => {
		const { rerender } = await setup({ isRaising: true, isOwnerOrAdmin: true });

		await expect.element(page.getByRole('heading', { name: 'How should the Client pay the $150?' })).toHaveFocus();
		await page.getByRole('button', { name: 'Cancel' }).click();
		await rerender({ billing: { contractId: 'contract-1', priceCents: 15_000, billedCents: 5000, unbilledCents: 10_000 } });

		await expect.element(page.getByRole('button', { name: 'Send an Invoice' })).toBeVisible();
	});

	it('opens on the hours where the Contract is sold by the hour', async () => {
		await setup({ isRaising: true, isSoldByTheHour: true, onLoadHours: vi.fn().mockResolvedValue(worked) });

		await expect.element(page.getByRole('heading', { name: 'Which hours?' })).toHaveFocus();
	});

	it('reads why none can be raised in its place', async () => {
		await setup({ isRaising: true, contractStatus: 'sent' });

		await expect.element(page.getByText('Invoicing is unavailable until the Client signs this Contract.')).toBeVisible();
	});
});

describe('InvoiceSection.svelte where the price stands (#3299)', () => {
	it('says what is paid of the price and names every other part', async () => {
		await setup({
			invoices: [invoiceOpen, invoicePaid],
			billing: { contractId: 'contract-1', priceCents: 50_000, billedCents: 35_000, unbilledCents: 15_000 },
			owed: { owedCents: 15_000, overdueCents: 0, openCount: 1, overdueCount: 0 }
		});

		await expect.element(page.getByText('$200 paid of $500')).toBeVisible();
		for (const part of ['Paid $200', 'Owed $150', 'Left to bill $150']) await expect.element(page.getByRole('listitem').getByText(part, { exact: true })).toBeVisible();
	});

	it('is not drawn for a contractor, who reads no money', async () => {
		await setup({ canReadInvoiceMoney: false, owed: { owedCents: 15_000, overdueCents: 0, openCount: 1, overdueCount: 0 } });

		await expect.element(page.getByText('No Invoices yet.')).toBeVisible();
		await expect.element(page.getByText(/paid of/)).not.toBeInTheDocument();
	});
});

const worked: InvoiceHours = {
	visits: [{ visitId: 'v1', kind: 'daytime', minutes: 240, day: '2025-12-03', doulaName: 'Priya Raman' }],
	missing: [],
	totals: [{ kind: 'daytime', minutes: 240, overMinutes: 0, amountCents: 14_000 }],
	hoursCents: 14_000,
	amountCents: 14_000,
	unbilledCents: 15_000
};

describe('InvoiceSection.svelte naming the Visits an Invoice covers (#4285)', () => {
	it('names them, and what the hours came to where the amount differs', async () => {
		await setup({ isOwnerOrAdmin: true, isMenusOpened: false, invoices: [{ ...invoiceOpen, hoursCents: 16_000, visits: worked.visits }] });

		await expect.element(page.getByText('Hours came to $160.00')).toBeVisible();
		await page.getByText('1 Visit, 4 hours').click();
		await expect.element(page.getByText('4 hours, daytime')).toBeVisible();
	});

	it("names them on a contractor's Invoice", async () => {
		await setup({
			canReadInvoiceMoney: false,
			isMenusOpened: false,
			contractorInvoices: [{ id: 'i1', status: 'open', raisedOn: '2025-12-04', dueOn: '2026-01-03', daysOverdue: 0, paymentProcessing: false, visits: worked.visits }]
		});

		await page.getByText('1 Visit, 4 hours').click();
		await expect.element(page.getByText('4 hours, daytime')).toBeVisible();
	});
});

describe('InvoiceSection.svelte reminding the Client (#3299)', () => {
	const remindable: Invoice = {
		...invoiceOpen,
		canRemind: true,
		reminders: [
			{ timing: 'before', on: '2026-01-28', state: 'on' },
			{ timing: 'after', on: '2026-02-03', state: 'off' }
		]
	};
	const now = page.getByRole('button', { name: 'Email a reminder now' });

	it('emails one now and says so', async () => {
		const { onRemind } = await setup({ invoices: [remindable], isOwnerOrAdmin: true, clientName: 'Amara Osei' });

		await now.click();

		await expect.element(page.getByRole('status').getByText('Reminder on its way to Amara Osei.')).toBeVisible();
		expect(onRemind).toHaveBeenCalledExactlyOnceWith(remindable.id);
	});

	it('turns one on, leaving the other as it is', async () => {
		const { onSetReminders } = await setup({ invoices: [remindable], isOwnerOrAdmin: true });

		await page.getByRole('checkbox', { name: /^Email a reminder Feb 3.*if unpaid$/ }).click();

		expect(onSetReminders).toHaveBeenCalledExactlyOnceWith(remindable.id, ['before', 'after']);
	});

	it('puts one back that could not be changed, and says why', async () => {
		await setup({ invoices: [remindable], isOwnerOrAdmin: true, onSetReminders: vi.fn().mockRejectedValue('down') });
		const before = page.getByRole('checkbox', { name: /^Email a reminder Jan 28/ });

		await before.click();

		await expect.element(page.getByRole('alert').getByText("We couldn't change the reminder. Try again.")).toBeVisible();
		await expect.element(before).toBeChecked();
	});

	it.each([
		{ why: 'refused', error: new Error('This Client was already emailed about an Invoice today.'), said: 'This Client was already emailed about an Invoice today.' },
		{ why: 'sent with no connection', error: new TypeError('Failed to fetch'), said: CONNECTION_PROBLEM }
	])('says why on the Invoice when it is $why', async ({ error, said }) => {
		await setup({ invoices: [remindable, { ...invoiceOpen, id: 'inv-9' }], isOwnerOrAdmin: true, onRemind: vi.fn().mockRejectedValue(error) });

		await now.click();

		await expect.element(page.getByRole('alert').getByText(said)).toBeVisible();
	});

	it.each([
		{ why: 'the BFF would refuse one', invoice: invoiceOpen, isOwnerOrAdmin: true },
		{ why: 'the reader is a Doula', invoice: remindable, isOwnerOrAdmin: false }
	])('is not offered where $why', async ({ invoice, isOwnerOrAdmin }) => {
		await setup({ invoices: [invoice], isOwnerOrAdmin });

		await expect.element(page.getByText('STRIPE-in_1', { exact: true })).toBeVisible();
		await expect.element(now).not.toBeInTheDocument();
		await expect.element(page.getByRole('checkbox')).not.toBeInTheDocument();
	});
});

describe('InvoiceSection as a PDF', () => {
	it('is in the menu of an Invoice with other acts', async () => {
		const { onDownloadPdf } = await setup({ invoices: [invoiceOpen], isOwnerOrAdmin: true });

		await page.getByRole('button', { name: 'Download PDF' }).click();

		expect(onDownloadPdf).toHaveBeenCalledExactlyOnceWith(invoiceOpen);
	});

	it('is a button of its own for a reader with no other act, whatever the status', async () => {
		const { onDownloadPdf } = await setup({ invoices: [invoicePaid], isOwnerOrAdmin: false });

		await expect.element(page.getByRole('button', { name: /^More acts/ })).not.toBeInTheDocument();
		await page.getByRole('button', { name: 'Download PDF' }).click();

		expect(onDownloadPdf).toHaveBeenCalledExactlyOnceWith(invoicePaid);
	});

	it.each([
		['no connection', new TypeError('Failed to fetch'), CONNECTION_PROBLEM],
		['a refusal', new Error("This Invoice can't be found"), "This Invoice can't be found"],
		['anything else', 'no', "We couldn't download the PDF. Try again."]
	])('says what went wrong: %s', async (_, failure, words) => {
		await setup({ invoices: [invoicePaid], isOwnerOrAdmin: false, onDownloadPdf: vi.fn().mockRejectedValue(failure) });

		await page.getByRole('button', { name: 'Download PDF' }).click();

		await expect.element(page.getByText(words)).toBeVisible();
	});
});
