/**
 * The Practice's on-call rule (#1093, #2291): when on call opens for a
 * birth and how long it runs past the due date. Its read, its save and what
 * a save says, apart from the roster so the settings screen and the
 * Settings summary read the rule without the roster's words. One birth's
 * own start (#3942) is here too: it is the same rule, for that birth only.
 */
import { formatActivityClock } from './dates.js';
import type { Fetcher } from './fetcher.js';
import { refusalError } from './formErrors.js';
import type { OncallSettingsResponse, OncallEffect, OncallEffectBirth, OncallRuleEffect } from './bff.generated.js';
import { readRoute, routeRequest } from './bffRoute.js';

/**
 * A Practice's on-call rule.
 */
export type OnCallRule = Pick<OncallSettingsResponse, 'startRule' | 'startWeek' | 'graceDays'>;

/**
 * The rule and the time of day on call changes over, `HH:MM`.
 */
export type OnCallSettings = OnCallRule & Pick<OncallSettingsResponse, 'changesAt'>;

/**
 * The rule as the settings read and save answer it: with who last changed
 * it, or `null` when it has never changed.
 */
export type OnCallSettingsRead = OncallSettingsResponse;

export type OnCallEffectBirth = OncallEffectBirth;

/**
 * The births the typed rule would move on call today, against the rule the
 * Practice holds now.
 */
export type OnCallEffect = OncallEffect;

/**
 * When on call starts, as a birth carries it: the week is left out under the
 * day-a-Doula-takes-it rule.
 */
export type OnCallStart = Pick<OnCallSettings, 'startRule'> & { startWeek?: number };

const START_WEEK_FROM = 20;
const START_WEEK_TO = 42;
const GRACE_DAYS_FROM = 0;
const GRACE_DAYS_TO = 42;

const READ = 'GET /api/practices/{practiceId}/on-call-settings' as const;
const SAVE = 'PUT /api/practices/{practiceId}/on-call-settings' as const;
const EFFECT = 'GET /api/practices/{practiceId}/on-call-settings/effect' as const;

const SAVE_START = 'PUT /api/practices/{practiceId}/engagements/{engagementId}/on-call-rule' as const;
const START_EFFECT = 'GET /api/practices/{practiceId}/engagements/{engagementId}/on-call-rule/effect' as const;

// The BFF's own sentences for a week or a count of days outside the bounds
// (`MsgStartWeekRange`, `MsgGraceDaysRange`); a spec holds the two the same.
export const START_WEEK_RANGE = `Enter a week from ${START_WEEK_FROM} to ${START_WEEK_TO}.`;
export const GRACE_DAYS_RANGE = `Enter from ${GRACE_DAYS_FROM} to ${GRACE_DAYS_TO} days.`;

function isWholeNumberFrom(value: string, from: number, to: number): boolean {
	return /^\d{1,3}$/.test(value.trim()) && Number(value) >= from && Number(value) <= to;
}

/**
 * What is wrong with a typed rule, by the field it is in: nothing for a rule
 * the BFF would accept. The week counts only where on call starts at one.
 */
export function typedRuleProblems(
	startRule: OnCallSettings['startRule'],
	startWeek: string,
	graceDays: string
): { startWeek?: string; graceDays?: string } {
	return {
		...(startRule === 'gestational_week' && !isStartWeekSavable(startWeek) && { startWeek: START_WEEK_RANGE }),
		...(!isWholeNumberFrom(graceDays, GRACE_DAYS_FROM, GRACE_DAYS_TO) && { graceDays: GRACE_DAYS_RANGE })
	};
}

export function isStartWeekSavable(startWeek: string): boolean {
	return isWholeNumberFrom(startWeek, START_WEEK_FROM, START_WEEK_TO);
}

/**
 * A changeover as a person says it: "8:00am".
 */
export function changeoverWords(changesAt: string): string {
	return formatActivityClock(`2000-01-01T${changesAt}Z`, 'UTC');
}

/** What the On-call rule screen says once a rule is saved (#2291): the
 * rule as saved, and which births follow it. */
export function describeSavedOnCall(settings: OnCallRule): string {
	const opens =
		settings.startRule === 'gestational_week'
			? `at week ${settings.startWeek} of pregnancy`
			: 'on the day a Doula takes the birth';
	const runs =
		settings.graceDays === 0
			? 'ends on the due date'
			: `runs ${settings.graceDays} ${settings.graceDays === 1 ? 'day' : 'days'} past the due date`;
	return `On-call rule saved. On call now opens ${opens} and ${runs}, for every birth without its own start.`;
}

