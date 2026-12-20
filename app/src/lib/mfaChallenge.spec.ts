import { describe, expect, it, vi } from 'vitest';
import type { MultiFactorInfo, MultiFactorResolver } from 'firebase/auth';

vi.mock('firebase/auth', () => import('#testing/firebaseMock.js'));

import { answerChallenge, challengeOf } from './mfaChallenge.js';
import { assertionForSignIn } from '#testing/firebaseMock.js';

assertionForSignIn.mockImplementation((uid: string, code: string) => ({ uid, code }));

const hint = (uid: string): MultiFactorInfo => ({ uid, enrollmentTime: '', factorId: 'totp' });

const resolverWith = (hints: MultiFactorInfo[], resolveSignIn = vi.fn()): MultiFactorResolver => ({ hints, session: {}, resolveSignIn });

describe('challengeOf', () => {
	it('pairs the resolver with the first factor it lists', () => {
		const resolver = resolverWith([hint('totp-1'), hint('totp-2')]);
		expect(challengeOf(resolver)).toEqual({ resolver, hint: hint('totp-1') });
	});

	it('refuses a resolver that lists no factor', () => {
		expect(() => challengeOf(resolverWith([]))).toThrow('listed none');
	});
});

describe('answerChallenge', () => {
	it('resolves the sign-in with a code for the chosen factor', async () => {
		const resolveSignIn = vi.fn().mockResolvedValue('credential');
		const challenge = challengeOf(resolverWith([hint('totp-1')], resolveSignIn));
		await expect(answerChallenge(challenge, '123456')).resolves.toBe('credential');
		expect(assertionForSignIn).toHaveBeenCalledWith('totp-1', '123456');
		expect(resolveSignIn).toHaveBeenCalledWith({ uid: 'totp-1', code: '123456' });
	});
});
