import { describe, expect, it, vi } from 'vitest';

import { formatCalendarDay, formatInstantWithClock, formatInstantWithSeconds } from './dates.js';
import { jsonResponse } from './testResponse.js';
import {
	activityEventText,
	activityIcon,
	activityLedgerColumns,
	clientActivityLedgerColumns,
	describeActivityAction,
	loadEngagementActivityPage,
	loadPortalActivityPage,
	hasLedgerRowClockTime,
	loadPracticeActivityPage,
	type ActivityEntry
} from './activityLedger.js';
import type { EngagementReference } from './engagementDetail.js';
import { staffActivityPhrase, staffActivityPhrasedActions } from './staffActivityPhrases.js';
import { iconManifest } from './components/atoms/Icon/manifest.js';

describe('describeActivityAction', () => {
	it.each([
		['invoice_raised', 'Invoice raised'],
		['contract_signed', 'Contract signed'],
		['created', 'Created'],
		['engagement_created', 'Engagement created']
	])('turns %s into %s', (action, want) => {
		expect(describeActivityAction(action)).toBe(want);
	});
});

describe('activityIcon', () => {
	it('gives every labeled action an icon from the manifest', () => {
		for (const action of staffActivityPhrasedActions()) expect(iconManifest).toContain(activityIcon(action));
	});

	it.each([
		['visit_logged', 'calendar-blank'],
		['offer_sent', 'handshake'],
		['contract_signed', 'signature'],
		['invoice_paid', 'receipt'],
		['payment_recorded', 'receipt'],
		['birth_plan_acknowledged', 'clipboard-text'],
		['on_call_rule_changed', 'phone-call'],
		['contract_amount_overridden', 'hand-coins'],
		['an_action_not_yet_met', 'clock-counter-clockwise']
	])('reads %s as %s', (action, icon) => {
		expect(activityIcon(action)).toBe(icon);
	});

	it('leaves no Engagement action on the default', () => {
		const engagementFamilies = /^(visit|offer|contract|invoice|payment|birth_plan|care_plan|on_call|coverage_gap|doula)_/;
		const onDefault = staffActivityPhrasedActions().filter(
			(action) => engagementFamilies.test(action) && activityIcon(action) === 'clock-counter-clockwise'
		);
		expect(onDefault).toEqual([]);
	});
});

describe('activityEventText', () => {
	it('reads the detail sentence first, as the What column does', () => {
		const row: ActivityEntry = {
			action: 'visit_reassigned',
			actorKind: 'staff',
			actorName: 'Renata',
			detail: 'Visit reassigned from Maya to Lena',
			createdAt: '2026-11-19T15:00:00Z'
		};
		expect(activityEventText(row, 'UTC')).toBe(activityLedgerColumns('UTC')[1]!.accessor(row));
	});
});

const reference: EngagementReference = { practiceId: 'practice-1', engagementId: 'engagement-1' };

describe('loadPracticeActivityPage', () => {
	it('reads the first page without a cursor parameter', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [], hasMore: false }));

		await loadPracticeActivityPage(fetcher, 'practice-1', '');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/activity');
	});

	it('encodes a cursor onto the next page', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [], hasMore: false }));

		await loadPracticeActivityPage(fetcher, 'practice-1', 'a b/c');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/activity?cursor=a%20b%2Fc');
	});

	it('throws a refusal, so PaginatedList can catch it', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('nope', 403));

		await expect(loadPracticeActivityPage(fetcher, 'practice-1', '')).rejects.toThrow('nope');
	});
});

