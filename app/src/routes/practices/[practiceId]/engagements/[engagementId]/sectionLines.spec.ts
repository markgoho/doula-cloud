import { describe, expect, it } from 'vitest';
import {
	FAILED_WORDS,
	SECTION_ICONS,
	activityLine,
	birthOutcomeLine,
	contractLine,
	doulaFeesLine,
	hoursLine,
	invoicesLine,
	kindOfCareLine,
	messagesLine,
	offersLine,
	onCallLine,
	payerLine,
	planLine,
	planWords,
	superbillsLine,
	claimsLine,
	visitsLine,
	type ContractInput,
	type HoursInput,
	type InvoicesInput,
	type OnCallInput,
	type SuperbillsInput,
	type ClaimsInput
} from './sectionLines.js';
import type { SectionHeading } from './sectionOrder.js';

const failed = { words: FAILED_WORDS, label: 'could not be read', tone: 'error' };

describe('the icons', () => {
	const headings: SectionHeading[] = [
		'On call',
		'Birth outcome',
		'Birth Plan',
		'Visits',
		'Hours',
		'Messages',
		'Care Plan',
		'Contract',
		'Payer',
		'Invoices',
		'Superbills',
		'Claims',
		'Offers',
		'Doula fees',
		'Activity',
		'Kind of care'
	];

	it('gives every section an icon', () => {
		expect(Object.keys(SECTION_ICONS).toSorted(compare)).toEqual(headings.toSorted(compare));
	});
});

describe('hoursLine', () => {
	const daytime = { kind: 'daytime' as const, boughtMinutes: 1200, usedMinutes: 630, leftMinutes: 570, overMinutes: 0 };
	const overnight = { kind: 'overnight' as const, boughtMinutes: 1440, usedMinutes: 960, leftMinutes: 480, overMinutes: 0 };
	const input = (overrides: Partial<HoursInput>): HoursInput => ({ read: 'ready', balances: [daytime, overnight], missingCount: 0, isEnded: false, ...overrides });

	it.each([
		['a read still out', input({ read: 'loading' }), { pending: true }],
		['a read that failed', input({ read: 'failed' }), failed],
		['no hours', input({ balances: [] }), { words: 'None yet' }],
		['one rate', input({ balances: [{ ...daytime, kind: 'any' }] }), { words: '9.5 hours left' }],
		['two rates', input({}), { words: '9.5 hours daytime, 8 hours overnight left' }],
		['care that has ended', input({ isEnded: true, balances: [daytime, { ...overnight, leftMinutes: 0 }] }), { words: '9.5 hours daytime unused' }],
		['none left', input({ balances: [{ ...daytime, leftMinutes: 0 }] }), { words: 'All used' }],
		['hours over', input({ balances: [daytime, { ...overnight, leftMinutes: 0, overMinutes: 120 }] }), { words: '2 hours over overnight', tone: 'warning' }],
		['one Visit with no length', input({ missingCount: 1 }), { words: '1 Visit with no length', tone: 'warning' }],
		['two Visits with no length', input({ missingCount: 2 }), { words: '2 Visits with no length', tone: 'warning' }]
	])('says %s', (_name, given, line) => {
		expect(hoursLine(given)).toEqual(line);
	});
});

describe('payerLine', () => {
	it.each([
		['no Payer in force', { read: 'ready' as const }, { words: 'Private pay' }],
		['a confirmed Medicaid Payer', { read: 'ready' as const, current: { words: 'Medicaid', isChecked: true, isConfirmed: true } }, { words: 'Medicaid, confirmed' }],
		['a Medicaid Payer no check has confirmed', { read: 'ready' as const, current: { words: 'Medicaid', isChecked: true, isConfirmed: false } }, { words: 'Medicaid, not confirmed', tone: 'warning' }],
		['a commercial Payer, which no check applies to', { read: 'ready' as const, current: { words: 'Commercial insurance', isChecked: false, isConfirmed: false } }, { words: 'Commercial insurance' }],
		['a read that failed', { read: 'failed' as const }, failed],
		['a read in flight', { read: 'loading' as const }, { pending: true }]
	])('says %s', (_name, input, state) => {
		expect(payerLine(input)).toEqual(state);
	});
});

describe('superbillsLine', () => {
	const base: SuperbillsInput = { read: 'ready', issuedCount: 0, draftCount: 0, isOutOfDate: false };

	it.each([
		['none', base, { words: 'None yet' }],
		['one issued and one draft', { ...base, issuedCount: 1, draftCount: 1 }, { words: '1 issued, 1 draft' }],
		['two drafts', { ...base, draftCount: 2 }, { words: '2 drafts' }],
		['out of date, which needs someone to act', { ...base, issuedCount: 1, isOutOfDate: true }, { words: 'Out of date', label: 'Superbills out of date', tone: 'warning' }],
		['a read that failed', { ...base, read: 'failed' as const }, failed],
		['a read in flight', { ...base, read: 'loading' as const }, { pending: true }]
	] as [string, SuperbillsInput, unknown][])('says %s', (_name, input, state) => {
		expect(superbillsLine(input)).toEqual(state);
	});
});

