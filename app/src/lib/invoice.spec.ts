import { describe, expect, it, vi } from 'vitest';
import {
	billableContractStatus,
	cardPaymentsRefusal,
	cardPaymentsWait,
	billingAfterRaising,
	createInvoice,
	formatAmount,
	invoiceRefundedLine,
	invoiceRowStatusLabel,
	invoiceRowStatusVariant,
	invoiceRowStatusIcon,
	invoiceMoneyState,
	invoicesResultSummary,
	invoiceStateBadge,
	invoiceStatusLabel,
	invoiceStatusVariant,
	loadBillingMode,
	loadMedicaidBlock,
	loadContractorInvoices,
	loadInvoices,
	loadPracticeInvoices,
	practiceInvoicesPath,
	recordPayment,
	refundPayment,
	reversePayment,
	setBillingMode,
	termsDueDay,
	unbillableContractMessage,
	weekOfPregnancyDay,
	voidInvoice,
	writeOffInvoice
} from './invoice.js';
import { RefusalError } from './formErrors.js';
import { jsonResponse } from './testResponse.js';

describe('loadInvoices', () => {
	it('fetches the practice+engagement invoices path and returns the decoded items', async () => {
		const invoice = {
			id: 'inv-1',
			contractId: 'contract-1',
			status: 'open',
			amountCents: 15_000,
			currency: 'usd',
			createdAt: '2026-01-01T00:00:00Z'
		};
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [invoice], hasMore: false }));

		const result = await loadInvoices(fetcher, 'practice-1', 'eng-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-1/contract/invoices');
		expect(result).toEqual({ invoices: [invoice], billing: undefined });
	});

	it('returns an empty list when the response has none yet (no Contract required to list)', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [], hasMore: false }));

		const result = await loadInvoices(fetcher, 'practice-1', 'eng-1');

		expect(result).toEqual({ invoices: [], billing: undefined });
	});

	it('returns what the Contract has billed and what is left (#2829)', async () => {
		const contractBilling = { priceCents: 150_000, billedCents: 50_000, unbilledCents: 100_000 };
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [], hasMore: false, contractBilling }));

		const result = await loadInvoices(fetcher, 'practice-1', 'eng-1');

		expect(result.billing).toEqual(contractBilling);
	});

	it('throws with the response body text on a 404 (unlike loadContract, this always means a real error)', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('engagement not found', 404));

		await expect(loadInvoices(fetcher, 'practice-1', 'eng-1')).rejects.toThrow('engagement not found');
	});

	it('throws with the response body text on any other non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('server error', 500));

		await expect(loadInvoices(fetcher, 'practice-1', 'eng-1')).rejects.toThrow('server error');
	});
});

describe('loadContractorInvoices (#2094)', () => {
	it('reads the same path and returns her money-free rows', async () => {
		const row = { id: 'inv-1', status: 'open', raisedOn: '2026-10-01', dueOn: '2026-10-31', daysOverdue: 0 };
		const fetcher = vi
			.fn()
			.mockResolvedValue(
				jsonResponse({ items: [row], hasMore: false, hasUnbilled: true, openCount: 3, overdueCount: 1, nextDueOn: '2026-12-01' })
			);

		const result = await loadContractorInvoices(fetcher, 'practice-1', 'eng-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-1/contract/invoices');
		expect(result).toEqual({
			invoices: [row],
			hasUnbilled: true,
			open: { openCount: 3, overdueCount: 1, nextDueOn: '2026-12-01' }
		});
	});

	it('throws with the response body text on a non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('engagement not found', 404));

		await expect(loadContractorInvoices(fetcher, 'practice-1', 'eng-1')).rejects.toThrow('engagement not found');
	});
});

describe('loadPracticeInvoices with a search (#2746, #1829)', () => {
	it('sends the search, the view and the cursor in a POST body, never in the address', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [], hasMore: false }));

		await loadPracticeInvoices(fetcher, 'practice-1', 'cursor-1', 'overdue', 'Quinn Harper');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/invoices/list', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ view: 'overdue', search: 'Quinn Harper', cursor: 'cursor-1' })
		});
	});

	it('sends an empty cursor for the first page', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [], hasMore: false }));

		await loadPracticeInvoices(fetcher, 'practice-1', undefined, 'all', '0012');

		expect(JSON.parse((fetcher.mock.calls[0]![1] as RequestInit).body as string)).toEqual({ view: 'all', search: '0012', cursor: '' });
	});
});

