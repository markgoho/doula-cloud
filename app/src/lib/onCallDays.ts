/**
 * The days each Doula is on call for one birth, as an Owner or an Admin sets
 * them (#4242): the stretches being edited, what they come to inside the
 * birth's own days, and the fill for two Doulas who alternate. A stretch is
 * two calendar days, both included; an empty one is open and runs to that
 * end of the birth's on-call days. A Doula with no stretch is on call for
 * all of them.
 */
import type { OncallDoulaDays, OncallStretch, OncallWindow } from './bff.generated.js';
import { readRoute, routeRequest } from './bffRoute.js';
import { addDays, daysIn, isCalendarDay } from './dayRange.js';
import type { Fetcher } from './fetcher.js';
import { refusalError } from './formErrors.js';
import { spanList, spanWords } from './onCallBar.js';

const DAYS = 'PUT /api/practices/{practiceId}/engagements/{engagementId}/on-call-days' as const;

/**
A stretch as it is typed: an empty string is an open end.
*/
export interface StretchDraft {
	id: number;
	from: string;
	to: string;
}

export interface DoulaDraft {
	staffId: string;
	name: string;
	stretches: StretchDraft[];
}

export type Turns = 'nights' | 'weeks';

const ids = { last: 0 };

export function stretchDraft(from = '', to = ''): StretchDraft {
	ids.last += 1;
	return { id: ids.last, from, to };
}

export function draftOf(doula: { staffId: string; name: string; stretches: readonly OncallStretch[] }): DoulaDraft {
	return { staffId: doula.staffId, name: doula.name, stretches: doula.stretches.map(({ from, to }) => stretchDraft(from, to)) };
}

const opens = (stretch: Pick<StretchDraft, 'from'>) => stretch.from || '0000-00-00';
const closes = (stretch: Pick<StretchDraft, 'to'>) => stretch.to || '9999-99-99';

const byFirstDay = (a: StretchDraft, b: StretchDraft) => opens(a).localeCompare(opens(b));

/**
The days a stretch holds inside the birth's own, or nothing where it misses them.
*/
export function daysWithin(window: OncallWindow, stretch: Pick<StretchDraft, 'from' | 'to'>): OncallWindow | undefined {
	const start = opens(stretch) > window.start ? stretch.from : window.start;
	const end = closes(stretch) < window.end ? stretch.to : window.end;
	return start <= end ? { start, end } : undefined;
}

export function daysHeld(window: OncallWindow, stretches: readonly StretchDraft[]): OncallWindow[] {
	if (stretches.length === 0) return [window];
	return stretches
		.toSorted(byFirstDay)
		.map((stretch) => daysWithin(window, stretch))
		.filter((days) => days !== undefined);
}

export function dayCount(days: readonly OncallWindow[]): number {
	return days.reduce((sum, { start, end }) => sum + daysIn({ from: start, to: end }), 0);
}

/**
The days from `from` on that no Doula holds.
*/
export function nobodyDays(window: OncallWindow, doulas: readonly DoulaDraft[], from: string): OncallWindow[] {
	const held = doulas.flatMap((doula) => daysHeld(window, doula.stretches));
	const missing: OncallWindow[] = [];
	for (let day = from > window.start ? from : window.start; day <= window.end; day = addDays(day, 1)) {
		if (held.some(({ start, end }) => start <= day && day <= end)) continue;
		const last = missing.at(-1);
		if (last && addDays(last.end, 1) === day) last.end = day;
		else missing.push({ start: day, end: day });
	}
	return missing;
}

/**
A stretch in words: its days on this birth, or the days as typed where it misses them.
*/
export function stretchWords(window: OncallWindow, stretch: Pick<StretchDraft, 'from' | 'to'>): string {
	const days = daysWithin(window, stretch);
	return days ? spanWords(days.start, days.end) : storedWords(stretch);
}

export function storedWords({ from, to }: { from?: string; to?: string }): string {
	if (from && to) return spanWords(from, to);
	return from ? `from ${spanWords(from, from)}` : `until ${spanWords(to!, to!)}`;
}

export const listWords = (days: readonly OncallWindow[]): string => spanList(days).join(', ');

export interface StretchErrors {
	from?: string;
	to?: string;
}

