/*
 * The Clients list's due-month narrowing (#2871): the address, the select's
 * choices and the words the tag and the result line say.
 *
 * A due date is a calendar day with no zone, so a month is named by its
 * `YYYY-MM` and a range by its two days; nothing here reads a clock but the
 * options, which take today's day as a parameter.
 */
import { dayParts } from './dayParts.js';
import { formatCalendarDay } from './dates.js';
import { rangeErrors, type RangeErrors } from './dayRange.js';
import type { LabeledValue } from './roles.js';

/**
 * Either a month, `YYYY-MM`, or two days, inclusive, as the address has them; every part empty is "any time".
 */
export interface ClientsDue {
	month: string;
	from: string;
	to: string;
}

export const ANY_DUE: ClientsDue = { month: '', from: '', to: '' };

export const CHOOSE_DAYS = 'choose';

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// This month and the next nine: a pregnancy's reach.
const MONTHS_OFFERED = 10;

/**
 * What an address names. A month the BFF would refuse is no narrowing at all; days that are no range are kept for `dueErrors` to refuse (#3923).
 */
export function clientsDueFrom(parameters: Pick<URLSearchParams, 'get'>): ClientsDue {
	const month = parameters.get('due') ?? '';
	if (MONTH_PATTERN.test(month)) return { month, from: '', to: '' };
	return { month: '', from: parameters.get('dueFrom') ?? '', to: parameters.get('dueTo') ?? '' };
}

export function isDueApplied({ month, from, to }: ClientsDue): boolean {
	return month !== '' || from !== '' || to !== '';
}

/**
 * Why the days named are not a range, in the words each box says.
 */
export function dueErrors({ month, from, to }: ClientsDue): RangeErrors {
	return month || (!from && !to) ? {} : rangeErrors(from, to);
}

/**
 * The address's parts for a narrowing.
 */
export function dueAddressParts({ month, from, to }: ClientsDue): string[] {
	if (month) return [`due=${month}`];
	return [from && `dueFrom=${encodeURIComponent(from)}`, to && `dueTo=${encodeURIComponent(to)}`].filter(Boolean);
}

/**
 * "March 2027".
 */
export function dueMonthName(month: string): string {
	const [year, number] = month.split('-', 2);
	return `${MONTH_NAMES[Number(number) - 1]} ${year}`;
}

/**
 * The first and the last day of a month.
 */
export function dueMonthDays(month: string): { from: string; to: string } {
	const [year, number] = dayParts(month);
	const last = new Date(Date.UTC(year, number, 0)).getUTCDate();
	return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}

/**
 * The select's months, by name, from the one `today` (`YYYY-MM-DD`) is in.
 */
export function dueMonthOptions(today: string): LabeledValue[] {
	const [year, number] = dayParts(today);
	return Array.from({ length: MONTHS_OFFERED }, (_, index) => {
		const at = new Date(Date.UTC(year, number - 1 + index, 1));
		const month = `${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, '0')}`;
		return { value: month, label: dueMonthName(month) };
	});
}

// "Mar 1 to Mar 15, 2027": the year once where both days share it.
function rangeWords(from: string, to: string): string {
	if (from === to) return formatCalendarDay(from);
	const first = formatCalendarDay(from);
	const last = formatCalendarDay(to);
	const isOneYear = from.slice(0, 4) === to.slice(0, 4);
	return `${isOneYear ? first.replace(/, \d{4}$/, '') : first} to ${last}`;
}

/**
 * When, in fixed words that never read wrong next month: "in March 2027", "Mar 1 to Mar 15, 2027".
 */
export function dueWhen({ month, from, to }: ClientsDue): string {
	return month ? `in ${dueMonthName(month)}` : rangeWords(from, to);
}

/**
 * The applied tag: "Due in March 2027".
 */
export function dueTag(due: ClientsDue): string {
	return `Due ${dueWhen(due)}`;
}