describe('invoiceMoneyState (DESIGN.md, "Money is said once")', () => {
	it('says one Invoice alike on both lists: its word, with the badge it takes', () => {
		expect(invoiceMoneyState({ status: 'open', daysOverdue: 12 })).toEqual({ word: '12 days overdue', variant: 'error' });
		expect(invoiceMoneyState({ status: 'paid', daysOverdue: 0 })).toEqual({ word: 'paid', variant: undefined });
		expect(invoiceMoneyState({ status: 'paid', daysOverdue: 0, refundedCents: 0 })).toEqual({ word: 'paid', variant: undefined });
	});

	it('says a partly refunded Invoice was paid and how much went back, as plain words', () => {
		expect(invoiceMoneyState({ status: 'paid', daysOverdue: 0, refundedCents: 30_000 })).toEqual({
			word: 'paid, $300.00 refunded',
			refund: '$300.00 refunded'
		});
	});

	it('says a payment on its way before a refund', () => {
		expect(invoiceMoneyState({ status: 'paid', daysOverdue: 0, paymentProcessing: true, refundedCents: 30_000 }).word).toBe('payment on its way');
	});
});

describe('invoiceStateBadge (DESIGN.md, "Money is said once")', () => {
	it('gives owed no badge, and overdue and written off the red one, as the Engagement does', () => {
		expect(invoiceStateBadge({ status: 'open', daysOverdue: 0 })).toBeUndefined();
		expect(invoiceStateBadge({ status: 'open', daysOverdue: 4 })).toBe('error');
		expect(invoiceStateBadge({ status: 'uncollectible', daysOverdue: 0 })).toBe('error');
	});

	it('gives every other state a plain word, a payment on its way among them', () => {
		for (const status of ['paid', 'void']) {
			expect(invoiceStateBadge({ status, daysOverdue: 0 })).toBeUndefined();
		}
		expect(invoiceStateBadge({ status: 'open', daysOverdue: 4, paymentProcessing: true })).toBeUndefined();
	});
});

describe('invoicesResultSummary with a search (#2746)', () => {
	const counts = { invoiceCount: 35, outstandingCount: 17, overdueCount: 7 };

	it('says the words looked for, and no "of how many", since the counts are the book', () => {
		expect(invoicesResultSummary('all', 30, true, counts, '0012')).toBe('Showing the first 30 Invoices matching "0012", newest first.');
		expect(invoicesResultSummary('unpaid', 2, false, counts, 'Quinn')).toBe(
			'Showing 2 unpaid Invoices matching "Quinn", earliest payment due first.'
		);
		expect(invoicesResultSummary('overdue', 1, false, counts, 'Quinn')).toBe('Showing 1 overdue Invoice matching "Quinn", longest overdue first.');
	});

	it('says when nothing matched', () => {
		expect(invoicesResultSummary('all', 0, false, counts, 'Zelda')).toBe('No Invoice matches "Zelda".');
		expect(invoicesResultSummary('overdue', 0, false, counts, 'Zelda')).toBe('No overdue Invoice matches "Zelda".');
	});
});

