import { describe, expect, it } from 'vitest';
import type { EngagementSummary } from './engagementDetail.js';
import { CONNECTION_PROBLEM, RefusalError } from './formErrors.js';
import {
	answerErrors,
	byWeek,
	listVisits,
	MAX_VISITS_AT_ONCE,
	openingAnswers,
	plannedTimes,
	severalVisitsRefusals,
	soonestFirst,
	whatTheClientGets,
	type SeveralVisitsAnswers
} from './severalVisits.js';
import { WEEKDAYS } from './scheduleMonth.js';

const ZONE = 'America/New_York';
const everyDay = WEEKDAYS.map(({ full }) => full);
const answers = (changes: Partial<SeveralVisitsAnswers> = {}): SeveralVisitsAnswers => ({
	weekdays: ['Tuesday', 'Saturday'],
	time: '22:00',
	endTime: '07:00',
	firstDay: '2027-03-09',
	lastDay: '2027-03-20',
	doulas: { Tuesday: 'staff-1' },
	...changes
});
const messages = (changes: Partial<SeveralVisitsAnswers>) => answerErrors(answers(changes), undefined, '').map((error) => error.message);

describe('listVisits', () => {
	it('makes one for each chosen day, the first and the last day included', () => {
		expect(listVisits(answers(), 'staff-2').map((visit) => [visit.day, visit.staffId])).toEqual([
			['2027-03-09', 'staff-1'],
			['2027-03-13', 'staff-2'],
			['2027-03-16', 'staff-1'],
			['2027-03-20', 'staff-2']
		]);
	});

	it('keeps the clock times on a night the clocks change', () => {
		const [before, over] = listVisits(answers({ weekdays: ['Friday', 'Saturday'], firstDay: '2027-03-12', lastDay: '2027-03-13' }), '');

		expect(plannedTimes(before!, ZONE)).toEqual({ scheduledAt: '2027-03-13T03:00:00.000Z', scheduledEndAt: '2027-03-13T12:00:00.000Z' });
		expect(plannedTimes(over!, ZONE)).toEqual({ scheduledAt: '2027-03-14T03:00:00.000Z', scheduledEndAt: '2027-03-14T11:00:00.000Z' });
	});
});

describe('answerErrors', () => {
	it('takes a Visit a night for twelve weeks and no more', () => {
		expect(messages({ weekdays: everyDay, firstDay: '2027-01-01', lastDay: '2027-03-25' })).toEqual([]);
		expect(messages({ weekdays: everyDay, firstDay: '2027-01-01', lastDay: '2027-03-26' })).toEqual([
			`Choose an earlier last day. You can add up to ${MAX_VISITS_AT_ONCE} Visits at a time`
		]);
		expect(messages({ weekdays: everyDay, firstDay: '2027-01-01', lastDay: '9999-12-31' })).toHaveLength(1);
	});

	it('says what is missing or cannot be', () => {
		const opening = openingAnswers(ZONE, new Date('2026-12-23T02:00:00Z'));
		expect(messages(opening)).toEqual([
			'Select at least one day of the week',
			'Enter the time the Visits start',
			'Enter the last day'
		]);
		expect(messages({ firstDay: '' })).toEqual(['Enter the first day']);
		expect(messages({ lastDay: '2027-03-08' })).toEqual(['Choose a last day that is the same as the first day or later']);
		expect(messages({ weekdays: ['Monday'], lastDay: '2027-03-10' })).toEqual([
			'None of those days of the week are between the first day and the last'
		]);
	});
});

describe('the list', () => {
	it('is grouped by week, soonest first', () => {
		const visits = soonestFirst(listVisits(answers(), '').toReversed());

		expect(byWeek(visits).map(({ week, visits: inWeek }) => [week, inWeek.map((visit) => visit.day)])).toEqual([
			['2027-03-07', ['2027-03-09', '2027-03-13']],
			['2027-03-14', ['2027-03-16', '2027-03-20']]
		]);
	});
});

describe('whatTheClientGets', () => {
	const client = { clientHasEmail: true, clientEmailSuppressed: false, clientPortalInviteStatus: 'accepted' } as EngagementSummary;
	const email = (changes: Partial<EngagementSummary> = {}, now = '2027-03-01T00:00:00Z') =>
		whatTheClientGets({ ...client, ...changes }, listVisits(answers(), ''), ZONE, new Date(now))[0]?.value;

	it('is one email for all of them, where one is sent', () => {
		expect(email()).toBe('1 email now, for all 4 Visits');
		expect(email({ clientHasEmail: false })).toBe('None. No email address on file');
		expect(email({}, '2027-04-01T00:00:00Z')).toBe('None. No Visit is still to come');
	});
});

describe('severalVisitsRefusals', () => {
	it('leads to the Visit each is about, and says the rest whole', () => {
		const visits = listVisits(answers(), '');
		const refusal = new RefusalError('No.', { 'visits[2].scheduledEndAt': 'Too long', visits: 'Too many' });

		const [first, ...rest] = severalVisitsRefusals(refusal, visits, ZONE);
		expect(first?.message).toMatch(/Mar 16.*: Too long$/);
		expect(first?.targetId).toBe('listed-visit-2');
		expect(rest).toEqual([{ message: 'Too many' }]);
	});

	it('says a lost connection in the words for one, and passes on anything else', () => {
		expect(severalVisitsRefusals(new TypeError('Failed to fetch'), [], ZONE)).toEqual([{ message: CONNECTION_PROBLEM }]);
		expect(severalVisitsRefusals(new RefusalError('This Client was merged.'), [], ZONE)).toEqual([{ message: 'This Client was merged.' }]);
		expect(severalVisitsRefusals([{ message: 'As built.' }], [], ZONE)).toEqual([{ message: 'As built.' }]);
	});
});
