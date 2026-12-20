import { answer, postAct, stepUpAnswer, type Outcome, type StepUpOutcome } from './act.ts';
import type { SecondFactorStaff } from './bff.generated.ts';
import { routeRequest } from './bffRoute.ts';

export type { SecondFactorStaff } from './bff.generated.ts';

type Fetch = typeof fetch;

export async function readSecondFactorCheck(staffId: string, fetcher: Fetch = fetch): Promise<Outcome<SecondFactorStaff>> {
	const route = 'GET /api/staff/{staffId}/second-factor';
	return answer(route, await fetcher(...routeRequest(route, { staffId })));
}

export async function sendSecondFactorClear(staffId: string, key: string, fetcher: Fetch = fetch): Promise<StepUpOutcome<SecondFactorStaff>> {
	const route = 'POST /api/staff/{staffId}/second-factor-clears';
	return stepUpAnswer(route, await postAct(routeRequest(route, { staffId }), key, {}, fetcher));
}

export function practiceList(names: string[]): string {
	if (names.length === 0) return 'None';
	return names.join(', ');
}