describe('invoiceRowStatusLabel and invoiceRowStatusVariant (#2094, #2122)', () => {
	it('reads Overdue, as an error a step past Owed, once the BFF counts an Invoice late', () => {
		const late = { status: 'open', daysOverdue: 3 };

		expect(invoiceRowStatusLabel(late)).toBe('Overdue');
		expect(invoiceRowStatusVariant(late)).toBe('error');
	});

	it('reads every other status as everyone reads it', () => {
		const paid = { status: 'paid', daysOverdue: 0 };

		expect(invoiceRowStatusLabel(paid)).toBe('Paid');
		expect(invoiceRowStatusVariant(paid)).toBe('success');
		expect(invoiceRowStatusLabel({ status: 'open', daysOverdue: 0 })).toBe('Owed');
	});

	it('says how much of a paid Invoice went back, and nothing for any other Invoice', () => {
		const refunded = { status: 'paid', daysOverdue: 0, refundedCents: 20_000 };

		expect(invoiceRefundedLine(refunded)).toBe('$200.00 refunded');
		expect(invoiceRefundedLine({ ...refunded, refundedCents: 0 })).toBeUndefined();
		expect(invoiceRefundedLine({ status: 'paid', daysOverdue: 0 })).toBeUndefined();
		expect(invoiceRefundedLine({ ...refunded, paymentProcessing: true })).toBeUndefined();
		expect(invoiceRefundedLine({ ...refunded, status: 'open' })).toBeUndefined();
	});

	// #2225: she has paid and the money is coming, so it is neither Owed
	// nor Overdue -- the BFF says a payment is on its way, and that wins.
	it('reads Payment on its way, as information, while a payment settles, even past its due day', () => {
		for (const daysOverdue of [0, 3]) {
			const settling = { status: 'open', daysOverdue, paymentProcessing: true };

			expect(invoiceRowStatusLabel(settling)).toBe('Payment on its way');
			expect(invoiceRowStatusVariant(settling)).toBe('accent');
		}
	});
});

describe('invoiceRowStatusIcon (#2891)', () => {
	it('gives Owed the receipt, so it is told from Void by more than the word', () => {
		expect(invoiceRowStatusIcon({ status: 'open', daysOverdue: 0 })).toBe('receipt');
	});

	it('leaves every other state on its variant icon', () => {
		expect(invoiceRowStatusIcon({ status: 'open', daysOverdue: 3 })).toBeUndefined();
		expect(invoiceRowStatusIcon({ status: 'open', daysOverdue: 0, paymentProcessing: true })).toBeUndefined();
		expect(invoiceRowStatusIcon({ status: 'void', daysOverdue: 0 })).toBeUndefined();
		expect(invoiceRowStatusIcon({ status: 'paid', daysOverdue: 0 })).toBeUndefined();
	});
});

describe('createInvoice', () => {
	// #947: the amount is derived from the Contract on the BFF side, so
	// this call never sends one -- there is nothing left to assert about
	// an amount reaching the wire.
	it('POSTs with no amount and returns the created invoice', async () => {
		const invoice = {
			id: 'inv-1',
			contractId: 'contract-1',
			status: 'open',
			amountCents: 15_000,
			currency: 'usd',
			createdAt: '2026-01-01T00:00:00Z'
		};
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(invoice));

		const result = await createInvoice(fetcher, 'practice-1', 'eng-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-1/contract/invoices', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({})
		});
		expect(result).toEqual(invoice);
	});

	// #270: Clients cannot pay this Practice is a standing fact the caller
	// reads before ever calling createInvoice, so a refusal reaching this
	// function is always thrown like any other non-2xx response.
	it('throws with the response body text when Clients cannot pay this Practice', async () => {
		const fetcher = vi.fn().mockResolvedValue(
			jsonResponse('Clients cannot pay this Practice by card yet. A Practice Owner has to connect Stripe.', 409)
		);

		await expect(createInvoice(fetcher, 'practice-1', 'eng-1')).rejects.toThrow(
			'Clients cannot pay this Practice by card yet. A Practice Owner has to connect Stripe.'
		);
	});

	it('throws with the response body text on a non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('engagement not found', 404));

		await expect(createInvoice(fetcher, 'practice-1', 'eng-1')).rejects.toThrow('engagement not found');
	});

	// #1775: InvoiceSection reads details.billingMode onto the billing-mode
	// question, so this has to throw a RefusalError that keeps the map.
	it('throws a RefusalError carrying the refused field when no billing mode is chosen', async () => {
		const fetcher = vi.fn().mockResolvedValue(
			jsonResponse(
				{
					code: 'FAILED_PRECONDITION',
					message: 'This Practice has not chosen how it bills Clients yet.',
					details: { billingMode: 'Select how this Practice bills Clients' }
				},
				422
			)
		);

		const rejection = createInvoice(fetcher, 'practice-1', 'eng-1');

		await expect(rejection).rejects.toBeInstanceOf(RefusalError);
		await expect(rejection).rejects.toMatchObject({
			details: { billingMode: 'Select how this Practice bills Clients' }
		});
	});

	it('carries billingMode when the caller supplies it (the inline "ask once")', async () => {
		const invoice = {
			id: 'inv-1',
			contractId: 'contract-1',
			status: 'open',
			amountCents: 15_000,
			currency: 'usd',
			createdAt: '2026-01-01T00:00:00Z',
			reference: 'INV-0001',
			billingMode: 'by_hand'
		};
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(invoice));

		await createInvoice(fetcher, 'practice-1', 'eng-1', 'by_hand');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-1/contract/invoices', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ billingMode: 'by_hand' })
		});
	});

	it('sends the amount a person chose, in cents (#2829)', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({}));

		await createInvoice(fetcher, 'practice-1', 'eng-1', undefined, undefined, 50_000);

		expect(fetcher.mock.calls[0]![1].body).toBe(JSON.stringify({ amountCents: 50_000 }));
	});

	it('sends the due day a person chose beside the rest (#2828)', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({}));

		await createInvoice(fetcher, 'practice-1', 'eng-1', undefined, { gestationalWeek: 37 });

		expect(fetcher.mock.calls[0]![1].body).toBe(JSON.stringify({ gestationalWeek: 37 }));
	});
});

