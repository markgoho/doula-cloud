import { apiFetch } from '#lib/api.js';
import { readRoute, routeRequest } from '#lib/bffRoute.js';
import { decideLanding, type Membership, type SessionInfo } from '#lib/landing.js';
import { practiceSessionOf, sessionOfMembership } from '../practiceSessionOf.js';
import type { PracticeSession } from '../practices/[practiceId]/+layout.js';

const SESSION = 'GET /api/practices/{practiceId}/session' as const;

/**
Whose nav a screen of the person's own draws: the Practice held from the screen before, while they still belong
to it, or the one signing in would land on. Nothing for a person in no Practice, or with one still to choose.
*/
export function navPracticeOf(person: SessionInfo, heldId: string | undefined): Membership | undefined {
	const landing = decideLanding(person);
	const landingId = landing.type === 'redirect' ? landing.practiceId : undefined;
	const memberOf = (practiceId: string | undefined) =>
		person.memberships.find((membership) => membership.practiceId === practiceId);
	return memberOf(heldId) ?? memberOf(landingId);
}

/**
What the nav needs to know about that Practice. Nothing where it refuses this session, because every place in the
nav would refuse it too. A read that failed any other way answers from the Membership.

`apiFetch`, not `apiFetchWithSession`: a refusal here must not send a person away from their own account.
*/
export async function readNavPractice(person: SessionInfo, membership: Membership): Promise<PracticeSession | undefined> {
	const { practiceId } = membership;
	const [path] = routeRequest(SESSION, { practiceId });
	let response: Response;
	try {
		response = await apiFetch(path);
	} catch {
		return sessionOfMembership(person, membership);
	}
	if (response.ok) return practiceSessionOf(practiceId, await readRoute(SESSION, response));
	return response.status >= 500 ? sessionOfMembership(person, membership) : undefined;
}