describe('loadEngagementActivityPage', () => {
	it('reads the record-scoped path', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [], hasMore: false }));

		await loadEngagementActivityPage(fetcher, reference, '');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagements/engagement-1/activity');
	});

	it('encodes a cursor onto the next page', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [], hasMore: false }));

		await loadEngagementActivityPage(fetcher, reference, 'a b/c');

		expect(fetcher).toHaveBeenCalledWith(
			'/api/practices/practice-1/engagements/engagement-1/activity?cursor=a%20b%2Fc'
		);
	});

	it('asks the BFF for one kind, beside the cursor (#2755)', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [], hasMore: false }));

		await loadEngagementActivityPage(fetcher, reference, 'next', 'money');

		expect(fetcher).toHaveBeenCalledWith(
			'/api/practices/practice-1/engagements/engagement-1/activity?cursor=next&kind=money'
		);
	});

	it('throws a refusal, so PaginatedList can catch it', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('nope', 403));

		await expect(loadEngagementActivityPage(fetcher, reference, '')).rejects.toThrow('nope');
	});
});

describe('loadPortalActivityPage', () => {
	it('reads the portal path', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [], hasMore: false }));

		await loadPortalActivityPage(fetcher, 'engagement-1', '');

		expect(fetcher).toHaveBeenCalledWith('/api/portal/engagements/engagement-1/activity');
	});

	it('encodes a cursor onto the next page', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [], hasMore: false }));

		await loadPortalActivityPage(fetcher, 'engagement-1', 'a b/c');

		expect(fetcher).toHaveBeenCalledWith('/api/portal/engagements/engagement-1/activity?cursor=a%20b%2Fc');
	});

	it('throws a refusal, so PaginatedList can catch it', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('nope', 403));

		await expect(loadPortalActivityPage(fetcher, 'engagement-1', '')).rejects.toThrow('nope');
	});
});

const entry = (overrides: Partial<ActivityEntry> = {}): ActivityEntry => ({
	action: 'visit_reassigned',
	actorKind: 'staff',
	actorName: 'Renata Ruiz',
	createdAt: '2026-03-04T10:00:00Z',
	...overrides
});

// eslint-disable-next-line unicorn/no-null -- the write side records an empty side of a change as JSON null, never an absent key
const recordedNull = null;

