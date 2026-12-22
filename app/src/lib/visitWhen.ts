import type { PlannedVisit } from '#lib/dates.js';
import { addDays } from '#lib/dayRange.js';
import type { FormError } from '#lib/formSubmission.svelte.js';
import { dayWords } from '#lib/scheduleMonth.js';
import { instantFromWall } from '#lib/zonedTime.js';

export const ENTER_DAY = 'Enter the day of the Visit';
export const ENTER_TIME = 'Enter the time of the Visit';

/**
 * What is missing from a Visit's day and time, in the order they are asked.
 */
export function whenErrors(day: string, time: string, ids: { day: string; time: string }): FormError[] {
	return [...(day ? [] : [{ message: ENTER_DAY, targetId: ids.day }]), ...(time ? [] : [{ message: ENTER_TIME, targetId: ids.time }])];
}

/**
 * What is wrong with a day and a time that may both be left out: one without
 * the other is, both empty is not.
 */
export function optionalWhenErrors(day: string, time: string, ids: { day: string; time: string }): FormError[] {
	return day || time ? whenErrors(day, time, ids) : [];
}

/**
 * The instant a day and a time name on the Practice's wall clock (ADR-0036).
 */
export function instantOn(day: string, time: string, timeZone: string): string {
	return instantFromWall(`${day}T${time}`, timeZone).toISOString();
}

/**
 * Whether an end time is on the day after the start: a clock at or before the
 * start's is the next morning's (#3935).
 */
export function isEndNextDay(time: string, endTime: string): boolean {
	return time !== '' && endTime !== '' && endTime <= time;
}

/**
 * The instant a Visit is planned to end, from its day and its two clocks, or
 * nothing where no end was given. Each clock is read in the Practice's zone on
 * its own day, so a night the clocks change keeps the times that were typed.
 */
export function endInstantOn(day: string, time: string, endTime: string, timeZone: string): string | undefined {
	if (!endTime) return undefined;
	return instantOn(isEndNextDay(time, endTime) ? addDays(day, 1) : day, endTime, timeZone);
}

const DAY_MINUTES = 24 * 60;
const minutesOf = (clock: string) => {
	const [hours, minutes] = clock.split(':').map(Number) as [number, number];
	return hours * 60 + minutes;
};

/**
 * The end time after the start moved from one clock to another, so a Visit
 * keeps its length on the clock.
 */
export function endAfterMove(from: string, to: string, endTime: string): string {
	const minutes = (minutesOf(endTime) + minutesOf(to) - minutesOf(from) + DAY_MINUTES) % DAY_MINUTES;
	return `${Math.floor(minutes / 60).toString().padStart(2, '0')}:${(minutes % 60).toString().padStart(2, '0')}`;
}

/**
 * The day in words, and the day the Visit ends when it is the next one:
 * "Thursday, December 17 to Friday". Empty until the day has a whole year.
 */
export function whenInWords(day: string, time: string, endTime: string): string {
	if (day < '1000') return '';
	return isEndNextDay(time, endTime) ? `${dayWords(day)} to ${dayWords(addDays(day, 1)).split(',', 1)[0]}` : dayWords(day);
}

/**
 * Whether a Visit is past: once its planned end is, or its start where it has
 * none (#3935). The BFF splits an Engagement's Visits the same way.
 */
export function isVisitOver(visit: PlannedVisit, now: Date): boolean {
	return Date.parse(visit.scheduledEndAt ?? visit.scheduledAt) < now.getTime();
}
