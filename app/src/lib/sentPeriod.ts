import { formatCalendarDay } from './dates.js';

export type SentPreset = 'this-month' | 'last-month' | 'this-year' | 'last-year';

export type SentDays = { from: string; to: string };

export type SentPeriodChoice = '' | SentPreset | 'choose';

export const SENT_PERIOD_OPTIONS: readonly { value: SentPeriodChoice; label: string }[] = [
	{ value: '', label: 'Any time' },
	{ value: 'this-month', label: 'This month' },
	{ value: 'last-month', label: 'Last month' },
	{ value: 'this-year', label: 'This year' },
	{ value: 'last-year', label: 'Last year' },
	{ value: 'choose', label: 'Choose days' }
];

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