describe('claimsLine', () => {
	const base: ClaimsInput = { read: 'ready', draftCount: 0, sentCount: 0 };

	it.each([
		['none', base, { words: 'None yet' }],
		['one sent and one draft', { ...base, sentCount: 1, draftCount: 1 }, { words: '1 sent, 1 draft' }],
		['two drafts', { ...base, draftCount: 2 }, { words: '2 drafts' }],
		['a read that failed', { ...base, read: 'failed' as const }, failed],
		['a read in flight', { ...base, read: 'loading' as const }, { pending: true }]
	] as [string, ClaimsInput, unknown][])('says %s', (_name, input, state) => {
		expect(claimsLine(input)).toEqual(state);
	});
});

describe('onCallLine', () => {
	const base: OnCallInput = { isUnread: false, isEnded: false, isPostpartum: false, hasDoula: true, isDoulaWanted: true };

	it.each([
		['Nobody tonight, which needs someone to act', { ...base, tonight: { isNobody: true, holders: [] } }, { words: 'Nobody on call tonight', label: 'nobody on call tonight', tone: 'warning' }],
		['Nobody now, with a time a Doula cannot be reached open', { ...base, tonight: { isNobody: true, holders: [] }, nobodyWhen: 'now' as const }, { words: 'Nobody on call', label: 'nobody on call now', tone: 'warning' }],
		['one holder', { ...base, tonight: { isNobody: false, holders: ['Priya Raman'] } }, { words: 'Priya Raman tonight' }],
		['two holders', { ...base, tonight: { isNobody: false, holders: ['Priya Raman', 'Bethany Kroll'] } }, { words: 'Priya Raman and Bethany Kroll tonight' }],
		['no Doula on intake or active work, which needs someone to act', { ...base, hasDoula: false }, { words: 'No Doula', label: 'no Doula for this care', tone: 'warning' }],
		['no Doula where none is wanted (completed or erased)', { ...base, hasDoula: false, isDoulaWanted: false }, { words: 'No Doula' }],
		['no Doula on postpartum work still open', { ...base, hasDoula: false, isEnded: true, isPostpartum: true }, { words: 'No Doula', label: 'no Doula for this care', tone: 'warning' }],
		['days not begun', { ...base, startsOn: 'Dec 7' }, { words: 'Starts Dec 7' }],
		['a Doula and no days', base, { words: 'No on-call days' }],
		['a read that was refused', { ...base, isUnread: true }, failed],
		['ended on a day', { ...base, isEnded: true, endedOn: 'Nov 30' }, { words: 'Ended Nov 30' }],
		['ended with no day', { ...base, isEnded: true }, { words: 'Ended' }],
		['postpartum care', { ...base, isEnded: true, isPostpartum: true }, { words: 'No on-call days' }]
	])('says %s', (_name, input, state) => {
		expect(onCallLine(input)).toEqual(state);
	});

	it('trusts the Engagement read for tonight when the on-call read was refused', () => {
		expect(onCallLine({ ...base, isUnread: true, tonight: { isNobody: false, holders: ['Priya Raman'] } })).toEqual({
			words: 'Priya Raman tonight'
		});
	});
});

describe('birthOutcomeLine', () => {
	it('says the outcome and the day, the outcome alone, or that none is recorded', () => {
		expect(birthOutcomeLine({ outcomeLabel: 'Live birth', endedOn: 'Nov 30' })).toEqual({ words: 'Live birth, Nov 30' });
		expect(birthOutcomeLine({ outcomeLabel: 'Live birth' })).toEqual({ words: 'Live birth' });
		expect(birthOutcomeLine({})).toEqual({ words: 'Not recorded' });
	});
});

