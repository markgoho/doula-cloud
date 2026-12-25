/**
 * The act by which a Doula says once that she cannot be reached, and a
 * Coverage gap is written on each of her births on call during that time
 * (#2934). The paths, the two BFF calls, and the words a reader meets,
 * decoupled from SvelteKit so each can be unit-tested directly.
 */
import { formatGapTimes } from './coverageGap.js';
import type { Fetcher } from './fetcher.js';
import { refusalError } from './formErrors.js';
import { addDays } from './dayRange.js';
import {
	MOST_ON_CALL_DAYS,
	onCallHref,
	onCallViewFromParameters,
	rosterSearch,
	type CoverageGap
} from './onCall.js';
import { firstWord } from './nonEmpty.js';
import { readRoute, routePath, routeRequest } from './bffRoute.js';
import type { OncallGapTime, OncallGapPreview, OncallGapPreviewBirth, OncallStaffReference } from './bff.generated.js';

/**
The answer "Nobody on call" for a birth's cover, in a draft and a radio group.
*/
export const NOBODY_YET = 'nobody';

export const BIRTHS_CHANGED = 'The births on call changed since you checked. Check them again.';
export const NOTHING_TO_ADD = 'Nothing to add';
export const ALL_ADDED = 'This time is already added.';

export type CoverOption = OncallStaffReference;
export type PreviewBirth = OncallGapPreviewBirth;
export type GapPreview = OncallGapPreview;

const PREVIEW = 'GET /api/practices/{practiceId}/coverage-gaps/preview' as const;
const ON_CALL = 'GET /api/practices/{practiceId}/on-call' as const;
const RECORD ='POST /api/practices/{practiceId}/coverage-gaps' as const;

export type JourneyStepSlug = 'doula' | 'when' | 'cover' | 'check';

export const STEP_LABELS: Record<Exclude<JourneyStepSlug, 'check'>, string> = {
	doula: 'Doula',
	when: 'When',
	cover: 'Cover'
};

export function cannotBeReachedPath(practiceId: string, step: JourneyStepSlug = 'doula'): string {
	const base = `/practices/${practiceId}/on-call/cannot-be-reached`;
	return step === 'doula' ? base : `${base}/${step}`;
}

/**
What the journey's addresses carry between pages: the roster's own query to come back to, and the Doula the roster was narrowed to.
*/
export interface JourneyAddress {
	back: string;
	doula: string;
}

export function journeyAddressFrom(parameters: Pick<URLSearchParams, 'get'>): JourneyAddress {
	return { back: parameters.get('back') ?? '', doula: parameters.get('doula') ?? '' };
}

export function journeyHref(practiceId: string, step: JourneyStepSlug, address: JourneyAddress, extra: Record<string, string> = {}): string {
	const parameters = new URLSearchParams();
	if (address.back) parameters.set('back', address.back);
	if (address.doula) parameters.set('doula', address.doula);
	for (const [key, value] of Object.entries(extra)) parameters.set(key, value);
	const query = parameters.toString();
	const path = cannotBeReachedPath(practiceId, step);
	return query ? `${path}?${query}` : path;
}

/**
 * The roster the act was started from. `back` holds the roster's own query;
 * it is read back through the roster's own parser and written by its own
 * writer, so nothing the address held is followed raw.
 */
export function rosterHrefFor(
	practiceId: string,
	back: string,
	canMine: boolean,
	withoutPicker?: { staffId: string | undefined }
): string {
	const base = `/practices/${practiceId}/on-call`;
	return onCallHref(base, onCallViewFromParameters(new URLSearchParams(back), canMine, withoutPicker));
}

export function whenQuestion(isOwnerView: boolean, doulaName: string): string {
	return isOwnerView && doulaName ? `When is ${firstWord(doulaName)} away?` : 'When are you away?';
}

export function notOnCallThen(isAboutReader: boolean, doulaName: string): string {
	return isAboutReader || !doulaName ? 'You are not on call for any birth then.' : `${firstWord(doulaName)} is not on call for any birth then.`;
}

export function timesWords(times: readonly OncallGapTime[], timeZone: string, now: Date): string {
	return times.map(({ startsAt, endsAt }) => formatGapTimes(startsAt, endsAt, timeZone, now)).join(' and ');
}

export function birthLegend(clientName: string, times: readonly OncallGapTime[], timeZone: string, now: Date): string {
	return `${clientName}, ${timesWords(times, timeZone, now)}`;
}