describe('activityLedgerColumns: an Engagement fact, from what to what (#1423)', () => {
	const what = activityLedgerColumns('America/New_York')[1];

	it.each([
		['care_phase_changed', { statusBefore: 'intake', statusAfter: 'active' }, 'Care phase changed for the Client: Intake to Active'],
		[
			'engagement_completed',
			{
				statusBefore: 'active',
				statusAfter: 'completed',
				endingReasonBefore: recordedNull,
				endingReasonAfter: 'care_complete',
				endingNoteBefore: recordedNull,
				endingNoteAfter: 'Baby arrived safely'
			},
			'Care for the Client ended: Active to Completed. Reason: The work finished as agreed'
		],
		[
			'engagement_completed',
			{ statusBefore: 'intake', statusAfter: 'completed' },
			'Care for the Client ended: Intake to Completed'
		],
		[
			'engagement_reopened',
			{ statusBefore: 'completed', statusAfter: 'active', endingReasonBefore: 'client_withdrew', endingReasonAfter: recordedNull },
			'Care for the Client reopened: Completed to Active'
		],
		['kind_changed', { kindBefore: 'birth', kindAfter: 'postpartum' }, 'Type of care changed for the Client: Birth to Postpartum'],
		[
			'due_date_changed',
			{ dueDateBefore: '2027-03-01', dueDateAfter: '2027-03-15' },
			`Due date changed for the Client: ${formatCalendarDay('2027-03-01')} to ${formatCalendarDay('2027-03-15')}`
		],
		// #2118: a first due date reads from "Not given", the word the
		// summary card's Due row and the Request pages use for the same gap.
		[
			'due_date_changed',
			{ dueDateBefore: recordedNull, dueDateAfter: '2027-03-15' },
			`Due date changed for the Client: Not given to ${formatCalendarDay('2027-03-15')}`
		],
		[
			'birth_outcome_recorded',
			{
				birthOutcomeBefore: recordedNull,
				birthOutcomeAfter: 'unknown',
				pregnancyEndedOnBefore: recordedNull,
				pregnancyEndedOnAfter: recordedNull
			},
			'Birth outcome recorded for the Client: Not recorded to The Practice never learned what happened'
		],
		[
			'birth_outcome_recorded',
			{
				birthOutcomeBefore: 'loss',
				birthOutcomeAfter: recordedNull,
				pregnancyEndedOnBefore: '2027-03-04',
				pregnancyEndedOnAfter: recordedNull
			},
			`Birth outcome recorded for the Client: The pregnancy ended without a living baby, ${formatCalendarDay('2027-03-04')} to Not recorded`
		]
	])('reads %s off its diff', (action, diff, want) => {
		expect(what.accessor(entry({ action, diff }))).toBe(want);
	});

	it('shows an unlabeled value as it is stored, rather than dropping the change', () => {
		expect(what.accessor(entry({ action: 'care_phase_changed', diff: { statusBefore: 'intake', statusAfter: 'paused' } }))).toBe(
			'Care phase changed for the Client: Intake to paused'
		);
		expect(
			what.accessor(
				entry({
					action: 'engagement_completed',
					diff: { statusBefore: 'active', statusAfter: 'completed', endingReasonAfter: 'moved_away' }
				})
			)
		).toBe('Care for the Client ended: Active to Completed. Reason: moved_away');
	});

	it.each([
		['no diff at all, as the practice-wide feed sends', 'engagement_completed', undefined],
		['no before side', 'kind_changed', { kindAfter: 'birth' }],
		['no after side', 'kind_changed', { kindBefore: 'birth' }],
		['no status move, only a reason', 'engagement_completed', { endingReasonAfter: 'care_complete' }]
	])('falls back to the action alone given %s', (_case, action, diff) => {
		expect(what.accessor(entry({ action, diff }))).toBe(staffActivityPhrase(action));
	});

	it('reads no diff for an action that is not one of these facts', () => {
		expect(what.accessor(entry({ action: 'visit_scheduled', diff: { scheduledAtBefore: recordedNull } }))).toBe(
			'Visit time for the Client updated'
		);
	});

	// #2066: a plan save says which plan from its action alone.
	it('names the plan a save changed', () => {
		expect(what.accessor(entry({ action: 'care_plan_edited' }))).toBe('Care Plan for the Client changed');
		expect(what.accessor(entry({ action: 'birth_plan_edited', subjectName: 'Amara' }))).toBe(
			'Birth Plan for Amara changed'
		);
	});

	it('never puts the ending note in the sentence', () => {
		const diff = { statusBefore: 'active', statusAfter: 'completed', endingNoteAfter: 'private words' };

		expect(what.accessor(entry({ action: 'engagement_completed', diff }))).not.toContain('private words');
	});
});

