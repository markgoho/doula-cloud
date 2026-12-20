import { TotpMultiFactorGenerator, type MultiFactorInfo, type MultiFactorResolver, type UserCredential } from 'firebase/auth';

export interface MfaChallenge {
	resolver: MultiFactorResolver;
	hint: MultiFactorInfo;
}

export function challengeOf(resolver: MultiFactorResolver): MfaChallenge {
	const [hint] = resolver.hints;
	if (!hint) throw new Error('Identity Platform asked for a second factor and listed none');
	return { resolver, hint };
}

export function answerChallenge(challenge: MfaChallenge, code: string): Promise<UserCredential> {
	return challenge.resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(challenge.hint.uid, code));
}
