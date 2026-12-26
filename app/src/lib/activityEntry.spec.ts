import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ActivityEntry, ActivityOpens } from './activityLedger.js';
import {
	activityKindsOf,
	actionTitle,
	entryValue,
	entryView,
	entryWhen,
	loadActivityPage,
	loadClientMoments,
	narrowingQuery,
	opensHref,
	titledActions
} from './activityEntry.js';

const ZONE = 'America/New_York';
const NOW = new Date('2026-12-16T17:00:00Z');
const P = 'p1';

beforeAll(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(NOW);
});

afterAll(() => {
	vi.useRealTimers();
});

function entry(overrides: Partial<ActivityEntry> = {}): ActivityEntry {
	return {
		id: 'a1',
		action: 'invoice_raised',
		actorKind: 'staff',
		actorName: 'Priya Raman',
		actorStaffId: 's2',
		createdAt: '2026-12-16T14:40:00Z',
		...overrides
	};
}

const settingsChange = (before: unknown, after: unknown) => value({ kind: 'change', values: { before, after } }, 'practice_on_call_changed');

describe('activityKindsOf', () => {
	it('keeps the kinds an address names that are offered, in the order they are drawn', () => {
		expect(activityKindsOf('money,care,weather')).toEqual(['care', 'money']);
		expect(activityKindsOf('money,care', [{ kind: 'money' }])).toEqual(['money']);
		expect(activityKindsOf(new URLSearchParams().get('kind'))).toEqual([]);
	});
});

describe('opensHref', () => {
	const cases: [ActivityOpens, string | undefined][] = [
		[{ kind: 'engagement', engagementId: 'e1' }, '/practices/p1/engagements/e1'],
		[{ kind: 'contract', engagementId: 'e1', contractId: 'c1' }, '/practices/p1/engagements/e1#contract-c1'],
		[{ kind: 'invoice', engagementId: 'e1', invoiceId: 'i1' }, '/practices/p1/engagements/e1#invoice-i1'],
		[{ kind: 'visit', engagementId: 'e1', visitId: 'v1' }, '/practices/p1/engagements/e1#visit-v1'],
		[{ kind: 'offers', engagementId: 'e1' }, '/practices/p1/engagements/e1#offers'],
		[{ kind: 'doula_fees', engagementId: 'e1' }, '/practices/p1/engagements/e1#doula-fees'],
		[{ kind: 'care_plan', engagementId: 'e1' }, '/practices/p1/engagements/e1#care-plan'],
		[{ kind: 'birth_plan', engagementId: 'e1' }, '/practices/p1/engagements/e1#birth-plan'],
		[{ kind: 'superbill', engagementId: 'e1', superbillId: 'b1' }, '/practices/p1/engagements/e1/superbills/b1'],
		[{ kind: 'claim', engagementId: 'e1', claimId: 'k1' }, '/practices/p1/engagements/e1/claims/k1'],
		[{ kind: 'client', clientId: 'c9' }, '/practices/p1/clients/c9'],
		[{ kind: 'consultation_request', requestId: 'r1' }, '/practices/p1/consultation-requests/r1'],
		[{ kind: 'staff', staffId: 's1' }, '/practices/p1/staff/s1'],
		[{ kind: 'settings', section: 'agreement' }, '/practices/p1/settings/billing-setup'],
		[{ kind: 'settings', section: 'rates' }, '/practices/p1/settings/rates'],
		[{ kind: 'settings', section: 'care_plan' }, '/practices/p1/settings/plan-templates'],
		[{ kind: 'settings', section: 'birth_plan' }, '/practices/p1/settings/plan-templates?plan=birth_plan'],
		[{ kind: 'settings' }, '/practices/p1/settings/'],
		[{ kind: 'engagement' }, '/practices/p1/engagements/'],
		[{ kind: 'contract' }, '/practices/p1/engagements/#contract-'],
		[{ kind: 'invoice' }, '/practices/p1/engagements/#invoice-'],
		[{ kind: 'visit' }, '/practices/p1/engagements/#visit-'],
		[{ kind: 'superbill' }, '/practices/p1/engagements//superbills/'],
		[{ kind: 'claim' }, '/practices/p1/engagements//claims/'],
		[{ kind: 'client' }, '/practices/p1/clients/'],
		[{ kind: 'consultation_request' }, '/practices/p1/consultation-requests/'],
		[{ kind: 'staff' }, '/practices/p1/staff/'],
		[JSON.parse('{"kind":"unknown"}') as ActivityOpens, undefined]
	];
	it.each(cases)('builds the address for %o', (opens, href) => {
		expect(opensHref(opens, P)).toBe(href);
	});
});

describe('titles', () => {
	it('words every action it knows and humanizes one it does not', () => {
		expect(titledActions()).toContain('invoice_raised');
		expect(titledActions()).toEqual([...titledActions()].toSorted((a, b) => a.localeCompare(b)));
		expect(actionTitle('visit_scheduled')).toBe('Visit moved');
		expect(actionTitle('brand_new_thing')).toBe('Brand new thing');
	});
});