describe('activityLedgerColumns', () => {
	it('shows the reassignment as a move between two named people', () => {
		const what = activityLedgerColumns('America/New_York')[1];

		expect(what.accessor(entry({ detail: 'Visit reassigned from Ana Silva to Mira Osei' }))).toBe(
			'Visit reassigned from Ana Silva to Mira Osei'
		);
	});

	describe('which Visit a reassignment moved (#2666)', () => {
		const detail = 'Visit reassigned from Ana Silva to Mira Osei';
		const scheduledAt = '2026-11-13T21:00:00Z';
		const addedAt = '2026-11-02T10:11:00Z';

		it('names a dated Visit by its date, on the Engagement ledger from the diff', () => {
			const what = activityLedgerColumns('America/New_York')[1];

			expect(what.accessor(entry({ detail, diff: { visitScheduledAt: scheduledAt, visitCreatedAt: addedAt } }))).toBe(
				`Visit on ${formatInstantWithClock(scheduledAt, 'America/New_York')} reassigned from Ana Silva to Mira Osei`
			);
		});

		it('names a Visit with no date by when it was added', () => {
			const what = activityLedgerColumns('America/New_York')[1];

			expect(what.accessor(entry({ detail, diff: { visitScheduledAt: recordedNull, visitCreatedAt: addedAt } }))).toBe(
				`Visit not yet scheduled (added ${formatInstantWithSeconds(addedAt, 'America/New_York')}) reassigned from Ana Silva to Mira Osei`
			);
		});

		it('keeps a row written before the Visit was recorded as it was', () => {
			const what = activityLedgerColumns('America/New_York')[1];

			expect(what.accessor(entry({ detail, diff: { assignedStaffIdBefore: 'a', assignedStaffIdAfter: 'b' } }))).toBe(detail);
			expect(what.accessor(entry())).toBe('Visit for the Client given to another doula');
		});

		it('names the Visit on the Practice-wide feed from its two fields', () => {
			const what = activityLedgerColumns('America/New_York')[1];

			expect(what.accessor(entry({ subjectName: 'Grace Whitfield', visitScheduledAt: scheduledAt, visitAddedAt: addedAt }))).toBe(
				`Visit on ${formatInstantWithClock(scheduledAt, 'America/New_York')} for Grace Whitfield given to another doula`
			);
			expect(what.accessor(entry({ subjectName: 'Grace Whitfield', visitAddedAt: addedAt }))).toBe(
				`Visit not yet scheduled (added ${formatInstantWithSeconds(addedAt, 'America/New_York')}) for Grace Whitfield given to another doula`
			);
		});

		it('names both Doulas on the Practice-wide feed when the row carries them (#2672)', () => {
			const what = activityLedgerColumns('America/New_York')[1];
			const move = { subjectName: 'Grace Whitfield', reassignedFromName: 'Delia Marchetti', reassignedToName: 'Priya Raman' };

			expect(what.accessor(entry({ ...move, visitScheduledAt: scheduledAt, visitAddedAt: addedAt }))).toBe(
				`Visit on ${formatInstantWithClock(scheduledAt, 'America/New_York')} for Grace Whitfield reassigned from Delia Marchetti to Priya Raman`
			);
			expect(what.accessor(entry({ ...move, visitAddedAt: addedAt }))).toBe(
				`Visit not yet scheduled (added ${formatInstantWithSeconds(addedAt, 'America/New_York')}) for Grace Whitfield reassigned from Delia Marchetti to Priya Raman`
			);
			expect(what.accessor(entry({ ...move, reassignedFromName: 'a former colleague' }))).toBe(
				'Visit for Grace Whitfield reassigned from a former colleague to Priya Raman'
			);
		});

		it('leaves any other action alone', () => {
			const what = activityLedgerColumns('America/New_York')[1];

			expect(what.accessor(entry({ action: 'visit_logged', visitScheduledAt: scheduledAt }))).toBe('Visit added for the Client');
		});
	});

	it('says what a Contracts download took, from its diff (#2954)', () => {
		const what = activityLedgerColumns('America/New_York')[1];
		const diff = { view: 'signed', sentFrom: '2026-10-01', sentTo: '2026-10-31', rows: 3, searched: false };

		expect(what.accessor(entry({ action: 'contracts_exported', diff }))).toBe('Contracts downloaded. 3 Contracts: signed, sent in October 2026');
		expect(what.accessor(entry({ action: 'contracts_exported' }))).toBe('Contracts downloaded');
	});

	// #2871: the download's row says what left, never the search's text.
	it('says what an Invoices download took, from its diff', () => {
		const what = activityLedgerColumns('America/New_York')[1];
		const diff = { view: 'unpaid', sentFrom: '2026-10-01', sentTo: '2026-10-31', rows: 14, searched: true };

		expect(what.accessor(entry({ action: 'invoices_exported', diff }))).toBe(
			'Invoices downloaded. 14 Invoices: Unpaid, sent in October 2026, with a search'
		);
		expect(what.accessor(entry({ action: 'invoices_exported' }))).toBe('Invoices downloaded');
		expect(what.accessor(entry({ action: 'invoices_exported', diff: { nope: true } }))).toBe('Invoices downloaded');
	});

	it('says what left in a Clients download (#2891)', () => {
		const what = activityLedgerColumns('America/New_York')[1];
		const diff = { owes: true, doulaId: 'staff-2', rows: 16, searched: true };

		expect(what.accessor(entry({ action: 'clients_exported', diff }))).toBe("Clients downloaded. 16 Clients: who owe money, one Doula's, with a search");
		expect(what.accessor(entry({ action: 'clients_exported' }))).toBe('Clients downloaded');
		expect(what.accessor(entry({ action: 'clients_exported', diff: { nope: true } }))).toBe('Clients downloaded');
	});

	it('says what a change to the on-call rule changed, from its diff', () => {
		const what = activityLedgerColumns('America/New_York')[1];
		const week = { startRule: 'gestational_week', startWeek: 37, graceDays: 14 };
		const said = (after: object) =>
			what.accessor(entry({ action: 'practice_on_call_changed', diff: { before: week, after: { ...week, ...after } } }));

		expect(said({ startWeek: 38 })).toBe('On-call rule changed from week 37 to week 38.');
		expect(said({ graceDays: 21 })).toBe('On-call rule changed: on call now runs 21 days past the due date, not 14.');
		expect(said({ graceDays: 1 })).toBe('On-call rule changed: on call now runs 1 day past the due date, not 14.');
		expect(said({ startRule: 'attachment_granted' })).toBe('On-call rule changed to start on the day a Doula takes the birth.');
		expect(
			what.accessor(
				entry({
					action: 'practice_on_call_changed',
					diff: { before: { ...week, startRule: 'attachment_granted' }, after: { ...week, startWeek: 36 } }
				})
			)
		).toBe('On-call rule changed to start at week 36 of pregnancy.');
		expect(said({ startWeek: 38, graceDays: 21 })).toBe(
			'On-call rule changed from week 37 to week 38, and on call now runs 21 days past the due date, not 14.'
		);
	});

	it('keeps the fixed words for an on-call rule change whose diff cannot be read', () => {
		const what = activityLedgerColumns('America/New_York')[1];

		expect(what.accessor(entry({ action: 'practice_on_call_changed' }))).toBe('On-call rule changed');
		expect(what.accessor(entry({ action: 'practice_on_call_changed', diff: { before: 'x', after: 5 } }))).toBe(
			'On-call rule changed'
		);
		expect(
			what.accessor(
				entry({
					action: 'practice_on_call_changed',
					diff: {
						before: { startRule: 'gestational_week', startWeek: 37, graceDays: 14 },
						after: { startRule: 'gestational_week', startWeek: 37, graceDays: 14 }
					}
				})
			)
		).toBe('On-call rule changed');
	});

	it("says the row's own words for an entry carrying no detail (#2006)", () => {
		const what = activityLedgerColumns('America/New_York')[1];

		expect(what.accessor(entry({ action: 'invoice_raised' }))).toBe('Invoice created for the Client');
	});

	it('names the person a roster change happened to (#1148)', () => {
		const what = activityLedgerColumns('America/New_York')[1];

		expect(
			what.accessor(
				entry({ action: 'roles_changed', subjectKind: 'membership', subjectName: 'Renata Alvarez' })
			)
		).toBe('Roles changed for Renata Alvarez');
	});

	it('names the Client an Engagement row is about (#2006)', () => {
		const what = activityLedgerColumns('America/New_York')[1];

		expect(
			what.accessor(entry({ action: 'invoice_raised', subjectKind: 'engagement', subjectName: 'Amara' }))
		).toBe('Invoice created for Amara');
	});

	it('wraps only the What column, on every ledger (#2098, #2112)', () => {
		expect(activityLedgerColumns('America/New_York').map((column) => Boolean(column.wraps))).toEqual([false, true, false]);
		expect(clientActivityLedgerColumns('America/New_York').map((column) => Boolean(column.wraps))).toEqual([false, true, false]);
	});

	it("does not append a subject name to the server's own detail sentence (#1148)", () => {
		const what = activityLedgerColumns('America/New_York')[1];

		expect(
			what.accessor(
				entry({ detail: 'Visit reassigned from Ana Silva to Mira Osei', subjectName: 'Renata Alvarez' })
			)
		).toBe('Visit reassigned from Ana Silva to Mira Osei');
	});
});

