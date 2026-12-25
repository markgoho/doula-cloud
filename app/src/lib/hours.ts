import type { CarehoursBalance, CarehoursKind, PortalHoursResponse, VisithoursResponse } from './bff.generated.js';
import { readRoute, routeRequest } from './bffRoute.js';
import type { EngagementReference } from './engagementDetail.js';
import type { Fetcher } from './fetcher.js';
import { refusalError } from './formErrors.js';
import { rememberDoulaColors } from './personHue.js';
import { rememberPortalPictures } from './personPictures.svelte.js';
import { hoursWords } from './rates.js';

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
	rememberDoulaColors(hours.visits.map((visit) => ({ name: visit.doulaName, color: visit.doulaColor })));
	return hours;
}

const MINUTES_IN_AN_HOUR = 60;
const LONGEST_VISIT_MINUTES = 72 * MINUTES_IN_AN_HOUR;

/**
What the two boxes of `LengthFields` hold, as typed.
*/
export interface LengthParts {
	hours: string;
	minutes: string;
}

export const NO_LENGTH: LengthParts = { hours: '', minutes: '' };

export const LENGTH_ERROR = 'Enter how long it lasted in hours and minutes, up to 72 hours';

/**
The box an error about a length links to.
*/
export const lengthFieldId = (name: string) => `${name}-hours`;

export function splitLength(minutes: number | undefined): LengthParts {
	if (minutes === undefined) return NO_LENGTH;
	const hours = Math.floor(minutes / MINUTES_IN_AN_HOUR);
	const rest = minutes % MINUTES_IN_AN_HOUR;
	return { hours: hours > 0 ? String(hours) : '', minutes: rest > 0 ? String(rest) : '' };
}

/**
A typed length as whole minutes: nothing when both boxes are empty, `invalid`
where the BFF would refuse it. The hours may be to the quarter ("9.5"), and
the minutes past 59 ("90").
*/
export function joinLength(parts: LengthParts): { minutes?: number; invalid?: true } {
	const hours = parts.hours.trim();
	const minutes = parts.minutes.trim();
	if (hours === '' && minutes === '') return {};
	const total = Number(hours) * MINUTES_IN_AN_HOUR + Number(minutes);
	const isTaken = /^(\d+(\.(0|00|25|5|50|75))?)?$/.test(hours) && /^\d*$/.test(minutes) && total >= 1 && total <= LONGEST_VISIT_MINUTES;
	return isTaken ? { minutes: total } : { invalid: true };
}

const QUARTER_MINUTES = 15;

/**
A length as a person says it, to the minute: "9.5 hours" on a quarter of an
hour, else "1 hour 40 minutes". `carehours.Length` is the same rule in Go.
*/
export function lengthWords(minutes: number): string {
	const rest = minutes % MINUTES_IN_AN_HOUR;
	const whole = minutes - rest;
	if (minutes === 0 || (whole > 0 && rest % QUARTER_MINUTES === 0)) return hoursWords(minutes);
	const words = `${rest} ${rest === 1 ? 'minute' : 'minutes'}`;
	return whole > 0 ? `${hoursWords(whole)} ${words}` : words;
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
