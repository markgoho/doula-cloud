import type { EngagementkindKind } from './bff.generated.js';
import { soleOf } from './nonEmpty.js';

export interface Engagement {
	engagementId: string;
	practiceName: string;
	status: string;
	/** When the Engagement itself began (#310) -- what tells two Engagements
	 * at the same Practice apart in `clientRegister.ts`'s `engagementLabel`. */
	createdAt: string;
	practiceTimezone: string;
	/** `YYYY-MM-DD`; the BFF sends it only while no birth outcome is recorded,
	 * so its absence says nothing about why. */
	dueDate?: string;
	/**
	Birth or postpartum, sent and left out with the due date's rule.
	*/
	kind?: EngagementkindKind;
	/**
	Whose care this is, when it is shared with the person signed in and not their own (ADR-0083).
	*/
	careOf?: string;
	/**
	The one care this account opened last, unless it has ended. The BFF puts it first.
	*/
	isLastOpened: boolean;
}

export interface PortalSessionInfo {
	/**
	The address her Portal Account signs in with: who is signed in.
	*/
	signInAddress: string;
	engagements: Engagement[];
}

export type PortalLanding =
	| { type: 'redirect'; engagementId: string }
	| { type: 'picker'; engagements: Engagement[] };

/**
 * Decides where a Client-portal user lands after login: straight to their
 * only Engagement, or a picker otherwise (a Client can, in principle,
 * have Engagements at more than one Practice over time, or none yet).
 * Unlike decideLanding for Staff, the one opened last is only marked in the
 * picker, never opened for her: a Client has no switcher once inside.
 */
export function decidePortalLanding(session: Pick<PortalSessionInfo, 'engagements'>): PortalLanding {
	const only = soleOf(session.engagements);
	if (only) {
		return { type: 'redirect', engagementId: only.engagementId };
	}

	return { type: 'picker', engagements: session.engagements };
}