describe('clientActivityLedgerColumns (#708)', () => {
	it('keeps the staff column set everywhere but the event text', () => {
		const staff = activityLedgerColumns('America/New_York');
		const client = clientActivityLedgerColumns('America/New_York');

		expect(client.map((column) => column.label)).toEqual(staff.map((column) => column.label));
		expect(client[0].accessor(entry())).toBe(staff[0].accessor(entry()));
		expect(client[2].accessor(entry())).toBe(staff[2].accessor(entry()));
	});

	it('says the register phrase, not the raw action, for the row the ticket names', () => {
		const what = clientActivityLedgerColumns('America/New_York')[1];

		expect(what.accessor(entry({ action: 'birth_plan_edited' }))).toBe('Your birth plan was updated.');
	});

	it("ignores a detail sentence, which is the staff register's own prose", () => {
		const what = clientActivityLedgerColumns('America/New_York')[1];

		expect(
			what.accessor(
				entry({ action: 'visit_logged', detail: 'Visit reassigned from Ana Silva to Mira Osei' })
			)
		).toBe('A visit was added to your care.');
	});

	it('never names a Staff member a subject name would carry (#1148)', () => {
		const what = clientActivityLedgerColumns('America/New_York')[1];

		expect(
			what.accessor(entry({ action: 'birth_plan_edited', subjectName: 'Renata Alvarez' }))
		).toBe('Your birth plan was updated.');
	});

	it('refuses an action the register does not phrase', () => {
		const what = clientActivityLedgerColumns('America/New_York')[1];

		expect(() => what.accessor(entry({ action: 'offer_sent' }))).toThrow('no Client wording');
	});
});

