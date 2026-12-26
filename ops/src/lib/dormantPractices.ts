import { answer, type Outcome } from './act.ts';
import type { DormantPage, DormantPractice } from './bff.generated.ts';
import { cursorQuery, routeRequest } from './bffRoute.ts';
import { credits } from './foundingGrant.ts';
import { newYorkDay } from './dates.ts';

export type { DormantPage, DormantPractice } from './bff.generated.ts';

export function lastContact(row: DormantPractice): string {
	return `Last contact: ${row.lastContactAt ? newYorkDay(row.lastContactAt) : 'never'}`;
}

/**
What a row says under the name.
*/
export function dormantRowFacts(row: DormantPractice): string[] {
	return [credits(row.balance), lastContact(row), ...(row.forTesting ? ['For testing'] : [])];
}

export async function readDormantPractices(
	cursor: string | undefined,
	fetcher: typeof fetch = fetch
): Promise<Outcome<DormantPage>> {
	const route = 'GET /api/practices/dormant';
	const [path, init] = routeRequest(route);
	return answer(route, await fetcher(path + cursorQuery(cursor), init));
}