/**
Why a stretch cannot be kept beside the Doula's others, on the field it is about.
*/
export function stretchErrors(stretch: StretchDraft, others: readonly StretchDraft[]): StretchErrors {
	if (stretch.from === '' && stretch.to === '') return { from: 'Enter a first day or a last day' };
	if (stretch.from !== '' && stretch.to !== '' && stretch.to < stretch.from) {
		return { to: 'The last day must be on or after the first day' };
	}
	const shared = others.find((each) => each.id !== stretch.id && opens(stretch) <= closes(each) && opens(each) <= closes(stretch));
	return shared ? { from: `These days overlap ${storedWords(shared)}` } : {};
}

export function keepStretch(doula: DoulaDraft, stretch: StretchDraft): void {
	doula.stretches = [...doula.stretches.filter((each) => each.id !== stretch.id), stretch].toSorted(byFirstDay);
}

export interface FillAnswers {
	first: string;
	second: string;
	turns: Turns | undefined;
	from: string;
}

export const fillIds = { first: 'fill-first', second: 'fill-second', turns: 'fill-turns', from: 'fill-from' } as const;

const DAYS_IN_A_TURN: Record<Turns, number> = { nights: 1, weeks: 7 };

export function fillErrors(answers: FillAnswers, window: OncallWindow): Partial<Record<keyof FillAnswers, string>> {
	const errors: Partial<Record<keyof FillAnswers, string>> = {};
	if (answers.first === '') errors.first = 'Select who is on call first';
	if (answers.second === '') errors.second = 'Select who is on call next';
	else if (answers.second === answers.first) errors.second = 'Select a different Doula';
	if (answers.turns === undefined) errors.turns = 'Select every other night or every other week';
	const { from } = answers;
	if (!isCalendarDay(from)) errors.from = 'Enter the day they start';
	else if (from < window.start || from > window.end) errors.from = `Enter a day from ${spanWords(window.start, window.end)}`;
	else if (answers.turns && addDays(from, DAYS_IN_A_TURN[answers.turns]) > window.end) {
		errors.from = 'Enter a day that leaves a turn for each Doula';
	}
	return errors;
}

/**
Two Doulas in turn, from a day to the birth's last on-call day. What each held before that day is kept; everything after it is replaced.
*/
export function alternate(doulas: readonly DoulaDraft[], answers: FillAnswers & { turns: Turns }, window: OncallWindow): DoulaDraft[] {
	const length = DAYS_IN_A_TURN[answers.turns];
	const taken: Record<string, StretchDraft[]> = { [answers.first]: [], [answers.second]: [] };
	let holder = answers.first;
	for (let day = answers.from; day <= window.end; day = addDays(day, length)) {
		const last = addDays(day, length - 1);
		taken[holder]!.push(stretchDraft(day, last < window.end ? last : window.end));
		holder = holder === answers.first ? answers.second : answers.first;
	}
	const before = { start: window.start, end: addDays(answers.from, -1) };
	return doulas.map((doula) => {
		const turns = taken[doula.staffId];
		if (!turns) return doula;
		const kept = before.end < before.start ? [] : daysHeld(window, doula.stretches).flatMap(({ start, end }) => daysWithin(before, { from: start, to: end }) ?? []);
		return { ...doula, stretches: [...kept.map(({ start, end }) => stretchDraft(start, end)), ...turns] };
	});
}

const sent = (stretches: readonly { from?: string; to?: string }[]): OncallStretch[] =>
	stretches.map(({ from, to }) => ({ ...(from && { from }), ...(to && { to }) }));

/**
The Doulas whose stretches are not the ones that were read, as the save sends them.
*/
export function changedDays(
	doulas: readonly DoulaDraft[],
	read: readonly { staffId: string; stretches: readonly OncallStretch[] }[]
): OncallDoulaDays[] {
	return doulas
		.map((doula) => ({ staffId: doula.staffId, stretches: sent(doula.stretches) }))
		.filter(({ staffId, stretches }) => JSON.stringify(stretches) !== JSON.stringify(sent(read.find((each) => each.staffId === staffId)!.stretches)));
}

/**
Replaces the stretches of each Doula named, all of them or none.
*/
export async function saveOnCallDays(
	fetcher: Fetcher,
	reference: { practiceId: string; engagementId: string },
	doulas: readonly OncallDoulaDays[]
): Promise<void> {
	const response = await fetcher(
		...routeRequest(DAYS, reference, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ doulas }) })
	);
	if (!response.ok) throw await refusalError(response);
	await readRoute(DAYS, response);
}
