/**
 * How long after a birth care usually runs (ADR-0090): a Practice's own
 * number of weeks for each kind of care, and one Engagement's where it
 * differs. It says when care is expected to end; nothing ends by it.
 */
import type { CarelengthResponse, EngagementDetail } from './bff.generated.js';
import { readRoute, routeRequest } from './bffRoute.js';
import { formatCalendarDayNear } from './dates.js';
import { addDays } from './dayRange.js';
import type { Fetcher } from './fetcher.js';
import { refusalError } from './formErrors.js';

export type CareLength = CarelengthResponse;

type Usual = Pick<CareLength, 'birthWeeks' | 'postpartumWeeks'>;

const READ = 'GET /api/practices/{practiceId}/care-length' as const;
const SAVE = 'PUT /api/practices/{practiceId}/care-length' as const;
const SAVE_ONE = 'PUT /api/practices/{practiceId}/engagements/{engagementId}/care-length' as const;

// The BFF's own sentences for weeks outside the bounds (carelength's `Msg...Range`).
export const BIRTH_WEEKS_RANGE = 'Enter the weeks for birth care, from 1 to 52';
export const POSTPARTUM_WEEKS_RANGE = 'Enter the weeks for postpartum care, from 1 to 52';
export const CARE_WEEKS_RANGE = 'Enter the weeks of care, from 1 to 52';

/**
A typed number of weeks, or `undefined` for one the BFF would refuse.
*/
export function typedWeeks(typed: string): number | undefined {
	const weeks = /^\d{1,2}$/.test(typed.trim()) ? Number(typed) : 0;
	return weeks >= 1 && weeks <= 52 ? weeks : undefined;
}

export function weeksWords(weeks: number): string {
	return `${weeks} ${weeks === 1 ? 'week' : 'weeks'}`;
}

/**
 * When care is expected to end: a day once the pregnancy has ended, and the
 * weeks after the birth before that. `undefined` where it ended on a day
 * nobody learned.
 */
export function careUntilWords(
	{ careWeeks, birthOutcome, pregnancyEndedOn }: Pick<EngagementDetail, 'careWeeks' | 'birthOutcome' | 'pregnancyEndedOn'>,
	timeZone: string
): string | undefined {
	if (pregnancyEndedOn) return `Care until ${formatCalendarDayNear(addDays(pregnancyEndedOn, careWeeks * 7), timeZone)}`;
	return birthOutcome ? undefined : `Care until ${weeksWords(careWeeks)} after the birth`;
}

/**
Reads the Practice's usual length of care. Owner and Admin only.
*/
export async function loadCareLength(fetcher: Fetcher, practiceId: string): Promise<CareLength> {
	const response = await fetcher(...routeRequest(READ, { practiceId }));
	if (!response.ok) throw await refusalError(response);
	return readRoute(READ, response);
}

const put = (body: unknown) => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export async function saveCareLength(fetcher: Fetcher, practiceId: string, usual: Usual): Promise<CareLength> {
	const response = await fetcher(...routeRequest(SAVE, { practiceId }, put(usual)));
	if (!response.ok) throw await refusalError(response);
	return readRoute(SAVE, response);
}

/**
Sets one Engagement's own weeks of care after the birth.
*/
export async function saveEngagementCareLength(
	fetcher: Fetcher,
	reference: { practiceId: string; engagementId: string },
	careWeeks: number
): Promise<void> {
	const response = await fetcher(...routeRequest(SAVE_ONE, reference, put({ careWeeks })));
	if (!response.ok) throw await refusalError(response);
}
