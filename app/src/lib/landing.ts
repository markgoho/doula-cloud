import { soleOf } from './nonEmpty.js';
import type { StaffauthMembership, StaffauthSessionResponse } from './bff.generated.js';

/**
One Practice a Staff member belongs to, and what she is there.
*/
export type Membership = StaffauthMembership;

/**
What `/api/staff/session` answers: her Memberships and last-used Practice, which decide where she lands, and the facts about the person (#437) the account screen and the shell read.
*/
export type SessionInfo = StaffauthSessionResponse;

export type Landing =
	| { type: 'redirect'; practiceId: string }
	| { type: 'picker'; memberships: Membership[] }
	| { type: 'no-practice' };

/**
 * Decides where a Staff member lands after login: straight to their only
 * Practice, back to their last-used Practice if it's still one they
 * belong to, a picker when there is a choice to make, or the
 * no-Practice screen when there is nothing to choose between.
 *
 * That last outcome is a variant here rather than a picker with an empty
 * list (#745). Three screens asked "and what if she has none?" -- login,
 * `/`, and the no-Practice screen's own check that it is still telling
 * the truth -- and three copies of one condition is how two of them come
 * to disagree. It is also not a small case: a person with no Membership
 * is either a Staff member her last Practice removed or a signup that
 * half-landed, and both need a screen that says so.
 */
export function decideLanding(
	// Only the two fields it actually reads, not the whole SessionInfo:
	// #437 widened that response with facts about the person (her name,
	// her work state) which have nothing to do with where she lands, and
	// a function that demands them would be claiming otherwise. A caller
	// holding a full SessionInfo still satisfies this.
	session: Pick<SessionInfo, 'memberships' | 'lastPracticeId'>
): Landing {
	if (session.memberships.length === 0) {
		return { type: 'no-practice' };
	}

	const only = soleOf(session.memberships);
	if (only) {
		return { type: 'redirect', practiceId: only.practiceId };
	}

	const lastUsed = session.memberships.find((m) => m.practiceId === session.lastPracticeId);
	if (lastUsed) {
		return { type: 'redirect', practiceId: lastUsed.practiceId };
	}

	return { type: 'picker', memberships: session.memberships };
}
