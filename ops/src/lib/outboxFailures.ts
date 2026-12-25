import { answer, postAct, type Outcome } from './act.ts';
import type { OutboxBlock, OutboxFailure, OutboxFailures, OutboxRowRequeued } from './bff.generated.ts';
import { routeRequest } from './bffRoute.ts';
import { sentAt } from './feedback.ts';

export type { OutboxFailure, OutboxFailures, OutboxRowRequeued } from './bff.generated.ts';

export type OutboxRowAddress = Pick<OutboxFailure, 'outbox' | 'id'>;

export const BLOCK_LABELS: Record<OutboxBlock, string> = {
	token_cleared: 'Its link was erased when it failed. For a new link, start again from the screen that sent it.',
	claim: 'The Practice sends a Claim again, from the Claim.'
};

export function attemptsLabel(attempts: number): string {
	return attempts === 1 ? '1 attempt' : `${attempts} attempts`;
}

export function failedAtLabel({ failedAt }: Pick<OutboxFailure, 'failedAt'>): string {
	return failedAt ? sentAt(failedAt) : 'Not recorded';
}

export function failureFact({ attempts, failedAt, blockedBy }: Omit<OutboxFailure, 'outbox' | 'id'>): string {
	const tried = failedAt ? `${attemptsLabel(attempts)}, failed ${sentAt(failedAt)}` : attemptsLabel(attempts);
	return blockedBy ? `${tried}. ${BLOCK_LABELS[blockedBy]}` : tried;
}

export async function readOutboxFailures(fetcher: typeof fetch = fetch): Promise<Outcome<OutboxFailures>> {
	const route = 'GET /api/outbox-failures';
	return answer(route, await fetcher(...routeRequest(route)));
}

export async function readOutboxFailure({ outbox, id }: OutboxRowAddress, fetcher: typeof fetch = fetch): Promise<Outcome<OutboxFailure>> {
	const route = 'GET /api/outbox-failures/{outbox}/{rowId}';
	return answer(route, await fetcher(...routeRequest(route, { outbox, rowId: id })));
}

export async function requeueOutboxRow(
	{ outbox, id }: OutboxRowAddress,
	key: string,
	fetcher: typeof fetch = fetch
): Promise<Outcome<OutboxRowRequeued>> {
	const route = 'POST /api/outbox-failures/{outbox}/{rowId}/requeues';
	return answer(route, await postAct(routeRequest(route, { outbox, rowId: id }), key, {}, fetcher));
}
