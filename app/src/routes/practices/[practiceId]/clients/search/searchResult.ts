import type { ClientLatestCare, ClientSearchMatch } from '#lib/client.js';
import { joinList } from '#lib/clientOutcomes.js';
import { formatClientSince, formatInstant } from '#lib/dates.js';
import { carePhaseWords } from '#lib/engagementDetail.js';
import { kindLabel, kindsBirthFirst } from '#lib/engagementRequest.js';
import { fullName } from '#lib/personName.js';

const MATCHED_WORDS = {
	name: 'name',
	dateOfBirth: 'date of birth',
	email: 'email address',
	phone: 'phone number'
} as const;

function legalName(match: ClientSearchMatch): string {
	return [match.givenName, match.familyName].filter(Boolean).join(' ');
}

export function matchedLine(match: ClientSearchMatch): string {
	const parts: string[] = match.matched.map((box) => {
		if (box === 'name') return `name ${match.matchedLegalName ? legalName(match) : fullName(match)}`;
		return MATCHED_WORDS[box];
	});
	const isPartial = match.partialName && !match.matched.includes('name');
	if (isPartial) parts.unshift('part of the name');
	if (parts.length === 0) return 'Matched what was typed';
	return `Matched ${isPartial ? '' : 'the '}${joinList(parts)}`;
}

function withDoulas(names: readonly string[]): string {
	return names.length > 0 ? ` with ${joinList(names)}` : '';
}

const DOULAS_SHOWN = 3;

function careWords(care: ClientLatestCare, timeZone: string, doulas: string): string {
	const kind = kindLabel(care.kind).toLowerCase();
	if (care.state !== 'completed') return `${kind} care is ${carePhaseWords(care.state)}${doulas}`;
	const ended = care.endedAt ? `, ended ${formatClientSince(care.endedAt, timeZone)}` : ', ended';
	return `${kind}${doulas}${ended}`;
}

function doulasOfAllCare(names: readonly string[]): string {
	const shown = names.slice(0, DOULAS_SHOWN).join(', ');
	const more = names.length - DOULAS_SHOWN;
	return ` · Doulas: ${more > 0 ? `${shown} and ${more} more` : shown}`;
}

function waitingWords(kinds: readonly string[]): string {
	const words = joinList(kindsBirthFirst(kinds).map((kind) => kindLabel(kind).toLowerCase()));
	return `${words[0]!.toUpperCase()}${words.slice(1)} asked for, waiting for approval`;
}

export function careLine(match: ClientSearchMatch, timeZone: string): string {
	if (match.erasedAt) return `Erased ${formatInstant(match.erasedAt, timeZone)}`;
	const since = `Client since ${formatClientSince(match.createdAt, timeZone)}`;
	const waiting = match.waitingRequestKinds?.length ? ` · ${waitingWords(match.waitingRequestKinds)}` : '';
	const care = match.latestCare;
	if (!care) return `${since}${waiting || ' · No care yet'}`;
	const count = match.engagements.length;
	if (count >= 2) {
		const everyone = match.careDoulaNames ?? [];
		const doulas = everyone.length > 0 ? doulasOfAllCare(everyone) : '';
		const words = careWords(care, timeZone, everyone.length > 0 ? '' : withDoulas(care.doulaNames));
		const lead = care.state === 'completed' ? 'last: ' : '';
		return `${since} · ${count} pieces of care, ${lead}${words}${doulas}${waiting}`;
	}
	const words = careWords(care, timeZone, withDoulas(care.doulaNames));
	return `${since} · ${care.state === 'completed' ? `Last care: ${words}` : `${words[0]!.toUpperCase()}${words.slice(1)}`}${waiting}`;
}

export function moreLine(moreCount: number): string {
	const clients = moreCount === 1 ? '1 more Client matches' : `${moreCount} more Clients match`;
	return `${clients}. Add a date of birth or a phone number to narrow it.`;
}
