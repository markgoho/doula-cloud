/*
 * The payment schedule's first page (#3939), with a long Client name and a
 * six-figure Contract. The session decides whether it is a form at all, the
 * Engagement whether a week of pregnancy is offered, and the Practice's
 * billing mode whether that question is asked, so each is a variant.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { EngagementSummary } from '#lib/engagementDetail.js';
import { dropSchedule, holdSchedule, type ScheduleDraft } from '#lib/paymentSchedule.js';
import { practiceSession, type RouteFixture, type RouteVariant } from '../../../../../routeFixture.js';
import type { RouteParams as RouteParameters } from './$types';
import Page from './+page.svelte';

export const LEFT_CENTS = 12_500_001;

export const engagement = {
	engagementId: 'engagement-1',
	clientId: 'client-1',
	clientName: 'Wilhelmina-Josephine',
	clientDisplayName: 'Wilhelmina-Josephine Featherstonehaugh-Ravenscroft',
	kind: 'birth',
	dueDate: '2099-12-20',
	clientStanding: 'live',
	clientHasEmail: true,
	clientEmailSuppressed: false,
	clientPortalInviteStatus: 'accepted',
	clientsCanPay: true
} satisfies Partial<EngagementSummary>;

export const draft: ScheduleDraft = {
	engagementId: 'engagement-1',
	leftCents: LEFT_CENTS,
	billingMode: 'by_hand',
	parts: [
		{ amount: '41666.67', dueWay: 'date', dueOn: '2099-09-30', week: '' },
		{ amount: '41666.67', dueWay: 'week', dueOn: '', week: '37' },
		{ amount: '41666.67', dueWay: 'date', dueOn: '2100-01-31', week: '' }
	]
};

export function answers({
	billingMode = 'by_hand',
	contractStatus = 'signed',
	unbilledCents = LEFT_CENTS,
	isMedicaid = false
}: { billingMode?: string | false; contractStatus?: string; unbilledCents?: number; isMedicaid?: boolean } = {}) {
	return (path: string): Response => {
		if (path.endsWith('/medicaid-block')) return jsonResponse({ blocked: isMedicaid, services: [] });
		if (path.endsWith('/contract/invoices')) {
			return jsonResponse({ items: [], hasMore: false, contractBilling: { priceCents: LEFT_CENTS, billedCents: LEFT_CENTS - unbilledCents, unbilledCents } });
		}
		if (path.endsWith('/contract')) return jsonResponse({ status: contractStatus });
		if (path.endsWith('/billing-mode')) return jsonResponse(billingMode === false ? {} : { billingMode });
		throw new Error(`payment schedule fixture: unmatched fetch path ${path}`);
	};
}

export const firstEver: RouteVariant<RouteParameters> = {
	name: 'The payment schedule screen, before the Practice has a billing mode',
	props: { data: { ...engagement, kind: 'postpartum', dueDate: undefined, clientsCanPay: false } },
	respond: answers({ billingMode: false })
};

export const asDoula: RouteVariant<RouteParameters> = {
	name: 'The payment schedule screen, as a Doula',
	pageData: practiceSession(['doula'])
};

export const cannotPay: RouteVariant<RouteParameters> = {
	name: 'The payment schedule screen, while Clients cannot pay by card',
	props: { data: { ...engagement, clientsCanPay: false } },
	respond: answers({ billingMode: 'stripe' })
};

export const fixture: RouteFixture<RouteParameters> = {
	name: 'The payment schedule screen',
	component: Page,
	params: { practiceId: 'practice-1', engagementId: 'engagement-1' },
	url: 'https://example.test/practices/practice-1/engagements/engagement-1/payment-schedule',
	props: { data: engagement },
	pageData: practiceSession(['owner']),
	respond: answers(),
	readyText: 'Set up a payment schedule',
	beforeMount: () => {
		dropSchedule();
		holdSchedule(draft);
	},
	variants: [firstEver, asDoula, cannotPay]
};