describe('planLine', () => {
	it('says how far a Plan is answered, with the word "questions" left out', () => {
		expect(planLine('Birth Plan', { read: 'ready', progress: '4 of 6 questions answered' })).toEqual({ words: '4 of 6 answered' });
		expect(planLine('Care Plan', { read: 'ready', progress: '1 of 1 question answered' })).toEqual({ words: '1 of 1 answered' });
		expect(planLine('Care Plan', { read: 'ready', progress: 'Complete' })).toEqual({ words: 'Complete' });
		expect(planWords('This Plan asks no questions.')).toBe('No questions');
	});

	it('says why a Plan that was never started is not asked for, or that it is not started', () => {
		expect(planLine('Birth Plan', { read: 'ready' })).toEqual({ words: 'Not started' });
		expect(planLine('Birth Plan', { read: 'ready', notNeeded: 'postpartum' })).toEqual({ words: 'Not for postpartum care' });
		expect(planLine('Birth Plan', { read: 'ready', notNeeded: 'outcome' })).toEqual({ words: 'Not needed now' });
	});

	it('holds a bar while loading and says a read that failed', () => {
		expect(planLine('Birth Plan', { read: 'loading' })).toEqual({ pending: true });
		expect(planLine('Care Plan', { read: 'loading' })).toEqual({ pending: true });
		expect(planLine('Care Plan', { read: 'failed' })).toEqual(failed);
	});
});

describe('visitsLine', () => {
	it.each([
		['the next Visit', { read: 'ready', hasVisits: true, next: { day: 'Fri Dec 11', clock: '11:00am' }, last: 'Mon Nov 23' }, { words: 'Visit Fri Dec 11', label: 'Visit Fri Dec 11, 11:00am' }],
		['the last Visit when none is next', { read: 'ready', hasVisits: true, last: 'Mon Nov 23' }, { words: 'Last Visit Mon Nov 23' }],
		['Visits with none scheduled', { read: 'ready', hasVisits: true }, { words: 'None scheduled' }],
		['no Visits', { read: 'ready', hasVisits: false }, { words: 'None yet' }],
		['no Visits, known before the read lands', { read: 'loading', hasVisits: false }, { words: 'None yet' }],
		['Visits still being read', { read: 'loading', hasVisits: true }, { pending: true }],
		['a read that failed', { read: 'failed', hasVisits: true }, failed]
	] as const)('says %s', (_name, input, state) => {
		expect(visitsLine(input)).toEqual(state);
	});
});

describe('messagesLine', () => {
	it.each([
		['a Message waiting', { read: 'ready', hasMessages: true, count: 3, unansweredSince: 'Wednesday' }, { words: 'Since Wednesday', label: 'Unanswered since Wednesday', tone: 'warning' }],
		['answered', { read: 'ready', hasMessages: true, count: 3 }, { words: 'Answered' }],
		['none', { read: 'ready', hasMessages: false, count: 0 }, { words: 'None yet' }],
		['none, known before the read lands', { read: 'loading', hasMessages: false, count: 0 }, { words: 'None yet' }],
		['Messages still being read', { read: 'loading', hasMessages: true, count: 0 }, { pending: true }],
		['a read that failed', { read: 'failed', hasMessages: true, count: 0 }, failed]
	] as const)('says %s', (_name, input, state) => {
		expect(messagesLine(input)).toEqual(state);
	});
});

describe('contractLine', () => {
	const base: ContractInput = { read: 'ready', hasContract: true, hasOpenVoidRequest: false };

	it.each([
		['signed', { ...base, status: 'signed', signedOn: 'Oct 12' }, { words: 'Signed Oct 12' }],
		['signed with no day', { ...base, status: 'signed' }, { words: 'Signed' }],
		['sent', { ...base, status: 'sent', sentOn: 'Oct 5' }, { words: 'Sent Oct 5, not signed' }],
		['sent with no day', { ...base, status: 'sent' }, { words: 'Sent, not signed' }],
		['a draft, which needs someone to send it', { ...base, status: 'draft' }, { words: 'Draft, not sent', tone: 'warning' }],
		['a void requested, which needs someone to answer it', { ...base, status: 'signed', hasOpenVoidRequest: true }, { words: 'Void requested', tone: 'warning' }],
		['voided', { ...base, status: 'voided' }, { words: 'Voided' }],
		['a status it does not know, as itself', { ...base, status: 'pending' }, { words: 'pending' }],
		['no Contract', { ...base, hasContract: false }, { words: 'None yet' }],
		['no Contract, known before the read lands', { read: 'loading', hasContract: false, hasOpenVoidRequest: false }, { words: 'None yet' }],
		['a Contract still being read', { read: 'loading', hasContract: true, hasOpenVoidRequest: false }, { pending: true }],
		['a read that failed', { ...base, read: 'failed' }, failed]
	] as [string, ContractInput, unknown][])('says %s', (_name, input, state) => {
		expect(contractLine(input)).toEqual(state);
	});
});

const compare = (a: string, b: string) => a.localeCompare(b);
const formatDay = (day: string) => `on ${day}`;