function names(affected: readonly OnCallEffectBirth[]): string {
	const clients = affected.map((birth) => birth.clientName);
	return clients.length < 2
		? clients.join('')
		: `${clients.slice(0, -1).join(', ')} and ${clients.at(-1)}`;
}

function births(count: number): string {
	return `${count} ${count === 1 ? 'birth' : 'births'}`;
}

/** The lines the preview says before the press: the births saving would
 * take off call today, the births it would put on, or that it changes none,
 * and the births with a start of their own that keep it. */
export function describeOnCallEffect(effect: OnCallEffect): string[] {
	const lines: string[] = [];
	if (effect.stopToday.length > 0) {
		lines.push(
			`Saving this takes ${births(effect.stopToday.length)} off call today: ${names(effect.stopToday)}.`
		);
	}
	if (effect.startToday.length > 0) {
		lines.push(
			`Saving this puts ${births(effect.startToday.length)} on call today: ${names(effect.startToday)}.`
		);
	}
	if (lines.length === 0) {
		lines.push('Saving this changes no birth on call today.');
	}
	if (effect.keepOwnStart.length === 1) {
		lines.push(`1 birth keeps the start set on that birth: ${names(effect.keepOwnStart)}.`);
	} else if (effect.keepOwnStart.length > 1) {
		lines.push(
			`${births(effect.keepOwnStart.length)} keep the start set on each of them: ${names(effect.keepOwnStart)}.`
		);
	}
	return lines;
}

/**
 * Reads the Practice's on-call rule.
 */
export async function loadOnCallSettings(
	fetcher: Fetcher,
	practiceId: string
): Promise<OnCallSettingsRead> {
	const response = await fetcher(...routeRequest(READ, { practiceId }));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(READ, response);
}

/** States the Practice's on-call rule. A RefusalError, so the screen can
 * put the BFF's own sentence on the control it named. */
export async function saveOnCallSettings(
	fetcher: Fetcher,
	practiceId: string,
	settings: OnCallSettings
): Promise<OnCallSettingsRead> {
	const response = await fetcher(
		...routeRequest(SAVE, { practiceId }, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(settings) })
	);
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(SAVE, response);
}

/**
 * Reads which births saving the typed rule would move on call today. Owner
 * and Admin only, and read only: nothing is saved. `signal` lets a newer
 * typed value drop the answer to an older one.
 */
export async function loadOnCallEffect(
	fetcher: Fetcher,
	practiceId: string,
	rule: OnCallRule,
	signal?: AbortSignal
): Promise<OnCallEffect> {
	const query = new URLSearchParams({
		startRule: rule.startRule,
		startWeek: String(rule.startWeek),
		graceDays: String(rule.graceDays)
	});
	const response = await fetcher(...routeRequest(EFFECT, { practiceId }, { signal }, query));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(EFFECT, response);
}

/**
 * When on call starts, as a value: "Week 37".
 */
export function onCallStartWords(start: OnCallStart): string {
	return start.startRule === 'gestational_week' ? `Week ${start.startWeek}` : 'The day a Doula took the birth';
}

/**
 * Sets when on call starts for one birth, or goes back to the Practice's
 * rule when `start` is left out. A RefusalError, as the Practice's save is.
 */
export async function saveBirthOnCallStart(
	fetcher: Fetcher,
	reference: { practiceId: string; engagementId: string },
	start?: OnCallStart
): Promise<void> {
	const response = await fetcher(
		...routeRequest(SAVE_START, reference, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(start ?? {}) })
	);
	if (!response.ok) {
		throw await refusalError(response);
	}
}

/**
 * Reads the on-call days one birth would have under `start`, or under the
 * Practice's rule when it is left out. Read only: nothing is saved.
 */
export async function loadBirthOnCallStartEffect(
	fetcher: Fetcher,
	reference: { practiceId: string; engagementId: string },
	start?: OnCallStart,
	signal?: AbortSignal
): Promise<OncallRuleEffect> {
	const query = new URLSearchParams();
	if (start) query.set('startRule', start.startRule);
	if (start?.startWeek !== undefined) query.set('startWeek', String(start.startWeek));
	const response = await fetcher(...routeRequest(START_EFFECT, reference, { signal }, query));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(START_EFFECT, response);
}
