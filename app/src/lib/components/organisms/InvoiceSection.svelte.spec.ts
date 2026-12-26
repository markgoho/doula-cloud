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
	type InvoiceDueChoice,
	type OwedSummary,
	type PaymentMethod,
	type RefundPaymentInput
} from '#lib/invoice.js';
import { CONNECTION_PROBLEM, RefusalError } from '#lib/formErrors.js';
import type { HoursDays, InvoiceHours, InvoiceHoursChoice } from '#lib/invoiceHours.js';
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
	paymentScheduleHref?: string;
	onCreate?: (billingMode?: BillingMode, due?: InvoiceDueChoice, amountCents?: number, hours?: InvoiceHoursChoice) => Promise<void>;
	isSoldByTheHour?: boolean;
	onLoadHours?: (days: HoursDays) => Promise<InvoiceHours>;
	onRecordPayment?: (
		invoiceId: string,
		input: { method: PaymentMethod; note?: string; paidOn: string }
	) => Promise<void>;
	onRemind?: (invoiceId: string) => Promise<void>;
	onVoidInvoice?: (invoiceId: string) => Promise<void>;
	onWriteOffInvoice?: (invoiceId: string) => Promise<void>;
	onReversePayment?: (invoiceId: string, paymentId: string, reason: string) => Promise<void>;
	onRefundPayment?: (invoiceId: string, paymentId: string, input: RefundPaymentInput) => Promise<void>;
	isMenusOpened?: boolean;
	owed?: OwedSummary;
}

/*
 * Every Invoice's "More acts" menu opened at once. A popover that light-dismisses
 * closes its sibling, so each is made manual first; the menu's own opening and
 * closing are specified below with the real control.
 */
async function openMenus() {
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
	contractorInvoices = [],
	// The seeded Contract's whole price, none of it billed yet.
	billing = { priceCents: 15_000, billedCents: 0, unbilledCents: 15_000 },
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
	paymentScheduleHref,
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
		paymentScheduleHref,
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
		onVoidInvoice,
		onWriteOffInvoice,
		onReversePayment,
		onRefundPayment
	});
	if (isMenusOpened) await openMenus();
	return { rerender, onCreate, onRecordPayment, onRemind, onVoidInvoice, onWriteOffInvoice, onReversePayment, onRefundPayment };
}

describe('a reader who came to raise an Invoice (#4728)', () => {
	it('reads the amount and the due day already open, and closed for good once canceled', async () => {
		const { rerender } = await setup({ isRaising: true, isOwnerOrAdmin: true });

		await expect.element(page.getByRole('heading', { name: 'Change the amount and the due day' })).toHaveFocus();
		await expect.element(page.getByLabelText('Amount to bill (USD)')).toHaveValue('150.00');

		await page.getByRole('button', { name: 'Cancel' }).click();
		await rerender({ billing: { priceCents: 15_000, billedCents: 5000, unbilledCents: 10_000 } });

		await expect.element(page.getByLabelText('Amount to bill (USD)')).not.toBeInTheDocument();
	});

	it('is asked how the Practice bills first, where it never has', async () => {
		await setup({ isRaising: true, billingMode: 'unset' });

		await expect.element(page.getByRole('heading', { name: 'Create an Invoice' })).toHaveFocus();
	});

	it('reads why none can be raised in its place', async () => {
		await setup({ isRaising: true, billing: { priceCents: 15_000, billedCents: 15_000, unbilledCents: 0 } });

		await expect.element(page.getByLabelText('Amount to bill (USD)')).not.toBeInTheDocument();
	});
});

/* #2106: the billing-mode question is on the page only once Create Invoice
 * asks for it, so a test of the question opens it first. */
async function setupAsked(options: SetupOptions) {
	const callbacks = await setup(options);
	await page.getByRole('button', { name: 'Create Invoice' }).click();
	return callbacks;
}

async function openChange() {
	await page.getByRole('button', { name: 'Change' }).click();
}

afterEach(() => {
	vi.useRealTimers();
});