describe('billingAfterRaising (#2829)', () => {
	it('moves the amount from what is left to what is billed', () => {
		const billing = { priceCents: 150_000, billedCents: 0, unbilledCents: 150_000 };

		expect(billingAfterRaising(billing, 50_000)).toEqual({
			priceCents: 150_000,
			billedCents: 50_000,
			unbilledCents: 100_000
		});
	});

	it('never reads less than nothing left', () => {
		const billing = { priceCents: 100, billedCents: 90, unbilledCents: 10 };

		expect(billingAfterRaising(billing, 20).unbilledCents).toBe(0);
	});
});

describe('the days an Invoice can fall due on (#2828)', () => {
	it('counts payment terms as 24-hour days read in the Practice zone', () => {
		const now = new Date('2026-11-10T03:00:00Z');

		expect(termsDueDay('America/New_York', now, 30)).toBe('2026-12-09');
		expect(termsDueDay('UTC', now, 30)).toBe('2026-12-10');
	});

	it('counts a week of pregnancy back from the due date, week 40 being the due date', () => {
		expect(weekOfPregnancyDay('2026-12-20', 40)).toBe('2026-12-20');
		expect(weekOfPregnancyDay('2026-12-20', 37)).toBe('2026-11-29');
		expect(weekOfPregnancyDay('2026-12-20', 42)).toBe('2027-01-03');
	});
});

// #2200: who reads "Clients cannot pay by card" decides what it asks of
// her. The Owner connects Stripe; an Admin can reach Getting paid, where
// she can ask the Owners; anyone else is told who can.
describe('cardPaymentsWait and cardPaymentsRefusal', () => {
	const owner = { isOwner: true, isOwnerOrAdmin: true };
	const admin = { isOwner: false, isOwnerOrAdmin: true };
	const doula = { isOwner: false, isOwnerOrAdmin: false };

	it('asks the Owner to connect Stripe on Getting paid', () => {
		expect(cardPaymentsWait(owner)).toEqual({
			message: 'Clients cannot pay you by card yet. To take card payments, connect Stripe.',
			linkLabel: 'Connect Stripe on Getting paid'
		});
		expect(cardPaymentsRefusal(owner)).toBe('Connect Stripe on Getting paid before Clients can pay by card');
	});

	it('tells an Admin who connects it, and sends her to Getting paid', () => {
		expect(cardPaymentsWait(admin)).toEqual({
			message: 'Clients cannot pay this Practice by card yet. A Practice Owner has to connect Stripe.',
			linkLabel: 'Go to Getting paid'
		});
		expect(cardPaymentsRefusal(admin)).toBe(
			'A Practice Owner has to connect Stripe on Getting paid before Clients can pay by card'
		);
	});

	it('tells anyone else who connects it, with nowhere to go', () => {
		expect(cardPaymentsWait(doula)).toEqual({
			message: 'Clients cannot pay this Practice by card yet. A Practice Owner has to connect Stripe.'
		});
		expect(cardPaymentsRefusal(doula)).toBe('A Practice Owner has to connect Stripe before Clients can pay by card');
	});
});

