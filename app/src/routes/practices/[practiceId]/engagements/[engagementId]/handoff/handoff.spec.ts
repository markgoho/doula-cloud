import { describe, expect, it } from 'vitest';
import type { Message, OncallEngagementOnCall, Visit } from '#lib/bff.generated.js';
import type { Field } from '#lib/planInstance.js';
import { answeredFields, newMessages, pregnancyLine, whoIsOn } from './handoff.js';

const zone = 'America/New_York';
const now = new Date('2027-02-10T08:00:00Z');

describe('pregnancyLine', () => {
	it('gives the weeks and due date while the pregnancy goes on', () => {
		expect(pregnancyLine({ dueDate: '2027-03-01' }, zone, now)).toBe('37 weeks, due Mar 1');
	});

	it('gives nothing where no due date is recorded', () => {
		expect(pregnancyLine({}, zone, now)).toBeUndefined();
	});

	it('gives the day and time since a live birth, and no due date', () => {
		const line = pregnancyLine({ dueDate: '2027-03-01', birthOutcome: 'live_birth', pregnancyEndedOn: '2027-01-20' }, zone, now);
		expect(line).toBe('Born Jan 20, 3 weeks postpartum');
	});

	it('says that one of twins was not born alive', () => {
		const line = pregnancyLine({ birthOutcome: 'live_birth', pregnancyEndedOn: '2027-01-20', babies: 2, babiesBornAlive: 1 }, zone, now);
		expect(line).toMatch(/^Born .*, 1 of 2 babies born alive$/);
	});

	it('gives only the day a loss happened: no due date, no time since birth', () => {
		const line = pregnancyLine({ dueDate: '2027-03-01', birthOutcome: 'loss', pregnancyEndedOn: '2027-01-20' }, zone, now);
		expect(line).toBe('Pregnancy ended Jan 20');
	});

	it.each([
		{ birthOutcome: 'unknown', pregnancyEndedOn: '2027-01-20' },
		{ birthOutcome: 'loss' },
		{ birthOutcome: 'live_birth' }
	])('says nothing it does not know: %o', (outcome) => {
		expect(pregnancyLine({ dueDate: '2027-03-01', ...outcome }, zone, now)).toBeUndefined();
	});
});

const from = (...senders: Message['senderType'][]): Message[] =>
	senders.map((senderType, index) => ({ messageId: `m${index}`, senderType, senderId: 'x', senderName: 'x', body: 'x', createdAt: '2027-02-10T08:00:00Z' }));

describe('newMessages', () => {
	it('counts only what the Client wrote after the last Staff reply', () => {
		expect(newMessages({ items: from('client', 'staff', 'client'), hasMore: false })).toEqual({
			shown: [expect.objectContaining({ messageId: 'm2' })],
			words: '1 new message'
		});
	});

	it('shows the newest three of a longer run', () => {
		const read = newMessages({ items: from('staff', 'client', 'client', 'client', 'client'), hasMore: true });
		expect(read?.words).toBe('4 new messages');
		expect(read?.shown.map((message) => message.messageId)).toEqual(['m2', 'm3', 'm4']);
	});

	it('says there are more where the run fills the page', () => {
		expect(newMessages({ items: from('client'), hasMore: true })?.words).toBe('1+ new messages');
	});

	it('gives nothing for an empty or an answered thread', () => {
		expect(newMessages({ items: [], hasMore: false })).toBeUndefined();
		expect(newMessages({ items: from('client', 'staff'), hasMore: false })).toBeUndefined();
	});
});

const field = (id: string, type: Field['type'] = 'long_text'): Field => ({ id, type, label: id, order: 0 });

describe('answeredFields', () => {
	it('keeps the answered questions and the sections that hold one', () => {
		const fields = [field('first'), field('labor', 'section_header'), field('lights'), field('music'), field('baby', 'section_header'), field('bath'), field('end', 'section_header')];
		expect(answeredFields({ fields, answers: { lights: 'Low' } }).map((each) => each.id)).toEqual(['labor', 'lights']);
		expect(answeredFields({ fields, answers: {} })).toEqual([]);
	});
});

