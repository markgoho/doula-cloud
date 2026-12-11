import { describe, expect, it } from 'vitest';
import {
	clampWeeks,
	DEFAULT_WINDOW,
	EXAMPLE_BIRTHS_PER_MONTH,
	exampleDueDates,
	formatDate,
	formatDayOfMonth,
	formatIso,
	fromDayNumber,
	monthsTouched,
	parseDate,
	planMonths,
	statusFor,
	toDayNumber,
	windowFor,
	type CalendarDate
} from './capacity.js';

function date(text: string): CalendarDate {
	const parsed = parseDate(text);
	if (parsed === undefined) throw new Error(`bad test date ${text}`);
	return parsed;
}

function daysBetween(later: string, earlier: string): number {
	return toDayNumber(date(later)) - toDayNumber(date(earlier));
}

function windowIso(text: string, window = DEFAULT_WINDOW): { start: string; end: string } {
	const { start, end } = windowFor(date(text), window);
	return { start: formatIso(start), end: formatIso(end) };
}

describe('plain calendar dates (#3092)', () => {
	it('reads YYYY-MM-DD and nothing else', () => {
		expect(parseDate('2027-03-04')).toEqual({ year: 2027, month: 3, day: 4 });
		expect(parseDate('')).toBeUndefined();
		expect(parseDate('3/4/2027')).toBeUndefined();
		expect(parseDate('2027-3-4')).toBeUndefined();
		expect(parseDate('2027-13-01')).toBeUndefined();
		expect(parseDate('2027-00-10')).toBeUndefined();
		expect(parseDate('2027-01-00')).toBeUndefined();
		expect(parseDate('0027-01-01')).toBeUndefined();
	});

	it('refuses a day the month does not have, and allows 29 February only in a leap year', () => {
		expect(parseDate('2027-02-30')).toBeUndefined();
		expect(parseDate('2027-02-29')).toBeUndefined();
		expect(parseDate('2028-02-29')).toEqual({ year: 2028, month: 2, day: 29 });
		expect(parseDate('2027-04-31')).toBeUndefined();
	});

	it('counts days across month and year ends', () => {
		expect(daysBetween('2027-03-01', '2027-02-28')).toBe(1);
		expect(daysBetween('2028-03-01', '2028-02-28')).toBe(2);
		expect(daysBetween('2027-01-01', '2026-12-31')).toBe(1);
		const lastDay = toDayNumber(date('2027-12-31'));
		expect(fromDayNumber(lastDay + 1)).toEqual({ year: 2028, month: 1, day: 1 });
	});

	it('prints dates the way the page says them', () => {
		expect(formatIso({ year: 2027, month: 3, day: 4 })).toBe('2027-03-04');
		expect(formatDate(date('2027-03-04'))).toBe('March 4, 2027');
		expect(formatDayOfMonth(date('2027-03-04'))).toBe('March 4');
	});

	it('holds a whole number of weeks from 0 to 8', () => {
		expect(clampWeeks(3.9)).toBe(3);
		expect(clampWeeks(-2)).toBe(0);
		expect(clampWeeks(20)).toBe(8);
		expect(clampWeeks(NaN)).toBe(0);
	});
});