const value = (facts: ActivityEntry['facts'], action = 'x') => entryValue(entry({ action, facts }), ZONE);
const payer = (values: Record<string, unknown>) => value({ kind: 'payer', values });
const mailing = (values: Record<string, unknown>) => value({ kind: 'mailing', values }, 'claim_mailing_corrected');
const care = (values: Record<string, unknown>) => value({ kind: 'change', values }, 'care_phase_changed');
const named = (action: string, values: Record<string, unknown>) => value({ kind: 'change', values }, action);
const onCall = (after: unknown) => named('on_call_narrowing_changed', { attachedStaffName: 'Priya Raman', after });

const night = (day: string) => ({ from: day, to: day });

describe('the values the retired detail sentence held (#3986)', () => {
	it('gives the reason a Superbill was voided with, as a label and a value', () => {
		expect(value({ kind: 'reason', values: { voidReason: 'Wrong dates' } }, 'superbill_voided')).toEqual({ typed: 'Reason: Wrong dates' });
	});

	it('names the Visits and hours an Invoice covers (#4285)', () => {
		const visits = [
			{ visitId: 'v1', kind: 'overnight', minutes: 480, day: '2025-12-03' },
			{ visitId: 'v2', kind: 'daytime', minutes: 240 }
		];
		expect(value({ kind: 'amount', values: { amountCents: 50_000, hoursCents: 64_000, visits } }, 'invoice_raised')).toEqual({
			fact: '$500.00, hours came to $640.00, 2 Visits, 12 hours: Dec 3, 2025, 8 hours overnight; No date, 4 hours, daytime'
		});
		expect(value({ kind: 'amount', values: { amountCents: 50_000, hoursCents: 50_000, visits: [] } }, 'invoice_raised')).toEqual({ fact: '$500.00' });
		expect(value({ kind: 'amount', values: { amountCents: 50_000, reminders: 'before' } }, 'invoice_raised')).toEqual({ fact: '$500.00, reminders 3 days before it is due' });
	});

	it('says a refund was made in the Stripe account', () => {
		expect(value({ kind: 'amount', values: { amountCents: -5000, origin: 'stripe_dashboard' } }, 'payment_refunded')).toEqual({
			fact: "$50.00, in this Practice's Stripe account"
		});
	});

	it('says how a refund made by hand went back', () => {
		expect(value({ kind: 'amount', values: { amountCents: -5000, method: 'check' } }, 'payment_refunded')).toEqual({ fact: '$50.00, by check' });
	});

	it('shows a reversed Payment with no minus sign', () => {
		expect(value({ kind: 'amount', values: { amountCents: -5000 } }, 'payment_reversed')).toEqual({ fact: '$50.00' });
	});

	it('names the Doula and the days on call now', () => {
		expect(onCall([{ from: '2026-12-20', to: '2026-12-24' }])).toEqual({ fact: 'Priya Raman, Dec 20 to Dec 24' });
		expect(onCall([{ from: '2026-12-20' }])).toEqual({ fact: 'Priya Raman, from Dec 20' });
		expect(onCall([{ to: '2026-12-24' }])).toEqual({ fact: 'Priya Raman, until Dec 24' });
		expect(onCall([])).toEqual({ fact: 'Priya Raman, all on-call days' });
		expect(onCall(undefined)).toEqual({ fact: 'Priya Raman, all on-call days' });
	});

	it('names every stretch a Doula holds now', () => {
		expect(onCall([night('2026-12-20'), night('2026-12-22'), night('2027-01-02')])).toEqual({ fact: 'Priya Raman, Dec 20, 22, Jan 2' });
		expect(onCall([{ to: '2026-12-20' }, night('2026-12-22'), { from: '2026-12-24' }])).toEqual({
			fact: 'Priya Raman, until Dec 20, Dec 22, from Dec 24'
		});
		expect(named('on_call_narrowing_changed', {})).toBeUndefined();
	});

	it('says which mail went', () => {
		expect(named('invoice_notice_sent', { notice: 'raised' })).toEqual({ fact: 'New Invoice' });
		expect(named('invoice_notice_sent', { notice: 'payment_received' })).toEqual({ fact: 'Payment received' });
		expect(named('invoice_notice_sent', { notice: 'reminder' })).toEqual({ fact: 'Reminder' });
		expect(named('invoice_notice_sent', {})).toBeUndefined();
	});

	it('names the service stated as not covered', () => {
		expect(named('invoice_medicaid_override', { service: 'Overnight care' })).toEqual({ typed: 'Not covered: Overnight care' });
		expect(named('invoice_medicaid_override', {})).toBeUndefined();
		expect(named('invoice_medicaid_override', {})).toBeUndefined();
	});
});

