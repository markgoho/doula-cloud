import { answer, postAct, type Outcome } from './act.ts';
import type { ForTestingView } from './bff.generated.ts';
import { routeRequest } from './bffRoute.ts';

export type ForTestingCheck = ForTestingView;

type Fetch = typeof fetch;

export async function readForTestingCheck(practiceId: string, fetcher: Fetch = fetch): Promise<Outcome<ForTestingCheck>> {
	const route = 'GET /api/practices/{practiceId}/for-testing';
	return answer(route, await fetcher(...routeRequest(route, { practiceId })));
}

export async function sendForTesting(
	practiceId: string,
	isForTesting: boolean,
	key: string,
	fetcher: Fetch = fetch
): Promise<Outcome<ForTestingCheck>> {
	const route = 'POST /api/practices/{practiceId}/for-testing';
	return answer(route, await postAct(routeRequest(route, { practiceId }), key, { forTesting: isForTesting }, fetcher));
}
