/*
 * The search is for finding the same person as one record (#2754,
 * ADR-0040), so it opens only with `?for=<clientId>` and only for an Owner
 * or an Admin, who may join two records. Anyone else is sent to the
 * Clients list, whose own search finds a Client; a contractor Doula meets
 * the explain-only door at "Add a Client" (#501).
 *
 * Reads the Membership `practices/[practiceId]/+layout.ts` already
 * resolved (#835) through `parent()`, the same as `clients/+page.ts`.
 */
import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { isOwnerOrAdmin } from '#lib/roles.js';
import type { PageLoad } from './$types';

const ID_PATTERN = /^[\w-]+$/;

export const load: PageLoad = async ({ parent, params, url }): Promise<{ pairedId: string }> => {
	const { session } = await parent();
	const pairedId = url.searchParams.get('for') ?? '';
	if (!isOwnerOrAdmin(session) || !ID_PATTERN.test(pairedId)) {
		redirect(307, resolve('/practices/[practiceId]/clients', { practiceId: params.practiceId }));
	}
	return { pairedId };
};
