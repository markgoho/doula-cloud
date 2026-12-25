import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { readSession } from '#lib/api.js';
import { hasAssistants, readAssistantRequest, type AssistantRequest } from '#lib/assistants.js';
import type { Membership } from '#lib/landing.js';
import { withReturnTo } from '#lib/returnTo.js';
import { isOwnerOrAdmin } from '#lib/roles.js';
import { connectAddress } from './connectAddress.js';
import type { PageLoad } from './$types';

export type ConnectStart =
	| { type: 'choose'; request: AssistantRequest; memberships: Membership[]; search: string }
	| { type: 'not-yours' | 'not-on'; request: AssistantRequest }
	| { type: 'bad-link' };

/**
 * Where an AI assistant sends a person who wants to connect it (ADR-0086). It
 * signs the person in, finds the Practice, and hands over to that Practice's
 * own page, which asks.
 */
export const load: PageLoad = async ({ fetch, url }): Promise<ConnectStart> => {
	const request = readAssistantRequest(url.searchParams);
	if (request === undefined) return { type: 'bad-link' };

	const current = await readSession('GET /api/session', fetch);
	if (!current?.staff) {
		redirect(303, withReturnTo(resolve('/(signed-out)/login'), `${url.pathname}${url.search}`));
	}

	const theirs = current.staff.memberships.filter((membership) => isOwnerOrAdmin(membership));
	if (theirs.length === 0) return { type: 'not-yours', request };
	const memberships = theirs.filter((membership) => hasAssistants(membership));
	const [first] = memberships;
	if (first === undefined) return { type: 'not-on', request };
	if (memberships.length === 1) redirect(303, connectAddress(first.practiceId, url.search));
	return { type: 'choose', request, memberships, search: url.search };
};