describe('hasLedgerRowClockTime', () => {
	const now = new Date('2026-08-14T20:12:00Z');
	const row: ActivityEntry = {
		action: 'invoice_raised',
		actorKind: 'staff',
		actorName: 'Mark Goho',
		subjectName: 'Amara',
		createdAt: '2026-08-14T18:12:00Z'
	};

	it('is false for a row that reads "2 hours ago"', () => {
		expect(hasLedgerRowClockTime(row, now)).toBe(false);
	});

	it('is true for a row old enough to read a clock time', () => {
		expect(hasLedgerRowClockTime({ ...row, createdAt: '2026-08-10T18:12:00Z' }, now)).toBe(true);
	});

	it('is true for a recent row that names the time of the Visit it moved', () => {
		expect(
			hasLedgerRowClockTime({ ...row, action: 'visit_reassigned', visitScheduledAt: '2026-08-20T14:00:00Z' }, now)
		).toBe(true);
	});
});

const own = (overrides: Partial<ActivityEntry>) => activityEventText(entry(overrides), 'America/New_York');

describe('activityEventText: the Engagement record names no Client (#3105)', () => {
	it.each([
		['visit_logged', 'Visit added'],
		['contract_edited', 'Contract changed'],
		['portal_account_provisioned', 'Login created'],
		['offer_sent', 'Offer sent'],
		['contract_signed', 'Contract signed']
	])('says %s without "for the Client"', (action, want) => {
		expect(own({ action })).toBe(want);
	});

	it('still names the Client on a ledger that spans Clients', () => {
		expect(activityLedgerColumns('UTC')[1]!.accessor(entry({ action: 'visit_logged', subjectName: 'Amara Osei' }))).toBe(
			'Visit added for Amara Osei'
		);
	});

	it.each([
		['care_phase_changed', { statusBefore: 'intake', statusAfter: 'active' }, 'Care became Active'],
		['engagement_reopened', { statusBefore: 'completed', statusAfter: 'active' }, 'Care reopened as Active'],
		[
			'engagement_completed',
			{ statusBefore: 'active', statusAfter: 'completed', endingReasonAfter: 'care_complete' },
			'Care ended. Reason: The work finished as agreed'
		],
		['kind_changed', { kindBefore: 'birth', kindAfter: 'postpartum' }, 'Type of care changed from Birth to Postpartum'],
		[
			'due_date_changed',
			{ dueDateBefore: '2027-03-01', dueDateAfter: '2027-03-15' },
			`Due date changed from ${formatCalendarDay('2027-03-01')} to ${formatCalendarDay('2027-03-15')}`
		],
		['due_date_changed', { dueDateBefore: recordedNull, dueDateAfter: '2027-03-15' }, `Due date set to ${formatCalendarDay('2027-03-15')}`],
		['due_date_changed', { dueDateBefore: '2027-03-01', dueDateAfter: recordedNull }, 'Due date removed'],
		[
			'birth_outcome_recorded',
			{ birthOutcomeBefore: recordedNull, birthOutcomeAfter: 'live_birth', pregnancyEndedOnBefore: recordedNull, pregnancyEndedOnAfter: '2026-10-01' },
			`Birth outcome recorded: The baby was born alive, ${formatCalendarDay('2026-10-01')}`
		],
		[
			'birth_outcome_recorded',
			{ birthOutcomeBefore: 'unknown', birthOutcomeAfter: 'loss', pregnancyEndedOnBefore: recordedNull, pregnancyEndedOnAfter: recordedNull },
			'Birth outcome changed from The Practice never learned what happened to The pregnancy ended without a living baby'
		]
	])('says %s as a change a person would say', (action, diff, want) => {
		expect(own({ action, diff })).toBe(want);
	});

	it.each([
		['care_phase_changed', { statusBefore: 'intake' }, 'Care phase changed'],
		['engagement_completed', { statusAfter: 'completed' }, 'Care ended'],
		['kind_changed', { kindAfter: 'birth' }, 'Type of care changed'],
		['due_date_changed', { dueDateBefore: '2027-03-01' }, 'Due date changed'],
		['due_date_changed', { dueDateBefore: recordedNull, dueDateAfter: 4 }, 'Due date changed'],
		['due_date_changed', { dueDateAfter: '2027-03-15' }, 'Due date changed'],
		['birth_outcome_recorded', { birthOutcomeAfter: 'loss' }, 'Birth outcome recorded'],
		['birth_outcome_recorded', { birthOutcomeBefore: 'loss' }, 'Birth outcome recorded'],
		['birth_outcome_recorded', { birthOutcomeBefore: 'loss', birthOutcomeAfter: 4 }, 'Birth outcome recorded']
	])('falls back to the action alone for %s with a diff it cannot read', (action, diff, want) => {
		expect(own({ action, diff })).toBe(want);
	});

	it('tells added Visits apart by the day each is booked for', () => {
		expect(own({ action: 'visit_logged', diff: { visitScheduledAt: '2026-12-03T19:00:00Z' } })).toBe(
			`Visit added for ${formatInstantWithClock('2026-12-03T19:00:00Z', 'America/New_York')}`
		);
		expect(own({ action: 'visit_logged', diff: { visitScheduledAt: recordedNull } })).toBe('Visit added with no date yet');
		expect(own({ action: 'visit_logged', diff: { assignedStaffId: 'staff-1' } })).toBe('Visit added');
	});

	it('names no Client for a reassignment either', () => {
		expect(own({ action: 'visit_reassigned' })).toBe('Visit given to another Doula');
		expect(own({ action: 'visit_reassigned', reassignedFromName: 'Maya', reassignedToName: 'Lena' })).toBe(
			'Visit reassigned from Maya to Lena'
		);
	});

	it("keeps the words of an action that is not an Engagement's", () => {
		expect(own({ action: 'payment_terms_changed' })).toBe('Payment terms changed');
	});

	it("keeps the server's own sentence", () => {
		expect(own({ action: 'offer_sent', detail: 'Offer sent to Lena Vasquez' })).toBe('Offer sent to Lena Vasquez');
	});
});
