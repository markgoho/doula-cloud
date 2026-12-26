import { defined } from '#testing/defined.js';
import type { AwaitingVoidRequest, ContractGroup, ContractGroupsData, ContractListItem, ContractsPage, VoidRequestsData } from '#lib/contract.js';
import { practiceSession, bindPage, type RouteFixture, type RouteVariant } from '../../../routeFixture.js';
import { nth, TYPICAL_CLIENTS, TYPICAL_DOULAS } from '../../../typicalAgency.js';
import type { RouteParams as RouteParameters } from './$types';
import Page from './ContractsScreen.svelte';

export const NOW = new Date('2026-11-14T15:00:00Z');

const longName = 'Anne-Marie Ochieng-Whitfield';
const urlName = 'https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake';

export const items: ContractListItem[] = [
	{
		contractId: 'contract-1',
		engagementId: 'eng-1',
		clientId: 'client-1',
		clientName: longName,
		engagementKind: 'birth',
		status: 'draft',
		steppedOn: '2026-11-08',
		dueDate: '2027-01-13',
		madeByName: 'Dee Whitlock',
		doulaNames: ['Marisol Terrazas'],
		doulaIds: ['staff-9'],
		amountCents: 150_000,
		hasSignedPdf: false,
		voidRequested: false,
		voidedByErasure: false,
		canRemind: false
	},
	{
		contractId: 'contract-2',
		engagementId: 'eng-2',
		clientId: 'client-2',
		clientName: urlName,
		engagementKind: 'postpartum',
		status: 'sent',
		steppedOn: '2026-11-02',
		daysWaiting: 12,
		openedOn: '2026-11-12',
		remindedOn: '2026-11-13',
		canRemind: true,
		sentByName: 'Dee Whitlock',
		doulaNames: ['Kimiko Nakashima', 'Joss Adeyemi'],
		doulaIds: ['staff-8', 'staff-7'],
		amountCents: 95_000,
		hasSignedPdf: false,
		voidRequested: false,
		voidedByErasure: false
	},
	{
		contractId: 'contract-3',
		engagementId: 'eng-3',
		clientId: 'client-3',
		clientName: 'Quinn Bishop',
		engagementKind: 'birth',
		status: 'signed',
		steppedOn: '2025-12-30',
		sentByName: 'Dee Whitlock',
		pregnancyEndedOn: '2026-10-30',
		birthOutcome: 'live_birth',
		doulaNames: ['Priya Raman'],
		doulaIds: ['staff-2'],
		amountCents: 150_000,
		hasSignedPdf: true,
		voidRequested: true,
		voidedByErasure: false,
		canRemind: false
	},
	{
		contractId: 'contract-4',
		engagementId: 'eng-3',
		clientId: 'client-3',
		clientName: 'Quinn Bishop',
		engagementKind: 'birth',
		status: 'voided',
		steppedOn: '2026-11-09',
		sentByName: 'Renata Alvarez',
		voidedByName: 'Dee Whitlock',
		doulaNames: [],
		amountCents: 150_000,
		hasSignedPdf: true,
		voidRequested: false,
		voidedByErasure: false,
		canRemind: false
	},
	{
		contractId: 'contract-5',
		engagementId: 'eng-5',
		clientId: 'client-5',
		clientName: 'Rowan Okafor',
		engagementKind: 'birth',
		status: 'sent',
		steppedOn: '2026-11-14',
		daysWaiting: 0,
		canRemindOn: '2026-11-15',
		sentByName: 'Renata Alvarez',
		pregnancyEndedOn: '2026-10-01',
		birthOutcome: 'loss',
		amountCents: 150_000,
		hasSignedPdf: false,
		voidRequested: false,
		voidedByErasure: false,
		canRemind: false
	}
];

