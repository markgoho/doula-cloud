import type { VisitOverlap } from './bff.generated.js';
import { noClientEmailReason } from './clientEmail.js';
import { checkboxFieldId } from './components/molecules/CheckboxGroup.types.js';
import { addDays, isCalendarDay, rangeErrors } from './dayRange.js';
import { formatPlannedVisit } from './dates.js';
import type { EngagementSummary } from './engagementDetail.js';
import { namedRefusals, type FormError } from './formErrors.js';
import { WEEKDAYS, weekOf } from './scheduleMonth.js';
import { newVisitRefusal, type VisitAssignee } from './staff.js';
import { forgetTyped, keepTyped, typed } from './typedForms.js';
import { endInstantOn, instantOn, isVisitOver } from './visitWhen.js';
import { dayIn } from './zonedTime.js';

/**
The most Visits one save adds, the BFF's `MaxBatchVisits`: one a night for twelve weeks.
*/
export const MAX_VISITS_AT_ONCE = 84;

export type Weekday = (typeof WEEKDAYS)[number]['full'];

/**
The answers the list of Visits is first made from. Nothing keeps them once the Visits are added.
*/
export interface SeveralVisitsAnswers {
	weekdays: Weekday[];
	time: string;
	endTime: string;
	firstDay: string;
	lastDay: string;
	/**
	The Doula chosen for each day of the week; a day not chosen for is left out.
	*/
	doulas: Partial<Record<Weekday, string>>;
}

export interface ListedVisit {
	/**
	Names the Visit on the screen while its day changes and others are removed.
	*/
	key: number;
	day: string;
	time: string;
	endTime: string;
	staffId: string;
}

export interface SeveralVisitsDraft {
	engagementId: string;
	answers: SeveralVisitsAnswers;
	visits: ListedVisit[];
	/**
	Who a Visit can be for, or `undefined` for a Doula adding Visits of their own.
	*/
	assignees: VisitAssignee[] | undefined;
}

const HELD = 'several-visits-draft';

export function holdSeveralVisits(draft: SeveralVisitsDraft): void {
	keepTyped(HELD, draft);
}

export function heldSeveralVisits(engagementId: string): SeveralVisitsDraft | undefined {
	const draft = typed<SeveralVisitsDraft>(HELD);
	return draft?.engagementId === engagementId ? draft : undefined;
}

export function dropSeveralVisits(): void {
	forgetTyped(HELD);
}

export const answerIds = {
	weekdays: 'several-visits-days',
	time: 'several-visits-time',
	endTime: 'several-visits-end',
	firstDay: 'several-visits-first',
	lastDay: 'several-visits-last',
	doula: (weekday: Weekday) => `several-visits-doula-${weekday.toLowerCase()}`
};

export const listedVisitId = (key: number) => `listed-visit-${key}`;

function weekdayOf(day: string): Weekday {
	return WEEKDAYS[new Date(`${day}T12:00:00Z`).getUTCDay()]!.full;
}

function daysChosen({ weekdays, firstDay, lastDay }: SeveralVisitsAnswers): string[] {
	const days: string[] = [];
	for (let day = firstDay; day <= lastDay && days.length <= MAX_VISITS_AT_ONCE; day = addDays(day, 1)) {
		if (weekdays.includes(weekdayOf(day))) days.push(day);
	}
	return days;
}

/**
 * One Visit for each chosen day of the week from the first day to the last.
 */
export function listVisits(answers: SeveralVisitsAnswers, standingStaffId: string): ListedVisit[] {
	const { time, endTime, doulas } = answers;
	return daysChosen(answers).map((day, key) => ({ key, day, time, endTime, staffId: doulas[weekdayOf(day)] ?? standingStaffId }));
}

export function answerErrors(answers: SeveralVisitsAnswers, assignees: readonly VisitAssignee[] | undefined, standingStaffId: string): FormError[] {
	const { weekdays, time, firstDay, lastDay, doulas } = answers;
	const range = rangeErrors(firstDay, lastDay);
	const errors: (FormError | false)[] = [
		weekdays.length === 0 && { message: 'Select at least one day of the week', targetId: checkboxFieldId(answerIds.weekdays, WEEKDAYS[0].full) },
		!time && { message: 'Enter the time the Visits start', targetId: answerIds.time },
		range.from !== undefined && { message: 'Enter the first day', targetId: answerIds.firstDay },
		range.to !== undefined && {
			message: isCalendarDay(lastDay) ? 'Choose a last day that is the same as the first day or later' : 'Enter the last day',
			targetId: answerIds.lastDay
		},
		...weekdays.map((weekday) => {
			const refusal = newVisitRefusal(assignees, doulas[weekday] ?? standingStaffId, true);
			return refusal !== '' && { message: `${weekday}: ${refusal}`, targetId: answerIds.doula(weekday) };
		})
	];
	const found = errors.filter((error) => error !== false);
	if (found.length > 0) return found;
	const count = daysChosen(answers).length;
	if (count === 0) return [{ message: 'None of those days of the week are between the first day and the last', targetId: answerIds.lastDay }];
	if (count > MAX_VISITS_AT_ONCE) return [{ message: `Choose an earlier last day. You can add up to ${MAX_VISITS_AT_ONCE} Visits at a time`, targetId: answerIds.lastDay }];
	return [];
}

