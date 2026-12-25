/**
 * The one distinction every screen printing a date has to get right: an
 * instant and a calendar day are not the same kind of value, and reading
 * one as the other moves it by a day.
 *
 * These lived in `engagementRequest.ts` until the Client portal's
 * Engagement hub became their first caller from outside the staff-side
 * Request flow (#505). A Client-facing route reaching into a module about
 * approvals is a module boundary in the wrong place, so the two
 * formatters moved here and the domain vocabulary (`kindLabel`) stayed
 * where it belongs.
 */

import { dayParts } from './dayParts.js';
import { dayIn, partsIn, weekdayNameIn } from './zonedTime.js';

/*
 * Every screen that prints a date prints it through this file (#1958):
 * `dates.usage.spec.ts` fails the build on a `toLocaleDateString`,
 * `toLocaleString` or `toLocaleTimeString` anywhere else in `app/src`.
 * Each formatter below reads month-day ("Oct 25, 2026"), the order
 * ADR-0022's 2026-10-24 amendment (#1940) sets for every absolute day the
 * product prints, whatever locale the reader's browser reports.
 */

/**
 * A timestamp is an instant, read in the Practice's zone (ADR-0036's
 * 2026-11-13 amendment): "Oct 25, 2026".
 */
export function formatInstant(value: string, timeZone: string): string {
	return formatDay(new Date(value), timeZone);
}

/**
 * An instant to the minute, in the Practice's zone: "Oct 25, 2026,
 * 3:04pm" -- the same day and the same 12-hour clock the Activity
 * ledger's absolute branch prints (ADR-0022), for a value that is never
 * shown relative (a message's own sent time, a ledger row).
 */
export function formatInstantWithClock(value: string, timeZone: string): string {
	const date = new Date(value);
	return `${formatDay(date, timeZone)}, ${formatClock(date, timeZone)}`;
}

/**
 * A due date is a calendar day, not an instant: it must not shift by one
 * when the reader's zone is behind UTC, so the day is built from its own
 * parts rather than parsed as UTC midnight. `value` is the date-only
 * `YYYY-MM-DD` form a `type="date"` control posts, and the form the BFF
 * sends an Invoice's `dueOn` and `paidOn` in (#1965): days it has already
 * read in the Practice's own timezone, so the reader's zone must not move
 * them again.
 */
export function formatCalendarDay(value: string): string {
	const [year, month, day] = dayParts(value);
	return formatDay(new Date(Date.UTC(year, month - 1, day, 12)), 'UTC');
}

/**
 * How long ago a birth was, in whole weeks: "3 weeks postpartum", and under
 * fourteen days in days, "5 days postpartum". `birthDay` is a calendar day,
 * `YYYY-MM-DD`, counted against the Practice's calendar day, so the reader's zone cannot
 * move it. For a live birth only: a pregnancy that ended in a loss, or in an
 * outcome nobody learned, is never called postpartum (`docs/personas/loss-client.md`).
 * `now` defaults to the real clock and is a parameter only so a test can pin it.
 */
export function formatPostpartum(birthDay: string, timeZone: string, now: Date = new Date()): string {
	const born = utcOfDay(birthDay);
	const today = utcOfDay(dayIn(now, timeZone));
	const days = Math.max(0, Math.round((today - born) / DAY_MS));
	if (days < 14) return `${days} day${days === 1 ? '' : 's'} postpartum`;
	return `${Math.floor(days / 7)} weeks postpartum`;
}

/**
 * How far along a pregnancy is, in whole weeks, from its due day: 280 days
 * is 40 weeks, so a birth due in 20 days is 37 weeks along. `dueDay` is a
 * calendar day, counted against the Practice's calendar day. Nothing before
 * week 0: a due day more than 280 days away has no weeks yet.
 */
export function weeksAlong(dueDay: string, timeZone: string, now: Date = new Date()): number | undefined {
	const daysToDue = Math.round((utcOfDay(dueDay) - utcOfDay(dayIn(now, timeZone))) / DAY_MS);
	const weeks = Math.floor((280 - daysToDue) / 7);
	return weeks < 0 ? undefined : weeks;
}

