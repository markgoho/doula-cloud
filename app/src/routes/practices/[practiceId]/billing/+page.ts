import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { PageLoad } from './$types';

/**
 * Credits moved under Settings (#3617). An address printed before that,
 * Stripe's return to a checkout begun before it included, still arrives:
 * on the screen it is now, with its query.
 */
export const load: PageLoad = ({ params, url }) => {
	redirect(308, `${resolve('/practices/[practiceId]/settings/credits', { practiceId: params.practiceId })}${url.search}`);
};
