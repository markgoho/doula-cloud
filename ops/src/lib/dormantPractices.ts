import type { RecordFact } from '$ui/molecules/RecordFacts.types.js';
import { answer, type Outcome } from './act.ts';
import type { DormantPage, DormantPractice } from './bff.generated.ts';
import { cursorQuery, routeRequest } from './bffRoute.ts';
import { credits } from './foundingGrant.ts';
import { newYorkDay } from './dates.ts';

export type { DormantPage, DormantPractice } from './bff.generated.ts';

export function dormantFacts(row: DormantPractice): RecordFact[] {
	return [
		{ label: 'Signed up', value: newYorkDay(row.signedUpAt) },
		{ label: 'Credits held', icon: 'coins', value: credits(row.balance) },
		{ label: 'Last contact', value: row.lastContactAt ? newYorkDay(row.lastContactAt) : 'Never' }
	];
}

export async function readDormantPractices(
	cursor: string | undefined,
	fetcher: typeof fetch = fetch
): Promise<Outcome<DormantPage>> {
	const route = 'GET /api/practices/dormant';
	const [path, init] = routeRequest(route);
	return answer(route, await fetcher(path + cursorQuery(cursor), init));
}
