/**
 * The Practice-wide schedule (#263): every scheduled Visit at the Practice,
 * across all Clients and all Doulas, read a month or a week at a time for the
 * one calendar (#3510, #3682).
 *
 * This module holds the narrowing, the URL shape and the load, decoupled
 * from SvelteKit and the DOM so each can be unit-tested directly.
 *
 * The one thing it owns that no other list module does is the difference
 * between a **calendar day** and an **instant**. A month is named by
 * plain `YYYY-MM` days -- readable, and the same link means the same month
 * to whoever opens it -- and this module turns its first and last day into
 * the half-open instant range the BFF takes, in the Practice's zone
 * (ADR-0036). Sending instants in the URL instead would make a shared link
 * mean a different month in a different zone, and reading the day as UTC
 * midnight would move it by one for every reader behind UTC (dates.ts's own
 * opening note).
 *
 * A bare address is the month the Practice is in; `?month=2027-01` is
 * another.
 */
import type { Fetcher } from './fetcher.js';
import type { VisitPracticeScheduleResponse, VisitScheduledVisit } from './bff.generated.js';
import { apiErrorMessage } from './apiErrorMessage.js';
import { visitTypeLabel } from './engagementDetail.js';
import { addDays, isCalendarDay, rangeErrors, type RangeErrors } from './dayRange.js';
import { isMonth, monthAt, monthDays, weekOf } from './scheduleMonth.js';
import { dayIn, startOfDayIn } from './zonedTime.js';
import { readRoute, routePath, routeRequest } from './bffRoute.js';

export { isCalendarDay } from './dayRange.js';

/** One row of the Practice-wide schedule (api/internal/visit/practice_list.go).
 * `scheduledAt` is always present: the endpoint's own predicate excludes a
 * Visit with no scheduled instant. */
export type ScheduledVisit = VisitScheduledVisit;

/**
 * One page of the schedule. `visitCount` (#2867) is how many Visits the
 * month and Doula chosen hold in all, on the first page only;
 * `offEngagementCount` (#2863) is how many wait for a new Doula.
 */
export type SchedulePage = VisitPracticeScheduleResponse;

const SCHEDULE = 'GET /api/practices/{practiceId}/visits' as const;
const SCHEDULE_PAGE = 'POST /api/practices/{practiceId}/visits/list' as const;

/**
What the Schedule's read depends on, so a write or a "Try again" reads it again.
*/
export const SCHEDULE_READ = 'app:schedule';

/**
How many Visits a page of the month's read holds: the most the BFF gives (`maxSchedulePageSize`), so a month of a large Practice is a few requests, not a dozen.
*/
export const SCHEDULE_PAGE_SIZE = 100;

/**
The Visit types the Schedule narrows to (#2888): the empty one is every type.
*/
export type ScheduleType = '' | 'prenatal' | 'birth' | 'postpartum';

export const ANY_SCHEDULE_TYPE = 'Any type';

const SCHEDULE_TYPES = ['prenatal', 'birth', 'postpartum'] as const;

export const SCHEDULE_TYPE_OPTIONS: readonly { value: ScheduleType; label: string }[] = [
	{ value: '', label: ANY_SCHEDULE_TYPE },
	...SCHEDULE_TYPES.map((type) => ({ value: type, label: visitTypeLabel(type) }))
];

function scheduleTypeOf(value: string | null): ScheduleType {
	return SCHEDULE_TYPES.find((type) => type === value) ?? '';
}

export type ScheduleMode = 'month' | 'week' | 'list';

const SCHEDULE_MODES: readonly ScheduleMode[] = ['month', 'week', 'list'];

/**
What the address says: how the Visits are drawn, the dates and whose Visits.
*/
export interface ScheduleView {
	/**
	How the Visits are drawn; none is for the screen to say from the room it has.
	*/
	mode?: ScheduleMode;
	/**
	The month the address names, `YYYY-MM`; none is the month the Practice is in.
	*/
	month?: string;
	/**
	The Sunday that starts the week the address names; none is the week the Practice is in. Only a week is read by it.
	*/
	week?: string;
	/**
	The reader's own Visits.
	*/
	isMine: boolean;
	/**
	One Doula's Visits: a Staff id, or empty.
	*/
	doula: string;
	/**
	Only the Visits waiting for a new Doula (#2863).
	*/
	needsDoula: boolean;
	/**
	One kind of Visit, or empty for every kind.
	*/
	type: ScheduleType;
}

export type ScheduleRangeErrors = RangeErrors;

/** Reads the narrowing off a URL's search parameters. `canMine` is whether
 * this reader is offered "Mine" at all; an address cannot give her what
 * the screen does not. A `month` that is not one is the current month. A
 * reader who is not offered the Doula picker (`withoutPicker`, carrying her
 * own Staff id) has no roster to name anyone: her own id in `doula` is
 * "Mine", any other is ignored. */
export function scheduleViewFromParameters(
	parameters: Pick<URLSearchParams, 'get' | 'has'>,
	canMine: boolean,
	withoutPicker?: { staffId: string | undefined }
): ScheduleView {
	const doula = parameters.get('doula') ?? '';
	const month = parameters.get('month') ?? '';
	const week = parameters.get('week') ?? '';
	const mode = SCHEDULE_MODES.find((each) => each === parameters.get('view'));
	const isOwnDoula = withoutPicker !== undefined && doula !== '' && doula === withoutPicker.staffId;
	return {
		mode,
		month: isMonth(month) ? month : undefined,
		week: isCalendarDay(week) ? weekOf(week) : undefined,
		isMine: canMine && (parameters.get('mine') === 'true' || isOwnDoula),
		doula: withoutPicker ? '' : doula,
		needsDoula: !withoutPicker && parameters.get('needsDoula') === 'true',
		type: scheduleTypeOf(parameters.get('type'))
	};
}

