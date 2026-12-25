import { formatCalendarDay } from './dates.js';

export type SentDays = { from: string; to: string };

export interface PeriodPreset {
	value: string;
	label: string;
	days: SentDays;
}

function monthDays(year: number, month: number): SentDays {
	return { from: `${year}-${pad(month)}-01`, to: lastDayOfMonth(year, month) };
}

function yearDays(year: number): SentDays {
	return { from: `${year}-01-01`, to: `${year}-12-31` };
}

/**
 * The periods a book of money is asked about, on a given today: its year
 * first, since that is the one taxes ask for (#2895).
 */
export function periodPresets(today: string): PeriodPreset[] {
	const [year, month] = today.split('-', 2).map(Number) as [number, number];
	return [
		{ value: 'this-year', label: 'this year', days: yearDays(year) },
		{ value: 'last-year', label: 'last year', days: yearDays(year - 1) },
		{ value: 'this-month', label: 'this month', days: monthDays(year, month) },
		{ value: 'last-month', label: 'last month', days: month === 1 ? monthDays(year - 1, 12) : monthDays(year, month - 1) }
	];
}

const pad = (value: number) => String(value).padStart(2, '0');

const lastDayOfMonth = (year: number, month: number) =>
	`${year}-${pad(month)}-${pad(new Date(Date.UTC(year, month, 0)).getUTCDate())}`;

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const withoutYear = (day: string) => formatCalendarDay(day).replace(/, \d{4}$/, '');

/**
 * The days in fixed words, never relative ones, so a tag never reads wrong
 * next month: "in October 2026", "in 2026", "Oct 3 to Oct 17, 2026". A
 * range that is a whole month or year reads as one.
 */
export function sentPeriodWords({ from, to }: SentDays): string {
	const [fromYear, fromMonth] = from.split('-', 2);
	const isWholeYear = from === `${fromYear}-01-01` && to === `${fromYear}-12-31`;
	if (isWholeYear) return `in ${fromYear}`;
	const isWholeMonth = to.startsWith(`${fromYear}-${fromMonth}-`) && from.endsWith('-01') && to === lastDayOfMonth(Number(fromYear), Number(fromMonth));
	if (isWholeMonth) return `in ${MONTH_NAMES[Number(fromMonth) - 1]} ${fromYear}`;
	if (from === to) return `on ${formatCalendarDay(from)}`;
	const fromWords = fromYear === to.slice(0, 4) ? withoutYear(from) : formatCalendarDay(from);
	return `${fromWords} to ${formatCalendarDay(to)}`;
}
