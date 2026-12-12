import type { ClientEditFields, CollisionMatch } from '#lib/client.js';
import { formatPhoneNumber } from '#lib/contactDetails.js';
import { formatCalendarDay } from '#lib/dates.js';
import { fullName } from '#lib/personName.js';

type Side = Pick<ClientEditFields, 'givenName' | 'familyName' | 'preferredName'>;

function isSame(a: string, b: string): boolean {
	const left = a.trim().toLowerCase();
	return left !== '' && left === b.trim().toLowerCase();
}

function nameWords(side: Side): Set<string> {
	return new Set(
		[side.givenName, side.familyName, side.preferredName].flatMap((part) => part.toLowerCase().split(/\s+/)).filter(Boolean)
	);
}

function hasSharedNameWord(a: Side, b: Side): boolean {
	const theirs = nameWords(b);
	return [...nameWords(a)].some((word) => theirs.has(word));
}

/**
 * Which of the facts just typed the match already holds, one sentence
 * each, by the same rule the BFF found the match with: an exact name, an
 * email address, a phone number, or a date of birth with a name word in
 * common.
 */
export function matchedFacts(typed: ClientEditFields, match: CollisionMatch): string[] {
	const lines: string[] = [];
	if (isSame(typed.givenName, match.givenName) && isSame(typed.familyName, match.familyName)) {
		lines.push(`The name you typed, ${fullName(typed)}, is already on this record.`);
	}
	if (isSame(typed.email, match.email)) {
		lines.push(`The email address you typed, ${typed.email.trim()}, is already on this record.`);
	}
	if (isSame(formatPhoneNumber(typed.phone), formatPhoneNumber(match.phone))) {
		lines.push(`The phone number you typed, ${formatPhoneNumber(typed.phone)}, is already on this record.`);
	}
	if (isSame(typed.dateOfBirth, match.dateOfBirth) && hasSharedNameWord(typed, match)) {
		lines.push(`The date of birth you typed, ${formatCalendarDay(typed.dateOfBirth.trim())}, is already on this record, with a name that shares a word.`);
	}
	return lines;
}
