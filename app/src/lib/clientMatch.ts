/**
 * The one line that tells two Clients with one name apart (#2143): when
 * each record was added, how many Engagements it has, and when the Client
 * was last cared for. Find a Client prints it under each match, and "Is
 * this the same person?" under each existing record, so both screens say
 * it in the same words.
 *
 * A date of birth, an email and a phone were what those screens printed
 * before, and on a record that holds none of them they printed three
 * dashes. When the record was added and when the Practice last cared for
 * the Client are on every record, so the line never goes blank.
 *
 * Dates read through `dates.ts` like every other date the app prints
 * (ADR-0022's month-day order). The old drawing's "June 2026" had no
 * formatter behind it, and a day is no harder to read than a month.
 */
import type { ClientMatch } from './client.js';
import { joinList } from './clientOutcomes.js';
import { formatInstant } from './dates.js';
import { kindLabel } from './engagementRequest.js';

const COMPLETED = 'completed';
export const DOULAS_SHOWN = 3;

/** The Doulas who held a Client's care, as Find a Client's result line and
 * the join question both say it. */
export function doulasOfAllCare(names: readonly string[]): string {
	const shown = names.slice(0, DOULAS_SHOWN).join(', ');
	const more = names.length - DOULAS_SHOWN;
	const label = names.length === 1 ? 'Doula' : 'Doulas';
	return ` · ${label}: ${more > 0 ? `${shown} and ${more} more` : shown}`;
}

type MatchKeys = Pick<ClientMatch, 'givenName' | 'familyName' | 'dateOfBirth' | 'email' | 'phone'>;

function isSame(a: string | undefined, b: string | undefined): boolean {
	const left = (a ?? '').trim().toLowerCase();
	return left !== '' && left === (b ?? '').trim().toLowerCase();
}

function phoneKey(phone: string | undefined): string {
	const digits = (phone ?? '').replaceAll(/\D/g, '');
	return digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
}

/**
 * What the save's check matched a Client on (#3618), as "Is this the same
 * person?" names it: "name and phone number". Empty when nothing typed is
 * on her record as typed.
 */
export function matchedOn(typed: MatchKeys, match: MatchKeys): string {
	const words: string[] = [];
	const typedFamily = (typed.familyName ?? '').trim();
	if (typedFamily !== '' && isSame(typed.givenName, match.givenName) && isSame(typedFamily, match.familyName)) words.push('name');
	if (isSame(typed.dateOfBirth, match.dateOfBirth)) words.push('date of birth');
	if (isSame(typed.email, match.email)) words.push('email address');
	const key = phoneKey(typed.phone);
	if (key !== '' && key === phoneKey(match.phone)) words.push('phone number');
	return joinList(words);
}

type MatchHistoryFields = Pick<ClientMatch, 'createdAt' | 'engagements'> & { careDoulaNames?: readonly string[] };

export function matchHistory(match: MatchHistoryFields, timeZone: string): string {
	const doulas = match.careDoulaNames?.length ? doulasOfAllCare(match.careDoulaNames) : '';
	return `${matchCare(match, timeZone)}${doulas}`;
}

function matchCare(match: MatchHistoryFields, timeZone: string): string {
	const added = `Added ${formatInstant(match.createdAt, timeZone)}`;
	const { engagements } = match;
	if (engagements.length === 0) return `${added} · No work started yet`;

	const count = engagements.map((engagement) => kindLabel(engagement.kind)).join(', ');
	const openCount = engagements.filter((engagement) => engagement.status !== COMPLETED).length;
	if (openCount > 0) {
		const open =
			engagements.length === 1 ? 'care under way' : `${openCount} ${openCount === 1 ? 'piece' : 'pieces'} of care under way`;
		return `${added} · ${count} · ${open}`;
	}

	// Every one has ended. The latest end is when the Client was last
	// cared for; a completion the ledger holds no date for (only a seeded
	// row) is left out rather than guessed.
	// Compared as instants, not strings: two RFC 3339 values in different
	// offsets do not sort by their text.
	let lastEnded: string | undefined;
	for (const { endedAt } of engagements) {
		if (endedAt !== undefined && (lastEnded === undefined || Date.parse(endedAt) > Date.parse(lastEnded))) {
			lastEnded = endedAt;
		}
	}
	const isOne = engagements.length === 1;
	if (lastEnded === undefined) return `${added} · ${count} · ${isOne ? 'ended' : 'all ended'}`;
	return `${added} · ${count} · ${isOne ? 'ended' : 'most recent ended'} ${formatInstant(lastEnded, timeZone)}`;
}
