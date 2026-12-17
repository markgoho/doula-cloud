/*
 * The Practice's whole activity (#2006, #3624), as the continuum check
 * sees it.
 *
 * One row for each way an entry draws differently (#720): one that opens
 * something and carries an old and a new value, with the longest names a
 * Practice is likely to type and #530's pasted URL as the actor (#537);
 * one that only happened and carries a fact; one that went wrong; one
 * with no person and no value; and a run folded into one entry. Two days,
 * so the sweep measures the days side by side. `hasMore` is set, so the
 * control that loads the next page is drawn too.
 *
 * One session, the Owner's: a Doula's screen is the same tree with fewer
 * rows and no "Done by", which the BFF's per-row gate and the session
 * decide, so it realizes nothing the sweep has not measured.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { ActivityEntry } from '#lib/activityLedger.js';
import type { StaffSummary } from '#lib/staff.js';
import { practiceSession, type RouteFixture } from '../../../routeFixture.js';
import Page from './+page.svelte';

export const items: ActivityEntry[] = [
	{
		id: 'activity-1',
		group: 'care',
		subjectKind: 'engagement',
		subjectId: 'engagement-1',
		subjectName: 'Persephone Adeyemi-Wollstonecraft',
		action: 'visit_scheduled',
		actorKind: 'staff',
		actorName: 'https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake',
		createdAt: '2026-08-01T14:40:00Z',
		opens: { kind: 'visit', engagementId: 'engagement-1', visitId: 'visit-1' },
		facts: { kind: 'change', values: { scheduledAtBefore: '2026-08-03T17:00:00Z', scheduledAtAfter: '2026-08-04T14:00:00Z' } }
	},
	{
		id: 'activity-2',
		group: 'money',
		subjectKind: 'engagement',
		subjectId: 'engagement-2',
		subjectName: 'Anne-Marie Ochieng-Whitfield',
		action: 'invoice_payment_failed',
		actorKind: 'system',
		actorName: 'DoulaCloud',
		createdAt: '2026-08-01T13:00:00Z',
		opens: { kind: 'invoice', engagementId: 'engagement-2', invoiceId: 'invoice-1' },
		facts: { kind: 'amount', values: { amountCents: 125_000, paymentMethodType: 'card' } }
	},
	{
		id: 'activity-3',
		group: 'care',
		subjectKind: 'engagement',
		subjectId: 'engagement-2',
		subjectName: 'Anne-Marie Ochieng-Whitfield',
		action: 'care_plan_edited',
		actorKind: 'staff',
		actorName: 'Marguerite Vandenberg-Whitfield',
		createdAt: '2026-07-30T16:00:00Z',
		count: 4,
		small: true,
		opens: { kind: 'care_plan', engagementId: 'engagement-2' }
	},
	{
		id: 'activity-4',
		group: 'practice',
		subjectKind: 'practice',
		subjectId: 'practice-1',
		action: 'clients_exported',
		actorKind: 'staff',
		actorName: 'Marguerite Vandenberg-Whitfield',
		createdAt: '2026-07-30T15:00:00Z',
		facts: { kind: 'export', values: { rows: 16, owes: true } }
	},
	{
		id: 'activity-5',
		group: 'practice',
		subjectKind: 'practice',
		subjectId: 'practice-1',
		action: 'mfa_required_disabled',
		actorKind: 'staff',
		actorName: 'Marguerite Vandenberg-Whitfield',
		createdAt: '2026-07-30T14:00:00Z'
	}
];

export const members: StaffSummary[] = [
	{
		staffId: 'staff-2',
		name: 'Marguerite Vandenberg-Whitfield',
		email: 'marguerite@example.test',
		roles: ['admin'],
		employmentType: 'employee',
		workState: 'NY',
		workStateReportedAt: '2026-01-01T00:00:00Z',
		hasNpi: false
	}
];

export const fixture: RouteFixture = {
	name: "The Practice's whole activity, as an Owner",
	component: Page,
	params: { practiceId: 'practice-1' },
	url: 'https://example.test/practices/practice-1/activity',
	pageData: practiceSession(['owner']),
	respond: (path) =>
		jsonResponse(path.includes('/staff') ? { members, invitations: { items: [], hasMore: false } } : { items, hasMore: true, nextCursor: 'cursor-1' }),
	readyText: 'Activity'
};
