import type { Invoice } from '#lib/invoice.js';

export const openInvoice: Invoice = {
	id: 'invoice-1',
	contractId: 'contract-1',
	status: 'open',
	amountCents: 50_000,
	currency: 'usd',
	createdAt: '2026-11-01T15:00:00Z',
	raisedOn: '2026-11-01',
	dueOn: '2026-12-01',
	reference: 'INV-0001',
	billingMode: 'by_hand',
	refundedCents: 0,
	refundableCents: 0,
	reversible: false,
	daysOverdue: 0,
	paymentProcessing: false
};
