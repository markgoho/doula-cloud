import { createHash, randomUUID as drawUUID } from 'node:crypto';

/**
The switch that makes a stack's ids the same on every run (`api/internal/stackswitch`, #4660). startStack passes it to the BFF and does the same for the database.
*/
export const REPEATABLE_IDS_VARIABLE = 'E2E_REPEATABLE_IDS';

export function isRepeatingIds(): boolean {
	return process.env[REPEATABLE_IDS_VARIABLE] === '1';
}

const handedOut = { count: 0 };

/**
An id for a row the harness writes itself: random, or the next of a fixed run of them on a stack whose ids repeat.
*/
export function randomUUID(): string {
	if (!isRepeatingIds()) return drawUUID();
	const hex = createHash('md5').update(`harness${++handedOut.count}`).digest('hex');
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20)}`;
}