describe('whoIsOn', () => {
	const clock = { timeZone: zone, changesAt: '08:00' };
	const priya = { staffId: 'priya', name: 'Priya Raman', stretches: [], onCall: [], otherBirthsTonight: 0 };
	const lena = { staffId: 'lena', name: 'Lena Vasquez', stretches: [], onCall: [], otherBirthsTonight: 0 };
	const rule = { startRule: 'gestational_week', startWeek: 37, graceDays: 14 } as const;
	const base: OncallEngagementOnCall = { rule: { ...rule, overridden: false, practice: rule }, doulas: [], gaps: [] };
	const next: Visit = { visitId: 'v', staffId: 'lena', staffName: 'Lena Vasquez', createdAt: '', scheduledAt: '2027-02-11T20:00:00Z', type: 'postpartum', isOffEngagement: false };
	const gap = { engagementId: 'e', staffId: 'priya', staffName: 'Priya Raman' };

	it('names who is on tonight, each Doula’s days, and time away still to come', () => {
		const on = whoIsOn(
			{
				...base,
				window: { start: '2027-02-08', end: '2027-03-15' },
				doulas: [{ ...priya, stretches: [], onCall: [{ start: '2027-02-08', end: '2027-02-28' }] }, lena],
				gaps: [
					{ ...gap, id: 'past', startsAt: '2027-02-08T14:00:00Z', endsAt: '2027-02-09T14:00:00Z' },
					{ ...gap, id: 'next', startsAt: '2027-02-20T14:00:00Z', endsAt: '2027-02-21T14:00:00Z' }
				],
				tonight: { holders: [{ staffId: 'priya', name: 'Priya Raman' }], isNobody: false }
			},
			undefined,
			'lena',
			clock,
			now
		);
		expect(on).toEqual({
			title: 'On call',
			line: 'Tonight: Priya Raman',
			rows: [
				{ label: 'Priya Raman', value: 'Feb 8 to 28' },
				{ label: 'You', value: 'No on-call days' },
				{ label: 'Priya Raman, away', value: 'Sat Feb 20, 9:00am to Sun Feb 21, 9:00am, nobody covering' }
			]
		});
	});

	it('keeps last night’s Doula at 2am, until on call changes over', () => {
		const oneNight = { ...base, window: { start: '2027-02-08', end: '2027-03-15' }, doulas: [{ ...priya, onCall: [{ start: '2027-02-09', end: '2027-02-09' }] }] };
		const valueAt = (at: string) => whoIsOn(oneNight, undefined, undefined, clock, new Date(at))?.rows[0]?.value;
		expect(valueAt('2027-02-10T07:00:00Z')).toBe('Feb 9');
		expect(valueAt('2027-02-10T13:00:00Z')).toBe('No more on-call days');
	});

	it('names the Doula and the next Visit where the work has no on-call days', () => {
		expect(whoIsOn({ ...base, doulas: [priya] }, next, 'priya', clock, now)).toEqual({
			title: 'Doula',
			line: 'You',
			rows: [{ label: 'Next Visit', value: 'Thu Feb 11, 3:00pm, Lena Vasquez' }]
		});
	});

	it('names several Doulas with no Visit to come', () => {
		expect(whoIsOn({ ...base, doulas: [priya, lena] }, undefined, undefined, clock, now)).toEqual({ title: 'Doulas', line: 'Priya Raman, Lena Vasquez', rows: [] });
	});

	it('says No Doula where only a Visit is known, and nothing where neither is', () => {
		expect(whoIsOn(base, next, undefined, clock, now)?.line).toBe('No Doula');
		expect(whoIsOn(base, undefined, undefined, clock, now)).toBeUndefined();
	});
});
