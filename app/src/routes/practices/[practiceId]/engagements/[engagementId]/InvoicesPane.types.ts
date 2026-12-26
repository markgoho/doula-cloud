import type { Snippet } from 'svelte';
import type { PageData } from './$types';
import type { InvoicesSection } from './invoicesSection.svelte.js';

export interface Properties {
	section: Pick<
		InvoicesSection,
		| 'canReadMoney'
		| 'isOutOfDate'
		| 'isContractRead'
		| 'signedContractStatus'
		| 'contractorStateLine'
		| 'error'
		| 'billingModeError'
		| 'paymentTermsError'
		| 'isReady'
		| 'invoices'
		| 'contractorInvoices'
		| 'billingMode'
		| 'billing'
		| 'owed'
		| 'hasUnbilled'
		| 'isSoldByTheHour'
		| 'lastReminders'
		| 'paymentTermsDays'
		| 'medicaidBlock'
		| 'reload'
		| 'create'
		| 'createNotCovered'
		| 'loadHours'
		| 'recordPayment'
		| 'remind'
		| 'downloadPdf'
		| 'setReminders'
		| 'reversePayment'
		| 'refundPayment'
		| 'voidInvoice'
		| 'writeOffInvoice'
	>;
	session: PageData['session'];
	reference: { practiceId: string; engagementId: string };
	clientName: string;
	/**
	Why no email reaches the Client; absent where one does.
	*/
	notEmailed?: string;
	clientsCanPay: boolean;
	engagementKind: string;
	engagementDueDate?: string;
	/**
	Why no Invoice can be raised for this Client at all.
	*/
	createRefusal?: string;
	loadFailure: Snippet<[string, () => void]>;
}
