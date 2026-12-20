import type { SessionView } from './bff.generated.ts';
import { readRoute, routeRequest } from './bffRoute.ts';
import { readJson } from './readJson.js';

export type Operator = SessionView;

export type Exchange =
	| { kind: 'signed-in'; operator: Operator }
	| { kind: 'enroll' }
	| { kind: 'refused'; message: string };

export const SERVICE_PROBLEM = 'Sorry, there is a problem with the service. Try again later.';

type Fetch = typeof fetch;

export async function refusalMessage(response: Response): Promise<string> {
	try {
		const body: { message?: unknown } = await readJson(response);
		return typeof body.message === 'string' && response.status < 500 ? body.message : SERVICE_PROBLEM;
	} catch {
		return SERVICE_PROBLEM;
	}
}

export async function exchangeToken(idToken: string, fetcher: Fetch = fetch): Promise<Exchange> {
	const route = 'POST /api/session';
	const [path, init] = routeRequest(route);
	const response = await fetcher(path, { ...init, headers: { Authorization: `Bearer ${idToken}` } });
	if (response.ok) return { kind: 'signed-in', operator: await readRoute(route, response) };
	if (response.status === 403) {
		const body: { code?: string } = await readJson(response.clone());
		if (body.code === 'MFA_REQUIRED') return { kind: 'enroll' };
	}
	return { kind: 'refused', message: await refusalMessage(response) };
}

export async function readSession(fetcher: Fetch = fetch): Promise<Operator | undefined> {
	const route = 'GET /api/session';
	const response = await fetcher(...routeRequest(route));
	if (!response.ok) return undefined;
	return readRoute(route, response);
}

export async function endSession(fetcher: Fetch = fetch): Promise<void> {
	const response = await fetcher('/api/session', { method: 'DELETE', credentials: 'include' });
	if (!response.ok && response.status !== 401) throw new Error(`sign out: ${response.status}`);
}
