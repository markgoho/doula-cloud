import { defined } from '#testing/defined.js';
/*
 * The gap in cover a record leads with: the days or hours nobody holds the
 * birth, as the days a drawer of available Doulas is opened for and the time
 * said at the end of the heading. Pure: the clock is passed in.
 */
import { addDays } from '#lib/dayRange.js';
import { scheduledVisitParts } from '#lib/dates.js';
import { barSegments, isHole, spanWords, type BarSegment, type BarSource } from '#lib/onCallBar.js';
import type { CoverageGap, EngagementOnCall } from '#lib/onCall.js';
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

function clockOrDay(instant: string, timeZone: string, today: string, now: Date): string {
	const { day, clock } = scheduledVisitParts(instant, timeZone, now);
	return dayIn(new Date(instant), timeZone) === today ? clock : `${day} ${clock}`;
}

/**
 * The first stretch from today nobody holds: the recorded times nobody
 * covers that are in force for the rest of today, or, with none, the first
 * hole in the bar.
 */
export function gapCover(onCall: EngagementOnCall, timeZone: string, today: string, now: Date): GapCover | undefined {
	const out = onCall.gaps
		.filter((gap) => !gap.coveringStaffName && now < new Date(gap.endsAt) && dayIn(new Date(gap.startsAt), timeZone) <= today)
		.toSorted((a, b) => a.startsAt.localeCompare(b.startsAt));
	if (out.length > 0) {
		const first = defined(out[0]);
		const last = out.toSorted((a, b) => b.endsAt.localeCompare(a.endsAt))[0]!; // out is not empty
		const isInForce = new Date(first.startsAt) <= now;
		const ends = clockOrDay(last.endsAt, timeZone, today, now);
		const when = isInForce
			? `Until ${ends}`
			: `${dayIn(new Date(first.startsAt), timeZone) === today ? 'Tonight' : scheduledVisitParts(first.startsAt, timeZone, now).day.replace(/,$/, '')}, ${scheduledVisitParts(first.startsAt, timeZone, now).clock} to ${ends}`;
		return {
			when,
			start: dayIn(new Date(first.startsAt), timeZone),
			end: dayIn(new Date(new Date(last.endsAt).getTime() - 1), timeZone),
			gapIds: out.map((gap) => gap.id),
			gaps: out
		};
	}
	const hole = barSegmentsOf(onCall, timeZone, today).find((segment) => isHole(segment));
	if (!hole) return undefined;
	return { when: spanWords(hole.start, hole.end), start: hole.start, end: hole.end, gapIds: hole.gapIds, gaps: [] };
}

/**
Each Doula on the birth for the days she is on call, with the times she cannot be reached.
*/
export function barSourceOf(onCall: EngagementOnCall): BarSource | undefined {
	if (!onCall.window) return undefined;
	return {
		window: onCall.window,
		doulas: onCall.doulas.flatMap((doula) =>
			doula.onCallFrom && doula.onCallTo ? [{ staffId: doula.staffId, name: doula.name, from: doula.onCallFrom, to: doula.onCallTo }] : []
		),
		gaps: onCall.gaps
	};
}

export function barSegmentsOf(onCall: EngagementOnCall, timeZone: string, today: string, clientHueId?: string): BarSegment[] {
	const source = barSourceOf(onCall);
	if (!source) return [];
	return barSegments(source, { today, to: addDays(today, BAR_DAYS), timeZone, clientHueId });
}
