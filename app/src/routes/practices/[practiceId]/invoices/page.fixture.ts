/*
 * The Practice-wide Invoice list, as the continuum check sees it (#570): a
 * list beside the chosen Invoice (ADR-0077), grouped Overdue, Owed, Paid and
 * Closed. The Client names are the one free-text column a Practice types
 * itself, so they carry #537's vocabulary: the hyphenated double-barreled
 * name, and the URL that has no break opportunity a browser will take. The
 * overdue row's care has two Doulas, one with a long name (#3763).
 */
import { EVERY_DOULA } from '#lib/doulaNarrowing.js';
import type { InvoiceGroupPages, PracticeInvoice, PracticeInvoiceGroupsData, PracticeInvoicePage } from '#lib/invoice.js';
import { billsMedicaid, practiceSession, bindPage, type RouteFixture, type RouteVariant } from '../../../routeFixture.js';
import { nth, TYPICAL_CLIENTS, TYPICAL_DOULAS } from '../../../typicalAgency.js';
import type { RouteParams as RouteParameters } from './$types';
import Page from './InvoicesScreen.svelte';

export const late: PracticeInvoice = {
	id: 'inv-1',
	engagementId: 'eng-1',
	contractId: 'contract-1',
	clientName: 'Anne-Marie Ochieng-Whitfield',
	clientId: 'client-1',
	clientPhone: '5855550142',
	clientEmail: 'anne-marie.ochieng-whitfield.and.the.whole.family@portal.highland-midwifery-group.example.org',
	engagementKind: 'postpartum',
	status: 'open',
	amountCents: 450_000,
	currency: 'usd',
	createdAt: '2026-08-01T00:00:00Z',
	raisedOn: '2026-08-01',
	reference: 'INV-0042',
	billingMode: 'by_hand',
	dueOn: '2026-08-31',
	daysOverdue: 56,
	paymentProcessing: false,
	refundedCents: 0,
	doulaNames: ['Persephone Featherstonehaugh-Montgomery', 'Priya Raman'],
	doulaIds: ['staff-2', 'staff-3']
};

export const owed: PracticeInvoice = {
	id: 'inv-3',
	engagementId: 'eng-3',
	contractId: 'contract-3',
	clientName: 'Imani Brooks',
	clientId: 'client-2',
	engagementKind: 'birth',
	status: 'open',
	amountCents: 180_000,
	currency: 'usd',
	createdAt: '2026-08-20T00:00:00Z',
	raisedOn: '2026-08-20',
	reference: 'DC-0101',
	billingMode: 'stripe',
	dueOn: '2026-09-19',
	daysOverdue: 0,
	paymentProcessing: true,
	refundedCents: 0,
	doulaNames: ['Priya Raman', 'Renata Alvarez'],
	doulaIds: ['staff-3', 'staff-1']
};

export const paid: PracticeInvoice = {
	id: 'inv-2',
	engagementId: 'eng-2',
	contractId: 'contract-2',
	clientName: 'https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake',
	clientId: 'client-3',
	engagementKind: 'birth',
	status: 'paid',
	amountCents: 250_000,
	currency: 'usd',
	createdAt: '2026-07-01T00:00:00Z',
	raisedOn: '2026-07-01',
	paidOn: '2026-07-04',
	reference: 'DC-0092',
	billingMode: 'stripe',
	dueOn: '2026-07-31',
	daysOverdue: 0,
	paymentProcessing: false,
	activePaymentKind: 'stripe',
	refundedCents: 125_050,
	refunds: [
		{ at: '2026-07-09T15:00:00Z', by: 'Persephone Featherstonehaugh-Montgomery' },
		{ at: '2026-07-11T15:00:00Z', by: '' }
	],
	doulaNames: ['Persephone Featherstonehaugh-Montgomery'],
	doulaIds: ['staff-2']
};

export const refundFailed: PracticeInvoice = {
	...paid,
	id: 'inv-8',
	reference: 'DC-0093',
	refundedCents: 0,
	refunds: undefined,
	refundFailed: { at: '2026-07-14T15:00:00Z', by: '' }
};