/*
 * One fact of the Invoice on screen (#2059). DataTable draws a table and a
 * card per row and shows one by its own width; at this spec's width it is
 * the card, a two-line row (#3104) whose facts are spans, so this looks in
 * the card tree, the copy a person sees.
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

const link = () => page.getByRole('link', { name: 'Set up a payment schedule' });

describe('the way to a payment schedule (#3939)', () => {
	const paymentScheduleHref = 'https://example.test/payment-schedule';

	it('is beside Create Invoice for an Owner or Admin, billing mode chosen or not', async () => {
		await setup({ isOwnerOrAdmin: true, paymentScheduleHref });
		await expect.element(link()).toHaveAttribute('href', paymentScheduleHref);
	});

	it('is there before the billing mode is chosen', async () => {
		await setup({ isOwnerOrAdmin: true, paymentScheduleHref, billingMode: 'unset' });
		await expect.element(link()).toBeVisible();
	});

	it('is not offered to a Doula, nor where no Invoice can be created', async () => {
		const { rerender } = await setup({ paymentScheduleHref });
		await expect.element(page.getByRole('button', { name: 'Send Invoice' })).toBeVisible();
		await expect.element(link()).not.toBeInTheDocument();

		await rerender({ isOwnerOrAdmin: true, contractStatus: 'sent' });
		await expect.element(link()).not.toBeInTheDocument();
	});
});

describe('InvoiceSection.svelte', () => {
	it('shows "No Invoices yet." when the list is empty', async () => {
		await setup();

		await expect.element(page.getByText('No Invoices yet.')).toBeInTheDocument();
	});

	// #2059: a row per Invoice, its status a Badge of its own.
	// #2146: titled by its number, then the day it was raised, as drawn.
	it('lists an Invoice by its number, with the day it is due, its formatted amount and its status', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-06-15T15:00:00Z'));
		await setup({ invoices: [invoiceOpen], billing: 'unset' });

		await expect.element(invoiceTitle('STRIPE-in_1')).toBeVisible();
		await expect.element(invoiceFact(/Due Jan 31$/)).toBeVisible();
		await expect.element(invoiceFact('Sent Jan 1')).toBeVisible();
		await expect.element(invoiceFact('$150.00')).toBeVisible();
		await expect.element(invoiceFact('Owed')).toBeVisible();
	});

	// The card's title is the Invoice column; its facts follow in order.
	it('reads the number and the status on the first line, then the due day and the amount, as a two-line row', async () => {
		await setup({ invoices: [invoiceOpen], billing: 'unset' });
		await expect.element(invoiceTitle('STRIPE-in_1')).toBeVisible();

		const card = document.querySelector('.invoice')!;
		expect(card.textContent).toMatch(/STRIPE-in_1.*Owed.*\$150\.00.*Sent Jan 1.*Due Jan 31/s);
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

	// #2017's rule: no list item holds a control.
	it('puts no Invoice in a list item', async () => {
		await setup({ invoices: [invoiceOpen, invoicePaid], isOwnerOrAdmin: true });

		await expect.element(page.getByRole('button', { name: 'Record payment' })).toBeVisible();
		await expect.element(page.getByRole('listitem')).not.toBeInTheDocument();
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

		await expect.element(page.getByRole('button', { name: 'Send Invoice' })).toBeInTheDocument();
	});

	it('raises on the server defaults, naming no amount and no due day, while the line is closed', async () => {
		const { onCreate } = await setup();

		await page.getByRole('button', { name: 'Send Invoice' }).click();

		expect(onCreate).toHaveBeenCalledWith(undefined, undefined, undefined);
	});

	// #1775: a refusal is an error summary, as the Record payment form's
	// is, never a bare alert line under the button.
	it('shows a refusal from onCreate in an error summary', async () => {
		const onCreate = vi.fn().mockRejectedValue(new Error("This Engagement can't be found"));
		await setup({ onCreate });

		await page.getByRole('button', { name: 'Send Invoice' }).click();

		await expect.element(page.getByRole('heading', { name: 'There is a problem' })).toBeVisible();
		await expect.element(page.getByRole('alert')).toHaveTextContent("This Engagement can't be found");
	});

	it('falls back to a generic message when onCreate rejects with a non-Error', async () => {
		const onCreate = vi.fn().mockRejectedValue('boom');
		await setup({ onCreate });

		await page.getByRole('button', { name: 'Send Invoice' }).click();

		await expect.element(page.getByRole('alert')).toHaveTextContent("We couldn't create the Invoice. Try again.");
	});

	// The question is not on screen once a billing mode is set, so there
	// is no control to link to: the refusal stays an untargeted entry.
	it('shows a billingMode refusal as an untargeted entry when the question is not on screen', async () => {
		const onCreate = vi
			.fn()
			.mockRejectedValue(
				new RefusalError('refused', { billingMode: 'Select how this Practice bills Clients' })
			);
		await setup({ onCreate });

		await page.getByRole('button', { name: 'Send Invoice' }).click();

		await expect.element(page.getByRole('alert')).toHaveTextContent('refused');
		await expect.element(page.getByRole('link', { name: 'Select how this Practice bills Clients' })).not.toBeInTheDocument();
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
		await expect.element(page.getByRole('button', { name: /^(Create|Send) Invoice$/ })).not.toBeInTheDocument();
	});

	it('tells an Admin who connects Stripe, with a link to Settings, when Clients cannot pay by card', async () => {
		await setup({ clientsCanPay: false, isOwner: false, isOwnerOrAdmin: true });

		await expect.element(page.getByText(cannotPayByCard)).toBeVisible();
		await expect
			.element(page.getByRole('link', { name: 'Go to Settings' }))
			.toHaveAttribute('href', paymentsSettingsHref);
		await expect.element(page.getByRole('button', { name: /^(Create|Send) Invoice$/ })).not.toBeInTheDocument();
	});

	it('tells a Doula who connects Stripe, with no link, when Clients cannot pay by card', async () => {
		await setup({ clientsCanPay: false, isOwner: false, isOwnerOrAdmin: false });

		await expect.element(page.getByText(cannotPayByCard)).toBeVisible();
		expect(page.getByRole('link').elements()).toHaveLength(0);
		await expect.element(page.getByRole('button', { name: /^(Create|Send) Invoice$/ })).not.toBeInTheDocument();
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
		await expect.element(page.getByRole('button', { name: /^(Create|Send) Invoice$/ })).not.toBeInTheDocument();
	});

	it('shows why billing is unavailable instead of the form on a sent (unsigned) Contract', async () => {
		await setup({ contractStatus: 'sent' });

		await expect
			.element(page.getByText('Invoicing is unavailable until the Client signs this Contract.'))
			.toBeVisible();
		await expect.element(page.getByRole('button', { name: /^(Create|Send) Invoice$/ })).not.toBeInTheDocument();
	});

	it('shows a voided-specific message instead of the form on a voided Contract', async () => {
		await setup({ contractStatus: 'voided' });

		await expect
			.element(page.getByText('This Contract is voided. To invoice again, send a new Contract.'))
			.toBeVisible();
		await expect.element(page.getByRole('button', { name: /^(Create|Send) Invoice$/ })).not.toBeInTheDocument();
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

	it('says before the press that the Invoice is emailed now, and to whom (#4758)', async () => {
		await setup({ clientName: 'Millie Boyd' });

		await expect.element(page.getByText('Email to Millie Boyd now')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Send Invoice' })).toHaveAccessibleDescription('Email to Millie Boyd now');
	});

	it('promises no email to a Client none reaches, before the press and after (#4758)', async () => {
		await setup({ clientName: 'Millie Boyd', notEmailed: 'No email address on file' });

		await expect.element(page.getByText('No email. No email address on file')).toBeVisible();
		await page.getByRole('button', { name: 'Create Invoice' }).click();

		await expect.element(page.getByText('Invoice created, not emailed. No email address on file.')).toHaveFocus();
	});

	it("puts the Medicaid refusal in Create Invoice's place (#3478)", async () => {
		const onCreateNotCovered = vi.fn().mockResolvedValue(undefined);
		await setup({ isOwner: true, medicaidBlock: { blocked: true, canOverride: true, notCovered: ['Childcare'] }, onCreateNotCovered });

		await expect.element(page.getByText(MEDICAID_REFUSAL)).toBeVisible();
		await expect.element(page.getByRole('button', { name: /^(Create|Send) Invoice$/ })).not.toBeInTheDocument();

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

	// #271: the first Invoice a Practice ever raises asks which rail it
	// bills on, inline -- never a routed gate and never assumed from an
	// absent Stripe Connect account.
	describe('billing mode not yet chosen (#271)', () => {
		it('offers one Create Invoice and does not put the question on the page until it is pressed (#2106)', async () => {
			await setup({ billingMode: 'unset' });

			await expect.element(page.getByRole('button', { name: 'Create Invoice' })).toBeVisible();
			await expect.element(page.getByText('How does this Practice bill Clients?')).not.toBeInTheDocument();
		});

		it('opens the question under its own heading, which takes focus (#2106)', async () => {
			await setupAsked({ billingMode: 'unset' });

			const heading = page.getByRole('heading', { name: 'Create an Invoice' });
			await expect.element(heading).toBeVisible();
			await expect.element(heading).toHaveFocus();
			await expect.element(page.getByRole('group', { name: 'How does this Practice bill Clients?' })).toBeVisible();
		});

		it('closes the question on Cancel, sends nothing, and forgets the choice (#2106)', async () => {
			const { onCreate } = await setupAsked({ billingMode: 'unset' });

			await page.getByLabelText('By hand.').click();
			await page.getByRole('button', { name: 'Cancel' }).click();

			expect(onCreate).not.toHaveBeenCalled();
			await expect.element(page.getByText('How does this Practice bill Clients?')).not.toBeInTheDocument();
			await page.getByRole('button', { name: 'Create Invoice' }).click();
			await expect.element(page.getByLabelText('By hand.')).not.toBeChecked();
		});

		it('says the Invoice was created once the first raise works (#2106)', async () => {
			await setupAsked({ billingMode: 'unset' });

			await page.getByLabelText('By hand.').click();
			await page.getByRole('button', { name: 'Send Invoice' }).click();

			const created = page.getByText('Invoice sent to the Client by email.');
			await expect.element(created).toBeVisible();
			await expect.element(created).toHaveFocus();
		});

		it('shows the billing-mode ask with neither cannot-pay Notice', async () => {
			await setupAsked({ billingMode: 'unset', clientsCanPay: false });

			await expect.element(page.getByText('How does this Practice bill Clients?')).toBeVisible();
			await expect.element(page.getByLabelText('Card or bank, through Stripe.')).toBeVisible();
			await expect.element(page.getByLabelText('By hand.')).toBeVisible();
			await expect.element(page.getByRole('button', { name: 'Send Invoice' })).toBeVisible();
			await expect.element(page.getByText(/Clients can't pay/)).not.toBeInTheDocument();
		});

		it('says the words of the question, the hint and both options (#1590)', async () => {
			await setupAsked({ billingMode: 'unset', clientsCanPay: true });

			await expect.element(page.getByText('You answer this one time. A Practice Owner can change it later in Settings.')).toBeVisible();
			await expect.element(page.getByText('DoulaCloud sends the bill and the Client pays by card or bank account.', { exact: true })).toBeVisible();
			await expect
				.element(page.getByText('DoulaCloud sends the bill and this Practice collects the payment itself. You record each payment here.'))
				.toBeVisible();
		});

		it('selects no option when the question opens (#1590)', async () => {
			await setupAsked({ billingMode: 'unset' });

			await expect.element(page.getByLabelText('Card or bank, through Stripe.')).not.toBeChecked();
			await expect.element(page.getByLabelText('By hand.')).not.toBeChecked();
		});

		it('warns on the Stripe option, before the choice, when Clients cannot pay yet (#1590)', async () => {
			await setupAsked({ billingMode: 'unset', clientsCanPay: false });

			await expect.element(page.getByText('A Practice Owner must connect Stripe first.', { exact: false })).toBeVisible();
		});

		it('tells an Owner on the Stripe option to connect Stripe in Settings (#2200)', async () => {
			await setupAsked({ billingMode: 'unset', clientsCanPay: false, isOwner: true, isOwnerOrAdmin: true });

			await expect.element(page.getByText('Connect Stripe first, in Settings.', { exact: false })).toBeVisible();
		});

		// #2200: the walk chose By card before Stripe was connected and met
		// the BFF's refusal. The question knows the answer will be refused,
		// so it says so itself, sends nothing, and links to the fix for a
		// reader who can open Getting paid.
		it.each([
			{
				reader: 'an Owner',
				isOwner: true,
				isOwnerOrAdmin: true,
				words: 'Connect Stripe in Settings before Clients can pay by card',
				href: paymentsSettingsHref as string | null
			},
			{
				reader: 'an Admin',
				isOwner: false,
				isOwnerOrAdmin: true,
				words: 'A Practice Owner has to connect Stripe in Settings before Clients can pay by card',
				href: paymentsSettingsHref as string | null
			}
		])('refuses By card before Stripe can take one, and links $reader to Settings', async ({ isOwner, isOwnerOrAdmin, words, href }) => {
			const { onCreate } = await setupAsked({ billingMode: 'unset', clientsCanPay: false, isOwner, isOwnerOrAdmin });

			await page.getByLabelText('Card or bank, through Stripe.').click();
			await page.getByRole('button', { name: 'Send Invoice' }).click();

			expect(onCreate).not.toHaveBeenCalled();
			await expect.element(page.getByRole('link', { name: words })).toHaveAttribute('href', href);
		});

		it('refuses By card before Stripe can take one, and tells a Doula who connects it (#2200)', async () => {
			const { onCreate } = await setupAsked({ billingMode: 'unset', clientsCanPay: false });

			await page.getByLabelText('Card or bank, through Stripe.').click();
			await page.getByRole('button', { name: 'Send Invoice' }).click();

			expect(onCreate).not.toHaveBeenCalled();
			await expect
				.element(page.getByRole('alert'))
				.toHaveTextContent('A Practice Owner has to connect Stripe before Clients can pay by card');
			expect(page.getByRole('link', { name: /connect Stripe/ }).elements()).toHaveLength(0);
		});

		it('does not warn when Clients can already pay (#1590)', async () => {
			await setupAsked({ billingMode: 'unset', clientsCanPay: true });

			await expect.element(page.getByText('must connect Stripe first', { exact: false })).not.toBeInTheDocument();
		});

		it('submits the chosen mode on the first raise', async () => {
			const { onCreate } = await setupAsked({ billingMode: 'unset' });

			await page.getByLabelText('By hand.').click();
			await page.getByRole('button', { name: 'Send Invoice' }).click();

			expect(onCreate).toHaveBeenCalledWith('by_hand', undefined, undefined);
		});

		it('submits Stripe when that option is chosen', async () => {
			const { onCreate } = await setupAsked({ billingMode: 'unset' });

			await page.getByLabelText('Card or bank, through Stripe.').click();
			await page.getByRole('button', { name: 'Send Invoice' }).click();

			expect(onCreate).toHaveBeenCalledWith('stripe', undefined, undefined);
		});

		it('refuses a submit with no option chosen, names the question, and sends no request (#1590)', async () => {
			const { onCreate } = await setupAsked({ billingMode: 'unset' });

			await page.getByRole('button', { name: 'Send Invoice' }).click();

			expect(onCreate).not.toHaveBeenCalled();
			await expect
				.element(page.getByRole('link', { name: 'Select how this Practice bills Clients' }))
				.toHaveAttribute('href', '#invoice-billing-mode-stripe');
			await expect.element(page.getByLabelText('Card or bank, through Stripe.')).toBeVisible();
		});

		it('clears the refusal once an option is chosen and the form is sent (#1590)', async () => {
			const { onCreate } = await setupAsked({ billingMode: 'unset' });

			await page.getByRole('button', { name: 'Send Invoice' }).click();
			await page.getByLabelText('By hand.').click();
			await page.getByRole('button', { name: 'Send Invoice' }).click();

			expect(onCreate).toHaveBeenCalledWith('by_hand', undefined, undefined);
			await expect.element(page.getByRole('link', { name: 'Select how this Practice bills Clients' })).not.toBeInTheDocument();
		});

		// #1775: the 409 #1590 names (Stripe not connected) names no field,
		// so it is the summary's one untargeted entry.
		it('shows a refusal from the billing-mode ask in the error summary', async () => {
			const onCreate = vi
				.fn()
				.mockRejectedValue(
					new RefusalError(cannotPayByCard)
				);
			await setupAsked({ billingMode: 'unset', onCreate });

			await page.getByLabelText('Card or bank, through Stripe.').click();
			await page.getByRole('button', { name: 'Send Invoice' }).click();

			await expect.element(page.getByRole('heading', { name: 'There is a problem' })).toBeVisible();
			await expect
				.element(page.getByRole('alert'))
				.toHaveTextContent(cannotPayByCard);
		});

		it('shows a refusal that names the billing-mode question against the group and in the summary (#1775)', async () => {
			const onCreate = vi.fn().mockRejectedValue(
				new RefusalError("This Practice hasn't chosen how it bills Clients yet.", {
					billingMode: 'Select how this Practice bills Clients'
				})
			);
			await setupAsked({ billingMode: 'unset', onCreate });

			await page.getByLabelText('By hand.').click();
			await page.getByRole('button', { name: 'Send Invoice' }).click();

			await expect
				.element(page.getByRole('link', { name: 'Select how this Practice bills Clients' }))
				.toHaveAttribute('href', '#invoice-billing-mode-stripe');
			await expect
				.element(page.getByRole('group', { name: 'How does this Practice bill Clients?' }))
				.toHaveTextContent('Select how this Practice bills Clients');
			await expect.element(page.getByText("This Practice hasn't chosen how it bills Clients yet.")).not.toBeInTheDocument();
		});
	});

	// #271: the cannot-pay check never applies to a by-hand Invoice.
	it('shows the Create Invoice button directly on the by-hand rail even when Clients cannot pay', async () => {
		await setup({ billingMode: 'by_hand', clientsCanPay: false });

		await expect.element(page.getByRole('button', { name: 'Send Invoice' })).toBeVisible();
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
			await expect.element(page.getByText(/Camille Boyd no longer owes this\. The \$[\d,.]+ goes back to Left to bill/)).toBeVisible();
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
			await expect.element(page.getByRole('term').filter({ hasText: 'Refunded' })).toBeVisible();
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

	it('still offers Create Invoice, which ADR-0008 lets her raise, and says when it worked', async () => {
		const { onCreate } = await setup({ canReadInvoiceMoney: false });

		await page.getByRole('button', { name: 'Send Invoice' }).click();

		expect(onCreate).toHaveBeenCalledWith(undefined, undefined, undefined);
		const created = page.getByText('Invoice sent to the Client by email.');
		await expect.element(created).toBeVisible();
		await expect.element(created).toHaveFocus();
	});

	it('says nothing was created when the create is refused', async () => {
		await setup({
			canReadInvoiceMoney: false,
			onCreate: vi.fn().mockRejectedValue(new Error('This Contract is not signed.'))
		});

		await page.getByRole('button', { name: 'Send Invoice' }).click();

		await expect.element(page.getByText('This Contract is not signed.')).toBeVisible();
		await expect.element(page.getByText('Invoice sent to the Client by email.')).not.toBeInTheDocument();
	});

	it('asks the billing-mode question on the first Invoice, as for anyone who raises it, once asked', async () => {
		await setupAsked({ canReadInvoiceMoney: false, billingMode: 'unset' });

		await expect.element(page.getByRole('group', { name: /How does this Practice bill Clients/ })).toBeVisible();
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

async function setupDue(options: SetupOptions = {}) {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-11-10T15:00:00Z'));
	return setup({ engagementDueDate: '2026-12-20', ...options });
}

describe('InvoiceSection.svelte when the Invoice is due (#2828)', () => {
	it('chooses the Practice payment terms and shows the day they give', async () => {
		await setupDue();
		await openChange();

		await expect.element(page.getByLabelText("After this Practice's payment terms.")).toBeChecked();
		await expect.element(page.getByText('30 days from today: Dec 10, 2026.')).toBeVisible();
	});

	it('raises with no due day when the terms stay chosen', async () => {
		const { onCreate } = await setupDue();
		await openChange();

		await page.getByRole('button', { name: 'Send Invoice' }).click();

		expect(onCreate).toHaveBeenCalledWith(undefined, undefined, 15_000);
	});

	it('sends the date given', async () => {
		const { onCreate } = await setupDue();
		await openChange();

		await page.getByLabelText('On a date.').click();
		await page.getByLabelText('Due on').fill('2026-11-20');
		await page.getByRole('button', { name: 'Send Invoice' }).click();

		expect(onCreate).toHaveBeenCalledWith(undefined, { dueOn: '2026-11-20' }, 15_000);
	});

	it('refuses an empty date and a date before today without sending', async () => {
		const { onCreate } = await setupDue();
		await openChange();

		await page.getByLabelText('On a date.').click();
		await page.getByRole('button', { name: 'Send Invoice' }).click();
		await expect.element(page.getByRole('link', { name: 'Enter the day this Invoice is due' })).toBeVisible();

		await page.getByLabelText('Due on').fill('2026-11-09');
		await page.getByRole('button', { name: 'Send Invoice' }).click();
		await expect.element(page.getByRole('link', { name: "The due day can't be before today" })).toBeVisible();
		expect(onCreate).not.toHaveBeenCalled();
	});

	it('shows the day a week of pregnancy gives before raising, and sends the week', async () => {
		const { onCreate } = await setupDue();
		await openChange();

		await page.getByLabelText('At a week of pregnancy.').click();
		await expect.element(page.getByText('Week 40 is the due date, Dec 20, 2026.')).toBeVisible();
		await page.getByRole('spinbutton', { name: 'Week of pregnancy' }).fill('37');
		await expect.element(page.getByText('Week 37 is Nov 29, 2026.')).toBeVisible();
		await page.getByRole('button', { name: 'Send Invoice' }).click();

		expect(onCreate).toHaveBeenCalledWith(undefined, { gestationalWeek: 37 }, 15_000);
	});

	it('refuses a week out of range and a week that falls before today', async () => {
		const { onCreate } = await setupDue();
		await openChange();

		await page.getByLabelText('At a week of pregnancy.').click();
		await page.getByRole('spinbutton', { name: 'Week of pregnancy' }).fill('12');
		await page.getByRole('button', { name: 'Send Invoice' }).click();
		await expect.element(page.getByRole('link', { name: 'Enter a week of pregnancy from 20 to 42' })).toBeVisible();

		await page.getByRole('spinbutton', { name: 'Week of pregnancy' }).fill('20');
		await page.getByRole('button', { name: 'Send Invoice' }).click();
		await expect.element(page.getByRole('link', { name: /Week 20 is before today/ })).toBeVisible();
		expect(onCreate).not.toHaveBeenCalled();
	});

	it('offers no week on a postpartum Engagement', async () => {
		await setupDue({ engagementKind: 'postpartum' });
		await openChange();

		await expect.element(page.getByLabelText('On a date.')).toBeVisible();
		await expect.element(page.getByLabelText('At a week of pregnancy.')).not.toBeInTheDocument();
	});

	it('offers no week without a due date', async () => {
		await setupDue({ engagementDueDate: '' });
		await openChange();

		await expect.element(page.getByLabelText('At a week of pregnancy.')).not.toBeInTheDocument();
	});

	it('puts the BFF refusal of a date and of a week on its own field', async () => {
		const onCreate = vi
			.fn()
			.mockRejectedValueOnce(new RefusalError('Refused.', { dueOn: "Due day can't be before today" }))
			.mockRejectedValueOnce(new RefusalError('Refused.', { gestationalWeek: 'Week of pregnancy needs a due date' }));
		await setupDue({ onCreate });
		await openChange();

		await page.getByLabelText('On a date.').click();
		await page.getByLabelText('Due on').fill('2026-11-20');
		await page.getByRole('button', { name: 'Send Invoice' }).click();
		await expect.element(page.getByRole('link', { name: "Due day can't be before today" })).toBeVisible();

		await page.getByLabelText('At a week of pregnancy.').click();
		await page.getByRole('spinbutton', { name: 'Week of pregnancy' }).fill('37');
		await page.getByRole('button', { name: 'Send Invoice' }).click();
		await expect.element(page.getByRole('link', { name: 'Week of pregnancy needs a due date' })).toBeVisible();
	});

	it('asks the due question on the first raise too', async () => {
		const { onCreate } = await setupDue({ billingMode: 'unset', paymentTermsDays: 1 });
		await page.getByRole('button', { name: 'Create Invoice' }).click();

		await openChange();
		await expect.element(page.getByText('1 day from today: Nov 11, 2026.')).toBeVisible();
		await page.getByLabelText('By hand.').click();
		await page.getByLabelText('On a date.').click();
		await page.getByLabelText('Due on').fill('2026-11-12');
		await page.getByRole('button', { name: 'Send Invoice' }).click();

		expect(onCreate).toHaveBeenCalledWith('by_hand', { dueOn: '2026-11-12' }, 15_000);
	});
});

describe('InvoiceSection.svelte when part of the Contract is billed (#2829)', () => {
	const partBilled: ContractBilling = { priceCents: 450_000, billedCents: 150_000, unbilledCents: 300_000 };

	it('says what is owed, what is billed of the fee and what is not billed yet, as three figures', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-06-15T15:00:00Z'));
		await setup({
			invoices: [invoiceOpen],
			billing: partBilled,
			owed: { owedCents: 15_000, overdueCents: 0, openCount: 1, overdueCount: 0, nextDueOn: '2026-01-31' }
		});

		const terms = page.getByRole('term');
		await expect.element(terms.filter({ hasText: 'Owed' })).toBeVisible();
		await expect.element(terms.filter({ hasText: /^Billed$/ })).toBeVisible();
		await expect.element(terms.filter({ hasText: 'Left to bill' })).toBeVisible();
		expect(page.getByText('of the $4,500.00 fee').elements()).toHaveLength(1);
		await expect.element(page.getByText('$1,500.00', { exact: true })).toBeVisible();
		await expect.element(page.getByText('$3,000.00', { exact: true })).toBeVisible();
		await expect.element(page.getByText(/^Due Jan 31$/).first()).toBeVisible();
	});

	it('names the overdue part of what is owed, with a mark, under the Owed figure', async () => {
		await setup({
			invoices: [invoiceOpen],
			billing: partBilled,
			owed: { owedCents: 45_000, overdueCents: 15_000, openCount: 2, overdueCount: 1, oldestOverdueOn: '2026-01-31' }
		});

		await expect.element(page.getByText('$450.00', { exact: true })).toBeVisible();
		await expect.element(page.getByText(/\$150\.00 overdue since Jan 31/)).toBeVisible();
	});

	it('states the sum one time when all of what is owed is overdue (#4606)', async () => {
		await setup({
			billing: partBilled,
			owed: { owedCents: 15_000, overdueCents: 15_000, openCount: 1, overdueCount: 1, oldestOverdueOn: '2026-01-31' }
		});

		await expect.element(page.getByText(/^\s*Overdue since Jan 31/)).toBeVisible();
		expect(page.getByText(/\$150\.00/).elements()).toHaveLength(1);
	});

	it('names the overdue sum alone when no overdue day is known', async () => {
		await setup({ billing: partBilled, owed: { owedCents: 45_000, overdueCents: 15_000, openCount: 2, overdueCount: 1 } });

		const overdue = page.getByText(/\$150\.00 overdue/);
		await expect.element(overdue).toBeVisible();
		await expect.element(overdue).not.toHaveTextContent('since');
	});

	it('puts Create Invoice in the summary row, beside the figures', async () => {
		await setup({ billing: partBilled, owed: { owedCents: 0, overdueCents: 0, openCount: 1, overdueCount: 0 } });

		await expect.element(page.getByRole('definition').filter({ hasText: '$3,000.00' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Send Invoice' })).toBeVisible();
	});

	it('names its opener for what it changes, puts focus on the form heading and Cancel returns focus to the opener', async () => {
		await setup({ billing: partBilled, owed: { owedCents: 0, overdueCents: 0, openCount: 1, overdueCount: 0 } });
		const opener = page.getByRole('button', { name: 'Change when this Invoice is due and how much it bills' });
		await opener.click();

		const heading = page.getByRole('heading', { name: 'Change the amount and the due day' });
		await expect.element(heading).toBeVisible();
		await expect.poll(() => document.activeElement === heading.element()).toBe(true);

		await page.getByLabelText('Amount to bill (USD)').fill('100');
		await page.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(heading).not.toBeInTheDocument();
		await expect.poll(() => document.activeElement === opener.element()).toBe(true);

		await opener.click();
		await expect.element(page.getByLabelText('Amount to bill (USD)')).toHaveValue('3000.00');
	});

	it('closes the amount and due questions on Escape and returns focus to the opener', async () => {
		await setup({ billing: partBilled, owed: { owedCents: 0, overdueCents: 0, openCount: 1, overdueCount: 0 } });
		const opener = page.getByRole('button', { name: /^Change when this Invoice is due/ });
		await opener.click();
		await expect.element(page.getByLabelText('Amount to bill (USD)')).toBeVisible();

		await userEvent.keyboard('{Escape}');

		await expect.element(page.getByLabelText('Amount to bill (USD)')).not.toBeInTheDocument();
		await expect.poll(() => document.activeElement === opener.element()).toBe(true);
	});

	it('does not move the figures when the questions open', async () => {
		await setup({ billing: partBilled, owed: { owedCents: 0, overdueCents: 0, openCount: 1, overdueCount: 0 } });
		const figure = page.getByRole('term').filter({ hasText: 'Left to bill' });
		const before = figure.element().getBoundingClientRect().top;

		await page.getByRole('button', { name: /^Change when this Invoice is due/ }).click();

		expect(figure.element().getBoundingClientRect().top).toBe(before);
	});

	it('names only the due day for a reader who is not asked an amount', async () => {
		await setup({ canReadInvoiceMoney: false });

		await expect.element(page.getByRole('button', { name: 'Change when this Invoice is due', exact: true })).toBeVisible();
	});

	it('makes Create Invoice the one primary when nothing is owed, and Record payment the one primary when something is', async () => {
		await setup({ billing: partBilled, owed: { owedCents: 0, overdueCents: 0, openCount: 1, overdueCount: 0 } });
		expect(document.querySelectorAll('button.primary')).toHaveLength(1);
		expect(page.getByRole('button', { name: 'Send Invoice' }).element().classList.contains('primary')).toBe(true);
	});

	it('makes Create Invoice secondary while an Invoice is owed', async () => {
		await setup({
			invoices: [invoiceOpen],
			isOwnerOrAdmin: true,
			billing: partBilled,
			owed: { owedCents: 15_000, overdueCents: 0, openCount: 1, overdueCount: 0, nextDueOn: '2026-01-31' }
		});

		expect(page.getByRole('button', { name: 'Send Invoice' }).element().classList.contains('secondary')).toBe(true);
		expect(document.querySelectorAll('button.primary')).toHaveLength(1);
		expect(page.getByRole('button', { name: 'Record payment' }).element().classList.contains('primary')).toBe(true);
	});

	it('draws no Create Invoice in the cell for a Contract with nothing left to bill', async () => {
		await setup({
			billing: { priceCents: 15_000, billedCents: 15_000, unbilledCents: 0 },
			owed: { owedCents: 0, overdueCents: 0, openCount: 1, overdueCount: 0 }
		});

		await expect.element(page.getByRole('term').filter({ hasText: 'Left to bill' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: /^(Create|Send) Invoice$/ })).not.toBeInTheDocument();
	});

	it('asks the amount, filled in with what is not yet billed, and sends the figure typed', async () => {
		const { onCreate } = await setup({ billing: partBilled });
		await openChange();
		const amount = page.getByLabelText('Amount to bill (USD)');

		await expect.element(amount).toHaveValue('3000.00');
		await expect.element(page.getByText('Up to $3,000.00 is left to bill on this Contract.')).toBeVisible();
		await amount.fill('1250.50');
		await page.getByRole('button', { name: 'Send Invoice' }).click();

		expect(onCreate).toHaveBeenCalledWith(undefined, undefined, 125_050);
	});

	it('bills everything not yet billed when the amount is left as it is', async () => {
		const { onCreate } = await setup({ billing: partBilled });
		await openChange();

		await page.getByRole('button', { name: 'Send Invoice' }).click();

		expect(onCreate).toHaveBeenCalledWith(undefined, undefined, 300_000);
	});

	it.each([
		['', 'Enter an amount to bill greater than $0.00'],
		['0', 'Enter an amount to bill greater than $0.00'],
		['-5', 'Enter an amount to bill greater than $0.00'],
		['3000.01', 'Amount to bill must be $3,000.00 or less']
	])('refuses an amount of %j before sending anything', async (typed, message) => {
		const { onCreate } = await setup({ billing: partBilled });
		await openChange();

		await page.getByLabelText('Amount to bill (USD)').fill(typed);
		await page.getByRole('button', { name: 'Send Invoice' }).click();

		await expect.element(page.getByRole('link', { name: message })).toBeVisible();
		expect(onCreate).not.toHaveBeenCalled();
	});

	it('puts the BFF refusal of the amount on the field', async () => {
		const onCreate = vi
			.fn()
			.mockRejectedValue(new RefusalError('Refused.', { amountCents: 'Amount cannot be more than $10.00, what is left to bill' }));
		await setup({ billing: partBilled, onCreate });

		await page.getByRole('button', { name: 'Send Invoice' }).click();

		await expect
			.element(page.getByRole('link', { name: 'Amount cannot be more than $10.00, what is left to bill' }))
			.toBeVisible();
		await expect.element(page.getByLabelText('Amount to bill (USD)')).toBeVisible();
	});

	it('asks the amount on the first raise too, beside the billing mode', async () => {
		const { onCreate } = await setup({ billingMode: 'unset', billing: partBilled });
		await page.getByRole('button', { name: 'Create Invoice' }).click();

		await page.getByLabelText('By hand.').click();
		await openChange();
		await page.getByLabelText('Amount to bill (USD)').fill('500');
		await page.getByRole('button', { name: 'Send Invoice' }).click();

		expect(onCreate).toHaveBeenCalledWith('by_hand', undefined, 50_000);
	});

	it('asks a contractor no amount, and shows her no price', async () => {
		await setup({ canReadInvoiceMoney: false, billing: 'unset' });

		await expect.element(page.getByLabelText('Amount to bill (USD)')).not.toBeInTheDocument();
		await expect.element(page.getByText('Contract price')).not.toBeInTheDocument();
	});
});

describe('InvoiceSection.svelte stating the amount and the due day (#2832)', () => {
	const partBilled: ContractBilling = { priceCents: 450_000, billedCents: 150_000, unbilledCents: 300_000 };

	it('states the amount and the due day on one line and asks neither question', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-06-15T15:00:00Z'));
		await setupDue({ billing: partBilled });

		await expect.element(page.getByText(/^due Dec 10$/)).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Change' })).toHaveAttribute('aria-expanded', 'false');
		await expect.element(page.getByLabelText('Amount to bill (USD)')).not.toBeInTheDocument();
		await expect.element(page.getByText('When is this Invoice due?')).not.toBeInTheDocument();
	});

	it('opens the amount and the due question with Change, and closes them again', async () => {
		await setupDue({ billing: partBilled });

		await openChange();
		await expect.element(page.getByLabelText('Amount to bill (USD)')).toBeVisible();
		await expect.element(page.getByText('When is this Invoice due?')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Change' })).toHaveAttribute('aria-expanded', 'true');

		await openChange();
		await expect.element(page.getByLabelText('Amount to bill (USD)')).not.toBeInTheDocument();
	});

	it('drops what was typed when Change closes, and raises on the defaults', async () => {
		const { onCreate } = await setupDue({ billing: partBilled });

		await openChange();
		await page.getByLabelText('Amount to bill (USD)').fill('100');
		await page.getByLabelText('On a date.').click();
		await page.getByLabelText('Due on').fill('2026-11-20');
		await openChange();
		await page.getByRole('button', { name: 'Send Invoice' }).click();

		expect(onCreate).toHaveBeenCalledWith(undefined, undefined, undefined);
	});

	it('states the line on the first raise too, beside the billing mode', async () => {
		const { onCreate } = await setupDue({ billingMode: 'unset', billing: partBilled });
		await page.getByRole('button', { name: 'Create Invoice' }).click();

		await expect.element(page.getByText('$3,000.00, due Dec 10, 2026')).toBeVisible();
		await page.getByLabelText('By hand.').click();
		await page.getByRole('button', { name: 'Send Invoice' }).click();

		expect(onCreate).toHaveBeenCalledWith('by_hand', undefined, undefined);
	});

	it('opens the questions and shows the error summary when the BFF refuses the due day', async () => {
		const onCreate = vi.fn().mockRejectedValue(new RefusalError('Refused.', { dueOn: "Due day can't be before today" }));
		await setupDue({ onCreate });

		await page.getByRole('button', { name: 'Send Invoice' }).click();

		await expect.element(page.getByRole('heading', { name: 'There is a problem' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: "Due day can't be before today" })).toBeVisible();
		await expect.element(page.getByText('When is this Invoice due?')).toBeVisible();
	});

	it('opens the questions and shows the error summary when the BFF refuses the week', async () => {
		const onCreate = vi
			.fn()
			.mockRejectedValue(new RefusalError('Refused.', { gestationalWeek: 'Week of pregnancy needs a due date' }));
		await setupDue({ onCreate });

		await page.getByRole('button', { name: 'Send Invoice' }).click();

		await expect.element(page.getByRole('link', { name: 'Week of pregnancy needs a due date' })).toBeVisible();
		await expect.element(page.getByText('When is this Invoice due?')).toBeVisible();
	});

	it('shows a contractor the due day only', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-06-15T15:00:00Z'));
		const { onCreate } = await setupDue({ canReadInvoiceMoney: false, billing: 'unset' });

		await expect.element(page.getByText(/^due Dec 10$/)).toBeVisible();

		await openChange();
		await expect.element(page.getByLabelText('Amount to bill (USD)')).not.toBeInTheDocument();
		await expect.element(page.getByText('When is this Invoice due?')).toBeVisible();
		await page.getByRole('button', { name: 'Send Invoice' }).click();

		expect(onCreate).toHaveBeenCalledWith(undefined, undefined, undefined);
	});
});

const moreActs = (reference: string) => page.getByRole('button', { name: `More acts, ${reference}` });

describe('InvoiceSection.svelte Invoice cards and their menu (#3556)', () => {
	const closed = { isMenusOpened: false, isOwnerOrAdmin: true } as const;

	it('draws each Invoice as a card with its facts showing, and Record payment beside the menu', async () => {
		await setup({ ...closed, invoices: [invoiceOpen] });

		await expect.element(page.getByRole('button', { name: 'Record payment' })).toBeVisible();
		await expect.element(page.getByRole('term').filter({ hasText: 'Sent' })).toBeVisible();
		await expect.element(moreActs('STRIPE-in_1')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Details' })).not.toBeInTheDocument();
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

		await expect.element(page.getByText('Sent Jan 1 by Dee Whitlock')).toBeVisible();
	});

	it('says who voided an Invoice and the day, in the Practice’s zone, and nothing of it on an open one (#4462)', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-02-01T15:00:00Z'));
		await setup({
			...closed,
			practiceTimezone: 'America/New_York',
			invoices: [{ ...invoiceOpen, id: 'inv-9', status: 'void', voided: { at: '2026-01-10T02:00:00Z', by: 'Dee Whitlock' } }, invoiceOpen]
		});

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

		await expect.element(page.getByRole('term').filter({ hasText: 'Refunded' })).toBeVisible();
		await expect.element(page.getByText('Check 2041')).toBeVisible();
	});

	it('names how a paid Invoice was paid: Card for Stripe, the method by hand', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-02-01T15:00:00Z'));
		await setup({
			...closed,
			invoices: [invoicePaidByCard, { ...invoicePaidByHand, activePaymentMethod: 'check' }]
		});

		await expect.element(page.getByText('Paid Jan 5, card')).toBeVisible();
		await expect.element(page.getByText('Paid Jan 6, check')).toBeVisible();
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

		await moreActs('STRIPE-in_2').click();
		await page.getByRole('button', { name: 'Refund payment' }).click();

		await expect.element(page.getByText('The money goes back to Camille Boyd. The Invoice stays paid.')).toBeVisible();
		expect(page.getByRole('heading', { name: /^Refund a payment of/ }).all()).toHaveLength(0);
	});

	it('says what a reversal means under the Reverse drawer’s heading', async () => {
		await setup({ ...closed, invoices: [invoicePaidByHand] });

		await moreActs('INV-0003').click();
		await page.getByRole('button', { name: 'Reverse payment' }).click();

		await expect
			.element(page.getByText('Use this when the money never arrived, like a check that bounced. The Client owes this Invoice again.'))
			.toBeVisible();
	});

	it('draws no acts and no menu for someone who may not make them, only the facts', async () => {
		await setup({ isMenusOpened: false, isOwnerOrAdmin: false, invoices: [invoiceOpen] });

		await expect.element(page.getByRole('term').filter({ hasText: 'Sent' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Record payment' })).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: /More acts/ })).not.toBeInTheDocument();
	});
});

describe('InvoiceSection.svelte when everything is billed (#2829)', () => {
	const nothingLeft = 'All of this Contract is billed, so there is nothing left to invoice.';

	it('says so and offers no Create Invoice', async () => {
		await setup({
			billing: { priceCents: 15_000, billedCents: 15_000, unbilledCents: 0 },
			owed: { owedCents: 0, overdueCents: 0, openCount: 1, overdueCount: 0 }
		});

		// The figures say it; no Notice says it again (#2755).
		await expect.element(page.getByText('$0.00', { exact: true }).last()).toBeVisible();
		expect(page.getByText(nothingLeft).elements()).toHaveLength(0);
		await expect.element(page.getByRole('button', { name: /^(Create|Send) Invoice$/ })).not.toBeInTheDocument();
	});

	it('says nothing to a contractor, and offers her no Create Invoice', async () => {
		await setup({ canReadInvoiceMoney: false, hasUnbilled: false, billing: 'unset' });

		expect(page.getByText(nothingLeft).elements()).toHaveLength(0);
		await expect.element(page.getByRole('button', { name: /^(Create|Send) Invoice$/ })).not.toBeInTheDocument();
	});

	it('offers Create Invoice, with no amount question, while the figures are still loading', async () => {
		await setup({ billing: 'unset' });

		await expect.element(page.getByRole('button', { name: 'Send Invoice' })).toBeVisible();
		await expect.element(page.getByLabelText('Amount to bill (USD)')).not.toBeInTheDocument();
	});
});

describe('An Invoice filled in from the hours worked (#4285)', () => {
	const covered = { visitId: 'v1', kind: 'daytime' as const, minutes: 240 };
	const worked: InvoiceHours = {
		visits: [{ ...covered, day: '2025-12-03', doulaName: 'Priya Raman' }],
		missing: [],
		totals: [{ kind: 'daytime', minutes: 240, overMinutes: 0, amountCents: 14_000 }],
		hoursCents: 14_000,
		amountCents: 14_000,
		unbilledCents: 15_000
	};
	const create = page.getByRole('button', { name: 'Send Invoice' });
	const open = page.getByRole('button', { name: 'Bill hours worked' });
	const amount = page.getByLabelText('Amount to bill (USD)');

	const openDays = () => page.getByRole('button', { name: 'Change' }).click();

	async function setupHours(options: SetupOptions = {}) {
		const onLoadHours = options.onLoadHours ?? vi.fn().mockResolvedValue(worked);
		const callbacks = await setup({ isSoldByTheHour: true, isOwnerOrAdmin: true, ...options, onLoadHours });
		await open.click();
		return { ...callbacks, onLoadHours };
	}

	it('opens by itself for a reader who came to raise an Invoice (#4728)', async () => {
		await setup({ isSoldByTheHour: true, isOwnerOrAdmin: true, isRaising: true, onLoadHours: vi.fn().mockResolvedValue(worked) });

		await expect.element(page.getByRole('heading', { name: 'Bill hours worked' })).toHaveFocus();
		await expect.element(amount).toHaveValue('140.00');
	});

	it('is not offered on a Contract with one price', async () => {
		await setup({ isOwnerOrAdmin: true });

		expect(open.elements()).toHaveLength(0);
	});

	it('fills in the amount from the hours, and sends the Visits on screen', async () => {
		const { onCreate } = await setupHours();

		await expect.element(page.getByRole('heading', { name: 'Bill hours worked' })).toHaveFocus();
		await expect.element(page.getByText('4 hours, daytime')).toBeVisible();
		await expect.element(amount).toHaveValue('140.00');
		await create.click();

		expect(onCreate).toHaveBeenCalledWith(undefined, undefined, 14_000, { from: undefined, to: undefined, visits: [covered] });
		await expect.element(page.getByText('Invoice sent to the Client by email.')).toHaveFocus();
		await expect.element(open).toBeVisible();
	});

	it('bills the amount typed over the one filled in', async () => {
		const { onCreate } = await setupHours();

		await amount.fill('100');
		await create.click();

		expect(vi.mocked(onCreate).mock.calls[0]?.[2]).toBe(10_000);
	});

	it('shows the hours of the days picked, and drops an amount typed before', async () => {
		const { onLoadHours } = await setupHours();
		await amount.fill('100');

		await openDays();
		await page.getByLabelText('From').fill('2025-12-01');
		await page.getByLabelText('To', { exact: true }).fill('2025-12-07');
		await page.getByRole('button', { name: 'Show hours' }).click();

		expect(onLoadHours).toHaveBeenLastCalledWith({ from: '2025-12-01', to: '2025-12-07' });
		await expect.element(amount).toHaveValue('140.00');
	});

	it('opens on the hours, with the days one press away (#4761)', async () => {
		await setupHours();

		await expect.element(page.getByText('All not billed yet')).toBeVisible();
		expect(page.getByLabelText('From').elements()).toHaveLength(0);
		expect(page.getByRole('button', { name: 'Show hours' }).elements()).toHaveLength(0);
	});

	it.each([
		['2025-12-01', '2025-12-07', 'Dec 1, 2025 to Dec 7, 2025'],
		['2025-12-01', '', 'From Dec 1, 2025'],
		['', '2025-12-07', 'Up to Dec 7, 2025']
	])('says which days the hours are for: %s to %s', async (from, to, words) => {
		await setupHours();
		await openDays();

		await page.getByLabelText('From').fill(from);
		await page.getByLabelText('To', { exact: true }).fill(to);
		await page.getByRole('button', { name: 'Show hours' }).click();

		await expect.element(page.getByText(words)).toBeVisible();
	});

	it('drops days typed and not shown when Change closes them', async () => {
		const { onCreate } = await setupHours();
		await openDays();
		await page.getByLabelText('From').fill('2025-12-01');

		await openDays();
		await create.click();

		expect(vi.mocked(onCreate).mock.calls[0]?.[3]).toMatchObject({ from: undefined, to: undefined });
	});

	it('shows the new hours before it bills days nobody has seen', async () => {
		const { onCreate, onLoadHours } = await setupHours();

		await openDays();
		await page.getByLabelText('From').fill('2025-12-01');
		await create.click();

		await expect.element(page.getByRole('link', { name: 'The dates changed. Check the hours and send the Invoice again.' })).toBeVisible();
		expect(onLoadHours).toHaveBeenCalledTimes(2);
		expect(onCreate).not.toHaveBeenCalled();
	});

	it('says what is wrong with the days, and bills nothing', async () => {
		const onLoadHours = vi
			.fn()
			.mockResolvedValueOnce(worked)
			.mockRejectedValue(new RefusalError('x', { from: 'Bad first day', to: 'Bad last day' }));
		const { onCreate } = await setupHours({ onLoadHours });

		await openDays();
		await page.getByLabelText('From').fill('2025-12-09');
		await create.click();

		await expect.element(page.getByRole('link', { name: 'Bad first day' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Bad last day' })).toBeVisible();
		expect(onCreate).not.toHaveBeenCalled();
	});

	it('reads the hours again when they changed while the form was open', async () => {
		const onCreate = vi.fn().mockRejectedValue(new RefusalError('The hours changed.', undefined, 409, 'HOURS_CHANGED'));
		const onLoadHours = vi.fn().mockResolvedValueOnce(worked).mockResolvedValue({ ...worked, amountCents: 7000, hoursCents: 7000 });
		await setupHours({ onCreate, onLoadHours });

		await create.click();

		await expect.element(page.getByText('The hours changed.')).toBeVisible();
		await expect.element(amount).toHaveValue('70.00');
	});

	it('offers no Invoice where there are no hours, and Cancel gives focus back', async () => {
		await setupHours({
			onLoadHours: vi.fn().mockResolvedValue({ visits: [], missing: [], totals: [], hoursCents: 0, amountCents: 0, unbilledCents: 15_000 })
		});

		await expect.element(page.getByRole('heading', { name: 'No hours to bill' })).toBeVisible();
		expect(create.elements()).toHaveLength(0);
		await page.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(open).toHaveFocus();
	});

	it('says the hours could not be read', async () => {
		await setupHours({ onLoadHours: vi.fn().mockRejectedValue(new Error('down')) });

		await expect.element(page.getByText('down')).toBeVisible();
		expect(create.elements()).toHaveLength(0);
	});

	it('asks how the Practice bills on the first Invoice', async () => {
		const { onCreate } = await setupHours({ billingMode: 'unset' });

		await page.getByRole('radio', { name: 'By hand' }).click();
		await create.click();

		expect(vi.mocked(onCreate).mock.calls[0]?.[0]).toBe('by_hand');
	});

	it('gives a contractor the hours and asks for no amount', async () => {
		const { visits, missing } = worked;
		const { onCreate } = await setupHours({
			canReadInvoiceMoney: false,
			billing: 'unset',
			isOwnerOrAdmin: false,
			onLoadHours: vi.fn().mockResolvedValue({ visits, missing, totals: [{ kind: 'daytime', minutes: 240, overMinutes: 0 }] })
		});

		await expect.element(page.getByText('4 hours, daytime')).toBeVisible();
		expect(amount.elements()).toHaveLength(0);
		await create.click();

		expect(onCreate).toHaveBeenCalledWith(undefined, undefined, undefined, { from: undefined, to: undefined, visits: [covered] });
	});

	it('names on an Invoice the Visits it covers, and what the hours came to where the amount differs', async () => {
		await setup({ isOwnerOrAdmin: true, invoices: [{ ...invoiceOpen, hoursCents: 16_000, visits: worked.visits }] });

		await expect.element(page.getByText('Hours came to $160.00')).toBeVisible();
		await page.getByText('1 Visit, 4 hours').click();
		await expect.element(page.getByText('4 hours, daytime')).toBeVisible();
	});

	it("names the Visits on a contractor's Invoice", async () => {
		await setup({
			canReadInvoiceMoney: false,
			contractorInvoices: [
				{ id: 'i1', status: 'open', raisedOn: '2025-12-04', dueOn: '2026-01-03', daysOverdue: 0, paymentProcessing: false, visits: worked.visits }
			]
		});

		await page.getByText('1 Visit, 4 hours').click();
		await expect.element(page.getByText('4 hours, daytime')).toBeVisible();
	});
});

describe('a reminder about an unpaid Invoice (#3299)', () => {
	const remindable: Invoice = { ...invoiceOpen, canRemind: true };

	it('goes to the Client and says so', async () => {
		const { onRemind } = await setup({ invoices: [remindable], isOwnerOrAdmin: true, clientName: 'Amara Osei' });

		await page.getByRole('button', { name: 'Send a reminder' }).click();

		await expect.element(page.getByRole('status').getByText('Reminder on its way to Amara Osei.')).toBeVisible();
		expect(onRemind).toHaveBeenCalledExactlyOnceWith(remindable.id);
	});

	it.each([
		{ why: 'refused', error: new Error('This Client was already emailed about an Invoice today.'), said: 'This Client was already emailed about an Invoice today.' },
		{ why: 'sent with no connection', error: new TypeError('Failed to fetch'), said: CONNECTION_PROBLEM }
	])('says why on the Invoice when it is $why', async ({ error, said }) => {
		await setup({ invoices: [remindable, { ...invoiceOpen, id: 'inv-9' }], isOwnerOrAdmin: true, onRemind: vi.fn().mockRejectedValue(error) });

		await page.getByRole('button', { name: 'Send a reminder' }).click();

		await expect.element(page.getByRole('alert').getByText(said)).toBeVisible();
	});

	it.each([
		{ why: 'the BFF would refuse one', invoice: invoiceOpen, isOwnerOrAdmin: true },
		{ why: 'the reader is a Doula', invoice: remindable, isOwnerOrAdmin: false }
	])('is not offered where $why', async ({ invoice, isOwnerOrAdmin }) => {
		await setup({ invoices: [invoice], isOwnerOrAdmin });

		await expect.element(page.getByText(/^Due /)).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Send a reminder' })).not.toBeInTheDocument();
	});
});
