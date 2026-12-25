import { answer, postAct, stepUpAnswer, type Outcome, type StepUpOutcome } from './act.ts';
import type { FormError } from './authRefusal.ts';
import type { Passkey, PasskeyChallenge, PasskeyList } from './bff.generated.ts';
import { readRoute, routeRequest } from './bffRoute.ts';
import { newYorkDay } from './dates.ts';
import { sentAt } from './feedback.ts';
import { refusalMessage } from './session.ts';

export type { Passkey, PasskeyChallenge, PasskeyList } from './bff.generated.ts';

const NOT_USED: FormError = { message: 'No passkey was used. Try again, or use your password and a code.' };

export function arePasskeysSupported(): boolean {
	return 'PublicKeyCredential' in globalThis && 'parseRequestOptionsFromJSON' in PublicKeyCredential;
}

function wasRefusedAs(error: unknown, name: string): boolean {
	return error instanceof DOMException && error.name === name;
}

/**
 * Asks the browser for a passkey and sends what it answered to `route`. The
 * browser says the same thing when the operator cancels, when none is found
 * and when the wait runs out, so this does too.
 */
async function sendPasskey(route: 'POST /api/session/passkey' | 'POST /api/session/step-up/passkey', fetcher: typeof fetch): Promise<FormError[]> {
	const asking = 'POST /api/session/passkey-challenges';
	const asked = await fetcher(...routeRequest(asking));
	if (!asked.ok) return [{ message: await refusalMessage(asked) }];
	const challenge = await readRoute(asking, asked);
	let credential: PublicKeyCredential;
	try {
		credential = (await navigator.credentials.get({
			publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(challenge.options as PublicKeyCredentialRequestOptionsJSON)
		})) as PublicKeyCredential;
	} catch (error) {
		if (wasRefusedAs(error, 'NotAllowedError')) return [NOT_USED];
		throw error;
	}
	const [path, init] = routeRequest(route);
	const response = await fetcher(path, {
		...init,
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ challengeId: challenge.id, credential: credential.toJSON() as unknown })
	});
	return response.ok ? [] : [{ message: await refusalMessage(response) }];
}

export function signInWithPasskey(fetcher: typeof fetch = fetch): Promise<FormError[]> {
	return sendPasskey('POST /api/session/passkey', fetcher);
}

export function stepUpWithPasskey(fetcher: typeof fetch = fetch): Promise<FormError[]> {
	return sendPasskey('POST /api/session/step-up/passkey', fetcher);
}

export async function readPasskeys(fetcher: typeof fetch = fetch): Promise<Outcome<PasskeyList>> {
	const route = 'GET /api/passkeys';
	return answer(route, await fetcher(...routeRequest(route)));
}

export function passkeyFacts(passkey: Passkey): { label: string; value: string }[] {
	return [
		{ label: 'Added', value: newYorkDay(passkey.addedAt) },
		{ label: 'Last used', value: passkey.lastUsedAt ? sentAt(passkey.lastUsedAt) : 'Not used yet' }
	];
}

export async function askNewPasskey(fetcher: typeof fetch = fetch): Promise<StepUpOutcome<PasskeyChallenge>> {
	const route = 'POST /api/passkeys/challenges';
	return stepUpAnswer(route, await fetcher(...routeRequest(route)));
}

/**
 * Has the browser make the passkey, then saves it. Safari may refuse to make
 * one when the press that asked was already spent on another passkey.
 */
export async function savePasskey(
	challenge: PasskeyChallenge,
	key: string,
	fetcher: typeof fetch = fetch
): Promise<Outcome<PasskeyList>> {
	let credential: PublicKeyCredential;
	try {
		credential = (await navigator.credentials.create({
			publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(challenge.options as PublicKeyCredentialCreationOptionsJSON)
		})) as PublicKeyCredential;
	} catch (error) {
		if (wasRefusedAs(error, 'InvalidStateError')) {
			return { kind: 'refused', errors: [{ message: 'You already have a passkey here. Choose another place to save this one.' }] };
		}
		if (wasRefusedAs(error, 'NotAllowedError')) return { kind: 'refused', errors: [{ message: 'No passkey was made. Try again.' }] };
		throw error;
	}
	const route = 'POST /api/passkeys';
	const body = { challengeId: challenge.id, credential: credential.toJSON() as unknown };
	const outcome = await stepUpAnswer(route, await postAct(routeRequest(route), key, body, fetcher));
	if (outcome.kind !== 'step-up') return outcome;
	return { kind: 'refused', errors: [{ message: 'That took more than 5 minutes. Go back to Passkeys and start again.' }] };
}

export async function sendPasskeyRemoval(passkeyId: string, key: string, fetcher: typeof fetch = fetch): Promise<StepUpOutcome<PasskeyList>> {
	const route = 'POST /api/passkeys/{passkeyId}/removal';
	return stepUpAnswer(route, await postAct(routeRequest(route, { passkeyId }), key, {}, fetcher));
}