describe('postpartum hours and rates (#4282)', () => {
	it.each([
		[{ kind: 'birth', amountCentsBefore: 150_000, amountCentsAfter: 180_000 }, { was: 'Birth $1,500.00', now: '$1,800.00' }],
		[{ kind: 'postpartum_included', minutesAfter: 750 }, { fact: 'Postpartum hours included with a birth 12.5 hours' }],
		[{ kind: 'postpartum_hourly', amountCentsBefore: 4500 }, { was: 'Postpartum hourly rate $45.00', now: 'none' }],
		[{ amountCentsAfter: 5500 }, { fact: 'Rate $55.00' }]
	])('says which rate moved: %j', (values, said) => {
		expect(named('practice_rate_changed', values)).toEqual(said);
	});

	it.each([
		[{ minutesBefore: 60, minutesAfter: 1440 }, { was: '1 hour', now: '24 hours' }],
		[{ minutesAfter: 1440, overnightMinutesAfter: 480 }, { fact: '24 hours daytime, 8 hours overnight' }],
		[{ minutesBefore: 0, overnightMinutesBefore: 480 }, { was: '8 hours overnight', now: 'none' }]
	])('says how many hours a Contract holds: %j', (values, said) => {
		expect(named('contract_hours_changed', values)).toEqual(said);
	});
});

describe('hours added to a signed Contract (#4284)', () => {
	it.each(['contract_hours_added', 'contract_hours_withdrawn', 'contract_hours_agreed'])('%s says which hours', (action) => {
		expect(named(action, { minutes: 600 })).toEqual({ fact: '10 more hours' });
		expect(named(action, { minutes: 600, overnightMinutes: 480 })).toEqual({ fact: '10 more hours, daytime, and 8 hours overnight' });
	});

	it('names no hours for care added at one price', () => {
		expect(named('contract_hours_added', { amountCents: 90_000 })).toBeUndefined();
	});
});

describe('AI assistants (#4636)', () => {
	it.each([
		['assistant_connected', { assistant: 'claude' }, 'Claude'],
		['assistant_disconnected', { assistant: 'chatgpt', connectedStaffName: 'Dee Whitlock' }, 'ChatGPT, connected by Dee Whitlock'],
		['assistant_suggested', { assistant: 'claude', target: 'contract_terms' }, 'Contract terms, through Claude'],
		['practice_contract_terms_changed', { assistant: 'claude' }, 'through Claude'],
		['care_plan_questions_changed', { assistant: 'claude' }, 'through Claude'],
		['assistant_suggested', { assistant: 'another', target: 'other_words' }, 'other_words, through another']
	])('%s %j', (action, values, fact) => {
		expect(named(action, values)).toEqual({ fact });
	});

	it('names no assistant on wording a person changed by hand', () => {
		expect(named('practice_contract_terms_changed', {})).toBeUndefined();
	});
});

describe('a corrected mailing (#4232)', () => {
	it('gives what it said before and what it says now', () => {
		expect(mailing({ mailedOnBefore: '2026-12-09', mailedOnAfter: '2026-12-08' })).toEqual({ was: 'mailed Dec 9', now: 'mailed Dec 8' });
		expect(
			mailing({
				delayReasonBefore: 'A court case',
				delayReasonAfter: 'A declared disaster in your county',
				delayEndedOnBefore: '2026-12-01',
				delayEndedOnAfter: '2026-12-02'
			})
		).toEqual({ was: 'A court case, delay ended Dec 1', now: 'A declared disaster in your county, delay ended Dec 2' });
	});

	it('says when one side stated no cause', () => {
		expect(mailing({ reviewCauseBefore: '', reviewCauseAfter: 'A court order to pay' })).toEqual({
			was: 'no cause for the review',
			now: 'A court order to pay'
		});
	});
});

