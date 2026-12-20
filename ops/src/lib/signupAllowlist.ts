import type { FormError } from './authRefusal.ts';
import { postAct, refusal, type Outcome } from './act.ts';
import { readJson } from './readJson.js';

export const ADDRESS_FIELD = 'signup-address';
export const FOR_TESTING_FIELD = 'signup-for-testing';
export const FOR_TESTING_TARGET = `${FOR_TESTING_FIELD}-yes`;

export type ForTestingAnswer = 'yes' | 'no';

export type SignupAddressResult = { address: string; forTesting: boolean; addedAt: string };

export function addressErrors(address: string, forTesting: ForTestingAnswer | undefined): FormError[] {
	const errors: FormError[] = [];
	const trimmed = address.trim();
	const at = trimmed.indexOf('@');
	if (trimmed === '') errors.push({ message: 'Enter an email address', targetId: ADDRESS_FIELD });
	else if (at <= 0 || at === trimmed.length - 1) {
		errors.push({ message: 'Enter an email address in the correct format, like name@example.com', targetId: ADDRESS_FIELD });
	}
	if (forTesting === undefined) {
		errors.push({ message: 'Select yes if the address is for a test Practice', targetId: FOR_TESTING_TARGET });
	}
	return errors;
}

export async function sendSignupAddress(
	address: string,
	isForTesting: boolean,
	key: string,
	fetcher: typeof fetch = fetch
): Promise<Outcome<SignupAddressResult>> {
	const response = await postAct('/api/signup-allowlist', key, { address, forTesting: isForTesting }, fetcher);
	if (response.ok) return { kind: 'ok', value: await readJson(response) };
	return refusal(response, { address: ADDRESS_FIELD });
}
