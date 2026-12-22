import { answer, postAct, type Outcome } from './act.ts';
import type { ClearinghouseNotice, ClearinghouseNotices, ClearinghouseNoticeSent, ConsentChange } from './bff.generated.ts';
import { routeRequest } from './bffRoute.ts';

export type { ClearinghouseNotice, ClearinghouseNotices, ClearinghouseNoticeSent } from './bff.generated.ts';

export const CHANGE_LABELS: Record<ConsentChange, string> = {
	withdrawn: 'Signing consent withdrawn',
	given_again: 'Signing consent given again'
};

export function noticeCount(total: number): string {
	return total === 1 ? '1 notice to send to Stedi' : `${total} notices to send to Stedi`;
}

export function noticeEmail({ to, copyTo, subject, body }: ClearinghouseNotice): string {
	const fields = { cc: copyTo, subject, body: body.replaceAll('\n', '\r\n') };
	const query = Object.entries(fields).map(([field, value]) => `${field}=${encodeURIComponent(value)}`);
	return `mailto:${to}?${query.join('&')}`;
}

export async function readNotices(fetcher: typeof fetch = fetch): Promise<Outcome<ClearinghouseNotices>> {
	const route = 'GET /api/clearinghouse-notices';
	return answer(route, await fetcher(...routeRequest(route)));
}

export async function recordNoticeSent(
	{ id, change }: Pick<ClearinghouseNotice, 'id' | 'change'>,
	key: string,
	fetcher: typeof fetch = fetch
): Promise<Outcome<ClearinghouseNoticeSent>> {
	const route = 'POST /api/clearinghouse-notices/{noticeId}/sent';
	return answer(route, await postAct(routeRequest(route, { noticeId: id }), key, { change }, fetcher));
}
