import { answer, postAct, type Outcome } from './act.ts';
import type { DeletionResult, DeletionView } from './bff.generated.ts';
import { routeRequest } from './bffRoute.ts';

export type DeletionCheck = DeletionView;

export type DeletionStarted = DeletionResult;

type Fetch = typeof fetch;

export async function readDeletionCheck(practiceId: string, fetcher: Fetch = fetch): Promise<Outcome<DeletionCheck>> {
	const route = 'GET /api/practices/{practiceId}/deletion';
	return answer(route, await fetcher(...routeRequest(route, { practiceId })));
}

export async function sendDeletion(practiceId: string, key: string, fetcher: Fetch = fetch): Promise<Outcome<DeletionStarted>> {
	const route = 'POST /api/practices/{practiceId}/deletion';
	return answer(route, await postAct(routeRequest(route, { practiceId }), key, {}, fetcher));
}