describe('entryValue', () => {
	it('reads no facts as no value', () => {
		expect(entryValue(entry(), ZONE)).toBeUndefined();
	});

	it('reads an amount with its due day and how it was paid', () => {
		expect(value({ kind: 'amount', values: { amountCents: 75_000, dueOn: '2027-01-14', paymentMethodType: 'card' } })).toEqual({
			fact: '$750.00, due Jan 14, 2027, by card'
		});
		expect(value({ kind: 'amount', values: { amountCents: 50_000, part: 1, parts: 3 } })).toEqual({ fact: '$500.00, payment schedule, 1 of 3' });
		expect(value({ kind: 'amount', values: { amountCentsAfter: 5000, method: 'cash' } })).toEqual({ fact: '$50.00, in cash' });
		expect(value({ kind: 'amount', values: { totalCents: 100 } })).toEqual({ fact: '$1.00' });
		expect(value({ kind: 'amount', values: {} })).toBeUndefined();
	});

	it('reads a change as was and now, or a fact when only now is known', () => {
		expect(value({ kind: 'change', values: { statusBefore: 'intake', statusAfter: 'active' } })).toEqual({ was: 'Intake', now: 'Active' });
		expect(value({ kind: 'change', values: { kindAfter: 'postpartum' } })).toEqual({ fact: 'Postpartum' });
		expect(value({ kind: 'change', values: { dueDateBefore: '2027-02-02', dueDateAfter: '2026-12-29' } })).toEqual({
			was: 'Feb 2, 2027',
			now: 'Dec 29'
		});
		expect(value({ kind: 'change', values: { visitTypeBefore: 'prenatal', visitTypeAfter: 'birth' } })).toEqual({ was: 'Prenatal', now: 'Birth' });
		expect(value({ kind: 'change', values: { remindersBefore: 'none', remindersAfter: 'both' } })).toEqual({ was: 'None', now: '3 days before and 3 days after it is due' });
		expect(value({ kind: 'change', values: { placeBefore: undefined, placeAfter: 'office' } })).toEqual({ fact: 'An office' });
		expect(value({ kind: 'change', values: { hoursKindBefore: 'daytime', hoursKindAfter: 'overnight' } })).toEqual({ was: 'Daytime', now: 'Overnight' });
		expect(value({ kind: 'change', values: { scheduledAtAfter: '2026-12-18T15:00:00Z' } })).toEqual({ fact: 'Dec 18, 10:00am' });
		expect(value({ kind: 'change', values: { amountCentsBefore: 100, amountCentsAfter: 200 } })).toEqual({ was: '$1.00', now: '$2.00' });
		expect(value({ kind: 'change', values: { netDaysBefore: 1, netDaysAfter: 14 } })).toEqual({ was: '1 day', now: '14 days' });
		expect(value({ kind: 'change', values: { netDaysBefore: '7', netDaysAfter: 30 } })).toEqual({ fact: '30 days' });
		expect(value({ kind: 'change', values: { nameAfter: 'Rooted' } })).toEqual({ fact: 'Rooted' });
		expect(value({ kind: 'change', values: { timezoneAfter: 'America/Chicago' } })).toEqual({ fact: 'America/Chicago' });
		expect(value({ kind: 'change', values: { nameAfter: '' } })).toBeUndefined();
		expect(value({ kind: 'change', values: { other: 1 } })).toBeUndefined();
	});

	it('reads the number for urgent calls on both sides, set or not (#3933)', () => {
		const set = { phoneBefore: '', lineBefore: '', phoneAfter: '+15855550142', lineAfter: 'Labor' };
		const removed = { phoneBefore: '+15855550142', lineBefore: 'Labor', phoneAfter: '', lineAfter: '' };
		expect(named('practice_urgent_calls_changed', set)).toEqual({ was: 'Not set', now: '(585) 555-0142, Labor' });
		expect(named('practice_urgent_calls_changed', removed)).toEqual({
			was: '(585) 555-0142, Labor',
			now: 'Not set'
		});
	});

	it('reads the Visit that started care, and the phases when no Visit did', () => {
		const phases = { statusBefore: 'intake', statusAfter: 'active' };
		const cause = (causedBy: string) => ({ ...phases, causedBy, visitScheduledAt: '2027-03-07T15:00:00Z' });
		expect(care(cause('visit_logged'))).toEqual({ fact: 'Visit added Mar 7, 2027' });
		expect(care(cause('visit_scheduled'))).toEqual({ fact: 'Visit booked Mar 7, 2027' });
		expect(care({ ...cause('visit_logged'), visitScheduledAt: '2026-12-20T03:00:00Z' })).toEqual({ fact: 'Visit added Dec 19' });
		expect(care(cause('brand_new_thing'))).toEqual({ was: 'Intake', now: 'Active' });
		expect(care(phases)).toEqual({ was: 'Intake', now: 'Active' });
	});

	it('reads a planned end with the start it belongs to (#3935)', () => {
		const scheduledAtAfter = '2026-12-19T03:00:00Z';
		const scheduledEndAtAfter = '2026-12-19T11:00:00Z';
		expect(value({ kind: 'change', values: { scheduledAtBefore: scheduledAtAfter, scheduledAtAfter, scheduledEndAtAfter } })).toEqual({
			was: 'Dec 18, 10:00pm',
			now: 'Dec 18, 10:00pm to Dec 19, 6:00am'
		});
		expect(value({ kind: 'change', values: { scheduledAtBefore: scheduledAtAfter } })).toEqual({ was: 'Dec 18, 10:00pm', now: 'Not yet scheduled' });
		expect(value({ kind: 'change', values: { scheduledAtAfter: undefined } })).toBeUndefined();
		expect(value({ kind: 'doula', values: { visitScheduledAt: '2026-12-18T18:00:00Z', visitScheduledEndAt: '2026-12-18T20:00:00Z' } })).toEqual({
			fact: 'Dec 18, 1:00pm to 3:00pm'
		});
	});

	it('says a Visit was saved over another, on every entry that can be (#3935)', () => {
		const at = '2026-12-18T18:00:00Z';
		expect(value({ kind: 'doula', values: { visitScheduledAt: at, overlapAllowed: true } })).toEqual({ fact: 'Dec 18, 1:00pm, overlapped another Visit' });
		expect(value({ kind: 'doula', values: { visitScheduledAt: at, visitsAddedTogether: 12 } })).toEqual({ fact: 'Dec 18, 1:00pm, one of 12 added together' });
		expect(value({ kind: 'doula', values: { visitScheduledAt: at, visitsAddedTogether: 12, overlapAllowed: true } })).toEqual({
			fact: 'Dec 18, 1:00pm, one of 12 added together, overlapped another Visit'
		});
		expect(value({ kind: 'change', values: { scheduledAtBefore: at, scheduledAtAfter: at, overlapAllowed: true } })).toEqual({
			was: 'Dec 18, 1:00pm',
			now: 'Dec 18, 1:00pm, overlapped another Visit'
		});
		expect(value({ kind: 'doula', values: { assignedStaffNameBefore: 'Delphine Roux', assignedStaffNameAfter: 'Priya Raman', overlapAllowed: true } })).toEqual({
			was: 'Delphine Roux',
			now: 'Priya Raman, overlapped another Visit'
		});
	});

	it('says the Client was emailed of a Visit added or moved (#4757)', () => {
		const at = '2026-12-18T18:00:00Z';
		expect(value({ kind: 'doula', values: { visitScheduledAt: at, clientEmailed: true } })).toEqual({ fact: 'Dec 18, 1:00pm, Client emailed' });
		expect(value({ kind: 'change', values: { scheduledAtBefore: at, clientEmailed: true } })).toEqual({ was: 'Dec 18, 1:00pm', now: 'Not yet scheduled, Client emailed' });
	});

	it('reads roles and employment type', () => {
		expect(value({ kind: 'change', values: { roles: { from: 'doula', to: 'doula,admin' } } })).toEqual({ was: 'Doula', now: 'Doula, Admin' });
		expect(value({ kind: 'change', values: { employmentType: { to: 'contractor' } } })).toEqual({ fact: 'Contractor' });
		expect(value({ kind: 'change', values: { employmentType: {} } })).toBeUndefined();
	});

	it('reads the time on call changes over, and no value where only the rule moved', () => {
		expect(settingsChange({ changesAt: '08:00' }, { changesAt: '19:30' })).toEqual({ was: 'Changes over at 8:00am', now: '7:30pm' });
		expect(settingsChange({ graceDays: 14, changesAt: '08:00' }, { graceDays: 10, changesAt: '08:00' })).toBeUndefined();
		expect(settingsChange(undefined, undefined)).toBeUndefined();
	});

	it('reads one birth’s on-call start, and the Practice’s rule where it has none', () => {
		const change = (before: unknown, after: unknown) => value({ kind: 'change', values: { before, after } }, 'on_call_rule_changed');
		const none: unknown = JSON.parse('{"startRule":null,"startWeek":null}');
		expect(change(none, { startRule: 'gestational_week', startWeek: 39 })).toEqual({ was: "The Practice's rule", now: 'Week 39' });
		expect(change({ startRule: 'attachment_granted', startWeek: undefined }, none)).toEqual({
			was: 'The day a Doula took the birth',
			now: "The Practice's rule"
		});
		expect(value({ kind: 'change', values: {} }, 'on_call_rule_changed')).toEqual({ was: "The Practice's rule", now: "The Practice's rule" });
	});

	it('reads the day a pregnancy ended', () => {
		expect(value({ kind: 'change', values: { pregnancyEndedOnAfter: '2026-12-10' } }, 'birth_outcome_recorded')).toEqual({ fact: 'Dec 10' });
		expect(value({ kind: 'change', values: {} }, 'birth_outcome_recorded')).toBeUndefined();
		const twins = { pregnancyEndedOnAfter: '2026-12-10', babiesAfter: 2 };
		expect(value({ kind: 'change', values: twins }, 'birth_outcome_recorded')).toEqual({ fact: 'Dec 10, 2 babies' });
		expect(value({ kind: 'change', values: { ...twins, babiesBornAliveAfter: 1 } }, 'birth_outcome_recorded')).toEqual({
			fact: 'Dec 10, 1 of 2 babies born alive'
		});
	});

	it('reads who pays, with its day or how the check came out', () => {
		expect(payer({ payer: 'New York Medicaid', effectiveFrom: '2026-12-01' })).toEqual({ fact: 'New York Medicaid, from Dec 1' });
		expect(payer({ payerBefore: 'New York Medicaid', payer: 'Fidelis Care', effectiveFrom: '2027-03-01' })).toEqual({
			was: 'New York Medicaid',
			now: 'Fidelis Care, from Mar 1, 2027'
		});
		expect(payer({ payerBefore: 'TRICARE', payer: 'TRICARE', effectiveFrom: '2026-12-01' })).toEqual({ fact: 'TRICARE, from Dec 1' });
		expect(payer({ payer: 'Fidelis Care', effectiveTo: '2027-06-30' })).toEqual({ fact: 'Fidelis Care, last day Jun 30, 2027' });
		expect(payer({ payer: 'Fidelis Care', outcome: 'covered' })).toEqual({ fact: 'Fidelis Care, covered' });
		expect(payer({ payer: 'Fidelis Care', outcome: 'not_covered' })).toEqual({ fact: 'Fidelis Care, not covered' });
		expect(payer({ payer: 'Fidelis Care', outcome: 'plan_not_enrolled' })).toEqual({ fact: 'Fidelis Care, covered, not enrolled' });
		expect(payer({ payer: 'Fidelis Care', outcome: 'failed' })).toEqual({ fact: 'Fidelis Care, not confirmed' });
		expect(payer({})).toBeUndefined();
	});

	it('reads a doula, a kind of care, a reason, a gap and an export', () => {
		expect(value({ kind: 'doula', values: { assignedStaffNameBefore: 'Delphine Roux', assignedStaffNameAfter: 'Priya Raman' } })).toEqual({
			was: 'Delphine Roux',
			now: 'Priya Raman'
		});
		expect(value({ kind: 'doula', values: { attachedStaffName: 'Lena Vasquez' } })).toEqual({ fact: 'Lena Vasquez' });
		expect(value({ kind: 'doula', values: { assignedStaffName: 'Lena Vasquez' } })).toEqual({ fact: 'Lena Vasquez' });
		expect(value({ kind: 'doula', values: { assignedStaffName: 'Lena Vasquez', visitScheduledAt: '2027-01-05T15:00:00Z' } })).toEqual({ fact: 'Jan 5, 2027, 10:00am' });
		expect(value({ kind: 'doula', values: {} })).toBeUndefined();
		expect(value({ kind: 'care', values: { kind: 'birth' } })).toEqual({ fact: 'Birth' });
		expect(value({ kind: 'care', values: {} })).toBeUndefined();
		expect(value({ kind: 'reason', values: { reason: 'duplicate' } })).toEqual({ fact: 'Already asked, or a duplicate' });
		expect(value({ kind: 'reason', values: { reason: 'login_deleted' } }, 'offer_withdrawn')).toEqual({ fact: 'Account deleted' });
		expect(value({ kind: 'reason', values: { reason: 'spam' } })).toBeUndefined();
		expect(value({ kind: 'reason', values: {} })).toBeUndefined();
		expect(value({ kind: 'gap', values: { after: { startsAt: '2026-12-16T14:00:00Z', endsAt: '2026-12-16T20:00:00Z' } } })).toEqual({
			fact: 'Dec 16, 9:00am to 3:00pm, nobody covering'
		});
		expect(value({ kind: 'gap', values: { before: { startsAt: '2026-12-16T14:00:00Z', endsAt: '2026-12-18T20:00:00Z' } } })).toEqual({
			fact: 'Dec 16, 9:00am to Dec 18, 3:00pm, nobody covering'
		});
		expect(value({ kind: 'decline', values: { reason: 'I am away that week' } })).toEqual({ typed: 'I am away that week' });
		expect(value({ kind: 'decline', values: {} })).toBeUndefined();
		expect(value({ kind: 'support_person', values: { supportPersonName: 'Alex Rivera', seesMessages: true } })).toEqual({ fact: 'Alex Rivera, can see Messages' });
		expect(value({ kind: 'support_person', values: { supportPersonName: 'Alex Rivera', seesMessages: false } })).toEqual({ fact: 'Alex Rivera' });
		expect(value({ kind: 'gap', values: {} })).toBeUndefined();
		expect(value({ kind: 'export', values: { count: 3 } }, 'nothing_exported')).toBeUndefined();
		expect(value({ kind: 'export', values: { rows: 16, owes: true } }, 'clients_exported')).toEqual({ fact: '16 Clients: who owe money' });
	});
});

