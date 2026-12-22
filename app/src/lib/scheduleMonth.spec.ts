import { describe, expect, it } from 'vitest';
import {
	addMonths,
	compactClock,
	dayHeading,
	dayWords,
	isMonth,
	monthAt,
	monthDays,
	monthOfDay,
	monthTitle,
	monthWeeks,
	visitsByDay,
	weekdayAndDate,
	weekDays,
	weekOf,
	WEEKDAYS,
	whenWords
} from './scheduleMonth.js';

describe('weeks', () => {
	it('starts a week on the Sunday, across a month and a year', () => {
		expect(weekOf('2026-12-17')).toBe('2026-12-13');
		expect(weekOf('2026-12-13')).toBe('2026-12-13');
		expect(weekOf('2026-12-19')).toBe('2026-12-13');
		expect(weekOf('2027-01-01')).toBe('2026-12-27');
		expect(weekDays('2026-12-27')).toEqual(['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
	});

	it('says a day as a week’s column heading does', () => {
		expect(weekdayAndDate('2026-12-13')).toEqual({ weekday: 'Sun', date: 13 });
	});

	it('says a clock as a day’s cell has room for', () => {
		expect(compactClock('9:00am')).toBe('9am');
		expect(compactClock('11:30am')).toBe('11:30am');
		expect(compactClock('12:00pm')).toBe('12pm');
		expect(compactClock('10:00pm to Fri 6:00am')).toBe('10pm to Fri 6am');
	});
});

describe('months', () => {
	it('knows a month when it sees one', () => {
		expect(isMonth('2026-12')).toBe(true);
		expect(isMonth('2026-13')).toBe(false);
		expect(isMonth('2026-12-01')).toBe(false);
		expect(isMonth('')).toBe(false);
	});

	it('names the month a day falls in', () => {
		expect(monthOfDay('2026-12-31')).toBe('2026-12');
	});

	it('moves across a year in either direction', () => {
		expect(addMonths('2026-12', 1)).toBe('2027-01');
		expect(addMonths('2027-01', -1)).toBe('2026-12');
		expect(addMonths('2026-12', 0)).toBe('2026-12');
	});

	it('gives a month’s first and last day, leap February included', () => {
		expect(monthDays('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
		expect(monthDays('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
	});

	it('titles a month', () => {
		expect(monthTitle('2026-12')).toBe('December 2026');
	});

	it('finds the month the Practice is in at an instant, in its own zone', () => {
		const instant = new Date('2027-01-01T03:00:00Z');

		expect(monthAt(instant, 'America/New_York')).toBe('2026-12');
		expect(monthAt(instant, 'UTC')).toBe('2027-01');
	});
});

describe('monthWeeks', () => {
	it('fills the first and last week with the days either side, Sunday first', () => {
		const weeks = monthWeeks('2026-12');

		expect(weeks).toHaveLength(5);
		expect(weeks.every((week) => week.length === 7)).toBe(true);
		expect(weeks[0]?.[0]).toEqual({ day: '2026-11-29', isInMonth: false });
		expect(weeks[0]?.[2]).toEqual({ day: '2026-12-01', isInMonth: true });
		expect(weeks.at(-1)?.at(-1)).toEqual({ day: '2027-01-02', isInMonth: false });
	});

	it('draws six weeks when the month needs them, and four when it fits', () => {
		expect(monthWeeks('2026-08')).toHaveLength(6);
		expect(monthWeeks('2026-02')).toHaveLength(4);
	});

	it('starts on the first when it is a Sunday and ends on the last when it is a Saturday', () => {
		const weeks = monthWeeks('2026-02');

		expect(weeks[0]?.[0]).toEqual({ day: '2026-02-01', isInMonth: true });
		expect(weeks[3]?.[6]).toEqual({ day: '2026-02-28', isInMonth: true });
	});
});

describe('words', () => {
	it('heads a day as today, tomorrow, then the weekday and date', () => {
		expect(dayHeading('2026-12-16', '2026-12-16')).toBe('Today');
		expect(dayHeading('2026-12-17', '2026-12-16')).toBe('Tomorrow');
		expect(dayHeading('2026-12-18', '2026-12-16')).toBe('Friday, December 18');
	});

	it('adds the year only when the day is in another one', () => {
		expect(dayHeading('2027-01-04', '2026-12-16')).toBe('Monday, January 4, 2027');
	});

	it('says a day for a name to carry', () => {
		expect(dayWords('2026-12-17')).toBe('Thursday, December 17');
	});

	it('says when a Visit is', () => {
		const now = new Date('2026-12-16T15:00:00Z');

		expect(whenWords({ scheduledAt: '2026-12-16T22:30:00Z' }, 'America/New_York', now)).toBe('Today, 5:30pm');
		expect(whenWords({ scheduledAt: '2026-12-17T14:00:00Z' }, 'America/New_York', now)).toBe('Tomorrow, 9:00am');
		expect(whenWords({ scheduledAt: '2026-12-18T18:00:00Z' }, 'America/New_York', now)).toBe('Fri Dec 18, 1:00pm');
	});

	it('heads the calendar’s columns Sunday first', () => {
		expect(WEEKDAYS.map((weekday) => weekday.short)).toEqual(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
	});
});

describe('visitsByDay', () => {
	it('puts each Visit on the day it falls on in the Practice’s zone, in order', () => {
		const visits = [
			{ scheduledAt: '2026-12-17T03:30:00Z' },
			{ scheduledAt: '2026-12-16T15:00:00Z' },
			{ scheduledAt: '2026-12-16T20:00:00Z' }
		];

		const byDay = visitsByDay(visits, 'America/New_York');

		expect(byDay.keys().toArray()).toEqual(['2026-12-16']);
		expect(byDay.get('2026-12-16')).toHaveLength(3);
		expect(visitsByDay(visits, 'UTC').keys().toArray()).toEqual(['2026-12-17', '2026-12-16']);
	});
});
