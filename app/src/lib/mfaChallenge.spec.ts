import { describe, expect, it, vi } from 'vitest';
import type { MultiFactorInfo, MultiFactorResolver } from 'firebase/auth';

const assertionForSignIn = vi.hoisted(() => vi.fn((uid: string, code: string) => ({ uid, code })));
vi.mock('firebase/auth', () => ({ TotpMultiFactorGenerator: { assertionForSignIn } }));

import { answerChallenge, challengeOf } from './mfaChallenge.js';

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
