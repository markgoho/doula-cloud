import { postAct, refusal, type Outcome } from './act.ts';
import { readJson } from './readJson.js';

export type DeletionCheck = {
	practiceName: string;
	forTesting: boolean;
	pending: boolean;
	finalizeAt?: string;
	hasUnsettledInvoices: boolean;
};

export type DeletionStarted = { practiceName: string; finalizeAt: string };

type Fetch = typeof fetch;

export async function readDeletionCheck(practiceId: string, fetcher: Fetch = fetch): Promise<Outcome<DeletionCheck>> {
	const response = await fetcher(`/api/practices/${practiceId}/deletion`, { credentials: 'include' });
	if (response.ok) return { kind: 'ok', value: await readJson(response) };
	return refusal(response);
}

export async function sendDeletion(practiceId: string, key: string, fetcher: Fetch = fetch): Promise<Outcome<DeletionStarted>> {
	const response = await postAct(`/api/practices/${practiceId}/deletion`, key, {}, fetcher);
	if (response.ok) return { kind: 'ok', value: await readJson(response) };
	return refusal(response);
}