export const voidRequests: AwaitingVoidRequest[] = [
	{
		requestId: 'request-1',
		contractId: 'contract-3',
		engagementId: 'eng-3',
		clientId: 'client-3',
		clientName: 'Priya Okonkwo-Fitzgerald',
		requestedById: 'staff-jamie',
		requestedByName: 'Jamie Doula',
		requestedByRoles: ['doula'],
		reason: 'https://portal.highland-midwifery-group.example.org/notes/2027/reschedule?source=client-call',
		daysAgo: 11,
		createdAt: '2026-11-03T15:00:00Z',
		hasOpenInvoices: false
	},
	{
		requestId: 'request-2',
		contractId: 'contract-2',
		engagementId: 'eng-2',
		clientId: 'client-2',
		clientName: 'Jamie Dunmore',
		requestedById: 'staff-joss',
		requestedByName: 'Joss Adeyemi',
		requestedByRoles: [],
		reason: 'Jamie changed from birth to postpartum-only care.',
		daysAgo: 0,
		createdAt: '2026-11-14T10:00:00Z',
		hasOpenInvoices: true
	}
];

export const queue: VoidRequestsData = { items: voidRequests, hasMore: false, total: 2, isMine: false, doula: '' };

const withheldReasons = ['on_its_way', 'not_invited', 'invite_lost', 'no_access', 'merged'] as const;

export const withheldItems: ContractListItem[] = withheldReasons.map((reason, index) => ({
	contractId: `withheld-${reason}`,
	engagementId: `eng-withheld-${index}`,
	clientId: `client-withheld-${index}`,
	clientName: `Withheld ${reason}`,
	engagementKind: 'birth',
	status: 'sent',
	steppedOn: '2026-11-10',
	daysWaiting: 4,
	remindWithheld: reason,
	sentByName: 'Dee Whitlock',
	doulaNames: [],
	amountCents: 150_000,
	hasSignedPdf: false,
	voidRequested: false,
	voidedByErasure: false,
	canRemind: false
}));

export function pageOf(contracts: ContractListItem[], hasMore = false): ContractsPage {
	return { items: contracts, hasMore, ...(hasMore && { nextCursor: 'cursor-1' }), total: contracts.length };
}

export function groupsOf(
	by: Partial<Record<ContractGroup, ContractListItem[]>>,
	scope: { isMine?: boolean; doula?: string } = {}
): ContractGroupsData {
	return {
		groups: {
			'not-signed': pageOf(by['not-signed'] ?? []),
			signed: pageOf(by.signed ?? []),
			voided: pageOf(by.voided ?? [])
		},
		isMine: scope.isMine ?? false,
		doula: scope.doula ?? ''
	};
}

export const data: ContractGroupsData = groupsOf({
	'not-signed': items.filter((contract) => contract.status === 'draft' || contract.status === 'sent'),
	signed: items.filter((contract) => contract.status === 'signed'),
	voided: items.filter((contract) => contract.status === 'voided')
});

export const doulas = [
	{ value: 'staff-1', label: 'Marisol Terrazas' },
	{ value: 'staff-2', label: 'Priya Raman' }
];

const owner = practiceSession(['owner']);
const properties = { data, isQueueExpected: true, queue, doulas, isRosterLanded: true };

export const typical: RouteVariant<RouteParameters> = {
	name: 'The Practice-wide Contracts list, with typical 14-doula agency data',
	typical: true,
	url: 'https://example.test/practices/practice-1/contracts',
	component: bindPage(Page, {
		...properties,
		data: groupsOf({
			'not-signed': [4, 5, 6].map((index) => {
				const person = nth(TYPICAL_CLIENTS, index);
				return {
					contractId: `contract-${index}`,
					engagementId: `eng-${index}`,
					clientId: person.clientId,
					clientName: person.name,
					engagementKind: 'birth' as const,
					status: index === 4 ? ('draft' as const) : ('sent' as const),
					steppedOn: `2026-10-0${index}`,
					...(index !== 4 && { daysWaiting: 40 + index, sentByName: nth(TYPICAL_DOULAS, 2).name }),
					dueDate: '2027-01-13',
					doulaNames: [nth(TYPICAL_DOULAS, 1).name],
					amountCents: 150_000,
					hasSignedPdf: false,
					voidRequested: false,
					voidedByErasure: false,
					canRemind: index !== 4
				};
			}),
			signed: [1, 2, 3].map((index) => {
				const person = nth(TYPICAL_CLIENTS, index);
				return {
					contractId: `contract-all-${index}`,
					engagementId: `eng-all-${index}`,
					clientId: person.clientId,
					clientName: person.name,
					engagementKind: 'birth' as const,
					status: 'signed' as const,
					steppedOn: `2026-09-1${index}`,
					sentByName: nth(TYPICAL_DOULAS, 2).name,
					dueDate: '2027-02-17',
					doulaNames: [nth(TYPICAL_DOULAS, 1).name, nth(TYPICAL_DOULAS, 3).name],
					amountCents: 150_000,
					hasSignedPdf: true,
					voidRequested: index === 1,
					voidedByErasure: false,
					canRemind: false
				};
			})
		}),
		queue: {
			items: [
				{
					requestId: 'request-1',
					contractId: 'contract-4',
					engagementId: 'eng-4',
					clientId: nth(TYPICAL_CLIENTS, 7).clientId,
					clientName: nth(TYPICAL_CLIENTS, 7).name,
					requestedById: nth(TYPICAL_DOULAS, 2).staffId,
					requestedByName: nth(TYPICAL_DOULAS, 2).name,
					requestedByRoles: ['doula'],
					reason: 'Her due date moved, so the fee changed',
					daysAgo: 4,
					createdAt: '2026-10-08T15:00:00Z',
					hasOpenInvoices: false
				}
			],
			hasMore: false,
			total: 1,
			isMine: false,
			doula: ''
		}
	})
};

