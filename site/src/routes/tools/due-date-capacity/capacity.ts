/**
 * The due-date capacity planner's arithmetic (#3092). Plain calendar dates
 * only: a date is a year, a month and a day, with no time of day and no time
 * zone, so the answer is the same wherever the browser is. Day arithmetic goes
 * through whole days since 1970-01-01 (`Date.UTC`), never a local `Date`.
 *
 * The default window is the span ACOG and SMFM Committee Opinion No. 579
 * splits into early, full and late term: 37 0/7 through 41 6/7 weeks, which
 * is 3 weeks before the due date (40 0/7) up to, not including, 2 weeks after.
 */

export interface CalendarDate {
	year: number;
	month: number;
	day: number;
}

export interface Window {
	weeksBefore: number;
	weeksAfter: number;
}

export const DEFAULT_WINDOW: Window = { weeksBefore: 3, weeksAfter: 2 };
export const MAX_WEEKS = 8;

const DAYS_IN_WEEK = 7;
const MS_IN_DAY = 86_400_000;

const MONTH_NAMES = [
	'January',
	'February',
	'March',
	'April',
	'May',
	'June',
	'July',
	'August',
	'September',
	'October',
	'November',
	'December'
] as const;

// Whole days since 1970-01-01 for a calendar date.
export function toDayNumber(date: CalendarDate): number {
	return Date.UTC(date.year, date.month - 1, date.day) / MS_IN_DAY;
}

export function fromDayNumber(dayNumber: number): CalendarDate {
	const moment = new Date(dayNumber * MS_IN_DAY);
	return { year: moment.getUTCFullYear(), month: moment.getUTCMonth() + 1, day: moment.getUTCDate() };
}

/**
 * Reads a `YYYY-MM-DD` string, which is what a date input's value is. Anything
 * else, including a day the month doesn't have (2027-02-30), is undefined.
 */
export function parseDate(text: string): CalendarDate | undefined {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
	if (match === null) return undefined;
	const date = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
	if (date.year < 1000 || date.month < 1 || date.month > 12 || date.day < 1) return undefined;
	const roundTrip = fromDayNumber(toDayNumber(date));
	const isReal = roundTrip.year === date.year && roundTrip.month === date.month && roundTrip.day === date.day;
	return isReal ? date : undefined;
}

function pad(value: number, width: number): string {
	return String(value).padStart(width, '0');
}

export function formatIso(date: CalendarDate): string {
	return `${pad(date.year, 4)}-${pad(date.month, 2)}-${pad(date.day, 2)}`;
}

// "March 4, 2027"
export function formatDate(date: CalendarDate): string {
	return `${MONTH_NAMES[date.month - 1]} ${date.day}, ${date.year}`;
}

// "March 4", for a window that sits inside one stated year.
export function formatDayOfMonth(date: CalendarDate): string {
	return `${MONTH_NAMES[date.month - 1]} ${date.day}`;
}

// A typed or pasted number of weeks, as a whole number from 0 to MAX_WEEKS.
export function clampWeeks(weeks: number): number {
	if (!Number.isFinite(weeks)) return 0;
	return Math.min(MAX_WEEKS, Math.max(0, Math.trunc(weeks)));
}

/**
 * The first and last day a client could give birth in, as the planner counts
 * it: the first day is `weeksBefore` weeks before the due date, the last is
 * the day before `weeksAfter` weeks after it. With the default 3 and 2, a due
 * date of day 280 gives 37 0/7 through 41 6/7 weeks. The last day is never
 * before the due date, so a window of 0 weeks after still holds the due date.
 */
export function windowFor(due: CalendarDate, window: Window): { start: CalendarDate; end: CalendarDate } {
	const dueDay = toDayNumber(due);
	const start = dueDay - clampWeeks(window.weeksBefore) * DAYS_IN_WEEK;
	const end = Math.max(dueDay, dueDay + clampWeeks(window.weeksAfter) * DAYS_IN_WEEK - 1);
	return { start: fromDayNumber(start), end: fromDayNumber(end) };
}

export interface MonthKey {
	year: number;
	month: number;
}

export function monthLabel(key: MonthKey): string {
	return `${MONTH_NAMES[key.month - 1]} ${key.year}`;
}

function monthIndex(key: MonthKey): number {
	return key.year * 12 + (key.month - 1);
}

function keyFromIndex(index: number): MonthKey {
	return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

// Every calendar month a window touches, first to last.
export function monthsTouched(window: { start: CalendarDate; end: CalendarDate }): MonthKey[] {
	const first = monthIndex(window.start);
	const last = monthIndex(window.end);
	const months: MonthKey[] = [];
	for (let index = first; index <= last; index += 1) months.push(keyFromIndex(index));
	return months;
}

export type MonthStatus = 'open' | 'full' | 'over';

export interface MonthRow {
	key: MonthKey;
	label: string;
	// How many clients could give birth in this month.
	count: number;
	status: MonthStatus;
}

export function statusFor(count: number, birthsPerMonth: number): MonthStatus {
	if (count > birthsPerMonth) return 'over';
	return count === birthsPerMonth ? 'full' : 'open';
}

/**
 * The rule: a client counts in every calendar month her window touches, so a
 * window that crosses a month end counts her in both. The rows run from the
 * first month any window touches to the last, and a month nobody's window
 * touches in between shows 0.
 */
export function planMonths(dueDates: readonly CalendarDate[], window: Window, birthsPerMonth: number): MonthRow[] {
	if (dueDates.length === 0) return [];
	const counts = new Map<number, number>();
	for (const due of dueDates) {
		const touched = monthsTouched(windowFor(due, window));
		for (const key of touched) {
			const index = monthIndex(key);
			counts.set(index, (counts.get(index) ?? 0) + 1);
		}
	}
	const indexes = counts.keys().toArray().toSorted((a, b) => a - b);
	const first = indexes[0] ?? 0;
	const last = indexes.at(-1) ?? first;
	const rows: MonthRow[] = [];
	for (let index = first; index <= last; index += 1) {
		const key = keyFromIndex(index);
		const count = counts.get(index) ?? 0;
		rows.push({ key, label: monthLabel(key), count, status: statusFor(count, birthsPerMonth) });
	}
	return rows;
}

// The worked example the page prints with the script off, and the planner's
// own starting point for nobody. These are made-up dates.
export const EXAMPLE_DUE_DATES: readonly string[] = ['2027-03-04', '2027-03-26', '2027-04-14', '2027-05-06'];
export const EXAMPLE_BIRTHS_PER_MONTH = 3;

export function exampleDueDates(): CalendarDate[] {
	return EXAMPLE_DUE_DATES.map((text) => parseDate(text)).filter((date) => date !== undefined);
}
