import { dayParts } from '#lib/dayParts.js';
const DAY_MS = 86_400_000;
const PREGNANCY_DAYS = 280;
const SPAN_DAYS = 42 * 7;

export interface CareLine {
	along: number;
	onCall?: number;
	due: number;
	isOnCall: boolean;
}

function utcOfDay(day: string): number {
	const [year, month, date] = dayParts(day);
	return Date.UTC(year, month - 1, date);
}

function daysBefore(later: string, earlier: string): number {
	return Math.round((utcOfDay(later) - utcOfDay(earlier)) / DAY_MS);
}

function share(days: number): number {
	return Math.min(100, Math.max(0, (days / SPAN_DAYS) * 100));
}

/**
 * Where today, the day on call opens and the due day fall on a line of 42
 * weeks that starts at conception. Every argument is a calendar day,
 * `YYYY-MM-DD`: `today` is the Practice's day, never the reader's.
 */
export function careLine({ dueDay, onCallFrom, today }: { dueDay: string; onCallFrom?: string; today: string }): CareLine {
	const onCallDays = onCallFrom ? PREGNANCY_DAYS - daysBefore(dueDay, onCallFrom) : undefined;
	return {
		along: share(PREGNANCY_DAYS - daysBefore(dueDay, today)),
		onCall: onCallDays === undefined ? undefined : share(onCallDays),
		due: share(PREGNANCY_DAYS),
		isOnCall: onCallFrom !== undefined && today >= onCallFrom
	};
}