describe('entryWhen', () => {
	it('says the clock under a day heading, and the day otherwise', () => {
		expect(entryWhen('2026-12-16T14:40:00Z', ZONE, true, NOW)).toBe('9:40am');
		expect(entryWhen('2026-12-16T14:40:00Z', ZONE, false, NOW)).toBe('today, 9:40am');
		expect(entryWhen('2026-11-27T14:40:00Z', ZONE, false, NOW)).toBe('Nov 27');
		expect(entryWhen('2026-11-27T14:40:00Z', ZONE, false)).toBe('Nov 27');
	});
});

const here = { practiceId: P, engagementId: 'e1', clientId: 'c1' };
const careStart = (values: Record<string, unknown>) =>
	entryView(entry({ action: 'care_phase_changed', facts: { kind: 'change', values } }), { here, zone: ZONE, now: NOW });
const title = (overrides: Partial<ActivityEntry>) => entryView(entry(overrides), { here, zone: ZONE, now: NOW }).title;

describe('entryView', () => {

	it('opens what the server says, with its subject, value and who and when', () => {
		const view = entryView(
			entry({
				opens: { kind: 'invoice', engagementId: 'e1', invoiceId: 'i1' },
				facts: { kind: 'amount', values: { amountCents: 75_000 } },
				subjectName: 'Millie Boyd'
			}),
			{ here: { practiceId: P }, zone: ZONE, viewerId: 's1', subjectOf: (row) => row.subjectName, isClockOnly: true, now: NOW }
		);
		expect(view).toEqual({
			id: 'a1',
			at: '2026-12-16T14:40:00Z',
			icon: expect.any(String) as string,
			title: 'Invoice sent',
			href: '/practices/p1/engagements/e1#invoice-i1',
			subject: 'Millie Boyd',
			value: { fact: '$750.00' },
			meta: 'Priya Raman, 9:40am',
			isSmall: false,
			isAlarm: false
		});
	});

	it('says when an act made with no signal was written, beside when it arrived (#1933)', () => {
		const view = entryView(entry({ writtenAt: '2026-12-15T19:14:00Z' }), { here: { practiceId: P }, zone: ZONE, isClockOnly: true, now: NOW });
		expect(view.meta).toBe('Priya Raman, 9:40am. Written yesterday, 2:14pm');
	});

	it('opens nothing for the page it is on, or when the server sends nothing', () => {
		const onEngagement = entryView(entry({ opens: { kind: 'engagement', engagementId: 'e1' } }), { here, zone: ZONE, now: NOW });
		const onClient = entryView(entry({ opens: { kind: 'client', clientId: 'c1' } }), { here, zone: ZONE, now: NOW });
		const nothing = entryView(entry({ id: undefined }), { here, zone: ZONE, now: NOW });
		expect(onEngagement.href).toBeUndefined();
		expect(onClient.href).toBeUndefined();
		expect(nothing.href).toBeUndefined();
		expect(nothing.id).toBe('invoice_raised-2026-12-16T14:40:00Z');
		expect(entryView(entry({ opens: { kind: 'engagement', engagementId: 'e2' } }), { here, zone: ZONE, now: NOW }).href).toBe(
			'/practices/p1/engagements/e2'
		);
	});

	it('names the viewer as you, leaves out a Client acting for herself, and marks small and alarming entries', () => {
		expect(entryView(entry({ actorStaffId: 's1' }), { here, zone: ZONE, viewerId: 's1', now: NOW }).meta).toBe('You, today, 9:40am');
		expect(entryView(entry({ actorKind: 'client' }), { here, zone: ZONE, now: NOW }).meta).toBe('Today, 9:40am');
		const failed = entryView(entry({ action: 'invoice_payment_failed', small: true }), { here, zone: ZONE, now: NOW });
		expect(failed.isAlarm).toBe(true);
		expect(failed.isSmall).toBe(true);
		expect(entryView(entry({ action: 'payment_refund_failed' }), { here, zone: ZONE, now: NOW })).toMatchObject({ title: 'Refund failed', isAlarm: true });
	});

	it('titles a new Engagement as work, with its kind of care (#4115)', () => {
		const created = entryView(entry({ action: 'engagement_created', facts: { kind: 'care', values: { kind: 'postpartum' } } }), { here, zone: ZONE, now: NOW });
		expect(created).toMatchObject({ title: 'Care added', value: { fact: 'Postpartum' } });
	});

	it('titles care started by a Visit and by Start care the same, and tells them apart by the value (#4434)', () => {
		const phases = { statusBefore: 'intake', statusAfter: 'active' };
		const caused = { ...phases, causedBy: 'visit_logged', visitScheduledAt: '2026-12-20T15:00:00Z' };
		expect(careStart(caused)).toMatchObject({ title: 'Care started', value: { fact: 'Visit added Dec 20' } });
		expect(careStart(phases)).toMatchObject({ title: 'Care started', value: { was: 'Intake', now: 'Active' } });
	});

	it('keeps the titles of care ending and reopening', () => {
		expect(title({ action: 'engagement_completed' })).toBe('Care ended');
		expect(title({ action: 'engagement_reopened' })).toBe('Care reopened');
	});

	it('words a loss, a first booking and a folded run', () => {
		expect(title({ action: 'birth_outcome_recorded', facts: { kind: 'change', values: { birthOutcomeAfter: 'loss' } } })).toBe('Pregnancy ended');
		expect(title({ action: 'birth_outcome_recorded', facts: { kind: 'change', values: { birthOutcomeAfter: 'live_birth' } } })).toBe('Birth recorded');
		expect(title({ action: 'visit_scheduled', facts: { kind: 'change', values: { scheduledAtAfter: '2026-12-18T15:00:00Z' } } })).toBe('Visit booked');
		expect(
			title({
				action: 'visit_scheduled',
				facts: { kind: 'change', values: { scheduledAtBefore: '2026-12-17T15:00:00Z', scheduledAtAfter: '2026-12-18T15:00:00Z' } }
			})
		).toBe('Visit moved');
		expect(title({ action: 'visit_scheduled' })).toBe('Visit moved');
		expect(title({ action: 'care_plan_edited', count: 2 })).toBe('Care Plan changed twice');
		expect(title({ action: 'care_plan_edited', count: 4 })).toBe('Care Plan changed 4 times');
	});
});

