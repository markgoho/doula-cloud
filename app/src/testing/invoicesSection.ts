import type { Invoice } from '#lib/invoice.js';
import type { Properties } from '../routes/practices/[practiceId]/engagements/[engagementId]/InvoicesPane.types.js';
import type { InvoicesScreen } from '../routes/practices/[practiceId]/engagements/[engagementId]/invoicesSection.svelte.js';
import { session } from '../routes/practices/[practiceId]/engagements/[engagementId]/page.fixture.js';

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

export function invoicesScreen(screen: Partial<InvoicesScreen> & Pick<InvoicesScreen, 'facts'>): InvoicesScreen {
	return {
		session: () => ({ ...session, roles: ['owner'], isContractor: false }),
		reference: () => ({ practiceId: 'practice-1', engagementId: 'engagement-1' }),
		isContractRead: () => true,
		contractStatus: () => 'signed',
		...screen
	};
}

export function invoicesPaneSection(section: Partial<Properties['section']> = {}): Properties['section'] {
	return {
		canReadMoney: true,
		isOutOfDate: false,
		isContractRead: true,
		signedContractStatus: 'signed',
		contractorStateLine: undefined,
		error: '',
		billingModeError: '',
		paymentTermsError: '',
		isReady: true,
		invoices: [],
		contractorInvoices: [],
		billingMode: 'stripe',
		billing: { contractId: 'contract-1', priceCents: 200_000, billedCents: 0, unbilledCents: 200_000 },
		owed: { owedCents: 0, overdueCents: 0, openCount: 0, overdueCount: 0 },
		hasUnbilled: true,
		isSoldByTheHour: false,
		paymentTermsDays: 30,
		medicaidBlock: undefined,
		reload: async () => {},
		create: async () => {},
		createNotCovered: async () => {},
		lastReminders: [],
		loadHours: async () => ({ visits: [], missing: [], totals: [] }),
		recordPayment: async () => {},
		remind: async () => {},
		setReminders: async () => {},
		reversePayment: async () => {},
		refundPayment: async () => {},
		voidInvoice: async () => {},
		writeOffInvoice: async () => {},
		...section
	};
}
