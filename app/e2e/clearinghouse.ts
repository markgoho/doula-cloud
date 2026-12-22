import { createHmac, randomUUID } from 'node:crypto';
import { expect, type APIRequestContext } from '@playwright/test';
import { bffUrl } from './bffUrl';
import { API_URL } from './ports';
import { CLEARINGHOUSE_WEBHOOK_SECRET, WORKER_SECRET, simulatedEpochSeconds } from './stack';

/*
 * The seam a spec scripts the BFF's clearinghouse Fake through (#3477).
 * api/internal/stackswitch mounts it only when stack.ts sets
 * E2E_CLEARINGHOUSE_SEAM, which the BFF refuses outside the e2e stack, and
 * only over the Fake. The Fake is one queue for the whole stack, so a spec
 * that scripts it runs in the clock project, alone (clockProject.ts).
 */
const SEAM = `${API_URL}/api/e2e/clearinghouse`;

/**
The Go field names of api/internal/clearinghouse's types, as the seam reads them.
*/
export async function scriptClearinghouse(request: APIRequestContext, method: string, value: unknown): Promise<void> {
	const response = await request.post(`${SEAM}/script`, { data: { Method: method, Value: value } });
	expect(response.status(), `scripting ${method}: ${await response.text()}`).toBe(204);
}

/**
Makes the next call of a method fail, as the clearinghouse failing would.
*/
export async function failClearinghouse(
	request: APIRequestContext,
	method: string,
	error: { Kind: 'unavailable' | 'timeout' | 'refused'; Status: number; Message: string }
): Promise<void> {
	const response = await request.post(`${SEAM}/script`, { data: { Method: method, Error: error } });
	expect(response.status(), `failing ${method}: ${await response.text()}`).toBe(204);
}

export async function clearinghouseCalls<T>(request: APIRequestContext, method: string): Promise<T[]> {
	const response = await request.get(`${SEAM}/calls`, { params: { method } });
	expect(response.ok(), `reading the ${method} calls`).toBe(true);
	return ((await response.json()) as { Arg: T }[]).map((call) => call.Arg);
}

/**
What the BFF's fake was asked to file, as the seam reports it.
*/
export interface SubmittedClaim {
	PatientControlNumber: string;
	MemberID: string;
	PayerID: string;
	TotalChargeCents: number;
}

/**
One delivery, signed as the clearinghouse signs it and stamped with the stack's own clock.
*/
export async function deliverClearinghouseEvent(request: APIRequestContext, event: object): Promise<void> {
	const id = randomUUID();
	const stamp = String(simulatedEpochSeconds());
	const body = JSON.stringify({ id, object: 'v1.event', environment: 'TEST', created: new Date().toISOString(), ...event });
	const key = Buffer.from(CLEARINGHOUSE_WEBHOOK_SECRET.replace('whsec_', ''), 'base64');
	const signature = createHmac('sha256', key).update(`${id}.${stamp}.${body}`).digest('base64');
	const response = await request.post(bffUrl('POST /api/clearinghouse/webhook', {}), {
		headers: {
			'content-type': 'application/json',
			'webhook-id': id,
			'webhook-timestamp': stamp,
			'webhook-signature': `v1,${signature}`
		},
		data: body
	});
	expect(response.status(), `delivering ${JSON.stringify(event)}: ${await response.text()}`).toBe(200);
}

export const enrollmentEvent = (enrollmentId: string, type = 'enrollment.activated') => ({
	type,
	resource: { id: enrollmentId, type: 'enrollment' }
});

/**
A payer's answer to a filed claim (277CA) or its payment (835): the event names the transaction, the fake answers it.
*/
export const transactionEvent = (transactionId: string, resource: 'transaction.x12.277' | 'transaction.x12.835') => ({
	type: 'transaction.processed',
	resource: { id: transactionId, type: 'transaction' },
	relatedResources: [{ id: transactionId, type: resource }]
});

/**
Files whatever Claims are waiting, as the outbox drain does on a schedule once deployed.
*/
export async function fileWaitingClaims(request: APIRequestContext): Promise<void> {
	const drained = await request.post(bffUrl('POST /api/internal/claims/process-submission-outbox', {}), {
		headers: { 'X-Internal-Secret': WORKER_SECRET }
	});
	expect(drained.ok(), `filing the waiting Claims failed: ${drained.status()}`).toBe(true);
}