describe('loadBillingMode', () => {
	it('returns the chosen mode', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ billingMode: 'stripe' }));

		const result = await loadBillingMode(fetcher, 'practice-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/payments/billing-mode');
		expect(result).toBe('stripe');
	});

	it('returns undefined when the Practice has never chosen one', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({}));

		const result = await loadBillingMode(fetcher, 'practice-1');

		expect(result).toBeUndefined();
	});

	it('throws with the response body text on a non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('internal error', 500));

		await expect(loadBillingMode(fetcher, 'practice-1')).rejects.toThrow('internal error');
	});
});

describe('loadMedicaidBlock', () => {
	it('reads the block for the Engagement', async () => {
		const block = { blocked: true, canOverride: false, notCovered: ['Childcare'] };
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(block));

		const result = await loadMedicaidBlock(fetcher, 'practice-1', 'eng-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-1/contract/invoices/medicaid-block');
		expect(result).toEqual(block);
	});

	it('throws with the response body text on a non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('internal error', 500));

		await expect(loadMedicaidBlock(fetcher, 'practice-1', 'eng-1')).rejects.toThrow('internal error');
	});
});

describe('setBillingMode', () => {
	it('PUTs the new mode and returns it', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ billingMode: 'by_hand' }));

		const result = await setBillingMode(fetcher, 'practice-1', 'by_hand');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/payments/billing-mode', {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ billingMode: 'by_hand' })
		});
		expect(result).toBe('by_hand');
	});

	it('throws with the response body text when a non-Owner is refused', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('only a Practice Owner can do that', 403));

		await expect(setBillingMode(fetcher, 'practice-1', 'by_hand')).rejects.toThrow(
			'only a Practice Owner can do that'
		);
	});
});

describe('recordPayment', () => {
	it('POSTs the payment details and returns the recorded Payment', async () => {
		const payment = {
			id: 'pay-1',
			invoiceId: 'inv-1',
			amountCents: 15_000,
			method: 'check',
			note: 'check #204',
			paidAt: '2026-01-01T00:00:00Z',
			createdAt: '2026-01-01T00:00:00Z'
		};
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(payment));

		const result = await recordPayment(fetcher, 'practice-1', 'inv-1', {
			method: 'check',
			note: 'check #204',
			paidOn: '2026-01-01'
		});

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/invoices/inv-1/payments', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ method: 'check', note: 'check #204', paidOn: '2026-01-01' })
		});
		expect(result).toEqual(payment);
	});

	it('throws with the response body text when the Invoice is not open', async () => {
		const fetcher = vi.fn().mockResolvedValue(
			jsonResponse('This Invoice is not open, so nothing can be recorded or changed against it.', 409)
		);

		await expect(
			recordPayment(fetcher, 'practice-1', 'inv-1', { method: 'cash', paidOn: '2026-01-01' })
		).rejects.toThrow('This Invoice is not open, so nothing can be recorded or changed against it.');
	});

	// #1038: InvoiceSection reads a field refusal off RefusalError.details,
	// so this has to throw that type rather than a plain Error, or the
	// details map PostManualPaymentHandler sends (#1037) never reaches it.
	it('throws a RefusalError carrying the refused field, per PostManualPaymentHandler\'s details map', async () => {
		const fetcher = vi.fn().mockResolvedValue(
			jsonResponse(
				{
					code: 'INVALID_ARGUMENT',
					message: 'note is required when method is "other"',
					details: { note: 'Enter a note for "Other"' }
				},
				400
			)
		);

		const rejection = recordPayment(fetcher, 'practice-1', 'inv-1', { method: 'other', paidOn: '2026-01-01' });

		await expect(rejection).rejects.toBeInstanceOf(RefusalError);
		await expect(rejection).rejects.toMatchObject({ details: { note: 'Enter a note for "Other"' } });
	});
});

