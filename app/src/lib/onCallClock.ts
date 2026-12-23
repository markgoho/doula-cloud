/**
 * Which on-call day it is (ADR-0036): the calendar day on the Practice's
 * clock, or the day before while that clock reads earlier than the time on
 * call changes over. The same rule as `OnCallClock` in
 * `api/internal/practicetimezone/oncallday.go`, held to one set of cases in
 * that package's `testdata/oncalldays.json`.
 */
import { addDays } from './dayRange.js';
import type { OncallWindow } from './bff.generated.js';
import { dayIn, partsIn } from './zonedTime.js';

export interface OnCallClock {
	timeZone: string;
	/**
	The time of day on call changes over, `HH:MM`.
	*/
	changesAt: string;
}

export function onCallClockOf(session: { timezone: string; onCallChangesAt: string }): OnCallClock {
	return { timeZone: session.timezone, changesAt: session.onCallChangesAt };
}

export function onCallDayOf(at: Date, clock: OnCallClock): string {
	const day = dayIn(at, clock.timeZone);
	const { hour, minute } = partsIn(at, clock.timeZone);
	const time = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
	return time < clock.changesAt ? addDays(day, -1) : day;
}

/**
The on-call days a time away touches. The end is not included, so one that ends as on call changes over does not reach the next day.
*/
export function gapDays(gap: { startsAt: string; endsAt: string }, clock: OnCallClock): OncallWindow {
	return {
		start: onCallDayOf(new Date(gap.startsAt), clock),
		end: onCallDayOf(new Date(new Date(gap.endsAt).getTime() - 1), clock)
	};
}
