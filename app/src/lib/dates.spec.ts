import { describe, expect, it } from 'vitest';
import { formatActivityClock, formatClockRange, formatActivityDay, formatActivityTimestamp, formatNextVisit, formatCalendarDay, formatCalendarDayThisYear, formatCalendarDayNear, formatInstantThisYear, formatCalendarMonth, formatClientSince, formatCalendarWeekdayDay, formatInstant, formatInstantWithClock, formatInstantWithSeconds, formatPostpartum, formatPortalVisit, formatScheduledVisit, formatMessageDay, scheduledVisitParts, hasClockTime, toDatetimeLocalValue, weeksAlong, formatPlannedVisit, formatVisitClock } from './dates.js';
import { instantFromWall } from './zonedTime.js';

const EASTERN = 'America/New_York';

describe('the instant / calendar-day distinction', () => {
	// The one that matters: a due date is a calendar day, so it must read
	// as the day it was typed no matter which zone the reader sits in.
	it('reads a calendar day as its own parts, not as UTC midnight', () => {
		expect(formatCalendarDay('2027-03-01')).toBe('Mar 1, 2027');
	});

	it('reads a calendar month as its own parts', () => {
		expect(formatCalendarMonth('2027-02')).toBe('Feb 2027');
	});

	it('reads the month a Client was added in the Practice zone, whatever zone the suite runs in', () => {
		expect(formatClientSince('2024-09-15T16:00:00Z', 'America/New_York')).toBe('Sep 2024');
	});

	it('reads the earlier month when the instant is past midnight UTC but not yet in the Practice zone', () => {
		const instant = '2024-09-01T02:30:00Z';
		expect(formatClientSince(instant, 'UTC')).toBe('Sep 2024');
		expect(formatClientSince(instant, 'America/New_York')).toBe('Aug 2024');
	});

	it('reads the later year across a new year in a zone ahead of UTC', () => {
		const instant = '2024-12-31T20:00:00Z';
		expect(formatClientSince(instant, 'Asia/Tokyo')).toBe('Jan 2025');
		expect(formatClientSince(instant, 'America/New_York')).toBe('Dec 2024');
	});

	// Noon UTC is the same calendar day in every zone from UTC-11 to
	// UTC+11, so this fixture's day holds wherever the suite runs.
	it('reads a timestamp as an instant in the reader own zone, month first', () => {
		expect(formatInstant('2026-08-01T12:00:00Z', 'America/New_York')).toBe('Aug 1, 2026');
	});

	it('reads an instant to the minute in the reader own zone', () => {
		const iso = local(2026, 10, 25, 15, 4);
		expect(formatInstantWithClock(iso, 'America/New_York')).toBe('Oct 25, 2026, 3:04pm');
	});
});

// ADR-0022: "An entry displays a relative time under seven days ... and
// an absolute one beyond it" -- the activity ledger's own clock, 12-hour
// with a lowercase am/pm and no periods. Every fixture below is built from
// LOCAL wall-clock components (never a UTC 'Z' literal): the function
// under test reads in the reader's own zone, the same as formatInstant
// above, so a fixture has to be constructed the same way to stay correct
// on every machine's zone, CI's included -- not just the one it was
// written on.
const two = (n: number) => String(n).padStart(2, '0');

function local(year: number, month: number, day: number, hour = 0, minute = 0, second = 0): string {
	return instantFromWall(`${year}-${two(month)}-${two(day)}T${two(hour)}:${two(minute)}:${two(second)}`, EASTERN).toISOString();
}