function utcOfDay(value: string): number {
	const [year, month, day] = dayParts(value);
	return Date.UTC(year, month - 1, day);
}

/**
 * A calendar month, `YYYY-MM`, built from its parts for the same reason
 * as `formatCalendarDay`: "Feb 2027".
 */
export function formatCalendarMonth(value: string): string {
	const [year, month] = dayParts(value);
	return new Date(year, month - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

export function formatClientSince(instant: string, practiceZone: string): string {
	const at = partsIn(new Date(instant), practiceZone);
	return `${at.month} ${at.year}`;
}

/**
 * The activity ledger's own clock (ADR-0022): relative under seven days,
 * absolute beyond it, always on a 12-hour clock with a lowercase am/pm
 * and no periods -- "this product is used in the United States by people
 * who say 'she came at two in the morning'". The exact instant is never
 * lost: it lives in `value` itself, which a caller keeps as the
 * rendered element's machine-readable value (a `<time datetime>`) so a
 * screen reader, a hover or a copy-paste still gets it -- this function
 * only ever answers the display string.
 *
 * `now` defaults to the real clock and is a parameter only so a test can
 * pin it; every threshold below is elapsed real time, not a calendar-day
 * boundary, which is what makes "Yesterday" and the weekday name follow
 * the ADR's own worked examples ("12 minutes ago", "2 hours ago",
 * "Yesterday, 9:31am", "Tuesday, 4:40pm") in the order given rather than
 * flipping at local midnight regardless of how recent the event was.
 */
export function formatActivityTimestamp(value: string, timeZone: string, now: Date = new Date()): string {
	const date = new Date(value);
	const diffMs = now.getTime() - date.getTime();
	if (diffMs < MINUTE_MS) return 'just now';
	if (diffMs < HOUR_MS) {
		const minutes = Math.floor(diffMs / MINUTE_MS);
		return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
	}
	if (diffMs < DAY_MS) {
		const hours = Math.floor(diffMs / HOUR_MS);
		return `${hours} hour${hours === 1 ? '' : 's'} ago`;
	}
	if (diffMs < 2 * DAY_MS) return `Yesterday, ${formatClock(date, timeZone)}`;
	if (diffMs < WEEK_MS) {
		return `${weekdayNameIn(date, timeZone)}, ${formatClock(date, timeZone)}`;
	}
	return formatInstantWithClock(value, timeZone);
}

/**
 * The day of an instant in a few words, with no clock, for a line that has
 * room for one word: "today", "yesterday", the weekday within the week,
 * and "Jul 31" beyond it, with the year ("Dec 30, 2025") when it is not now's.
 */
export function formatActivityDay(value: string, timeZone: string, now: Date = new Date()): string {
	const date = new Date(value);
	const daysAgo = Math.round((utcOfDay(dayIn(now, timeZone)) - utcOfDay(dayIn(date, timeZone))) / DAY_MS);
	if (daysAgo <= 0) return 'today';
	if (daysAgo === 1) return 'yesterday';
	const at = partsIn(date, timeZone);
	if (daysAgo < 7) return weekdayNameIn(date, timeZone);
	return at.year === partsIn(now, timeZone).year ? `${at.month} ${at.day}` : `${at.month} ${at.day}, ${at.year}`;
}

/**
Runs of what happened on one day in `timeZone`, in the order given, each under the day as a heading says it.
*/
export function byActivityDay<T>(items: readonly T[], atOf: (item: T) => string, timeZone: string): { day: string; items: T[] }[] {
	const runs: { day: string; items: T[] }[] = [];
	for (const item of items) {
		const spoken = formatActivityDay(atOf(item), timeZone);
		const day = `${spoken.charAt(0).toUpperCase()}${spoken.slice(1)}`;
		const last = runs.at(-1);
		if (last?.day === day) last.items.push(item);
		else runs.push({ day, items: [item] });
	}
	return runs;
}

/**
 * When something was saved, as people say it: "2:14pm" today, "yesterday,
 * 2:14pm" and "Jul 31, 2:14pm" before that.
 */
export function formatSavedAt(at: number, timeZone: string, now: Date = new Date()): string {
	const instant = new Date(at).toISOString();
	const day = formatActivityDay(instant, timeZone, now);
	const clock = formatActivityClock(instant, timeZone);
	return day === 'today' ? clock : `${day}, ${clock}`;
}

/**
 * An instant's clock time alone in `timeZone`: "9:31am".
 */
export function formatActivityClock(value: string, timeZone: string): string {
	return formatClock(new Date(value), timeZone);
}

/**
 * The clock times a run of Messages spans: "2:36 to 2:40pm", "11:58am to 12:03pm",
 * and one clock, "4:12pm", when the run is a minute.
 */
export function formatClockRange(start: string, end: string, timeZone: string): string {
	const from = formatActivityClock(start, timeZone);
	const to = formatActivityClock(end, timeZone);
	if (from === to) return to;
	return from.slice(-2) === to.slice(-2) ? `${from.slice(0, -2)} to ${to}` : `${from} to ${to}`;
}

/**
 * A Visit still to come, by its Practice day and clock: "Today, 5:30pm",
 * "Tomorrow, 9:00am", "Dec 18, 10:00am", with the year when it is not now's.
 * One still going on from the night before reads as the day it began.
 */
export function formatNextVisit(value: string, timeZone: string, now: Date = new Date()): string {
	const date = new Date(value);
	const days = Math.round((utcOfDay(dayIn(date, timeZone)) - utcOfDay(dayIn(now, timeZone))) / DAY_MS);
	const clock = formatClock(date, timeZone);
	if (days === 0) return `Today, ${clock}`;
	if (days === 1) return `Tomorrow, ${clock}`;
	const at = partsIn(date, timeZone);
	const day = at.year === partsIn(now, timeZone).year ? `${at.month} ${at.day}` : `${at.month} ${at.day}, ${at.year}`;
	return `${day}, ${clock}`;
}

/**
 * Whether `formatActivityTimestamp` reads `value` as a clock time, not "2 hours ago".
 */
export function hasClockTime(value: string, now: Date = new Date()): boolean {
	return now.getTime() - new Date(value).getTime() >= DAY_MS;
}

/**
 * A Visit's own Date column and per-row summary (#250): "Not yet
 * scheduled" -- plain text, so it is readable at 320px and announced to a
 * screen reader the same as any other cell -- when `value` is absent, or
 * the weekday-led form ADR-0022's 2026-10-24 amendment writes ("Thu Sep 4,
 * 2:00pm"), the same one `formatPortalVisit` prints for a Visit still to
 * come. The year joins only when the Visit is not in `now`'s year, so a
 * Visit from last winter or next spring still says which. Not
 * relative-under-a-week like `formatActivityTimestamp`'s recent-past
 * branches: a Visit's scheduled instant is as often ahead as behind, and
 * "in 3 days" reads oddly beside "Yesterday" for a thing that has not
 * happened yet. `now` defaults to the real clock and is a parameter only
 * so a test can pin it.
 */
export function formatScheduledVisit(
	value: string | undefined,
	timeZone: string,
	now: Date = new Date()
): string {
	if (!value) return 'Not yet scheduled';
	const { day, clock } = scheduledVisitParts(value, timeZone, now);
	return `${day} ${clock}`;
}

export interface PlannedVisit {
	scheduledAt: string;
	scheduledEndAt?: string;
}

/**
 * When a Visit starts and, where it has a planned end (#3935), when it ends:
 * "10:00pm", "1:00 to 3:00pm", and "10:00pm to Fri 6:00am" when the end is
 * the next day. An end is never more than a day on, so its weekday is enough.
 */
export function formatVisitClock({ scheduledAt, scheduledEndAt }: PlannedVisit, timeZone: string): string {
	if (!scheduledEndAt) return formatActivityClock(scheduledAt, timeZone);
	if (dayIn(new Date(scheduledAt), timeZone) === dayIn(new Date(scheduledEndAt), timeZone)) {
		return formatClockRange(scheduledAt, scheduledEndAt, timeZone);
	}
	const { weekday } = partsIn(new Date(scheduledEndAt), timeZone);
	return `${formatActivityClock(scheduledAt, timeZone)} to ${weekday} ${formatActivityClock(scheduledEndAt, timeZone)}`;
}

/**
 * `formatScheduledVisit` for a Visit that may have a planned end: "Thu Mar 11,
 * 10:00pm to Fri 6:00am".
 */
export function formatPlannedVisit(visit: Partial<PlannedVisit>, timeZone: string, now: Date = new Date()): string {
	const { scheduledAt, scheduledEndAt } = visit;
	if (!scheduledAt) return formatScheduledVisit(undefined, timeZone, now);
	return `${scheduledVisitParts(scheduledAt, timeZone, now).day} ${formatVisitClock({ scheduledAt, scheduledEndAt }, timeZone)}`;
}

/**
 * The day a thread's separator names, in the Practice's zone: "Mon, Dec 7",
 * with the year only outside the current one.
 */
export function formatMessageDay(value: string, timeZone: string, now: Date = new Date()): string {
	const at = partsIn(new Date(value), timeZone);
	const year = at.year === partsIn(now, timeZone).year ? '' : `, ${at.year}`;
	return `${at.weekday}, ${at.month} ${at.day}${year}`;
}

/**
 * The two halves of `formatScheduledVisit`'s words, for a cell that sets the
 * day and the clock in tracks of their own: "Thu Sep 4," and "2:00pm". The
 * comma stays with the day, so the halves read as the one phrase when joined
 * by a space.
 */
export function scheduledVisitParts(
	value: string,
	timeZone: string,
	now: Date = new Date()
): { day: string; clock: string } {
	const at = partsIn(new Date(value), timeZone);
	const year = at.year === partsIn(now, timeZone).year ? '' : `, ${at.year}`;
	return {
		day: `${at.weekday} ${at.month} ${at.day}${year},`,
		clock: clockText(at.hour, at.minute)
	};
}

/**
 * A calendar day, `YYYY-MM-DD`, as "Nov 3", and "Dec 30, 2025" when it is not
 * the year `now` is in, in `timeZone`.
 */
export function formatCalendarDayThisYear(value: string, timeZone: string, now: Date = new Date()): string {
	const [year, month, day] = dayParts(value);
	if (year !== partsIn(now, timeZone).year) return formatCalendarDay(value);
	const at = partsIn(new Date(Date.UTC(year, month - 1, day, 12)), 'UTC');
	return `${at.month} ${at.day}`;
}

const NEAR_DAYS_AHEAD = 300;
const NEAR_DAYS_BEHIND = 180;

/**
 * A calendar day, `YYYY-MM-DD`, as "Jan 3" when it is within ten months ahead
 * or half a year behind today in `timeZone`, whatever the calendar year (a
 * pregnancy's due date is never further ahead than that), and "Jan 3, 2028"
 * when it is further, where leaving the year out could mislead.
 */
export function formatCalendarDayNear(value: string, timeZone: string, now: Date = new Date()): string {
	const away = (utcOfDay(value) - utcOfDay(dayIn(now, timeZone))) / DAY_MS;
	if (away > NEAR_DAYS_AHEAD || away < -NEAR_DAYS_BEHIND) return formatCalendarDay(value);
	const [year, month, day] = dayParts(value);
	const at = partsIn(new Date(Date.UTC(year, month - 1, day, 12)), 'UTC');
	return `${at.month} ${at.day}`;
}

/**
 * An instant's day in `timeZone` as "Nov 3", and "Dec 30, 2025" when it is
 * not the year `now` is in.
 */
export function formatInstantThisYear(value: string, timeZone: string, now: Date = new Date()): string {
	return formatCalendarDayThisYear(dayIn(new Date(value), timeZone), timeZone, now);
}

/**
 * A calendar day, `YYYY-MM-DD`, with its weekday: "Fri Nov 13", and "Fri Nov
 * 13, 2027" when it is not the year `now` is in, in `timeZone`. The
 * Schedule's result line and its applied days say a day this way, the way a
 * Visit's own day is said. A day has no zone of its own; `timeZone` says only
 * which year is this one.
 */
export function formatCalendarWeekdayDay(value: string, timeZone: string, now: Date = new Date()): string {
	const [year, month, day] = dayParts(value);
	const at = partsIn(new Date(Date.UTC(year, month - 1, day, 12)), 'UTC');
	const isYearShown = year !== partsIn(now, timeZone).year;
	return `${at.weekday} ${at.month} ${at.day}${isYearShown ? `, ${year}` : ''}`;
}

/**
 * A Visit as her own portal shows it (#478), and the one place the
 * difference between "Thursday at 2pm" and "she came on August 18" is
 * written. `hasHappened` is the server's own answer (portal.Visit's
 * `hasHappened`, decided against the database clock), never a comparison
 * this module makes against the reader's device: two people looking at
 * the same Visit from two time zones must not disagree about whether it
 * has happened.
 *
 * A Visit still to come reads as a plan -- the weekday first, because
 * that is how a person says it ("when she comes over"), and the clock,
 * because the hour is the part she has to be ready for. One that has
 * happened reads as a record: the calendar day it was on, with no
 * weekday and no clock, since neither is what she is checking a month
 * later ("when Maya came"). The year is on the past form alone -- a
 * scheduled Visit is inside the pregnancy she is living in, a past one
 * may not be. Both are the design source's own two rows on
 * `Your care - Desktop`, read month-day per ADR-0022's 2026-10-24
 * amendment (#1940): "Thu Sep 4, 2:00pm", "Aug 18, 2026", with this
 * file's existing `formatClock` for the hour rather than a second clock
 * format of its own.
 */
export function formatPortalVisit(visit: PlannedVisit, hasHappened: boolean, timeZone: string): string {
	const date = new Date(visit.scheduledAt);
	if (hasHappened) return formatDay(date, timeZone);
	const at = partsIn(date, timeZone);
	return `${at.weekday} ${at.month} ${at.day}, ${formatVisitClock(visit, timeZone)}`;
}

/**
 * `<input type="datetime-local">`'s own value shape ("YYYY-MM-DDTHH:mm",
 * the Practice's wall clock, no offset) from an ISO instant -- the inverse of what that
 * control hands back on input, so a Visit's existing scheduled value
 * (#250) can prefill the field it is being changed through. `""` for
 * `undefined`/`null`, the value an empty control itself reports.
 */
export function toDatetimeLocalValue(value: string | undefined, timeZone: string): string {
	if (!value) return '';
	const date = new Date(value);
	const at = partsIn(date, timeZone);
	return `${dayIn(date, timeZone)}T${padTwoDigits(at.hour)}:${padTwoDigits(at.minute)}`;
}

function padTwoDigits(n: number): string {
	return n.toString().padStart(2, '0');
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;

/** "Aug 18, 2026" -- the absolute calendar day every formatter here prints,
 * written once, as `timeZone` reads `date`. Short month, then day, then
 * year: the order a person in the United States reads and says a date in,
 * which ADR-0022's 2026-10-24 amendment (#1940) sets for the Activity
 * ledger's absolute branch ("Aug 14, 2026, 8:12pm") and every Visit
 * formatter here. */
function formatDay(date: Date, timeZone: string): string {
	const at = partsIn(date, timeZone);
	return `${at.month} ${at.day}, ${at.year}`;
}

/** "9:31am" / "12:00pm" -- 12-hour, lowercase am/pm, no periods, minutes
 * always two digits, hour never zero-padded and never 0 (noon and
 * midnight are both 12, per the 12-hour clock's own convention). */
function formatClock(date: Date, timeZone: string): string {
	const at = partsIn(date, timeZone);
	return clockText(at.hour, at.minute);
}

function clockText(hours24: number, minuteOfHour: number): string {
	const suffix = hours24 < 12 ? 'am' : 'pm';
	const hours = hours24 % 12 === 0 ? 12 : hours24 % 12;
	const minutes = minuteOfHour.toString().padStart(2, '0');
	return `${hours}:${minutes}${suffix}`;
}
