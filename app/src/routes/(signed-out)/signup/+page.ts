import { redirect } from '@sveltejs/kit';
import { ANOTHER_START_HREF } from './signupJourney.svelte.js';
import type { PageLoad } from './$types';

/**
 * This page asks who the person is, which a Practice they work at already
 * knows, so setting up another starts at its name (#4864).
 */
export const load: PageLoad = async ({ parent }) => {
	const { identity } = await parent();
	if (identity && identity.practiceCount > 0) redirect(307, ANOTHER_START_HREF);
};
