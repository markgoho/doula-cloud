import type { ClientDetail, RecordActivityPage } from '#lib/clientDetail.js';
import type { ClientNote, ClientNotesPage } from '#lib/clientNotes.js';
import { persephone } from './client.fixture.js';

export const detail: ClientDetail = {
	...persephone,
	createdAt: '2026-07-01T15:00:00Z',
	portalInviteStatus: 'invited',
	portalInviteDelivery: 'bounced',
	emailSuppressed: true,
	can: { changeDetails: true, startWork: true, join: true },
	resolvedFields: [
		{ fieldId: 'field-0', type: 'short_text', label: 'Pronouns' },
		{ fieldId: 'field-1', type: 'section_header', label: 'Birth history' },
		{
			fieldId: 'field-2',
			type: 'single_select',
			label: 'https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake',
			value: 'Epidural, as early as it can be given',
			note: 'No longer collected'
		},
		{ fieldId: 'field-3', type: 'checkbox', label: 'Consents to photos at the birth', value: true }
	],
	engagements: [
		{
			engagementId: 'engagement-1',
			kind: 'birth',
			status: 'active',
			createdAt: '2026-08-01T00:00:00Z',
			dueDate: '2027-01-14',
			doulas: [
				{ id: 'staff-1', name: 'Anne-Marie Ochieng-Whitfield' },
				{ id: 'staff-3', name: 'Bethany Kroll' }
			],
			contract: { state: 'draft', draftedAt: '2026-08-02T00:00:00Z' },
			owedCents: 75_000,
			overdueCents: 40_000,
			oldestOverdueDays: 12,
			oldestOverdueDueAt: '2026-11-29T00:00:00Z'
		},
		{
			engagementId: 'engagement-2',
			kind: 'postpartum',
			status: 'intake',
			createdAt: '2026-11-20T00:00:00Z',
			doulas: [],
			owedCents: 0,
			overdueCents: 0
		},
		{
			engagementId: 'engagement-3',
			kind: 'birth',
			status: 'completed',
			createdAt: '2025-03-01T00:00:00Z',
			endedAt: '2025-10-30T00:00:00Z',
			birthOutcome: 'live_birth',
			pregnancyEndedOn: '2025-09-02',
			doulas: [{ id: 'staff-3', name: 'Bethany Kroll' }],
			contract: { state: 'signed', draftedAt: '2025-03-02T00:00:00Z', signedAt: '2025-03-10T00:00:00Z' },
			owedCents: 0,
			overdueCents: 0
		}
	],
	owed: { cents: 75_000, invoiceCount: 2, oldestOverdueDays: 12 },
	requests: {
		waiting: [
			{
				requestId: 'request-1',
				kind: 'birth',
				dueDate: '2027-05-10',
				state: 'pending',
				requestedBy: 'staff-1',
				requestedByName: 'Anne-Marie Ochieng-Whitfield',
				requestedAt: '2026-12-03T00:00:00Z',
				doulaStaffId: 'staff-4',
				doulaName: 'Bartholomew Fitzgerald-Montgomery Okonkwo-Delacroix'
			},
			{
				requestId: 'request-2',
				kind: 'postpartum',
				state: 'pending',
				requestedBy: 'staff-2',
				requestedByName: 'Persephone Ochieng-Whitfield',
				requestedAt: '2026-12-03T00:00:00Z'
			}
		],
		refused: [
			{
				requestId: 'request-3',
				kind: 'birth',
				state: 'refused',
				requestedBy: 'staff-2',
				requestedByName: 'Persephone Ochieng-Whitfield',
				requestedAt: '2026-11-28T00:00:00Z',
				decidedBy: 'staff-1',
				decidedByName: 'Anne-Marie Ochieng-Whitfield',
				decidedAt: '2026-12-01T00:00:00Z',
				reason: 'The Practice has no Doula free in January to take this on.'
			}
		]
	},
	history: [],
	mergedFrom: [
		{
			clientId: 'client-absorbed-1',
			mergedAt: '2026-06-15T00:00:00Z',
			mergedByStaffId: 'staff-1',
			mergedByName: 'Anne-Marie Ochieng-Whitfield'
		}
	]
};

export const ownNote: ClientNote = {
	id: 'note-1',
	body: `Gave birth at home last time and wants the same.\nMother lives upstairs.\n${'x'.repeat(240)}`,
	authorName: 'Anne-Marie Ochieng-Whitfield',
	authorId: 'staff-1',
	createdAt: '2026-11-20T15:04:00Z',
	changedAt: '2026-11-22T15:00:00Z',
	canChange: true,
	canRemove: true
};

export const otherNote: ClientNote = {
	id: 'note-2',
	body: 'Prefers calls after nine in the morning.',
	authorName: 'Bethany Kroll',
	authorId: 'staff-3',
	createdAt: '2026-10-02T13:30:00Z',
	canChange: false,
	canRemove: false
};

export const notesPage: ClientNotesPage = {
	hasMore: true,
	nextCursor: 'cursor-n2',
	items: [ownNote, otherNote]
};

export const activityPage: RecordActivityPage = {
	hasMore: true,
	nextCursor: 'cursor-2',
	items: [
		{
			id: 'r:request-1:a',
			at: '2026-12-03T15:00:00Z',
			event: 'request_asked',
			actorName: 'Anne-Marie Ochieng-Whitfield',
			actorKind: 'staff',
			request: { requestId: 'request-1', kind: 'birth', state: 'pending' }
		},
		{ id: 'note-activity-3', at: '2026-11-02T15:00:00Z', event: 'note_removed', actorName: 'Bethany Kroll', actorKind: 'staff' },
		{
			id: 'note-activity-2',
			at: '2026-11-01T15:00:00Z',
			event: 'note_changed',
			actorName: 'Anne-Marie Ochieng-Whitfield',
			actorKind: 'staff'
		},
		{
			id: 'note-activity-1',
			at: '2026-10-20T15:00:00Z',
			event: 'note_added',
			actorName: 'Anne-Marie Ochieng-Whitfield',
			actorKind: 'staff'
		},
		{
			id: 'activity-4',
			at: '2026-10-06T15:00:00Z',
			event: 'updated',
			actorName: 'Anne-Marie Ochieng-Whitfield',
			actorKind: 'staff',
			changed: ['addressLine1', 'dateOfBirth', 'phone'],
			changedQuestions: ['Pronouns', 'Consents to photos at the birth', 'Planned setting', 'Care provider']
		},
		{
			id: 'activity-3',
			at: '2026-06-02T15:00:00Z',
			event: 'updated',
			actorName: 'Anne-Marie Ochieng-Whitfield',
			actorKind: 'staff',
			unreadable: true,
			fromMergedRecord: 'client-absorbed-1'
		},
		{ id: 'activity-2', at: '2026-06-01T15:00:00Z', event: 'created', actorName: 'DoulaCloud', actorKind: 'system' }
	]
};

export const lastActivityPage: RecordActivityPage = {
	hasMore: false,
	items: [{ id: 'x', at: '2026-05-01T15:00:00Z', event: 'erased', actorName: 'DoulaCloud', actorKind: 'system' }]
};