describe('refundPayment', () => {
	it('POSTs the amount, method, and note to the refund action and returns the Refund', async () => {
		const refund = {
			id: 'pay-3',
			invoiceId: 'inv-1',
			kind: 'refund',
			amountCents: -5000,
			method: 'check',
			targetPaymentId: 'pay-1',
			paidAt: '2026-01-02T00:00:00Z',
			createdAt: '2026-01-02T00:00:00Z'
		};
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(refund));

		const result = await refundPayment(fetcher, 'practice-1', 'inv-1', 'pay-1', { amountCents: 5000, method: 'check' });

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/invoices/inv-1/payments/pay-1/refund', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ amountCents: 5000, method: 'check' })
		});
		expect(result).toEqual(refund);
	});

	it('throws a RefusalError carrying the refused field', async () => {
		const fetcher = vi.fn().mockResolvedValue(
			jsonResponse(
				{
					code: 'invalid_argument',
					message: 'amountCents must be greater than zero',
					details: { amountCents: 'Enter an amount to refund greater than $0.00' }
				},
				400
			)
		);

		const rejection = refundPayment(fetcher, 'practice-1', 'inv-1', 'pay-1', { amountCents: 0 });

		await expect(rejection).rejects.toBeInstanceOf(RefusalError);
		await expect(rejection).rejects.toMatchObject({
			details: { amountCents: 'Enter an amount to refund greater than $0.00' }
		});
	});
});

describe('reversePayment', () => {
	it('POSTs the reason to the reverse action and returns the reversal Payment', async () => {
		const reversal = {
			id: 'pay-2',
			invoiceId: 'inv-1',
			amountCents: -15_000,
			targetPaymentId: 'pay-1',
			reason: 'logged against the wrong invoice',
			paidAt: '2026-01-02T00:00:00Z',
			createdAt: '2026-01-02T00:00:00Z'
		};
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(reversal));

		const result = await reversePayment(
			fetcher,
			'practice-1',
			'inv-1',
			'pay-1',
			'logged against the wrong invoice'
		);

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/invoices/inv-1/payments/pay-1/reverse', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ reason: 'logged against the wrong invoice' })
		});
		expect(result).toEqual(reversal);
	});

	it('throws with the response body text when the Invoice is not paid', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(jsonResponse('This Invoice is not paid, so there is nothing to reverse.', 409));

		await expect(reversePayment(fetcher, 'practice-1', 'inv-1', 'pay-1', 'reason')).rejects.toThrow(
			'This Invoice is not paid, so there is nothing to reverse.'
		);
	});

	// #1038: matches recordPayment's own RefusalError test above --
	// PostReversePaymentHandler's blank-reason refusal carries a `reason`
	// details entry (#945), and InvoiceSection needs it to reach the
	// Reason field rather than the untargeted summary.
	it('throws a RefusalError carrying the refused field, per PostReversePaymentHandler\'s details map', async () => {
		const fetcher = vi.fn().mockResolvedValue(
			jsonResponse(
				{
					code: 'INVALID_ARGUMENT',
					message: 'reason cannot be blank',
					details: { reason: 'Enter a reason for reversing this payment' }
				},
				400
			)
		);

		const rejection = reversePayment(fetcher, 'practice-1', 'inv-1', 'pay-1', '');

		await expect(rejection).rejects.toBeInstanceOf(RefusalError);
		await expect(rejection).rejects.toMatchObject({
			details: { reason: 'Enter a reason for reversing this payment' }
		});
	});
});

describe('voidInvoice', () => {
	it('POSTs to the void action and returns the new status', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ status: 'void' }));

		const result = await voidInvoice(fetcher, 'practice-1', 'inv-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/invoices/inv-1/void', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: '{}'
		});
		expect(result).toEqual({ status: 'void' });
	});

	it('throws with the response body text on a refusal', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(jsonResponse('A payment on this Invoice is on its way, so you cannot void or write it off.', 409));

		await expect(voidInvoice(fetcher, 'practice-1', 'inv-1')).rejects.toThrow(
			'A payment on this Invoice is on its way, so you cannot void or write it off.'
		);
	});
});