export function coverRequired(clientName: string): string {
	return `Choose who is covering ${clientName}'s birth, or Nobody on call`;
}

export function nobodyElse(clientName: string): string {
	return `Nobody else is on ${clientName}'s birth, so nobody can cover.`;
}

export function recordButton(births: number): string {
	return `Add to ${births} ${births === 1 ? 'birth' : 'births'}`;
}

export function nobodyElseOn(births: number): string {
	return `Nobody on call. No other Doula is on ${births === 1 ? 'this birth' : 'these births'}.`;
}

export function reasonHint(birthWords: 'each birth' | 'this birth', hasOthers: boolean): string {
	return hasOthers
		? `Optional. Owners, Admins and the Doulas on ${birthWords} can read it; the Client never does.`
		: 'Optional. Only you can read it; the Client never does.';
}

export function coverHint(isTold: boolean): string {
	const only = 'Only a Doula on the same birth can cover it.';
	return isTold ? `${only} Every Owner and Admin is told of each birth left with nobody covering.` : only;
}

export function coverAnswer(coveringName: string | undefined): string {
	return coveringName ? `${coveringName} covering` : 'Nobody covering';
}

/**
What the roster says after the act: how many births, and who is told.
*/
export function recordedMessage(subject: string, births: number, uncovered: number, isTold = true): string {
	const whose = subject === 'you' ? 'Your' : `${subject}'s`;
	const added = `${whose} time away is added to ${births} ${births === 1 ? 'birth' : 'births'}.`;
	if (uncovered === 0 || !isTold) return added;
	const told = births === 1 ? 'it has nobody covering' : `of the ${uncovered} with nobody covering`;
	return `${added} Every Owner and Admin is told ${told}.`;
}

/**
Whether a birth takes an answer: another Doula is on it, and there is time left on it to record.
*/
export function isAsked(birth: PreviewBirth): boolean {
	return isWritable(birth) && birth.coverOptions.length > 0;
}

export function isWritable(birth: PreviewBirth): boolean {
	return birth.times.length > 0;
}

/**
Whether gaps already there hold some of the time, so the act records only the rest.
*/
export function isPartlyAdded(birth: PreviewBirth): boolean {
	return isWritable(birth) && birth.existingGaps.length > 0;
}

/**
The cover each writable birth will be recorded with: the chosen Doula, or the empty string for nobody. Undefined where a birth that takes an answer has none.
*/
export function coverFor(birth: PreviewBirth, answers: Partial<Record<string, string>>): string | undefined {
	if (!isAsked(birth)) return '';
	const answer = answers[birth.engagementId];
	if (answer === undefined || answer === '') return undefined;
	if (answer === NOBODY_YET) return '';
	return birth.coverOptions.some((option) => option.staffId === answer) ? answer : undefined;
}

export async function previewGaps(fetcher: Fetcher, practiceId: string, staffId: string, startsAt: Date, endsAt: Date): Promise<GapPreview> {
	const parameters = new URLSearchParams({ staffId, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() });
	const response = await fetcher(routePath(PREVIEW, { practiceId }, parameters));
	if (!response.ok) throw await refusalError(response);
	return readRoute(PREVIEW, response);
}

/**
 * The Doulas an Owner or Admin may name: those on a birth with days in the
 * roster's longest range from `today`, read from the roster itself.
 */
export async function loadDoulaChoices(fetcher: Fetcher, practiceId: string, today: string): Promise<CoverOption[]> {
	const days = rosterSearch({ from: today, to: addDays(today, MOST_ON_CALL_DAYS - 1) });
	const response = await fetcher(routePath(ON_CALL, { practiceId }, days));
	if (!response.ok) throw await refusalError(response);
	const roster = await readRoute(ON_CALL, response);
	return roster.doulas.filter((doula) => doula.births.length > 0).map((doula) => ({ staffId: doula.staffId, name: doula.name }));
}

export interface RecordGapsRequest {
	staffId: string;
	startsAt: string;
	endsAt: string;
	reason?: string;
	births: { engagementId: string; coveringStaffId?: string }[];
}

export async function recordGaps(fetcher: Fetcher, practiceId: string, body: RecordGapsRequest): Promise<CoverageGap[]> {
	const response = await fetcher(
		...routeRequest(RECORD, { practiceId }, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
	);
	if (!response.ok) throw await refusalError(response);
	const recorded = await readRoute(RECORD, response);
	return recorded.gaps;
}
