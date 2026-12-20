import { answer, postAct, stepUpAnswer, type Outcome, type StepUpOutcome } from './act.ts';
import type { FormError } from './authRefusal.ts';
import type { RefundCheck, RefundResult } from './bff.generated.ts';
import { routeRequest } from './bffRoute.ts';

export const CREDITS_FIELD = 'credits';
export const REQUESTED_BY_FIELD = 'requested-by';
export const REQUESTED_ON_FIELD = 'requested-on';
export const REQUESTED_ON_TARGET = `${REQUESTED_ON_FIELD}-month`;

export type { RefundCheck, RefundOwner, RefundQuote, RefundResult } from './bff.generated.ts';

export type RefundAnswers = { credits: string; requestedBy: string; day: string; month: string; year: string };

type Fetch = typeof fetch;

const FIELD_OF: Record<string, string> = {
	credits: CREDITS_FIELD,
	requestedBy: REQUESTED_BY_FIELD,
	requestedOn: REQUESTED_ON_TARGET
};

export function requestedOn({ day, month, year }: Pick<RefundAnswers, 'day' | 'month' | 'year'>): string | undefined {
	if ([day, month, year].some((part) => !/^\d+$/.test(part.trim())) || year.trim().length !== 4) return undefined;
	const [d, m, y] = [Number(day.trim()), Number(month.trim()), Number(year.trim())] as const;
	const date = new Date(Date.UTC(y, m - 1, d));
	if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return undefined;
	return date.toISOString().slice(0, 10);
}

export function answerErrors(answers: RefundAnswers): FormError[] {
	const errors: FormError[] = [];
	if (!/^\d+$/.test(answers.credits.trim()) || Number(answers.credits) < 1) {
		errors.push({ message: 'Enter the number of Credits to refund, 1 or more', targetId: CREDITS_FIELD });
	}
	if (answers.requestedBy === '') errors.push({ message: 'Choose the Owner who asked for the refund', targetId: REQUESTED_BY_FIELD });
	if (!requestedOn(answers)) errors.push({ message: 'Enter the date the request arrived', targetId: REQUESTED_ON_TARGET });
	return errors;
}

export async function readRefundCheck(practiceId: string, credits?: number, fetcher: Fetch = fetch): Promise<Outcome<RefundCheck>> {
	const route = 'GET /api/practices/{practiceId}/refund';
	const [path, init] = routeRequest(route, { practiceId });
	const query = credits === undefined ? '' : `?credits=${credits}`;
	return answer(route, await fetcher(path + query, init), FIELD_OF);
}

export async function sendRefund(
	practiceId: string,
	order: { credits: number; requestedBy: string; requestedOn: string },
	key: string,
	fetcher: Fetch = fetch
): Promise<StepUpOutcome<RefundResult>> {
	const route = 'POST /api/practices/{practiceId}/refunds';
	return stepUpAnswer(route, await postAct(routeRequest(route, { practiceId }), key, order, fetcher), FIELD_OF);
}
