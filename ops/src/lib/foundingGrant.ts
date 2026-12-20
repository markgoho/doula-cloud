import { answer, postAct, type Outcome } from './act.ts';
import type { FoundingGrantCheck, FoundingGrantResult } from './bff.generated.ts';
import { routeRequest } from './bffRoute.ts';

export type { FoundingGrantCheck, FoundingGrantResult } from './bff.generated.ts';

type Fetch = typeof fetch;

export function credits(count: number): string {
	return count === 1 ? '1 Credit' : `${count} Credits`;
}

export async function readFoundingGrantCheck(practiceId: string, fetcher: Fetch = fetch): Promise<Outcome<FoundingGrantCheck>> {
	const route = 'GET /api/practices/{practiceId}/founding-grant';
	return answer(route, await fetcher(...routeRequest(route, { practiceId })));
}

export async function sendFoundingGrant(practiceId: string, key: string, fetcher: Fetch = fetch): Promise<Outcome<FoundingGrantResult>> {
	const route = 'POST /api/practices/{practiceId}/founding-grants';
	return answer(route, await postAct(routeRequest(route, { practiceId }), key, {}, fetcher));
}