describe('reads', () => {
	it('builds the narrowing query', () => {
		expect(narrowingQuery({})).toBe('');
		expect(narrowingQuery({ kind: 'money', person: 's1', client: 'c1', engagement: 'e1' }, 'next')).toBe(
			'?kind=money&person=s1&client=c1&engagement=e1&cursor=next'
		);
	});

	it('loads a page of activity and a Client’s moments, and says why one was refused', async () => {
		const page = { items: [entry()], hasMore: false };
		const fetcher = vi.fn(async () => Response.json(page));
		await expect(loadActivityPage(fetcher, P, { kind: 'care' })).resolves.toEqual(page);
		expect(fetcher).toHaveBeenCalledWith('/api/practices/p1/activity?kind=care');
		await expect(loadClientMoments(fetcher, P, 'c1')).resolves.toEqual(page.items);
		expect(fetcher).toHaveBeenLastCalledWith('/api/practices/p1/clients/c1/moments');

		const refused = vi.fn(async () => Response.json({ error: { message: 'Choose a Client at this Practice' } }, { status: 400 }));
		await expect(loadActivityPage(refused, P, {})).rejects.toThrow('Choose a Client at this Practice');
		await expect(loadClientMoments(refused, P, 'c1')).rejects.toThrow('Choose a Client at this Practice');
	});
});