/**
Why two typed days cannot be a range, in the words each field says.
*/
export function scheduleRangeErrors(from: string, to: string): ScheduleRangeErrors {
	return rangeErrors(from, to);
}

/** The screen's own URL for a view -- what the browser's address bar
 * holds, and what a shared link carries. Only what a reader chose is
 * written, so the current month stays a clean path. */
export function scheduleHref(basePath: string, view: ScheduleView): string {
	const parameters = new URLSearchParams();
	if (view.mode) parameters.set('view', view.mode);
	if (view.mode === 'week') {
		if (view.week) parameters.set('week', view.week);
	} else if (view.month) parameters.set('month', view.month);
	if (view.isMine) parameters.set('mine', 'true');
	if (view.doula) parameters.set('doula', view.doula);
	if (view.needsDoula) parameters.set('needsDoula', 'true');
	if (view.type) parameters.set('type', view.type);
	const query = parameters.toString();
	return query ? `${basePath}?${query}` : basePath;
}

/**
Whether the address narrows the Visits beyond the month.
*/
export function isScheduleNarrowed(view: ScheduleView): boolean {
	return view.isMine || view.doula !== '' || view.needsDoula || view.type !== '';
}

/**
Whose Visits the BFF is asked for: the reader's own for "Mine" (which only a reader without the Doula picker has, so no other Doula is named beside it), else the Doula named.
*/
export function scheduleStaffId(view: ScheduleView, ownStaffId: string | undefined): string | undefined {
	return view.isMine ? ownStaffId : view.doula || undefined;
}

/** The narrowing once the month is known: its first and last day, which are
 * always present, and the Doula only if one was chosen. The BFF path and the
 * loader take this one shape, so neither can be handed a half-decided
 * range. `timeZone` is the Practice's, the zone the two days are in. */
export interface ResolvedScheduleFilters {
	/**
	What the days are the read of: a month, `YYYY-MM`, or a week, the `YYYY-MM-DD` of its Sunday.
	*/
	range: string;
	from: string;
	to: string;
	timeZone: string;
	staffId?: string;
	/**
	Only the Visits waiting for a new Doula (#2863).
	*/
	needsDoula?: boolean;
	/**
	Only one kind of Visit (#2888).
	*/
	type?: ScheduleType;
}

/**
 * The narrowing a view reads under: the month, in the Practice's zone, and the
 * Doula and kind of Visit it is narrowed to.
 */
export function resolveScheduleRead(view: ScheduleView, timeZone: string, ownStaffId: string | undefined, now: Date): ResolvedScheduleFilters {
	const staffId = scheduleStaffId(view, ownStaffId);
	const month = view.month ?? monthAt(now, timeZone);
	const week = view.week ?? weekOf(dayIn(now, timeZone));
	const filters: ResolvedScheduleFilters =
		view.mode === 'week'
			? { range: week, from: week, to: addDays(week, 6), timeZone, staffId }
			: { range: month, ...monthDays(month), timeZone, staffId };
	if (view.needsDoula) filters.needsDoula = true;
	if (view.type) filters.type = view.type;
	return filters;
}

/** The instants the BFF's half-open range takes, for a pair of calendar
 * days in the Practice's zone. `from` is the start of its day and `to` is
 * the start of the day **after** the one named, so a month's last day is
 * whole. */
export function toInstantRange(from: string, to: string, timeZone: string): { from: string; to: string } {
	return {
		from: startOfDayIn(from, timeZone).toISOString(),
		to: startOfDayIn(addDays(to, 1), timeZone).toISOString()
	};
}

/** The query for the first page of the schedule, with the calendar days
 * already turned into the instants the endpoint takes. */
export function scheduleSearch(filters: ResolvedScheduleFilters): URLSearchParams {
	const range = toInstantRange(filters.from, filters.to, filters.timeZone);
	const parameters = new URLSearchParams({ from: range.from, to: range.to, limit: String(SCHEDULE_PAGE_SIZE) });
	if (filters.staffId) parameters.set('staffId', filters.staffId);
	if (filters.needsDoula) parameters.set('offEngagement', 'true');
	if (filters.type) parameters.set('type', filters.type);
	return parameters;
}

function schedulePageAfter(filters: ResolvedScheduleFilters, cursor: string): RequestInit {
	const body = {
		...toInstantRange(filters.from, filters.to, filters.timeZone),
		staffId: filters.staffId ?? '',
		offEngagement: filters.needsDoula ?? false,
		type: filters.type ?? '',
		limit: SCHEDULE_PAGE_SIZE,
		cursor
	};
	return { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

/** Loads one page of the Practice's schedule. A cursor holds the day of a
 * Visit, so it goes in the body of a POST and not in a URL (#4011). Throws with the response body
 * text on a non-2xx response. */
export async function loadPracticeSchedule(
	fetcher: Fetcher,
	practiceId: string,
	filters: ResolvedScheduleFilters,
	cursor = ''
): Promise<SchedulePage> {
	const response = cursor
		? await fetcher(...routeRequest(SCHEDULE_PAGE, { practiceId }, schedulePageAfter(filters, cursor)))
		: await fetcher(routePath(SCHEDULE, { practiceId }, scheduleSearch(filters)));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readRoute(cursor ? SCHEDULE_PAGE : SCHEDULE, response);
}