export const closed: PracticeInvoice = {
	id: 'inv-4',
	engagementId: 'eng-4',
	contractId: 'contract-4',
	clientName: 'Odalys Reyes',
	clientId: 'client-4',
	engagementKind: 'birth',
	status: 'void',
	amountCents: 150_000,
	currency: 'usd',
	createdAt: '2026-06-01T00:00:00Z',
	raisedOn: '2026-06-01',
	reference: 'INV-0031',
	billingMode: 'by_hand',
	dueOn: '2026-06-30',
	daysOverdue: 0,
	paymentProcessing: false,
	refundedCents: 0,
	voided: { at: '2026-06-03T02:00:00Z', by: 'Persephone Featherstonehaugh-Montgomery' }
};

export const writtenOff: PracticeInvoice = {
	...closed,
	id: 'inv-5',
	status: 'uncollectible',
	reference: 'INV-0032',
	voided: undefined,
	writtenOff: { at: '2026-06-05T02:00:00Z', by: 'Persephone Featherstonehaugh-Montgomery' }
};

export const paidByHand: PracticeInvoice = {
	...paid,
	id: 'inv-6',
	reference: 'INV-0033',
	billingMode: 'by_hand',
	activePaymentKind: 'manual',
	activePaymentMethod: 'check',
	refundedCents: 0,
	refunds: undefined,
	paymentRecorded: { at: '2026-07-06T15:00:00Z', by: 'Persephone Featherstonehaugh-Montgomery' }
};

export const reopened: PracticeInvoice = {
	...late,
	id: 'inv-7',
	reference: 'INV-0034',
	paymentReversed: { at: '2026-08-20T15:00:00Z', by: 'Persephone Featherstonehaugh-Montgomery' }
};

export function pageOf(items: PracticeInvoice[], hasMore = false): PracticeInvoicePage {
	return {
		items,
		hasMore,
		...(hasMore && { nextCursor: 'cursor-1' }),
		outstandingCents: 630_000,
		outstandingCount: 2,
		invoiceCount: items.length,
		paidCents: 250_000,
		refundedCents: 125_050,
		overdueCents: 450_000,
		overdueCount: 1,
		clientsCanPay: true
	};
}

export function groupsOf(by: Partial<Record<keyof InvoiceGroupPages, PracticeInvoice[]>>): PracticeInvoiceGroupsData {
	const invoiceCount = Object.values(by).flat().length;
	const page = (items: PracticeInvoice[] = []) => ({ ...pageOf(items), invoiceCount });
	return {
		groups: {
			overdue: page(by.overdue),
			owed: page(by.owed),
			paid: page(by.paid),
			closed: page(by.closed)
		},
		...EVERY_DOULA
	};
}

export const doulas = [
	{ value: 'staff-1', label: 'Renata Alvarez' },
	{ value: 'staff-2', label: 'Persephone Featherstonehaugh-Montgomery' },
	{ value: 'staff-3', label: 'Priya Raman' }
];

export const data: PracticeInvoiceGroupsData = groupsOf({
	overdue: [late],
	owed: [owed],
	paid: [paid],
	closed: [closed]
});

/*
 * A Practice with nothing billed: the screen says what makes the first Invoice.
 */
export const empty: RouteVariant<RouteParameters> = {
	name: 'The Practice-wide invoice list, with nothing billed',
	component: bindPage(Page, { data: groupsOf({}) })
};

/*
 * Typical 14-doula agency data (#1981, `typicalAgency.ts`): eight Invoices from a
 * 14-doula agency's book, a birth fee of $1,500.00 and a postpartum one of
 * $900.00, most open and within their terms, some paid, one a month overdue,
 * billed through Stripe or by hand. A four-figure amount is the most a
 * single Invoice here ever says.
 */