describe('formatActivityTimestamp (ADR-0022)', () => {
	const now = new Date(local(2026, 8, 14, 20, 12)); // Friday Aug 14, 2026, 8:12pm Eastern

	it.each([
		['30 seconds ago reads as just now', local(2026, 8, 14, 20, 11, 30), 'just now'],
		['1 minute ago is singular', local(2026, 8, 14, 20, 10, 59), '1 minute ago'],
		['12 minutes ago', local(2026, 8, 14, 20, 0, 0), '12 minutes ago'],
		['1 hour ago is singular', local(2026, 8, 14, 19, 11, 0), '1 hour ago'],
		['2 hours ago', local(2026, 8, 14, 18, 12, 0), '2 hours ago'],
		['24-48h ago reads as Yesterday, with the 12-hour clock', local(2026, 8, 13, 9, 31), 'Yesterday, 9:31am'],
		['2-7 days ago reads as the weekday name', local(2026, 8, 11, 16, 40), 'Tuesday, 4:40pm'],
		['midnight is 12, not 0, on the 12-hour clock', local(2026, 8, 11, 0, 0), 'Tuesday, 12:00am'],
		['noon is 12pm, not 0pm', local(2026, 8, 11, 12, 0), 'Tuesday, 12:00pm'],
		['7+ days ago is the absolute date', local(2026, 7, 31, 20, 0), 'Jul 31, 2026, 8:00pm']
	])('%s', (_name, iso, want) => {
		expect(formatActivityTimestamp(iso, 'America/New_York', now)).toBe(want);
	});
});

describe('formatActivityDay', () => {
	const now = new Date(local(2026, 8, 14, 0, 30)); // Friday Aug 14, 2026, 12:30am Eastern

	it.each([
		['the evening before, in the zone', local(2026, 8, 13, 23, 59), 'yesterday'],
		['earlier today', local(2026, 8, 14, 0, 5), 'today'],
		['the day before', local(2026, 8, 13, 9, 31), 'yesterday'],
		['2-6 days ago is the weekday name', local(2026, 8, 12, 16, 40), 'Wednesday'],
		['7+ days ago is the month and day', local(2026, 7, 31, 20, 0), 'Jul 31'],
		['another year adds the year', local(2025, 12, 30, 20, 0), 'Dec 30, 2025']
	])('%s', (_name, iso, want) => {
		expect(formatActivityDay(iso, 'America/New_York', now)).toBe(want);
	});
});

describe('formatActivityClock', () => {
	it('reads the clock in the zone, not the runner', () => {
		expect(formatActivityClock('2026-08-13T13:31:00Z', 'America/New_York')).toBe('9:31am');
	});
});

describe('formatClockRange', () => {
	const ZONE = 'America/New_York';

	it('says one clock when the run is a minute', () => {
		expect(formatClockRange('2026-08-13T20:12:00Z', '2026-08-13T20:12:30Z', ZONE)).toBe('4:12pm');
	});

	it('shares the am or pm when both ends have it', () => {
		expect(formatClockRange('2026-08-13T18:36:00Z', '2026-08-13T18:40:00Z', ZONE)).toBe('2:36 to 2:40pm');
	});

	it('keeps both when the run crosses noon', () => {
		expect(formatClockRange('2026-08-13T15:58:00Z', '2026-08-13T16:03:00Z', ZONE)).toBe('11:58am to 12:03pm');
	});
});

describe('formatNextVisit', () => {
	const now = new Date('2026-12-15T15:00:00Z');

	it.each([
		['later today', '2026-12-15T22:30:00Z', 'Today, 5:30pm'],
		['tomorrow', '2026-12-16T14:00:00Z', 'Tomorrow, 9:00am'],
		['still going on from last night', '2026-12-15T03:00:00Z', 'Dec 14, 10:00pm'],
		['past tomorrow', '2026-12-18T15:00:00Z', 'Dec 18, 10:00am'],
		['next year', '2027-01-04T15:00:00Z', 'Jan 4, 2027, 10:00am'],
		['a Practice day that is not the runner day', '2026-12-16T03:30:00Z', 'Today, 10:30pm']
	])('%s', (_name, value, want) => {
		expect(formatNextVisit(value, 'America/New_York', now)).toBe(want);
	});
});

describe('formatNextVisit on the real clock', () => {
	it('reads a Visit a few minutes away as a clock time on today or tomorrow', () => {
		const soon = new Date(Date.now() + 60_000).toISOString();

		expect(formatNextVisit(soon, 'America/New_York')).toMatch(/^(Today|Tomorrow), \d{1,2}:\d{2}[ap]m$/);
	});
});

