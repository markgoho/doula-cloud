import type { ClientLatestCare, ClientSearchMatch } from '#lib/client.js';
import { DOULAS_SHOWN } from '#lib/clientMatch.js';
import { joinList } from '#lib/clientOutcomes.js';
import { formatClientSince, formatInstant } from '#lib/dates.js';
import { carePhaseWords } from '#lib/engagementDetail.js';
import { kindLabel, kindsBirthFirst } from '#lib/engagementRequest.js';

const MATCHED_WORDS = {
	name: 'name',
	dateOfBirth: 'date of birth',
	email: 'email address',
	phone: 'phone number'
} as const;

export interface MatchFact {
	label: string;
	value: string;
}

function legalName(match: ClientSearchMatch): string {
	return [match.givenName, match.familyName].filter(Boolean).join(' ');
}

/**
 * What a match matched on: "name, phone number". A name typed as the legal name says so.
 */
export function matchedValue(match: ClientSearchMatch): string {
	const parts: string[] = match.matched.map((box) => {
		if (box === 'name') return match.matchedLegalName ? `legal name ${legalName(match)}` : 'name';
		return MATCHED_WORDS[box];
	});
	if (match.partialName && !match.matched.includes('name')) parts.unshift('part of the name');
	return parts.length === 0 ? 'what was typed' : joinList(parts);
}

function careValue(care: ClientLatestCare, timeZone: string): string {
	const kind = kindLabel(care.kind);
	if (care.state !== 'completed') return `${kind}, ${carePhaseWords(care.state)}`;
	return care.endedAt ? `${kind}, ended ${formatClientSince(care.endedAt, timeZone)}` : `${kind}, ended`;
}

function waitingValue(kinds: readonly string[]): string {
	return joinList(kindsBirthFirst(kinds).map((kind) => kindLabel(kind)));
}

/**
 * A match as short facts, each a label and its value, so the card says what
 * the Client is and not a sentence about her.
 */
export function matchFacts(match: ClientSearchMatch, timeZone: string): MatchFact[] {
	if (match.erasedAt) return [{ label: 'Erased', value: formatInstant(match.erasedAt, timeZone) }];
	const facts: MatchFact[] = [
		{ label: 'Matched', value: matchedValue(match) },
		{ label: 'Client since', value: formatClientSince(match.createdAt, timeZone) }
	];
	const care = match.latestCare;
	const matchDoulas = match.careDoulaNames ?? [];
	const waitingKinds = match.waitingRequestKinds ?? [];
	const count = match.engagements.length;
	if (care) {
		facts.push({ label: 'Care', value: count >= 2 ? `${count} pieces, last ${careValue(care, timeZone).toLowerCase()}` : careValue(care, timeZone) });
		const doulas = count >= 2 && matchDoulas.length > 0 ? matchDoulas : care.doulaNames;
		if (doulas.length > 0) {
			const shown = doulas.slice(0, DOULAS_SHOWN);
			const more = doulas.length - shown.length;
			facts.push({ label: doulas.length === 1 ? 'Doula' : 'Doulas', value: more > 0 ? `${shown.join(', ')} and ${more} more` : shown.join(', ') });
		}
	} else if (waitingKinds.length === 0) {
		facts.push({ label: 'Care', value: 'None yet' });
	}
	if (waitingKinds.length > 0) facts.push({ label: 'Waiting for approval', value: waitingValue(waitingKinds) });
	return facts;
}

export function moreLine(moreCount: number): string {
	const clients = moreCount === 1 ? '1 more Client matches' : `${moreCount} more Clients match`;
	return `${clients}. Add a date of birth or a phone number to narrow it.`;
}

export function addedMoreLine(added: number): string {
	return added === 1 ? '1 more Client shown.' : `${added} more Clients shown.`;
}
