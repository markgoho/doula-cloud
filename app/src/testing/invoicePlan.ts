import type { InvoiceHours } from '#lib/invoiceHours.js';
import type { InvoicePlanFacts } from '#lib/invoicePlan.svelte.js';

export const workedHours: InvoiceHours = {
	visits: [{ visitId: 'v1', kind: 'daytime', minutes: 240, day: '2026-11-03', doulaName: 'Priya Raman' }],
	missing: [],
	totals: [{ kind: 'daytime', minutes: 240, overMinutes: 0, amountCents: 14_000 }],
	hoursCents: 14_000,
	amountCents: 14_000,
	unbilledCents: 180_000
};

/**
An Owner with $1,800 left to bill, whose Client can pay by card.
*/
export function planFacts(facts: Partial<InvoicePlanFacts> = {}): InvoicePlanFacts {
	return {
		who: 'Millie Boyd',
		timeZone: 'America/New_York',
		termsDays: 30,
		leftCents: 180_000,
		billingMode: 'stripe',
		clientsCanPay: true,
		isOwner: true,
		isOwnerOrAdmin: true,
		paymentsSettingsHref: '/practices/practice-1/settings/payments',
		lastReminders: [],
		isEmailed: true,
		...facts
	};
}
