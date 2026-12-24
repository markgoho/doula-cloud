/*
 * The gap in cover a record leads with: the days or hours nobody holds the
 * birth, as the days a drawer of available Doulas is opened for and the time
 * said at the end of the heading. Pure: the clock is passed in.
 */
import { addDays } from '#lib/dayRange.js';
import { scheduledVisitParts } from '#lib/dates.js';
import { barDoulas, barSegments, isHole, spanWords, type BarSegment, type BarSource } from '#lib/onCallBar.js';
import type { CoverageGap, EngagementOnCall } from '#lib/onCall.js';
import { gapDays, onCallDayOf, type OnCallClock } from '#lib/onCallClock.js';
import { dayIn } from '#lib/zonedTime.js';

/**
How far ahead the bar looks: five weeks, as the Schedule's own range does.
*/
export const BAR_DAYS = 34;

export interface GapCover {
	/**
	What the heading says at its end: "Tonight, 6:00pm to 10:00am", or "Dec 24 to 30".
	*/
	when: string;
	start: string;
	end: string;
	gapIds: string[];
	/**
	The recorded times behind it, which a Doula on this birth can be named to cover.
	*/
	gaps: CoverageGap[];
}

function clockOrDay(instant: string, timeZone: string, now: Date): string {
	const { day, clock } = scheduledVisitParts(instant, timeZone, now);
	return dayIn(new Date(instant), timeZone) === dayIn(now, timeZone) ? clock : `${day} ${clock}`;
}

/**
 * The first stretch from today nobody holds: the recorded times nobody
 * covers that are in force for the rest of the on-call day, or, with none, the first
 * hole in the bar. With `pressed`, the one that touches those days, so On call
 * answers for the gap it was asked about.
 */
export function gapCover(onCall: EngagementOnCall, clock: OnCallClock, now: Date, pressed?: { start: string; end: string }): GapCover | undefined {
	const isAsked = ({ start, end }: { start: string; end: string }) => !pressed || (start <= pressed.end && end >= pressed.start);
	const { timeZone } = clock;
	const today = onCallDayOf(now, clock);
	const out = onCall.gaps
		.filter((gap) => !gap.coveringStaffName && now < new Date(gap.endsAt) && gapDays(gap, clock).start <= today)
		.toSorted((a, b) => a.startsAt.localeCompare(b.startsAt));
	const [first] = out;
	if (first) {
		const [last = first] = out.toSorted((a, b) => b.endsAt.localeCompare(a.endsAt));
		const isInForce = new Date(first.startsAt) <= now;
		const firstDay = gapDays(first, clock).start;
		const ends = clockOrDay(last.endsAt, timeZone, now);
		const when = isInForce
			? `Until ${ends}`
			: `${firstDay === today ? 'Tonight' : scheduledVisitParts(first.startsAt, timeZone, now).day.replace(/,$/, '')}, ${scheduledVisitParts(first.startsAt, timeZone, now).clock} to ${ends}`;
		const recorded = {
			when,
			start: firstDay < today ? today : firstDay,
			end: gapDays(last, clock).end,
			gapIds: out.map((gap) => gap.id),
			gaps: out
		};
		if (isAsked(recorded)) return recorded;
	}
	const hole = barSegmentsOf(onCall, clock, today).find((segment) => isHole(segment) && isAsked(segment));
	if (!hole) return undefined;
	const gaps = onCall.gaps.filter((gap) => !gap.coveringStaffName && hole.gapIds.includes(gap.id));
	return { when: spanWords(hole.start, hole.end), start: hole.start, end: hole.end, gapIds: hole.gapIds, gaps };
}

/**
Each Doula on the birth for the days she is on call, with the times she cannot be reached.
*/
export function barSourceOf(onCall: EngagementOnCall): BarSource | undefined {
	if (!onCall.window) return undefined;
	return {
		window: onCall.window,
		doulas: barDoulas(onCall.doulas.map(({ staffId, name, onCall: days }) => ({ staffId, name, days }))),
		gaps: onCall.gaps
	};
}

export function barSegmentsOf(onCall: EngagementOnCall, clock: OnCallClock, today: string, clientHueId?: string): BarSegment[] {
	const source = barSourceOf(onCall);
	if (!source) return [];
	return barSegments(source, { today, to: addDays(today, BAR_DAYS), clock, clientHueId });
}