describe('writeOffInvoice', () => {
	it('POSTs to the write-off action and returns the new status', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ status: 'uncollectible' }));

		const result = await writeOffInvoice(fetcher, 'practice-1', 'inv-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/invoices/inv-1/write-off', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: '{}'
		});
		expect(result).toEqual({ status: 'uncollectible' });
	});

	it('throws with the response body text on a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('This Invoice is not open.', 409));

		await expect(writeOffInvoice(fetcher, 'practice-1', 'inv-1')).rejects.toThrow('This Invoice is not open.');
	});
});

describe('formatAmount', () => {
	it('formats cents as a USD currency string', () => {
		expect(formatAmount(15_000)).toBe('$150.00');
	});

	it('formats a non-whole-dollar amount', () => {
		expect(formatAmount(1050)).toBe('$10.50');
	});
});

describe('invoiceStatusVariant (#2059)', () => {
	it('wears each status as a Badge variant, an unknown one neutral', () => {
		expect(invoiceStatusVariant('open')).toBe('neutral');
		expect(invoiceStatusVariant('paid')).toBe('success');
		expect(invoiceStatusVariant('uncollectible')).toBe('error');
		expect(invoiceStatusVariant('void')).toBe('neutral');
		expect(invoiceStatusVariant('something_new')).toBe('neutral');
	});
});

describe('invoiceStatusLabel', () => {
	it('reads each Stripe status back in the words a person reads', () => {
		expect(invoiceStatusLabel('open')).toBe('Owed');
		expect(invoiceStatusLabel('paid')).toBe('Paid');
		expect(invoiceStatusLabel('uncollectible')).toBe('Written off');
		expect(invoiceStatusLabel('void')).toBe('Void');
	});

	it('falls through to the status itself rather than a blank when Stripe adds one', () => {
		expect(invoiceStatusLabel('something_new')).toBe('something_new');
	});
});

describe('unbillableContractMessage', () => {
	// #2221: the reader is the Staff member who would send the new one, so
	// the line names the act rather than "Staff".
	it('names the voided Contract state specifically, and the act that invoices again', () => {
		expect(unbillableContractMessage('voided')).toBe('This Contract is voided. To invoice again, send a new Contract.');
	});

	it('gives the same not-yet-signed message for draft and sent', () => {
		expect(unbillableContractMessage('draft')).toBe(
			'Invoicing is unavailable until the Client signs this Contract.'
		);
		expect(unbillableContractMessage('sent')).toBe(
			'Invoicing is unavailable until the Client signs this Contract.'
		);
	});
});

describe('billableContractStatus', () => {
	it('is the one status a Contract may be billed at, matching the BFF', () => {
		expect(billableContractStatus).toBe('signed');
	});
});

describe('practiceInvoicesPath', () => {
	it('addresses the Practice-wide list', () => {
		expect(practiceInvoicesPath('practice-1')).toBe('/api/practices/practice-1/invoices');
	});

	it('carries an encoded cursor when there is one', () => {
		expect(practiceInvoicesPath('practice-1', 'a+b/c=')).toBe(
			'/api/practices/practice-1/invoices?cursor=a%2Bb%2Fc%3D'
		);
	});
});

describe('loadPracticeInvoices', () => {
	const row = {
		id: 'inv-1',
		engagementId: 'eng-1',
		contractId: 'contract-1',
		clientName: 'Ada',
		status: 'open',
		amountCents: 15_000,
		currency: 'usd',
		createdAt: '2026-01-01T00:00:00Z'
	};

	it('fetches the Practice-wide path and returns the page with its whole-book totals', async () => {
		const body = {
			items: [row],
			hasMore: false,
			outstandingCents: 15_000,
			outstandingCount: 1,
			paidCents: 0
		};
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(body));

		const result = await loadPracticeInvoices(fetcher, 'practice-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/invoices');
		expect(result).toEqual(body);
	});

	it('passes a cursor through for the next page', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(
				jsonResponse({ items: [], hasMore: false, outstandingCents: 0, outstandingCount: 0, paidCents: 0 })
			);

		await loadPracticeInvoices(fetcher, 'practice-1', 'cursor-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/invoices?cursor=cursor-1');
	});

	it('throws with the response body text on a non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('invalid cursor', 400));

		await expect(loadPracticeInvoices(fetcher, 'practice-1', 'bad')).rejects.toThrow('invalid cursor');
	});
});