describe('hasClockTime', () => {
	const now = new Date('2026-08-14T20:12:00Z');

	it.each([
		['just now', '2026-08-14T20:11:30Z', false],
		['23 hours ago', '2026-08-13T21:12:00Z', false],
		['a day ago, which reads "Yesterday, 4:12pm"', '2026-08-13T20:12:00Z', true],
		['a week ago', '2026-08-07T20:12:00Z', true]
	])('%s', (_name, value, want) => {
		expect(hasClockTime(value, now)).toBe(want);
	});
});

// #250, #2867: a Visit's own Date column and per-row summary, in the Practice's zone, never the runner's.
const NOW = new Date('2026-11-13T14:00:00Z');

describe('formatScheduledVisit', () => {
	it.each([
		[undefined, 'Not yet scheduled'],
		['', 'Not yet scheduled']
	])('%s reads as "Not yet scheduled"', (value, want) => {
		expect(formatScheduledVisit(value, EASTERN)).toBe(want);
	});

	it.each([
		['leads with the weekday and drops the year inside the current year', '2026-11-15T23:00:00Z', 'Sun Nov 15, 6:00pm'],
		['keeps the year for a Visit in a later year', '2027-03-15T18:30:00Z', 'Mon Mar 15, 2027, 2:30pm'],
		['keeps the year for a Visit in an earlier year', '2025-12-31T05:05:00Z', 'Wed Dec 31, 2025, 12:05am']
	])('%s', (_name, iso, want) => {
		expect(formatScheduledVisit(iso, EASTERN, NOW)).toBe(want);
	});

	it('reads one Visit the same in the Practice zone whatever the reader zone is', () => {
		const iso = '2026-11-14T04:30:00Z';
		expect(formatScheduledVisit(iso, EASTERN, NOW)).toBe('Fri Nov 13, 11:30pm');
		expect(formatScheduledVisit(iso, 'America/Denver', NOW)).toBe('Fri Nov 13, 9:30pm');
		expect(formatScheduledVisit(iso, 'Asia/Tokyo', NOW)).toBe('Sat Nov 14, 1:30pm');
		expect(formatScheduledVisit(iso, 'UTC', NOW)).toBe('Sat Nov 14, 4:30am');
	});
});

describe('formatMessageDay', () => {
	it.each([
		['leads with the weekday and drops the year inside the current one', '2026-12-07T23:00:00Z', 'Mon, Dec 7'],
		['reads the day in the Practice zone, not the instant\'s own', '2026-12-08T03:00:00Z', 'Mon, Dec 7'],
		['keeps the year outside the current one', '2025-12-31T17:00:00Z', 'Wed, Dec 31, 2025']
	])('%s', (_name, iso, want) => {
		expect(formatMessageDay(iso, EASTERN, new Date('2026-12-08T14:00:00Z'))).toBe(want);
	});
});

describe('scheduledVisitParts', () => {
	it('splits the Visit’s words into its day, comma kept, and its clock', () => {
		expect(scheduledVisitParts('2026-11-15T23:00:00Z', EASTERN, NOW)).toEqual({ day: 'Sun Nov 15,', clock: '6:00pm' });
		expect(scheduledVisitParts('2027-03-15T18:30:00Z', EASTERN, NOW)).toEqual({
			day: 'Mon Mar 15, 2027,',
			clock: '2:30pm'
		});
	});

	it('decides which year is this one in the Practice zone', () => {
		const lateNewYearsEve = new Date('2027-01-01T03:00:00Z');
		expect(scheduledVisitParts('2026-12-31T10:00:00Z', EASTERN, lateNewYearsEve).day).toBe('Thu Dec 31,');
		expect(scheduledVisitParts('2026-12-31T10:00:00Z', 'Asia/Tokyo', lateNewYearsEve).day).toBe('Thu Dec 31, 2026,');
	});
});

