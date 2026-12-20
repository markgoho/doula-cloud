import { answer, type Outcome } from './act.ts';
import type { FormError } from './authRefusal.ts';
import type { FoundStaff } from './bff.generated.ts';
import { routeRequest } from './bffRoute.ts';

export const LOOKUP_EMAIL_FIELD = 'lookup-email';

export type { FoundStaff } from './bff.generated.ts';

export function lookupErrors(email: string): FormError[] {
	const trimmed = email.trim();
	if (trimmed === '') return [{ message: 'Enter the email address the person signs in with', targetId: LOOKUP_EMAIL_FIELD }];
	const at = trimmed.indexOf('@');
	if (at <= 0 || at === trimmed.length - 1) {
		return [{ message: 'Enter an email address in the correct format, like name@example.com', targetId: LOOKUP_EMAIL_FIELD }];
	}
	return [];
}

export async function findStaff(email: string, fetcher: typeof fetch = fetch): Promise<Outcome<FoundStaff[]>> {
	const route = 'GET /api/staff';
	const [path, init] = routeRequest(route);
	const response = await fetcher(`${path}?email=${encodeURIComponent(email.trim())}`, init);
	const found = await answer(route, response, { email: LOOKUP_EMAIL_FIELD });
	return found.kind === 'ok' ? { kind: 'ok', value: found.value.staff } : found;
}
