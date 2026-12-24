import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { readSession } from '#lib/api.js';
import { lostConnection } from '#lib/errorPage.js';
import { decideLanding, type Membership } from '#lib/landing.js';
import { decidePortalLanding, type Engagement } from '#lib/portalLanding.js';
import { signalState } from '#lib/signalState.svelte.js';
import type { PageLoad } from './$types';

interface Person {
	firstName: string;
	lastName: string;
	email: string;
}

export type RootLanding =
	| { type: 'staff-picker'; memberships: Membership[]; person: Person }
	| { type: 'portal-picker'; engagements: Engagement[]; signInAddress: string }
	| { type: 'signed-out' };

/**
 * / has no session of its own to protect, so it asks whose this browser
 * holds and reuses whichever population's own login screen already decides
 * where she lands (#357) -- decideLanding for a Staff member, decidePortalLanding
 * for a Client-portal user -- rather than a third copy of either decision.
 */
export const load: PageLoad = async ({ fetch }): Promise<RootLanding> => {
	let current: Awaited<ReturnType<typeof readSession<'GET /api/session'>>>;
	try {
		current = await readSession('GET /api/session', fetch);
	} catch (error) {
		if (lostConnection(error)) throw error;
	}
	if (current?.staff) {
		const session = current.staff;
		const landing = decideLanding(session);
		if (landing.type === 'redirect') {
			// With no signal the device holds Clients and nothing of the Overview (#1931).
			const route = signalState.isLost ? '/practices/[practiceId]/clients' : '/practices/[practiceId]';
			redirect(303, resolve(route, { practiceId: landing.practiceId }));
		}
		// No Membership at all is a state, not a picker with nothing in it:
		// she was removed from her last Practice. Same screen, same words.
		else if (landing.type === 'no-practice') {
			redirect(303, resolve('/(signed-out)/no-practice'));
		}
		return {
			type: 'staff-picker',
			memberships: landing.memberships,
			person: { firstName: session.firstName, lastName: session.lastName, email: session.email }
		};
	}

	if (current?.client) {
		const landing = decidePortalLanding(current.client);
		if (landing.type === 'redirect') {
			redirect(
				303,
				resolve('/portal/(authenticated)/engagements/[engagementId]', {
					engagementId: landing.engagementId
				})
			);
		}
		return {
			type: 'portal-picker',
			engagements: landing.engagements,
			signInAddress: current.client.signInAddress
		};
	}

	// A live Staff session with no Staff row (#745): a signup whose second
	// half failed. Signing up or in again is what has already stopped
	// working for her.
	if (current?.signedInAs === 'staff') {
		redirect(303, resolve('/(signed-out)/no-practice'));
	}

	return { type: 'signed-out' };
};
