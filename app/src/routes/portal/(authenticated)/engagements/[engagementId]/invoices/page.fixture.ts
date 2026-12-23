/*
 * The Client's Invoices, as the continuum check sees it (#1564).
 *
 * Every section renders, and each renders differently, so the row set
 * holds every state a field reads differently (ADR-0025): two open Stripe
 * Invoices due on different days (#2836), the first with the busiest
 * amount, a paid by-hand Invoice that was
 * partly returned to her and carries the longest reference a Practice
 * could type (#537's hostile value), a paid Stripe Invoice with nothing
 * returned, and a void one so the "What you no longer owe" section is swept too.
 * The settled-state sentences and the refund sentence are the spec's,
 * where the content departs from this one.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { ClientInvoice, ClientInvoicesPage } from '#lib/clientInvoice.js';
import type { ClientSuperbill } from '#lib/clientSuperbill.js';
import type { RouteFixture, RouteVariant } from '../../../../../routeFixture.js';
import Page from './+page.svelte';

export const practiceName = 'Riverside Doula Collective';

export const openStripe: ClientInvoice = {
	id: 'invoice-open',
	status: 'open',
	amountCents: 123_456_789,
	currency: 'usd',
	reference: 'A4B2-0011',
	billingMode: 'stripe',
	createdAt: '2027-02-01T15:00:00Z',
	raisedOn: '2027-02-01',
	dueOn: '2027-02-01',
	refundedCents: 0,
	paymentProcessing: false,
	paymentFailed: false
};

export const openBalance: ClientInvoice = {
	id: 'invoice-open-balance',
	status: 'open',
	amountCents: 300_000,
	currency: 'usd',
	reference: 'A4B2-0012',
	billingMode: 'stripe',
	createdAt: '2027-02-01T15:01:00Z',
	raisedOn: '2027-02-01',
	dueOn: '2027-05-10',
	refundedCents: 0,
	paymentProcessing: false,
	paymentFailed: false
};

export const paidByHandReturned: ClientInvoice = {
	id: 'invoice-paid-returned',
	status: 'paid',
	amountCents: 90_000,
	currency: 'usd',
	reference: 'INV-2027-Persephone-Ochieng-Whitfield-0007',
	billingMode: 'by_hand',
	createdAt: '2026-11-02T15:00:00Z',
	raisedOn: '2026-11-02',
	paidOn: '2026-11-04',
	paidMethodLabel: 'Bank transfer',
	refundedCents: 25_000,
	paymentProcessing: false,
	paymentFailed: false
};

export const paidStripe: ClientInvoice = {
	id: 'invoice-paid',
	status: 'paid',
	amountCents: 45_000,
	currency: 'usd',
	reference: 'A4B2-0009',
	billingMode: 'stripe',
	createdAt: '2026-10-02T15:00:00Z',
	raisedOn: '2026-10-02',
	paidOn: '2026-10-03',
	refundedCents: 0,
	paymentProcessing: false,
	paymentFailed: false
};

export const voided: ClientInvoice = {
	id: 'invoice-void',
	status: 'void',
	amountCents: 12_000,
	currency: 'usd',
	reference: 'A4B2-0008',
	billingMode: 'stripe',
	createdAt: '2026-09-02T15:00:00Z',
	raisedOn: '2026-09-02',
	refundedCents: 0,
	paymentProcessing: false,
	paymentFailed: false
};

export const data: ClientInvoicesPage = {
	items: [openStripe, openBalance, paidByHandReturned, paidStripe, voided],
	hasMore: false,
	totalToPayCents: openStripe.amountCents + openBalance.amountCents,
	totalToPayCount: 2
};

export const issuedReceipt: ClientSuperbill = {
	superbillId: 'superbill-1',
	reference: 'SB-2027-Persephone-Ochieng-Whitfield-0001',
	issuedAt: '2027-03-20T16:00:00Z',
	totalCents: 123_456_789,
	lineCount: 12
};

const answer = (receipts: ClientSuperbill[], isOutOfDate = false) => (path: string) =>
	jsonResponse(path.includes('/superbills') ? { items: receipts, outOfDate: isOutOfDate } : data);

export const outOfDateReceipt: RouteVariant = {
	name: 'The Client-portal Invoices, with a receipt for insurance out of date after a refund',
	respond: answer([issuedReceipt], true)
};

export const withoutReceipt: RouteVariant = {
	name: 'The Client-portal Invoices, with no receipt for insurance',
	respond: answer([])
};

export const fixture: RouteFixture = {
	name: 'The Client-portal Invoices',
	component: Page,
	params: { engagementId: 'engagement-1' },
	url: 'https://example.test/portal/engagements/engagement-1/invoices',
	pageData: { practiceName },
	respond: answer([issuedReceipt]),
	readyText: 'Invoices',
	variants: [withoutReceipt, outOfDateReceipt]
};
