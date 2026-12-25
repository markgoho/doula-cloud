/*
 * The Client record, as the continuum check sees it (#595, #2754).
 *
 * `title` is `fullName(detail)`. The record holds every state a person's
 * pane draws differently, each once: three pieces of care (one under way
 * with an Invoice overdue and an unsent Contract, one in intake, one ended
 * with a live birth), a waiting request from the signed-in Staff member and
 * one from somebody else, a refused one, an archived answer, a question
 * with no answer, a blocked invite and a joined record. The Activity read
 * is a separate answer, as the record reads it, and holds each kind of entry.
 * Names and a question label carry #537's hostile shapes.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { ClientDetail, RecordActivityPage } from '#lib/clientDetail.js';
import type { EraseEligibility, ErasureHold } from '#lib/clientErasure.js';
import { practiceSession, bindPage, type RouteFixture, type RouteVariant } from '../../../../routeFixture.js';
import { nth, TYPICAL_CLIENTS, TYPICAL_DOULAS, TYPICAL_STAFF } from '../../../../typicalAgency.js';
import type { ClientNotesPage } from '#lib/clientNotes.js';
import type { SealedReadsPage } from '#lib/sealedReads.js';
import { activityPage, detail, momentsPage, notesPage, otherNote } from './clientRecord.fixture.js';
import Page from './+page.svelte';

const eraseEligibility: EraseEligibility = {
	unsettledInvoices: [
		{
			invoiceId: 'invoice-1',
			engagementId: 'engagement-1',
			status: 'open',
			amountCents: 450_000,
			currency: 'usd',
			createdAt: '2026-08-01T00:00:00Z'
		},
		{
			invoiceId: 'invoice-2',
			engagementId: 'engagement-3',
			status: 'open',
			amountCents: 92_500,
			currency: 'usd',
			createdAt: '2026-08-14T00:00:00Z'
		}
	],
	holdsClaim: false
};

export const sealedReadsPage: SealedReadsPage = {
	hasMore: false,
	items: [
		{ id: 'read-4', at: '2026-12-02T19:20:00Z', readerName: nth(TYPICAL_STAFF, 0).name, readerStaffId: 'staff-1', source: 'payer', fields: ['member_id', 'sex'] },
		{ id: 'read-3', at: '2026-12-02T15:05:00Z', readerName: 'DoulaCloud', source: 'claim_to_payer', fields: ['address', 'date_of_birth', 'member_id', 'name', 'sex'] },
		{ id: 'read-2', at: '2026-12-01T21:40:00Z', readerName: 'Persephone Ochieng-Whitfield', readerStaffId: 'staff-9', source: 'notes', fields: ['note'] },
		{ id: 'read-1', at: '2026-12-01T14:10:00Z', readerName: 'Persephone Ochieng-Whitfield', readerStaffId: 'staff-9', source: 'activity', fields: ['payer', 'payer_dates'] }
	]
};

const NOTHING_TO_SETTLE: EraseEligibility = { unsettledInvoices: [], holdsClaim: true };

function answer(path: string, record: ClientDetail, eligibility: EraseEligibility = NOTHING_TO_SETTLE) {
	if (path.endsWith('/api/staff/session')) return jsonResponse({ staffId: 'staff-1' });
	if (path.endsWith('/erasure')) return jsonResponse(eligibility);
	if (path.endsWith('/moments')) return jsonResponse(momentsPage);
	if (path.includes('/activity')) return jsonResponse(activityPage);
	if (path.includes('/notes')) return jsonResponse(notesPage);
	if (path.includes('/sealed-reads')) return jsonResponse(sealedReadsPage);
	return jsonResponse(record);
}

const ownerSession = practiceSession(['owner']).session;

export const asOwner: RouteVariant = {
	name: 'The Client record, as an Owner',
	component: bindPage(Page, { data: { isContractor: false, isOwner: true, hasSecondFactor: true, session: ownerSession } }),
	respond: (path) => answer(path, detail, eraseEligibility)
};

export const asOwnerWhoMayErase: RouteVariant = {
	name: 'The Client record, as an Owner who may erase it',
	component: bindPage(Page, { data: { isContractor: false, isOwner: true, hasSecondFactor: true, session: ownerSession } }),
	respond: (path) => answer(path, detail)
};

export const asOwnerWithoutSecondFactor: RouteVariant = {
	...asOwnerWhoMayErase,
	name: 'The Client record, as an Owner with no second factor',
	component: bindPage(Page, { data: { isContractor: false, isOwner: true, hasSecondFactor: false, session: ownerSession } })
};

function withoutMoney(record: ClientDetail): ClientDetail {
	return {
		...record,
		owed: undefined,
		engagements: record.engagements.map((piece) => ({
			...piece,
			owedCents: undefined,
			overdueCents: undefined,
			oldestOverdueDays: undefined
		})),
		requests: { waiting: [], refused: [] }
	};
}

export const asContractor: RouteVariant = {
	name: 'The Client record, as a contractor',
	component: bindPage(Page, {
		data: { isContractor: true, isOwner: false, hasSecondFactor: true, session: { ...practiceSession(['doula']).session, isContractor: true } }
	}),
	respond: (path) => answer(path, withoutMoney(detail))
};

export const erasedDetail: ClientDetail = {
	...detail,
	standing: 'erased',
	erasedAt: '2026-12-02T15:00:00Z',
	givenName: 'Erased',
	familyName: 'Client',
	email: '',
	phone: '',
	addressLine1: '',
	addressLocality: '',
	addressRegion: '',
	addressPostalCode: '',
	dateOfBirth: ''
};

const NOTHING_HELD: ErasureHold = { held: false, awaitingPayment: false, canFinish: false };

export const heldWords =
	'Most of your information has been deleted today. Because your care was billed to Medicaid, the law requires us to keep your name, date of birth, address, and Medicaid claim records on file until at least December 10, 2032. That date gets later if a claim is sent again or paid after today. Once it has passed, your doula can finish deleting them too.';

export const heldRecords: ErasureHold = {
	held: true,
	heldAt: '2026-12-02T15:00:00Z',
	until: '2032-12-10',
	awaitingPayment: false,
	canFinish: false,
	notice: heldWords
};

export const erased: RouteVariant = {
	name: 'The Client record, once erased',
	readyText: 'Erased Client',
	component: bindPage(Page, { data: { isContractor: false, isOwner: true, hasSecondFactor: true, session: ownerSession } }),
	respond: (path) => (path.endsWith('/erasure-hold') ? jsonResponse(NOTHING_HELD) : answer(path, erasedDetail))
};

export const erasedAndHeld: RouteVariant = {
	...erased,
	name: 'The Client record, once erased with claim records held',
	respond: (path) => (path.endsWith('/erasure-hold') ? jsonResponse(heldRecords) : answer(path, erasedDetail))
};

export const erasedAndTold: RouteVariant = {
	...erased,
	name: 'The Client record, once erased with claim records held and the Client told',
	respond: (path) =>
		path.endsWith('/erasure-hold')
			? jsonResponse({ ...heldRecords, canFinish: true, toldAt: '2026-12-02T16:00:00Z', toldBy: nth(TYPICAL_STAFF, 0).name })
			: answer(path, erasedDetail)
};

export const withNoCare: RouteVariant = {
	name: 'The Client record, with no care yet',
	respond: (path) =>
		answer(path, {
			...detail,
			engagements: [],
			owed: undefined,
			requests: { waiting: [], refused: [] },
			resolvedFields: [],
			portalInviteStatus: undefined,
			portalInviteDelivery: undefined,
			emailSuppressed: false,
			email: '',
			phone: '',
			dateOfBirth: ''
		})
};

const typicalClient = nth(TYPICAL_CLIENTS, 0);
const typicalOwner = nth(TYPICAL_STAFF, 0);
const typicalDoula = nth(TYPICAL_DOULAS, 2);

export const typicalDetail: ClientDetail = {
	...detail,
	givenName: typicalClient.givenName,
	familyName: typicalClient.familyName,
	email: typicalClient.email,
	portalInviteStatus: 'accepted',
	emailSuppressed: false,
	resolvedFields: [],
	engagements: [
		{
			engagementId: 'engagement-1',
			kind: 'birth',
			status: 'active',
			createdAt: '2026-10-05T15:00:00Z',
			dueDate: '2027-01-14',
			doulas: [{ name: typicalDoula.name }],
			contract: { state: 'signed', signedAt: '2026-10-07T15:00:00Z' },
			owedCents: 75_000,
			nextVisitAt: '2026-12-22T15:00:00Z',
			newMessages: 2,
			overdueCents: 0
		}
	],
	owed: { cents: 75_000, overdueCents: 0, oldestOverdueDays: 0 },
	requests: { waiting: [], refused: [] },
	mergedFrom: []
};

export const typical: RouteVariant = {
	name: 'The Client record, with typical 14-doula agency data',
	typical: true,
	readyText: typicalClient.name,
	respond: (path) => {
		if (path.endsWith('/api/staff/session')) return jsonResponse({ staffId: typicalDoula.staffId });
		if (path.endsWith('/moments')) return jsonResponse({ ...momentsPage, items: momentsPage.items.slice(0, 1) });
		if (path.includes('/activity')) {
			return jsonResponse({
				hasMore: false,
				items: [
					{
						id: 'activity-2',
						at: '2026-10-06T15:00:00Z',
						event: 'updated',
						actorName: typicalDoula.name,
						actorKind: 'staff',
						changed: ['phone']
					},
					{ id: 'activity-1', at: '2026-10-05T15:00:00Z', event: 'created', actorName: typicalOwner.name, actorKind: 'staff' }
				]
			} satisfies RecordActivityPage);
		}
		if (path.includes('/notes')) return jsonResponse({ hasMore: false, items: [otherNote] } satisfies ClientNotesPage);
		return jsonResponse(typicalDetail);
	}
};

export const fixture: RouteFixture = {
	name: 'The Client record, as an employee Doula',
	params: { practiceId: 'practice-1', clientId: 'client-1' },
	pageData: practiceSession(['doula']),
	url: 'https://example.test/practices/practice-1/clients/client-1',
	component: bindPage(Page, { data: { isContractor: false, isOwner: false, hasSecondFactor: true, session: practiceSession(['doula']).session } }),
	respond: (path) => answer(path, detail),
	readyText: 'Persephone Ochieng-Whitfield',
	variants: [asOwner, asOwnerWhoMayErase, asOwnerWithoutSecondFactor, asContractor, erased, erasedAndHeld, erasedAndTold, withNoCare, typical]
};