describe('the window around a due date (#3092)', () => {
	it('is 37 0/7 through 41 6/7 weeks by default', () => {
		// A due date is 40 0/7 weeks: 3 weeks before is 21 days, and the last day is 13 days after.
		const { start, end } = windowFor(date('2027-03-04'), DEFAULT_WINDOW);
		expect(formatIso(start)).toBe('2027-02-11');
		expect(formatIso(end)).toBe('2027-03-17');
		expect(toDayNumber(date('2027-03-04')) - toDayNumber(start)).toBe(21);
		expect(toDayNumber(end) - toDayNumber(date('2027-03-04'))).toBe(13);
	});

	it('follows the weeks the visitor sets', () => {
		const { start, end } = windowFor(date('2027-03-04'), { weeksBefore: 1, weeksAfter: 3 });
		expect(formatIso(start)).toBe('2027-02-25');
		expect(formatIso(end)).toBe('2027-03-24');
	});

	it('always holds the due date, even with 0 weeks on each side', () => {
		const { start, end } = windowFor(date('2027-03-04'), { weeksBefore: 0, weeksAfter: 0 });
		expect(formatIso(start)).toBe('2027-03-04');
		expect(formatIso(end)).toBe('2027-03-04');
	});

	it('crosses a year end and a leap day', () => {
		expect(windowIso('2027-01-05').start).toBe('2026-12-15');
		expect(windowIso('2028-02-20').end).toBe('2028-03-04');
	});

	it('lists every month it touches', () => {
		const march = windowFor(date('2027-03-04'), DEFAULT_WINDOW);
		expect(monthsTouched(march)).toEqual([
			{ year: 2027, month: 2 },
			{ year: 2027, month: 3 }
		]);
		expect(monthsTouched({ start: date('2027-03-02'), end: date('2027-03-20') })).toEqual([{ year: 2027, month: 3 }]);
		expect(monthsTouched({ start: date('2026-11-28'), end: date('2027-01-03') })).toEqual([
			{ year: 2026, month: 11 },
			{ year: 2026, month: 12 },
			{ year: 2027, month: 1 }
		]);
	});
});

describe('which months are full (#3092)', () => {
	it('counts a client in every month her window touches', () => {
		const rows = planMonths([date('2027-03-04')], DEFAULT_WINDOW, 3);
		expect(rows.map((row) => [row.label, row.count])).toEqual([
			['February 2027', 1],
			['March 2027', 1]
		]);
	});

	it('is full at the limit, over past it, and open under it', () => {
		expect(statusFor(2, 3)).toBe('open');
		expect(statusFor(3, 3)).toBe('full');
		expect(statusFor(4, 3)).toBe('over');
		expect(statusFor(0, 0)).toBe('full');
	});

	it('plans the worked example', () => {
		const rows = planMonths(exampleDueDates(), DEFAULT_WINDOW, EXAMPLE_BIRTHS_PER_MONTH);
		expect(rows.map((row) => [row.label, row.count, row.status])).toEqual([
			['February 2027', 1, 'open'],
			['March 2027', 3, 'full'],
			['April 2027', 3, 'full'],
			['May 2027', 1, 'open']
		]);
	});

	it('shows 0 for a month between two windows that nobody touches', () => {
		const rows = planMonths([date('2027-01-20'), date('2027-06-20')], { weeksBefore: 0, weeksAfter: 1 }, 1);
		expect(rows.map((row) => [row.label, row.count])).toEqual([
			['January 2027', 1],
			['February 2027', 0],
			['March 2027', 0],
			['April 2027', 0],
			['May 2027', 0],
			['June 2027', 1]
		]);
	});

	it('changes with the window the visitor picks', () => {
		const narrow = planMonths([date('2027-03-04')], { weeksBefore: 0, weeksAfter: 1 }, 1);
		expect(narrow.map((row) => row.label)).toEqual(['March 2027']);
		const wide = planMonths([date('2027-03-04')], { weeksBefore: 8, weeksAfter: 8 }, 1);
		expect(wide.map((row) => row.label)).toEqual([
			'January 2027',
			'February 2027',
			'March 2027',
			'April 2027'
		]);
	});

	it('marks a month over when more windows touch it than births a month', () => {
		const rows = planMonths([date('2027-03-04'), date('2027-03-10'), date('2027-03-20')], DEFAULT_WINDOW, 2);
		expect(rows.find((row) => row.label === 'March 2027')).toMatchObject({ count: 3, status: 'over' });
	});

	it('has no rows with no due dates', () => {
		expect(planMonths([], DEFAULT_WINDOW, 3)).toEqual([]);
	});
});
