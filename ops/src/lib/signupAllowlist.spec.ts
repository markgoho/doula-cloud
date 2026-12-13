import { describe, expect, it, vi } from 'vitest';
import { ADDRESS_FIELD, addressErrors, FOR_TESTING_TARGET, sendSignupAddress } from './signupAllowlist.ts';

function answering(status: number, body?: unknown) {
	return vi.fn<typeof fetch>(
		async () => new Response(body === undefined ? undefined : JSON.stringify(body), { status })
	);
}

describe('addressErrors', () => {
	it('asks for an address when none is entered', () => {
		expect(addressErrors('  ', 'no')).toEqual([{ message: 'Enter an email address', targetId: ADDRESS_FIELD }]);
	});

	it('asks for an address in the right format', () => {
		for (const address of ['ana.example.com', 'ana@', '@example.com']) {
			expect(addressErrors(address, 'no')).toEqual([
				{ message: 'Enter an email address in the correct format, like name@example.com', targetId: ADDRESS_FIELD }
			]);
		}
	});

	it('asks whether the address is for a test Practice when that is not answered', () => {
		expect(addressErrors('', undefined)).toEqual([
			{ message: 'Enter an email address', targetId: ADDRESS_FIELD },
			{ message: 'Select yes if the address is for a test Practice', targetId: FOR_TESTING_TARGET }
		]);
	});

	it('takes an address with an @ and something either side, and either answer', () => {
		expect(addressErrors(' Ana@Example.com ', 'no')).toEqual([]);
		expect(addressErrors(' Ana@Example.com ', 'yes')).toEqual([]);
	});
});

describe('sendSignupAddress', () => {
	it('sends only the address and its answer under its key and hands back what changed', async () => {
		const result = { address: 'ana@example.com', forTesting: true, addedAt: '2026-11-02T14:00:00Z' };
		const fetcher = answering(200, result);

		expect(await sendSignupAddress('Ana@Example.com', true, 'key-1', fetcher)).toEqual({ kind: 'ok', value: result });
		expect(fetcher).toHaveBeenCalledWith('/api/signup-allowlist', {
			method: 'POST',
			credentials: 'include',
			headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'key-1' },
			body: '{"address":"Ana@Example.com","forTesting":true}'
		});
	});

	it('says why an address already on the list is refused', async () => {
		const message = 'ana@example.com is already on the signup allowlist. It was added on November 2, 2026, and nothing has changed.';

		expect(await sendSignupAddress('ana@example.com', false, 'key-1', answering(409, { code: 'CONFLICT', message }))).toEqual({
			kind: 'refused',
			errors: [{ message }]
		});
	});

	it('puts a refused address beside its field', async () => {
		const refusal = {
			code: 'INVALID_ARGUMENT',
			message: 'Correct the answers marked below.',
			details: { address: 'Enter an email address in the correct format, like name@example.com' }
		};

		expect(await sendSignupAddress('ana@', false, 'key-1', answering(422, refusal))).toEqual({
			kind: 'refused',
			errors: [{ message: refusal.details.address, targetId: ADDRESS_FIELD }]
		});
	});

	it('names an ended session', async () => {
		expect(await sendSignupAddress('ana@example.com', false, 'key-1', answering(401, { message: 'ended' }))).toEqual({
			kind: 'signed-out'
		});
	});
});