describe('formatInstantThisYear', () => {
	it('says an instant by its Practice day, with the year only when it is not this one', () => {
		expect(formatInstantThisYear('2026-11-03T03:00:00Z', EASTERN, NOW)).toBe('Nov 2');
		expect(formatInstantThisYear('2025-12-30T15:00:00Z', EASTERN, NOW)).toBe('Dec 30, 2025');
	});
});

describe('formatCalendarDayThisYear', () => {
	it('leaves the year off a day in this one and keeps it on any other', () => {
		expect(formatCalendarDayThisYear('2026-11-03', EASTERN, NOW)).toBe('Nov 3');
		expect(formatCalendarDayThisYear('2025-12-30', EASTERN, NOW)).toBe('Dec 30, 2025');
		expect(formatCalendarDayThisYear('2027-01-13', EASTERN, NOW)).toBe('Jan 13, 2027');
	});

	it('decides which year is this one in the Practice zone', () => {
		const newYear = new Date('2026-12-31T20:00:00Z');
		expect(formatCalendarDayThisYear('2027-01-02', EASTERN, newYear)).toBe('Jan 2, 2027');
		expect(formatCalendarDayThisYear('2027-01-02', 'Asia/Tokyo', newYear)).toBe('Jan 2');
	});
});

describe('formatCalendarDayNear', () => {
	it('leaves the year off a day within half a year of today, across New Year, either way', () => {
		const december = new Date('2026-12-16T15:00:00Z');
		expect(formatCalendarDayNear('2027-01-03', EASTERN, december)).toBe('Jan 3');
		expect(formatCalendarDayNear('2026-11-30', EASTERN, december)).toBe('Nov 30');
		expect(formatCalendarDayNear('2027-06-10', EASTERN, december)).toBe('Jun 10');
	});

	it('reads the real clock when none is given', () => {
		expect(formatCalendarDayNear('1999-01-01', EASTERN)).toBe('Jan 1, 1999');
	});

	it('keeps the year on a day further off than that', () => {
		expect(formatCalendarDayNear('2026-03-01', EASTERN, new Date('2026-12-16T15:00:00Z'))).toBe('Mar 1, 2026');
		const december = new Date('2026-12-16T15:00:00Z');
		expect(formatCalendarDayNear('2027-09-15', EASTERN, december)).toBe('Sep 15');
		expect(formatCalendarDayNear('2027-10-20', EASTERN, december)).toBe('Oct 20, 2027');
		expect(formatCalendarDayNear('2026-03-01', EASTERN, december)).toBe('Mar 1, 2026');
	});
});

describe('formatCalendarWeekdayDay', () => {
	it('reads a calendar day as its own parts with its weekday, the year only when it is not this one', () => {
		expect(formatCalendarWeekdayDay('2026-11-13', EASTERN, NOW)).toBe('Fri Nov 13');
		expect(formatCalendarWeekdayDay('2027-01-02', EASTERN, NOW)).toBe('Sat Jan 2, 2027');
	});

	it('says a day the same in any zone, and the year by the Practice zone', () => {
		const newYear = new Date('2026-12-31T20:00:00Z');
		expect(formatCalendarWeekdayDay('2026-11-13', 'Asia/Tokyo', NOW)).toBe('Fri Nov 13');
		expect(formatCalendarWeekdayDay('2027-01-02', EASTERN, newYear)).toBe('Sat Jan 2, 2027');
		expect(formatCalendarWeekdayDay('2027-01-02', 'Asia/Tokyo', newYear)).toBe('Sat Jan 2');
	});
});

// #478: the two things a Client is shown about a Visit, and the whole of
// what tells "Thursday at 2pm" from "she came on August 18".
describe('formatPortalVisit', () => {
	it('reads a Visit still to come as a weekday and a clock', () => {
		const iso = local(2027, 2, 18, 14, 0);
		expect(formatPortalVisit({ scheduledAt: iso }, false, EASTERN)).toBe('Thu Feb 18, 2:00pm');
	});

	it('reads a Visit that has happened as the calendar day, with no clock', () => {
		const iso = local(2026, 8, 18, 14, 30);
		expect(formatPortalVisit({ scheduledAt: iso }, true, EASTERN)).toBe('Aug 18, 2026');
	});

	// The same instant, both ways: the flag is the server's answer, and
	// nothing about the value itself decides which form is used.
	it('renders one instant differently on each side of the flag', () => {
		const iso = local(2027, 2, 18, 14, 0);
		expect(formatPortalVisit({ scheduledAt: iso }, false, 'America/New_York')).not.toBe(formatPortalVisit({ scheduledAt: iso }, true, 'America/New_York'));
	});
});