export const typical: RouteVariant<RouteParameters> = {
	name: 'The Practice-wide invoice list, with typical 14-doula agency data',
	typical: true,
	component: bindPage(Page, {
		data: (() => {
			const invoices = TYPICAL_CLIENTS.slice(0, 8).map((person, index): PracticeInvoice => {
				const isPaid = index % 3 === 1;
				const isOverdue = index === 2;
				const isByHand = index % 4 === 3;
				const doula = nth(TYPICAL_DOULAS, index);
				return {
					id: `inv-${index + 1}`,
					engagementId: `eng-${index + 1}`,
					contractId: `contract-${index + 1}`,
					clientName: person.name,
					clientId: `client-${index + 1}`,
					engagementKind: index % 3 === 2 ? 'postpartum' : 'birth',
					status: isPaid ? 'paid' : 'open',
					amountCents: index % 3 === 2 ? 90_000 : 150_000,
					currency: 'usd',
					createdAt: `2026-09-${String(1 + index * 3).padStart(2, '0')}T15:00:00Z`,
					raisedOn: `2026-09-${String(1 + index * 3).padStart(2, '0')}`,
					...(isPaid && { paidOn: `2026-09-${String(5 + index * 3).padStart(2, '0')}` }),
					reference: isByHand ? `INV-00${String(index + 10)}` : `DC-00${String(index + 10)}`,
					billingMode: isByHand ? 'by_hand' : 'stripe',
					dueOn: `2026-09-${String(15 + index * 2).padStart(2, '0')}`,
					daysOverdue: isOverdue ? 36 : 0,
					paymentProcessing: false,
					refundedCents: 0,
					doulaNames: [doula.name],
					doulaIds: [doula.staffId]
				};
			});
			return groupsOf({
				overdue: invoices.filter((invoice) => invoice.daysOverdue > 0),
				owed: invoices.filter((invoice) => invoice.status === 'open' && invoice.daysOverdue === 0),
				paid: invoices.filter((invoice) => invoice.status === 'paid')
			});
		})()
	})
};

/*
 * A Practice's book past ten Invoices, so the search is there; the Overdue
 * group has another page behind it.
 */
export const longBook: RouteVariant<RouteParameters> = {
	name: 'The Practice-wide invoice list, past ten Invoices',
	component: bindPage(Page, {
		data: {
			...EVERY_DOULA,
			groups: {
				...groupsOf({}).groups,
				overdue: pageOf([late], true),
				owed: pageOf(Array.from({ length: 11 }, (_, index) => ({ ...owed, id: `inv-owed-${index}`, paymentProcessing: false, clientName: `Client ${index + 1}` })))
			}
		}
	})
};

/*
 * #2200, #2293: a Practice Clients cannot pay draws the Notice above the
 * book, from the session, while the read runs and once it lands.
 */
const owner = practiceSession(['owner'], billsMedicaid).session;

export const clientsCannotPay: RouteVariant<RouteParameters> = {
	name: 'The Practice-wide invoice list, at a Practice Clients cannot pay',
	component: bindPage(Page, { data }),
	pageData: { session: { ...owner, clientsCanPay: false, billingMode: 'stripe' } }
};

/*
 * #3763: the book narrowed to one Doula, and the same screen for an employed
 * Doula, who is offered "Any Doula" and "You" alone.
 */
export const narrowed: RouteVariant<RouteParameters> = {
	name: 'The Practice-wide invoice list, narrowed to one Doula',
	component: bindPage(Page, { data: { ...groupsOf({ overdue: [late], paid: [paid] }), doula: 'staff-2' }, doulas })
};

export const narrowedToNothing: RouteVariant<RouteParameters> = {
	name: 'The Practice-wide invoice list, narrowed to a Doula with no Invoice',
	component: bindPage(Page, { data: { ...groupsOf({}), doula: 'staff-2' }, doulas })
};

export const asDoula: RouteVariant<RouteParameters> = {
	name: 'The Practice-wide invoice list, as an employed Doula on their own',
	component: bindPage(Page, { data: { ...groupsOf({ owed: [owed] }), isMine: true } }),
	pageData: { session: { ...practiceSession(['doula'], billsMedicaid).session, clientsCanPay: true } }
};

export const loading: RouteVariant<RouteParameters> = {
	name: 'The Practice-wide invoice list, while its read runs',
	component: bindPage(Page, {})
};

export const fixture: RouteFixture<RouteParameters> = {
	name: 'The Practice-wide invoice list',
	variants: [empty, typical, longBook, loading, clientsCannotPay, narrowed, narrowedToNothing, asDoula],
	params: { practiceId: 'practice-1' },
	url: 'https://example.test/practices/practice-1/invoices',
	component: bindPage(Page, { data, doulas }),
	pageData: { session: { ...owner, clientsCanPay: true } },
	readyText: 'Invoices'
};
