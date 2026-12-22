import { dayParts } from './dayParts.js';
import { formatPlannedVisit, formatVisitClock, type PlannedVisit } from './dates.js';
import { addDays } from './dayRange.js';
import { dayIn } from './zonedTime.js';
import type { NonEmpty } from './nonEmpty.js';

export interface CalendarDay {
	day: string;
	isInMonth: boolean;
}

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;
const DAYS_IN_WEEK = 7;
const NOON_UTC = 12;

/**
Whether a string is a month in `YYYY-MM` form.
*/
export function isMonth(value: string): boolean {
	return MONTH_PATTERN.test(value);
}

/**
The month a calendar day falls in.
*/
export function monthOfDay(day: string): string {
	return day.slice(0, 7);
}

/**
The month `count` months from the given one, negative for earlier.
*/
export function addMonths(month: string, count: number): string {
	const [year, number] = dayParts(month);
	const moved = new Date(Date.UTC(year, number - 1 + count, 1));
	return `${moved.getUTCFullYear().toString().padStart(4, '0')}-${String(moved.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
The first and last day of a month.
*/
export function monthDays(month: string): { from: string; to: string } {
	const from = `${month}-01`;
	return { from, to: addDays(`${addMonths(month, 1)}-01`, -1) };
}

/**
The weeks a month calendar draws, Sunday first: every day of the month, and
the days of the months either side that fill the first and last week.
*/
export function monthWeeks(month: string): NonEmpty<CalendarDay>[] {
	const { from, to } = monthDays(month);
	const [year, number] = dayParts(month);
	const lead = new Date(Date.UTC(year, number - 1, 1)).getUTCDay();
	const lastDay = Number(to.slice(8));
	const last = new Date(Date.UTC(year, number - 1, lastDay)).getUTCDay();
	const first = addDays(from, -lead);
	const count = lead + lastDay + (DAYS_IN_WEEK - 1 - last);
	const calendarDay = (day: string): CalendarDay => ({ day, isInMonth: monthOfDay(day) === month });
	return Array.from({ length: count / DAYS_IN_WEEK }, (_, week) => {
		const start = addDays(first, week * DAYS_IN_WEEK);
		return [calendarDay(start), ...Array.from({ length: DAYS_IN_WEEK - 1 }, (_slot, offset) => calendarDay(addDays(start, offset + 1)))];
	});
}

function noonOf(day: string): Date {
	const [year, month, date] = dayParts(day);
	return new Date(Date.UTC(year, month - 1, date, NOON_UTC));
}

function words(day: string, options: Intl.DateTimeFormatOptions): string {
	return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(noonOf(day));
}

/**
A month as its title says it: "December 2026".
*/
export function monthTitle(month: string): string {
	return words(`${month}-01`, { month: 'long', year: 'numeric' });
}

/**
A day as a heading over its Visits: "Today", "Tomorrow", then "Thursday, December 17", with the year only when it is not the current one.
*/
export function dayHeading(day: string, today: string): string {
	if (day === today) return 'Today';
	if (day === addDays(today, 1)) return 'Tomorrow';
	const isSameYear = day.slice(0, 4) === today.slice(0, 4);
	return words(day, { weekday: 'long', month: 'long', day: 'numeric', ...(!isSameYear && { year: 'numeric' }) });
}

/**
A day in words for a name to carry: "Thursday, December 17".
*/
export function dayWords(day: string): string {
	return words(day, { weekday: 'long', month: 'long', day: 'numeric' });
}

/**
When a Visit is, as its dialog says it: "Today, 5:30pm", "Tomorrow, 9:00am", then the day as a row writes it, "Thu Dec 17, 1:00pm".
*/
export function whenWords(visit: PlannedVisit, timeZone: string, now: Date): string {
	const day = dayIn(new Date(visit.scheduledAt), timeZone);
	const today = dayIn(now, timeZone);
	const clock = formatVisitClock(visit, timeZone);
	if (day === today) return `Today, ${clock}`;
	if (day === addDays(today, 1)) return `Tomorrow, ${clock}`;
	return formatPlannedVisit(visit, timeZone, now);
}

/**
The calendar's column headings, Sunday first, short and in full.
*/
export const WEEKDAYS = [
	{ short: 'Sun', full: 'Sunday' },
	{ short: 'Mon', full: 'Monday' },
	{ short: 'Tue', full: 'Tuesday' },
	{ short: 'Wed', full: 'Wednesday' },
	{ short: 'Thu', full: 'Thursday' },
	{ short: 'Fri', full: 'Friday' },
	{ short: 'Sat', full: 'Saturday' }
] as const;

/**
The month the Practice is in at an instant.
*/
export function monthAt(now: Date, timeZone: string): string {
	return monthOfDay(dayIn(now, timeZone));
}

/**
What a month's days hold: Visits by the calendar day they fall on in the Practice's zone.
*/
export function visitsByDay<Visit extends { scheduledAt: string }>(visits: readonly Visit[], timeZone: string): Map<string, Visit[]> {
	const byDay = new Map<string, Visit[]>();
	for (const visit of visits) {
		const day = dayIn(new Date(visit.scheduledAt), timeZone);
		const held = byDay.get(day);
		if (held) held.push(visit);
		else byDay.set(day, [visit]);
	}
	return byDay;
}

/**
The Sunday that starts the week a day is in.
*/
export function weekOf(day: string): string {
	const [year, month, date] = dayParts(day);
	return addDays(day, -new Date(Date.UTC(year, month - 1, date)).getUTCDay());
}

/**
The seven days of the week that starts on a Sunday.
*/
export function weekDays(start: string): string[] {
	return Array.from({ length: DAYS_IN_WEEK }, (_, index) => addDays(start, index));
}

/**
A day's weekday and date as a week's column heading says them: "Sun" and 13.
*/
export function weekdayAndDate(day: string): { weekday: string; date: number } {
	return { weekday: words(day, { weekday: 'short' }), date: Number(day.slice(8)) };
}

/**
A clock as a cell has room to say it: "9am" on the hour, "11:30am" otherwise.
*/
export function compactClock(clock: string): string {
	return clock.replaceAll(':00', '');
}