describe('toDatetimeLocalValue', () => {
	it.each([[undefined], ['']])('%s round-trips to an empty control value', (value) => {
		expect(toDatetimeLocalValue(value, 'America/New_York')).toBe('');
	});

	it('renders local date/time parts an <input type="datetime-local"> accepts back', () => {
		const iso = local(2027, 3, 5, 9, 5);
		expect(toDatetimeLocalValue(iso, 'America/New_York')).toBe('2027-03-05T09:05');
	});
});

describe('formatInstantWithSeconds (#2666)', () => {
	it.each([
		['afternoon', local(2026, 11, 2, 15, 4, 9), 'Nov 2, 2026, 3:04:09pm'],
		['noon', local(2026, 11, 2, 12, 0, 0), 'Nov 2, 2026, 12:00:00pm'],
		['morning', local(2026, 11, 2, 10, 46, 43), 'Nov 2, 2026, 10:46:43am']
	])('reads %s to the second, in the reader own zone', (_name, iso, want) => {
		expect(formatInstantWithSeconds(iso, 'America/New_York')).toBe(want);
	});
});

describe('weeksAlong', () => {
	const now = new Date('2026-11-15T15:00:00Z');

	it('counts 280 days to the due day as 40 weeks and a due day in 20 days as 37', () => {
		expect(weeksAlong('2026-12-05', EASTERN, now)).toBe(37);
		expect(weeksAlong('2027-08-22', EASTERN, now)).toBe(0);
	});

	it('keeps counting once the due day has passed', () => {
		expect(weeksAlong('2026-11-10', EASTERN, now)).toBe(40);
	});

	it('has no weeks before the first', () => {
		expect(weeksAlong('2027-09-01', EASTERN, now)).toBeUndefined();
	});

	it('counts against the Practice calendar day, not the reader or UTC', () => {
		const lateEvening = new Date('2026-11-16T03:00:00Z');
		expect(weeksAlong('2026-12-05', EASTERN, lateEvening)).toBe(37);
		expect(weeksAlong('2026-12-05', 'Asia/Tokyo', lateEvening)).toBe(37);
		expect(weeksAlong('2026-11-22', 'Asia/Tokyo', lateEvening)).toBe(39);
	});
});

describe('formatPostpartum', () => {
	const now = new Date(local(2026, 11, 8, 15, 30));

	it.each([
		['2026-11-08', '0 days postpartum'],
		['2026-11-07', '1 day postpartum'],
		['2026-11-03', '5 days postpartum'],
		['2026-10-26', '13 days postpartum'],
		['2026-10-25', '2 weeks postpartum'],
		['2026-10-18', '3 weeks postpartum'],
		['2026-10-12', '3 weeks postpartum'],
		['2026-08-01', '14 weeks postpartum'],
		['2026-11-20', '0 days postpartum']
	])('reads a birth on %s as %s', (birthDay, want) => {
		expect(formatPostpartum(birthDay, 'America/New_York', now)).toBe(want);
	});

	it('counts calendar days across a clock change, not hours', () => {
		const justAfterTheClocksChange = new Date(local(2026, 11, 1, 0, 5));
		expect(formatPostpartum('2026-10-18', EASTERN, justAfterTheClocksChange)).toBe('2 weeks postpartum');
	});
});

