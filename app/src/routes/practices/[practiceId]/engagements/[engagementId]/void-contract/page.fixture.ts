import type { ContractInvoice } from '#lib/bff.generated.js';
import { jsonResponse } from '#lib/testResponse.js';
import { practiceSession, bindPage, type RouteFixture, type RouteVariant } from '../../../../../routeFixture.js';
import { contract } from '../page.fixture.js';
import { engagementSummary } from '../engagementSummary.fixture.js';
import type { RouteParams as RouteParameters } from './$types';
import Page from './+page.svelte';

export const engagement: typeof engagementSummary = {
	...engagementSummary,
	clientName: 'Wilhelmina-Josephine',
	clientDisplayName: 'Wilhelmina-Josephine Featherstonehaugh-Ravenscroft',
	kind: 'birth',
	dueDate: '2099-12-20'
};

const invoice = (number: number, overrides: Partial<ContractInvoice> = {}): ContractInvoice => ({
	id: `invoice-${number}`,
	reference: `INV-000${number}`,
	status: 'open',
	amountCents: 12_500_001,
	dueOn: `2099-0${number}-15`,
	paymentProcessing: false,
	...overrides
});

export const retainer = invoice(1);
export const balance = invoice(2, { amountCents: 50_000 });
export const onItsWay = invoice(3, { amountCents: 20_000, paymentProcessing: true });

export const answering = (openInvoices: ContractInvoice[], status = 'signed') => (): Response =>
	jsonResponse({ ...contract, status, openInvoices });

export const withNoneOpen: RouteVariant<RouteParameters> = {
	name: 'The void Contract screen, with no open Invoice',
	respond: answering([])
};

export const asDoula: RouteVariant<RouteParameters> = {
	name: 'The void Contract screen, as a Doula',
	pageData: practiceSession(['doula'])
};

export const fixture: RouteFixture<RouteParameters> = {
	name: 'The void Contract screen',
	params: { practiceId: 'practice-1', engagementId: 'engagement-1' },
	url: 'https://example.test/practices/practice-1/engagements/engagement-1/void-contract',
	component: bindPage(Page, { data: engagement }),
	pageData: practiceSession(['owner']),
	respond: answering([retainer, balance, onItsWay]),
	readyText: 'Void this Contract',
	variants: [withNoneOpen, asDoula]
};
