import type { Properties } from '../routes/practices/[practiceId]/engagements/[engagementId]/InvoicesPane.types.js';
import type { InvoicesScreen } from '../routes/practices/[practiceId]/engagements/[engagementId]/invoicesSection.svelte.js';
import { session } from '../routes/practices/[practiceId]/engagements/[engagementId]/page.fixture.js';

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
		downloadPdf: async () => {},
		setReminders: async () => {},
		reversePayment: async () => {},
		refundPayment: async () => {},
		voidInvoice: async () => {},
		writeOffInvoice: async () => {},
		...section
	};
}