/*
 * A book past ten Contracts, so the search is there; the Signed group has
 * another page behind it.
 */
export const longBook: RouteVariant<RouteParameters> = {
	name: 'The Practice-wide Contracts list, past ten Contracts',
	component: bindPage(Page, {
		...properties,
		data: {
			...groupsOf({}),
			groups: {
				'not-signed': pageOf(items.slice(0, 2)),
				signed: pageOf(
					Array.from({ length: 11 }, (_, index) => ({ ...defined(items[2]), contractId: `signed-${index}`, clientName: `Client ${index + 1}` })),
					true
				),
				voided: pageOf([])
			}
		}
	})
};

export const loading: RouteVariant<RouteParameters> = {
	name: 'The Practice-wide Contracts list, while its read runs',
	component: bindPage(Page, { isQueueExpected: true, doulas, isRosterLanded: true })
};

export const queueLoading: RouteVariant<RouteParameters> = {
	name: 'The Practice-wide Contracts list, while the void requests read runs',
	component: bindPage(Page, { data, isQueueExpected: true, doulas, isRosterLanded: true })
};

export const queueFailed: RouteVariant<RouteParameters> = {
	name: 'The Practice-wide Contracts list, with its void requests read failed',
	component: bindPage(Page, { ...properties, queue: undefined, hasQueueFailed: true })
};

export const noRequests: RouteVariant<RouteParameters> = {
	name: 'The Practice-wide Contracts list, with no void request waiting',
	component: bindPage(Page, { ...properties, queue: { ...queue, items: [], total: 0 } })
};

export const readFailed: RouteVariant<RouteParameters> = {
	name: 'The Practice-wide Contracts list, with its read failed',
	component: bindPage(Page, { ...properties, data: undefined, hasReadFailed: true })
};

export const contractorItems = items.map((contract) => ({ ...contract, amountCents: undefined, hasSignedPdf: false }));

export const asContractor: RouteVariant<RouteParameters> = {
	name: 'The Practice-wide Contracts list, as a contractor Doula',
	component: bindPage(Page, { data: groupsOf({ 'not-signed': contractorItems.slice(0, 2), signed: contractorItems.slice(2, 3) }), isQueueExpected: false, doulas: [], isRosterLanded: true }),
	pageData: { session: { ...practiceSession(['doula']).session, isContractor: true } }
};

export const asDoula: RouteVariant<RouteParameters> = {
	name: 'The Practice-wide Contracts list, as an employed Doula on Mine',
	url: 'https://example.test/practices/practice-1/contracts?mine=true',
	component: bindPage(Page, { data: { ...data, isMine: true }, isQueueExpected: false, doulas: [], isRosterLanded: true }),
	pageData: { session: { ...practiceSession(['doula']).session, hasOtherDoulas: true } }
};

export const fixture: RouteFixture<RouteParameters> = {
	name: 'The Practice-wide Contracts list',
	variants: [typical, longBook, loading, queueLoading, queueFailed, noRequests, readFailed, asContractor, asDoula],
	params: { practiceId: 'practice-1' },
	pageData: owner,
	url: 'https://example.test/practices/practice-1/contracts',
	component: bindPage(Page, properties),
	readyText: 'All Contracts'
};