describe('the portal and due date locks (#4318)', () => {
	it('says why portal access ended', () => {
		expect(value({ kind: 'reason', values: { reason: 'name_and_email_changed' } }, 'portal_access_ended')).toEqual({ fact: 'Name and email changed' });
	});

	it('says the weeks of care, for one Client and for the Practice (ADR-0090)', () => {
		expect(value({ kind: 'change', values: { careWeeksBefore: 6, careWeeksAfter: 1 } }, 'care_length_changed')).toEqual({ was: '6 weeks', now: '1 week' });
		const usual = { birthWeeksBefore: 6, birthWeeksAfter: 8, postpartumWeeksBefore: 12, postpartumWeeksAfter: 26 };
		expect(value({ kind: 'change', values: usual }, 'practice_care_length_changed')).toEqual({
			was: 'Birth 6 weeks, postpartum 12 weeks',
			now: 'Birth 8 weeks, postpartum 26 weeks'
		});
	});

	it('marks an overridden due date', () => {
		expect(value({ kind: 'change', values: { dueDateBefore: '2027-03-01', dueDateAfter: '2028-03-01', overridden: true } }, 'due_date_changed')).toHaveProperty('now', 'Mar 1, 2028, 8-week limit overridden');
	});
});

const change = (action: string, values: Record<string, unknown>) => entryValue(entry({ action, facts: { kind: 'change', values } }), ZONE);

