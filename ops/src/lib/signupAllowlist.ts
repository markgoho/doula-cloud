import type { FormError } from './authRefusal.ts';
import { answer, postAct, type Outcome } from './act.ts';
import type { SignupAddressResult } from './bff.generated.ts';
import { routeRequest } from './bffRoute.ts';

export const ADDRESS_FIELD = 'signup-address';
export const FOR_TESTING_FIELD = 'signup-for-testing';
export const FOR_TESTING_TARGET = `${FOR_TESTING_FIELD}-yes`;

export type ForTestingAnswer = 'yes' | 'no';

export type { SignupAddressResult } from './bff.generated.ts';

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
	const route = 'POST /api/signup-allowlist';
	return answer(route, await postAct(routeRequest(route), key, { address, forTesting: isForTesting }, fetcher), { address: ADDRESS_FIELD });
}