describe('every instant formatter reads the zone it is given, never the runner\'s', () => {
	// 02:30Z on Nov 14 is 9:30pm on Nov 13 in New York and 11:30am on Nov 14 in Tokyo.
	const instant = '2026-11-14T02:30:00Z';

	it.each([
		['America/New_York', 'Nov 13, 2026'],
		['Asia/Tokyo', 'Nov 14, 2026']
	])('formatInstant in %s', (zone, want) => {
		expect(formatInstant(instant, zone)).toBe(want);
	});

	it.each([
		['America/New_York', 'Nov 13, 2026, 9:30pm'],
		['Asia/Tokyo', 'Nov 14, 2026, 11:30am']
	])('formatInstantWithClock in %s', (zone, want) => {
		expect(formatInstantWithClock(instant, zone)).toBe(want);
	});

	it.each([
		['America/New_York', 'Nov 13, 2026, 9:30:15pm'],
		['Asia/Tokyo', 'Nov 14, 2026, 11:30:15am']
	])('formatInstantWithSeconds in %s', (zone, want) => {
		expect(formatInstantWithSeconds('2026-11-14T02:30:15Z', zone)).toBe(want);
	});

	it.each([
		['America/New_York', 'Friday, 9:30pm'],
		['Asia/Tokyo', 'Saturday, 11:30am']
	])('formatActivityTimestamp names the weekday in %s', (zone, want) => {
		expect(formatActivityTimestamp(instant, zone, new Date('2026-11-17T12:00:00Z'))).toBe(want);
	});

	it.each([
		['America/New_York', 'Fri Nov 13, 9:30pm'],
		['Asia/Tokyo', 'Sat Nov 14, 11:30am']
	])('formatPortalVisit in %s', (zone, want) => {
		expect(formatPortalVisit({ scheduledAt: instant }, false, zone)).toBe(want);
	});

	it('formatPostpartum counts from the Practice\'s today', () => {
		// 02:30Z on Nov 20 is still Nov 19 in New York and already Nov 20 in Tokyo.
		const early = new Date('2026-11-20T02:30:00Z');
		expect(formatPostpartum('2026-11-19', EASTERN, early)).toBe('0 days postpartum');
		expect(formatPostpartum('2026-11-19', 'Asia/Tokyo', early)).toBe('1 day postpartum');
	});

	it('toDatetimeLocalValue is the Practice\'s wall clock, and instantFromWall reads it back', () => {
		expect(toDatetimeLocalValue(instant, EASTERN)).toBe('2026-11-13T21:30');
		expect(toDatetimeLocalValue(instant, 'Asia/Tokyo')).toBe('2026-11-14T11:30');
		expect(instantFromWall(toDatetimeLocalValue(instant, 'Asia/Tokyo'), 'Asia/Tokyo').toISOString()).toBe(
			'2026-11-14T02:30:00.000Z'
		);
	});
});

describe('a Visit with a planned end (#3935)', () => {
	const ZONE = 'America/New_York';
	const MARCH = new Date('2027-03-01T12:00:00Z');
	const night = { scheduledAt: '2027-03-12T03:00:00Z', scheduledEndAt: '2027-03-12T11:00:00Z' };

	it('says the end after the start, and its day when that is the next one', () => {
		expect(formatVisitClock({ scheduledAt: '2027-03-11T18:00:00Z' }, ZONE)).toBe('1:00pm');
		expect(formatVisitClock({ scheduledAt: '2027-03-11T18:00:00Z', scheduledEndAt: '2027-03-11T20:00:00Z' }, ZONE)).toBe('1:00 to 3:00pm');
		expect(formatVisitClock(night, ZONE)).toBe('10:00pm to Fri 6:00am');
		expect(formatPlannedVisit(night, ZONE, MARCH)).toBe('Thu Mar 11, 10:00pm to Fri 6:00am');
		expect(formatPlannedVisit({}, ZONE, MARCH)).toBe('Not yet scheduled');
	});

	it('says both to a Client before the Visit, and its day alone after', () => {
		expect(formatPortalVisit(night, false, ZONE)).toBe('Thu Mar 11, 10:00pm to Fri 6:00am');
		expect(formatPortalVisit(night, true, ZONE)).toBe('Mar 11, 2027');
	});
});
