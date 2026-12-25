export type ClientFactKey =
	| 'givenName'
	| 'familyName'
	| 'preferredName'
	| 'dateOfBirth'
	| 'email'
	| 'phone'
	| 'address'
	| 'answers';

const FACTS: readonly (readonly [key: ClientFactKey, words: string])[] = [
	['givenName', 'given name'],
	['familyName', 'family name'],
	['preferredName', 'preferred name'],
	['dateOfBirth', 'date of birth'],
	['email', 'email address'],
	['phone', 'phone number'],
	['address', 'address'],
	['answers', 'answers']
];

export function joinList(words: readonly string[]): string {
	if (words.length <= 1) return words.join('');
	return `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}

function factsLine(keys: readonly ClientFactKey[], verb: string): string | undefined {
	const named = FACTS.filter(([key]) => keys.includes(key)).map(([, words]) => words);
	if (named.length === 0) return undefined;
	const list = joinList(named);
	return `${list.charAt(0).toUpperCase()}${list.slice(1)} ${verb}.`;
}

export function factsSaved(keys: readonly ClientFactKey[], removed: readonly ClientFactKey[] = []): string | undefined {
	const lines = [factsLine(keys, 'saved'), factsLine(removed, 'removed')].filter(Boolean);
	return lines.length > 0 ? lines.join(' ') : undefined;
}

/**
What a screen says once a Doula is added to a Client's care, with no `doula` where the reader is the one added.
*/
export function doulaAdded(client: string, doula?: string): string {
	return doula ? `${doula} is one of ${client}'s Doulas.` : `You're one of ${client}'s Doulas.`;
}

export function requestSent(kind: 'birth' | 'postpartum'): string {
	return `Your request to add ${kind} care is waiting for approval.`;
}
