import { answer, type Outcome } from './act.ts';
import type { OpenDisputeList } from './bff.generated.ts';
import { routeRequest } from './bffRoute.ts';

export type Disputes = OpenDisputeList;

export async function readDisputes(fetcher: typeof fetch = fetch): Promise<Outcome<Disputes>> {
	const route = 'GET /api/disputes';
	return answer(route, await fetcher(...routeRequest(route)));
}