export function plannedTimes({ day, time, endTime }: ListedVisit, timeZone: string): { scheduledAt: string; scheduledEndAt?: string } {
	return { scheduledAt: instantOn(day, time, timeZone), scheduledEndAt: endInstantOn(day, time, endTime, timeZone) };
}

export function listedVisitText(visit: ListedVisit, timeZone: string, now?: Date): string {
	return formatPlannedVisit(plannedTimes(visit, timeZone), timeZone, now);
}

export function soonestFirst(visits: readonly ListedVisit[]): ListedVisit[] {
	return visits.toSorted((a, b) => `${a.day}T${a.time}`.localeCompare(`${b.day}T${b.time}`));
}

/**
 * The Visits by the week each is in, Sunday first, in the order given.
 */
export function byWeek(visits: readonly ListedVisit[]): { week: string; visits: ListedVisit[] }[] {
	const weeks = Map.groupBy(visits, (visit) => weekOf(visit.day));
	return [...weeks].map(([week, inWeek]) => ({ week, visits: inWeek }));
}

/**
A string that changes with any Visit's day, time or Doula, for `OverlapCheck`.
*/
export function planOf(visits: readonly ListedVisit[]): string {
	return visits.map(({ day, time, endTime, staffId }) => [day, time, endTime, staffId].join(' ')).join('\n');
}

export function countVisits(count: number): string {
	return count === 1 ? '1 Visit' : `${count} Visits`;
}

/**
What the Client is sent, as `visitrequest`'s worker sends it: one email for all of them, and none once every one is over.
*/
export function whatTheClientGets(engagement: EngagementSummary, visits: readonly ListedVisit[], timeZone: string, now: Date): { label: string; value: string }[] {
	const isAllOver = visits.every((visit) => isVisitOver(plannedTimes(visit, timeZone), now));
	const none = isAllOver ? 'None. No Visit is still to come' : noClientEmailReason(engagement);
	return [
		{ label: 'Email', value: none ?? (visits.length === 1 ? '1 email now' : `1 email now, for all ${visits.length} Visits`) },
		{ label: 'After signing in', value: 'Each Visit, with its day and time' }
	];
}

/**
 * The overlaps the BFF named, by the Visit each is about.
 */
export function overlapTexts(overlaps: readonly VisitOverlap[], visits: readonly ListedVisit[], timeZone: string): Map<number, string> {
	const texts = new Map<number, string>();
	for (const overlap of overlaps) {
		const visit = visits[overlap.visitIndex!]!;
		const said = texts.get(visit.key);
		const when = formatPlannedVisit(overlap, timeZone);
		texts.set(visit.key, said ? `${said}; ${when}` : `Overlaps another Visit: ${when}`);
	}
	return texts;
}

/**
 * A refused save as entries that lead to the Visit each is about.
 */
export function severalVisitsRefusals(cause: unknown, visits: readonly ListedVisit[], timeZone: string): FormError[] {
	return namedRefusals(cause, (key, detail) => {
		const visit = visits[Number(/^visits\[(\d+)\]/.exec(key)?.[1])];
		return visit ? { message: `${listedVisitText(visit, timeZone)}: ${detail}`, targetId: listedVisitId(visit.key) } : { message: detail };
	});
}

export function openingAnswers(timeZone: string, now: Date): SeveralVisitsAnswers {
	return { weekdays: [], time: '', endTime: '', firstDay: dayIn(now, timeZone), lastDay: '', doulas: {} };
}

/**
 * The list to check for these answers: the one already held, with its changes,
 * while the answers are the ones it was made from.
 */
export function draftFor(engagementId: string, answers: SeveralVisitsAnswers, assignees: VisitAssignee[] | undefined, standingStaffId: string): SeveralVisitsDraft {
	const before = heldSeveralVisits(engagementId);
	const isUnchanged = before !== undefined && before.visits.length > 0 && JSON.stringify(before.answers) === JSON.stringify(answers);
	return { engagementId, answers, assignees, visits: isUnchanged ? before.visits : listVisits(answers, standingStaffId) };
}
