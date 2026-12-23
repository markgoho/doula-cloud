import type { CarehoursBalance, CarehoursKind, PortalHoursResponse, VisithoursResponse } from './bff.generated.js';
import { readRoute, routeRequest } from './bffRoute.js';
import type { EngagementReference } from './engagementDetail.js';
import type { Fetcher } from './fetcher.js';
import { refusalError } from './formErrors.js';
import { rememberPortalPictures } from './personPictures.svelte.js';
import { hoursToMinutes, hoursWords } from './rates.js';

export type HoursBalance = CarehoursBalance;
export type HoursKind = CarehoursKind;
export type EngagementHours = VisithoursResponse;
export type PortalHours = PortalHoursResponse;

const READ_HOURS = 'GET /api/practices/{practiceId}/engagements/{engagementId}/hours' as const;
const SAVE_HOURS_KIND = 'PUT /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}/hours-kind' as const;
const READ_PORTAL_HOURS = 'GET /api/portal/engagements/{engagementId}/hours' as const;

export async function loadHours(fetcher: Fetcher, reference: EngagementReference): Promise<EngagementHours> {
	const response = await fetcher(...routeRequest(READ_HOURS, reference));
	if (!response.ok) throw await refusalError(response);
	return readRoute(READ_HOURS, response);
}

export async function saveVisitHoursKind(
	fetcher: Fetcher,
	reference: EngagementReference,
	visitId: string,
	kind: Exclude<HoursKind, 'any'>
): Promise<void> {
	const response = await fetcher(
		...routeRequest(SAVE_HOURS_KIND, { ...reference, visitId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ kind })
		})
	);
	if (!response.ok) throw await refusalError(response);
}

export async function loadPortalHours(fetcher: Fetcher, engagementId: string): Promise<PortalHours> {
	const response = await fetcher(...routeRequest(READ_PORTAL_HOURS, { engagementId }));
	if (!response.ok) throw await refusalError(response);
	const hours = await readRoute(READ_PORTAL_HOURS, response);
	rememberPortalPictures(
		engagementId,
		hours.visits.map((visit) => visit.doulaPicture)
	);
	return hours;
}

const MINUTES_IN_AN_HOUR = 60;
const LONGEST_VISIT_MINUTES = 72 * MINUTES_IN_AN_HOUR;

export const VISIT_HOURS_ERROR = 'Enter the hours, to the nearest quarter of an hour, up to 72';

/**
A Visit's length typed in hours as minutes, or undefined where the BFF would refuse it.
*/
export function visitHoursToMinutes(typed: string): number | undefined {
	const minutes = hoursToMinutes(typed);
	return minutes !== undefined && minutes <= LONGEST_VISIT_MINUTES ? minutes : undefined;
}

/**
A length as a person says it: "9.5 hours", and under an hour "40 minutes".
*/
export function lengthWords(minutes: number): string {
	if (minutes === 0 || minutes >= MINUTES_IN_AN_HOUR) return hoursWords(minutes);
	return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
}

export function hoursKindLabel(kind: string): string {
	return kind === 'overnight' ? 'Overnight' : 'Daytime';
}

/**
What one Visit used: "8 hours overnight", "4 hours".
*/
export function usedWords(minutes: number, kind: HoursKind): string {
	return kind === 'overnight' ? `${lengthWords(minutes)} overnight` : lengthWords(minutes);
}

/**
A balance's number and the word after it: "2 hours" "over", "9.5 hours" "left".
*/
export function balanceWords(balance: HoursBalance, leftWord: 'left' | 'unused' = 'left'): { amount: string; word: string } {
	return balance.overMinutes > 0
		? { amount: lengthWords(balance.overMinutes), word: 'over' }
		: { amount: lengthWords(balance.leftMinutes), word: leftWord };
}

/**
One balance on one line: "Overnight: 8 hours left", or "9.5 hours left" where there is one rate.
*/
export function balanceLine(balance: HoursBalance, leftWord: 'left' | 'unused' = 'left'): string {
	const { amount, word } = balanceWords(balance, leftWord);
	return balance.kind === 'any' ? `${amount} ${word}` : `${hoursKindLabel(balance.kind)}: ${amount} ${word}`;
}