describe('the family picks their Doula (#4289)', () => {
	it.each([
		['offer_booked', { attachedStaffName: 'Lena Vasquez', familyPick: true }, { fact: "Lena Vasquez, family's pick" }],
		['offer_booked', { attachedStaffName: 'Imani Brooks', familyPick: false }, { fact: 'Imani Brooks' }],
		['offer_booked', {}, undefined],
		['family_met_doula', { attachedStaffName: 'Lena Vasquez', familyMetOnAfter: '2026-12-14' }, { fact: 'Lena Vasquez, Dec 14' }],
		['family_met_doula', { attachedStaffName: 'Lena Vasquez', familyMetOnBefore: '2026-12-14' }, { fact: 'Lena Vasquez, date removed' }],
		['family_pick_new_day', { familyDecidesByBefore: '2026-12-08', familyDecidesByAfter: '2026-12-20' }, { was: 'Dec 8', now: 'Dec 20' }],
		['family_pick_new_day', {}, undefined]
	])('%s carries %o', (action, values, expected) => {
		expect(change(action, values)).toEqual(expected);
	});
});

const awaySide = (overrides: Record<string, unknown> = {}) => ({
	staffName: 'Priya Raman',
	startsAt: '2026-12-16T14:00:00Z',
	endsAt: '2026-12-16T20:00:00Z',
	...overrides
});
const awayChange = (before: unknown, after: unknown) => value({ kind: 'gap', values: { before, after } }, 'coverage_gap_updated');

describe('a time away (#2945)', () => {
	it('says who is away, when, and who covers', () => {
		expect(value({ kind: 'gap', values: { after: awaySide({ coveringStaffName: 'Bo Ng' }) } }, 'coverage_gap_created')).toEqual({
			fact: 'Priya Raman, Dec 16, 9:00am to 3:00pm, Bo Ng covering'
		});
	});

	it('says the time and the cover before and after a change', () => {
		expect(awayChange(awaySide(), awaySide({ coveringStaffName: 'Bo Ng', endsAt: '2026-12-16T21:00:00Z' }))).toEqual({
			was: 'Priya Raman, Dec 16, 9:00am to 3:00pm, nobody covering',
			now: 'Dec 16, 9:00am to 4:00pm, Bo Ng covering'
		});
	});

	it('names the new Doula when the time moves to another', () => {
		expect(awayChange(awaySide(), awaySide({ staffName: 'Bo Ng' }))).toEqual({
			was: 'Priya Raman, Dec 16, 9:00am to 3:00pm, nobody covering',
			now: 'Bo Ng, Dec 16, 9:00am to 3:00pm, nobody covering'
		});
	});

	it('says it once when only the reason changed', () => {
		expect(awayChange(awaySide(), awaySide())).toEqual({ fact: 'Priya Raman, Dec 16, 9:00am to 3:00pm, nobody covering' });
	});
});
