import { postAct, refusal, stepUpRefusal, type Outcome, type StepUpOutcome } from './act.ts';
import { readJson } from './readJson.js';

export type SignupGate = { openedAt: string | null };

type Fetch = typeof fetch;

export async function readSignupGate(fetcher: Fetch = fetch): Promise<Outcome<SignupGate>> {
	const response = await fetcher('/api/signup-gate', { credentials: 'include' });
	if (response.ok) return { kind: 'ok', value: await readJson(response) };
	return refusal(response);
}

export async function sendSignupGateOpening(key: string, fetcher: Fetch = fetch): Promise<StepUpOutcome<SignupGate>> {
	const response = await postAct('/api/signup-gate/openings', key, {}, fetcher);
	if (response.ok) return { kind: 'ok', value: await readJson(response) };
	return stepUpRefusal(response);
}
