import { postAct, refusal, type Outcome } from './act.ts';
import { readJson } from './readJson.js';

export type ForTestingCheck = { practiceName: string; forTesting: boolean };

type Fetch = typeof fetch;

export async function readForTestingCheck(practiceId: string, fetcher: Fetch = fetch): Promise<Outcome<ForTestingCheck>> {
	const response = await fetcher(`/api/practices/${practiceId}/for-testing`, { credentials: 'include' });
	if (response.ok) return { kind: 'ok', value: await readJson(response) };
	return refusal(response);
}

export async function sendForTesting(
	practiceId: string,
	isForTesting: boolean,
	key: string,
	fetcher: Fetch = fetch
): Promise<Outcome<ForTestingCheck>> {
	const response = await postAct(`/api/practices/${practiceId}/for-testing`, key, { forTesting: isForTesting }, fetcher);
	if (response.ok) return { kind: 'ok', value: await readJson(response) };
	return refusal(response);
}
