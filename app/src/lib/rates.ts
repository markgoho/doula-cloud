/**
 * A Practice's rate card (#966): the flat amount in cents it charges for
 * each Engagement kind. This module holds the load/save orchestration
 * and validation for the practice-settings screen, decoupled from
 * SvelteKit and the DOM so it can be unit-tested directly -- mirrors
 * contractTemplate.ts.
 */

import type { Fetcher } from './fetcher.js';

import { apiErrorMessage } from './apiErrorMessage.js';
import { refusalError } from './formErrors.js';
import type { CarehoursCard, EngagementkindKind, PracticerateRate, PracticerateRatesResponse } from './bff.generated.js';
import { readRoute, routeRequest } from './bffRoute.js';

/** An Engagement's kind, matching GLOSSARY.md's Engagement entry -- "birth"
 * or "postpartum, what the Practice sold". */
export type EngagementKind = EngagementkindKind;

/** One kind's rate. amountCents is null when the Practice has not set a
 * rate for this kind yet -- a valid state (#966's AC), not an error. */
export type Rate = PracticerateRate;

export type RatesResponse = PracticerateRatesResponse;

export type PostpartumHoursCard = CarehoursCard;

const READ = 'GET /api/practices/{practiceId}/rates' as const;
const SAVE = 'PUT /api/practices/{practiceId}/rates/{kind}' as const;
const REMOVE = 'DELETE /api/practices/{practiceId}/rates/{kind}' as const;
const SAVE_HOURS = 'PUT /api/practices/{practiceId}/rates/postpartum-hours' as const;

/** Loads a Practice's rate card -- always both kinds, whether or not each
 * has a rate set. Throws with the response body text on a non-2xx
 * response, mirroring contractTemplate.ts's loadContractTemplate. */
export async function loadRates(fetcher: Fetcher, practiceId: string): Promise<RatesResponse> {
	const response = await fetcher(...routeRequest(READ, { practiceId }));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readRoute(READ, response);
}

/** Sets or changes one kind's rate. Only an Owner or Admin's session
 * reaches this without a 403 (the Go BFF's own PutRateHandler enforces
 * it) -- this module makes no role check of its own, the same
 * "the server remains the authority" split contractTemplate.ts's
 * validateProse draws. */
export async function saveRate(
	fetcher: Fetcher,
	practiceId: string,
	kind: EngagementKind,
	amountCents: number
): Promise<Rate> {
	const response = await fetcher(
		...routeRequest(SAVE, { practiceId, kind }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ amountCents })
		})
	);
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readRoute(SAVE, response);
}

/** Removes one kind's rate, so the kind has no rate again (#2080) --
 * #966's valid "no rate yet" state. The Go BFF's DeleteRateHandler holds
 * the same Owner-or-Admin gate as saveRate, records who removed it, and
 * treats removing an unset rate as a no-op. */
export async function removeRate(fetcher: Fetcher, practiceId: string, kind: EngagementKind): Promise<Rate> {
	const response = await fetcher(...routeRequest(REMOVE, { practiceId, kind }));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readRoute(REMOVE, response);
}

/** Replaces the postpartum half of the rate card: a part left out is no
 * longer sold. */
export async function savePostpartumHours(
	fetcher: Fetcher,
	practiceId: string,
	card: PostpartumHoursCard
): Promise<PostpartumHoursCard> {
	const response = await fetcher(
		...routeRequest(SAVE_HOURS, { practiceId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(card)
		})
	);
	if (!response.ok) throw await refusalError(response);
	return readRoute(SAVE_HOURS, response);
}

const MINUTES_IN_AN_HOUR = 60;
const QUARTERS_IN_AN_HOUR = 4;
const MOST_HOURS = 10_000;

/** Hours typed into a field as whole minutes, or undefined where they are
 * not more than none, to the quarter, within what the BFF takes. */
export function hoursToMinutes(hours: string): number | undefined {
	const value = Number(hours);
	const isTaken = Number.isSafeInteger(value * QUARTERS_IN_AN_HOUR) && value > 0 && value <= MOST_HOURS;
	return isTaken ? value * MINUTES_IN_AN_HOUR : undefined;
}

export function minutesToHours(minutes: number): string {
	return String(Math.round((minutes / MINUTES_IN_AN_HOUR) * 100) / 100);
}

export function hoursWords(minutes: number): string {
	return `${minutesToHours(minutes)} ${minutes === MINUTES_IN_AN_HOUR ? 'hour' : 'hours'}`;
}

const LEAST_HOURLY_CENTS = 100;
const MOST_HOURLY_CENTS = 10_000_000;

/**
An hourly rate typed in dollars as cents, within what the BFF takes.
*/
export function hourlyToCents(dollars: string): number | undefined {
	const cents = dollarsToCents(dollars);
	return cents !== undefined && cents >= LEAST_HOURLY_CENTS && cents <= MOST_HOURLY_CENTS ? cents : undefined;
}

/** What the BFF will price minutes at, a half cent rounded up
 * (carehours.Price), for a form to show before the save. */
export function hoursPriceCents(minutes: number, centsPerHour: number): number {
	return Math.floor((minutes * centsPerHour + MINUTES_IN_AN_HOUR / 2) / MINUTES_IN_AN_HOUR);
}

/** Parses a dollars-and-cents string typed into a form field into the
 * integer cents PutRateHandler requires, or undefined if dollars is not a
 * finite, positive number -- mirrored client-side purely for early UX
 * feedback before a round trip; the server remains the authority. */
export function dollarsToCents(dollars: string): number | undefined {
	const value = Number(dollars);
	if (!Number.isFinite(value) || value <= 0) {
		return undefined;
	}
	return Math.round(value * 100);
}

/** Renders amountCents as a plain "12.00"-shaped string for a form
 * field's own value -- not formatMoney's locale-aware "$12.00", since a
 * form field re-parses what it displays and a currency symbol would have
 * to be stripped back out first. */
export function centsToDollars(amountCents: number): string {
	return (amountCents / 100).toFixed(2);
}
