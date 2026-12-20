import { answer, postAct, stepUpAnswer, type Outcome, type StepUpOutcome } from './act.ts';
import type { SignupGateState } from './bff.generated.ts';
import { routeRequest } from './bffRoute.ts';

export type SignupGate = SignupGateState;

type Fetch = typeof fetch;

export async function readSignupGate(fetcher: Fetch = fetch): Promise<Outcome<SignupGate>> {
	const route = 'GET /api/signup-gate';
	return answer(route, await fetcher(...routeRequest(route)));
}

export async function sendSignupGateOpening(key: string, fetcher: Fetch = fetch): Promise<StepUpOutcome<SignupGate>> {
	const route = 'POST /api/signup-gate/openings';
	return stepUpAnswer(route, await postAct(routeRequest(route), key, {}, fetcher));
}