describe('invoicesLine', () => {
	const base: InvoicesInput = { read: 'ready', hasInvoices: true, isContractSigned: true, isContractRead: true, formatDay };

	it.each([
		['overdue, in red', { ...base, owed: { overdueCents: 40_000, owedCents: 40_000, oldestOverdueOn: '2026-11-01' } }, { words: '$400.00 overdue', label: '$400.00 overdue since on 2026-11-01', tone: 'error' }],
		['overdue with no day', { ...base, owed: { overdueCents: 40_000, owedCents: 40_000 } }, { words: '$400.00 overdue', label: '$400.00 overdue', tone: 'error' }],
		['owed and due, neutral', { ...base, owed: { overdueCents: 0, owedCents: 75_000, nextDueOn: '2026-12-21' } }, { words: '$750.00 owed', label: '$750.00 owed, due on 2026-12-21' }],
		['owed with no due day', { ...base, owed: { overdueCents: 0, owedCents: 75_000 } }, { words: '$750.00 owed', label: '$750.00 owed' }],
		['nothing owed', { ...base, owed: { overdueCents: 0, owedCents: 0 } }, { words: 'Nothing owed' }],
		['a contractor with an open Invoice', { ...base, open: { openCount: 1, overdueCount: 0, nextDueOn: '2026-11-29' } }, { words: '1 open', label: '1 open, due on 2026-11-29' }],
		['a contractor with a late Invoice', { ...base, open: { openCount: 2, overdueCount: 1 } }, { words: '2 open, 1 overdue', label: '2 open, 1 overdue', tone: 'error' }],
		['a contractor with none open', { ...base, open: { openCount: 0, overdueCount: 0 } }, { words: 'Nothing owed' }],
		['a reader with neither sum', base, { words: 'Nothing owed' }],
		['a Contract not yet signed', { ...base, isContractSigned: false }, { words: 'After the Contract is signed' }],
		['a Contract not yet read', { ...base, isContractRead: false }, { pending: true }],
		['no Invoices, known before the read lands', { ...base, read: 'loading', hasInvoices: false }, { words: 'Nothing owed' }],
		['Invoices still being read', { ...base, read: 'loading' }, { pending: true }],
		['a read that failed', { ...base, read: 'failed' }, failed]
	] as [string, InvoicesInput, unknown][])('says %s', (_name, input, state) => {
		expect(invoicesLine(input)).toEqual(state);
	});
});

describe('offersLine', () => {
	it.each([
		['one open and when it went', { read: 'ready', openCount: 1, latestSent: 'Nov 10' }, { words: '1 open, sent Nov 10' }],
		['open with no day', { read: 'ready', openCount: 2 }, { words: '2 open' }],
		['none open', { read: 'ready', openCount: 0 }, { words: 'None open' }],
		['who is available', { read: 'ready', openCount: 1, availableCount: 2, familyDecidesBy: 'Jan 8' }, { words: '2 available, family decides by Jan 8' }],
		['nobody available yet', { read: 'ready', openCount: 3, availableCount: 0, familyDecidesBy: 'Jan 8' }, { words: '3 open, family decides by Jan 8' }],
		['a day that passed', { read: 'ready', openCount: 0, familyDecidesBy: 'Jan 8', hasFamilyDayPassed: true }, { words: 'Nobody booked by Jan 8' }],
		['a booking', { read: 'ready', openCount: 0, bookedOn: 'Jan 5' }, { words: 'Booked Jan 5' }],
		['Offers still being read', { read: 'loading', openCount: 0 }, { pending: true }],
		['a read that failed', { read: 'failed', openCount: 0 }, failed]
	] as const)('says %s', (_name, input, state) => {
		expect(offersLine(input)).toEqual(state);
	});
});

describe('doulaFeesLine', () => {
	it.each([
		['nothing paid', { read: 'ready', paid: 0, total: 2 }, { words: 'Nothing paid yet' }],
		['some paid', { read: 'ready', paid: 1, total: 2 }, { words: '1 of 2 paid' }],
		['all paid', { read: 'ready', paid: 2, total: 2 }, { words: 'All paid' }],
		['fees still being read', { read: 'loading', paid: 0, total: 0 }, { pending: true }],
		['a read that failed', { read: 'failed', paid: 0, total: 0 }, failed]
	] as const)('says %s', (_name, input, state) => {
		expect(doulaFeesLine(input)).toEqual(state);
	});
});

describe('activityLine', () => {
	it.each([
		['the newest entry', { read: 'ready', newest: '10 minutes ago' }, { words: '10 minutes ago' }],
		['nothing yet', { read: 'ready' }, { words: 'Nothing yet' }],
		['Activity still being read', { read: 'loading' }, { pending: true }],
		['a read that failed', { read: 'failed' }, failed]
	] as const)('says %s', (_name, input, state) => {
		expect(activityLine(input)).toEqual(state);
	});
});

describe('kindOfCareLine', () => {
	it('says the kind of care in its words', () => {
		expect(kindOfCareLine('Birth')).toEqual({ words: 'Birth' });
	});
});
