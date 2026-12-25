import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	arePasskeysSupported,
	askNewPasskey,
	PASSKEY_NAME_FIELD,
	passkeyFacts,
	passkeyNameErrors,
	readPasskeys,
	savePasskey,
	sendPasskeyRemoval,
	signInWithPasskey,
	stepUpWithPasskey
} from './passkeys.ts';
import { SERVICE_PROBLEM } from './session.ts';

const made: Credential & { toJSON: () => unknown } = { id: 'c1', type: 'public-key', toJSON: () => ({ id: 'c1' }) };
const challenge = {
	id: 'ch1',
	options: {
		challenge: 'AAAA',
		rp: { id: 'localhost', name: 'DoulaCloud operations' },
		user: { id: 'AAAA', name: 'mark@example.com', displayName: 'Mark Goho' },
		pubKeyCredParams: [{ type: 'public-key', alg: -7 }]
	}
};
const refusedBy = (name: string) => new DOMException('refused', name);

function answering(answer: () => Response) {
	return vi.fn<typeof fetch>(async (path) => (path === '/api/session/passkey-challenges' ? Response.json({ id: 'ch1', options: { challenge: 'AAAA' } }) : answer()));
}

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe('signing in and confirming with a passkey', () => {
	it.each([
		['/api/session/passkey', signInWithPasskey],
		['/api/session/step-up/passkey', stepUpWithPasskey]
	])('sends what the browser answered to %s', async (path, send) => {
		vi.spyOn(navigator.credentials, 'get').mockResolvedValue(made);
		const fetcher = answering(() => Response.json({}));

		expect(await send(fetcher)).toEqual([]);

		expect(fetcher).toHaveBeenLastCalledWith(path, {
			method: 'POST',
			credentials: 'include',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ challengeId: 'ch1', credential: { id: 'c1' } })
		});
	});

	it('says no passkey was used when the browser gives none', async () => {
		vi.spyOn(navigator.credentials, 'get').mockRejectedValue(refusedBy('NotAllowedError'));

		expect(await signInWithPasskey(answering(() => Response.json({})))).toEqual([
			{ message: 'No passkey was used. Try again, or use your password and a code.' }
		]);
	});

	it('throws what it cannot word', async () => {
		vi.spyOn(navigator.credentials, 'get').mockRejectedValue(refusedBy('SecurityError'));

		await expect(signInWithPasskey(answering(() => Response.json({})))).rejects.toThrow('refused');
	});

	it("shows doula-ops's refusal, of the challenge or of the passkey", async () => {
		vi.spyOn(navigator.credentials, 'get').mockResolvedValue(made);

		expect(await signInWithPasskey(vi.fn<typeof fetch>(async () => Response.json({}, { status: 500 })))).toEqual([{ message: SERVICE_PROBLEM }]);
		expect(await signInWithPasskey(answering(() => Response.json({ message: "That passkey didn't work here." }, { status: 401 })))).toEqual([
			{ message: "That passkey didn't work here." }
		]);
	});
});

describe('the operator’s passkeys', () => {
	it('lists when each was added and last used', async () => {
		const passkey = { id: 'k1', name: 'Phone', addedAt: '2026-12-26T01:00:00Z' };
		const outcome = await readPasskeys(vi.fn<typeof fetch>(async () => Response.json({ passkeys: [passkey] })));

		expect(outcome).toEqual({ kind: 'ok', value: { passkeys: [passkey] } });
		expect(passkeyFacts(passkey)).toEqual([
			{ label: 'Added', value: 'December 25, 2026' },
			{ label: 'Last used', value: 'Not used yet' }
		]);
		expect(passkeyFacts({ ...passkey, lastUsedAt: '2026-12-26T01:00:00Z' })[1]?.value).toMatch(/December 25, 2026/);
	});

	it('needs a name of 60 characters or fewer', () => {
		expect(passkeyNameErrors(' ')).toEqual([{ message: 'Enter a name', targetId: PASSKEY_NAME_FIELD }]);
		expect(passkeyNameErrors('é'.repeat(61))).toEqual([{ message: 'Enter a name of 60 characters or fewer', targetId: PASSKEY_NAME_FIELD }]);
		expect(passkeyNameErrors('é'.repeat(60))).toEqual([]);
	});

	it('asks to add one, makes it and saves it under its name', async () => {
		expect(await askNewPasskey(vi.fn<typeof fetch>(async () => Response.json(challenge)))).toEqual({ kind: 'ok', value: challenge });
		vi.spyOn(navigator.credentials, 'create').mockResolvedValue(made);
		const fetcher = vi.fn<typeof fetch>(async () => Response.json({ passkeys: [] }));

		expect(await savePasskey(challenge, ' Phone ', 'key', fetcher)).toEqual({ kind: 'ok', value: { passkeys: [] } });

		expect(fetcher.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ challengeId: 'ch1', credential: { id: 'c1' }, name: 'Phone' }));
	});

	it('sends to the browser’s fetch when given none', async () => {
		vi.spyOn(navigator.credentials, 'create').mockResolvedValue(made);
		const browserFetch = vi.fn<typeof fetch>(async () => Response.json({ passkeys: [] }));
		vi.stubGlobal('fetch', browserFetch);

		await savePasskey(challenge, 'Phone', 'key');

		expect(browserFetch.mock.calls[0]?.[0]).toBe('/api/passkeys');
	});

	it.each([
		['InvalidStateError', 'You already have a passkey here. Choose another place to save this one.'],
		['NotAllowedError', 'No passkey was made. Try again.']
	])('words %s from the browser', async (name, message) => {
		vi.spyOn(navigator.credentials, 'create').mockRejectedValue(refusedBy(name));

		expect(await savePasskey(challenge, 'Phone', 'key', vi.fn())).toEqual({ kind: 'refused', errors: [{ message }] });
	});

	it('throws what it cannot word when making one', async () => {
		vi.spyOn(navigator.credentials, 'create').mockRejectedValue(new TypeError('broken'));

		await expect(savePasskey(challenge, 'Phone', 'key', vi.fn())).rejects.toThrow('broken');
	});

	it('says to start again once the confirmation has run out', async () => {
		vi.spyOn(navigator.credentials, 'create').mockResolvedValue(made);
		const fetcher = vi.fn<typeof fetch>(async () => Response.json({ code: 'SECOND_FACTOR_REQUIRED' }, { status: 403 }));

		expect(await savePasskey(challenge, 'Phone', 'key', fetcher)).toEqual({
			kind: 'refused',
			errors: [{ message: 'That took more than 5 minutes. Go back to Passkeys and start again.' }]
		});
	});

	it('removes one', async () => {
		const fetcher = vi.fn<typeof fetch>(async () => Response.json({ passkeys: [] }));

		expect(await sendPasskeyRemoval('k1', 'key', fetcher)).toEqual({ kind: 'ok', value: { passkeys: [] } });
		expect(fetcher.mock.calls[0]?.[0]).toBe('/api/passkeys/k1/removal');
	});

	it('knows a browser that has no passkeys', () => {
		expect(arePasskeysSupported()).toBe(true);
		vi.stubGlobal('PublicKeyCredential', class {});
		expect(arePasskeysSupported()).toBe(false);
	});
});
