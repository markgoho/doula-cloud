import type { FormError } from './authRefusal.ts';
import { postAct, refusal, type Outcome } from './act.ts';

export const ADDRESS_FIELD = 'signup-address';

export type SignupAddressResult = { address: string; addedAt: string };

export function addressErrors(address: string): FormError[] {
	const trimmed = address.trim();
	if (trimmed === '') return [{ message: 'Enter an email address', targetId: ADDRESS_FIELD }];
	const at = trimmed.indexOf('@');
	if (at <= 0 || at === trimmed.length - 1) {
		return [{ message: 'Enter an email address in the correct format, like name@example.com', targetId: ADDRESS_FIELD }];
	}
	return [];
}

export async function sendSignupAddress(
	address: string,
	key: string,
	fetcher: typeof fetch = fetch
): Promise<Outcome<SignupAddressResult>> {
	const response = await postAct('/api/signup-allowlist', key, { address }, fetcher);
	if (response.ok) return { kind: 'ok', value: await response.json() };
	return refusal(response, { address: ADDRESS_FIELD });
}
