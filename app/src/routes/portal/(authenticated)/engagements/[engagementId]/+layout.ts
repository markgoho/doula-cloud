import { redirect, error } from '@sveltejs/kit';
import { apiFetch } from '#lib/api.js';
import { apiErrorMessage } from '#lib/apiErrorMessage.js';
import { forgetHeldReads, holdScope } from '#lib/heldReads.svelte.js';
import { PORTAL_ENGAGEMENT_DEPENDENCY, noteEngagementRead } from '#lib/portalEngagementRead.js';
import { portalLoginAfterRefusal } from '#lib/sessionEnded.js';
import type { LayoutLoad } from './$types';
import { readRoute, routeRequest } from '#lib/bffRoute.js';
import type { PortalDetail } from '#lib/bff.generated.js';

const READ = 'GET /api/portal/engagements/{engagementId}' as const;

/**
 * Loads through SvelteKit's `load`, not the app's usual onMount-fetch,
 * specifically so the Practice's name -- the portal's own identity (#431)
 * -- is known before first paint. Every route under here can read
 * `page.data.practiceName` (via `$app/state`) to build a title that says
 * the same thing the chrome does, rather than one that starts generic and
 * flips once an onMount fetch resolves (#487). `apiFetch`, not
 * `apiFetchWithSession`: that helper's 401 handling calls `goto()`, which
 * is the wrong tool mid-`load` (#471's rule, same as `billing/+page.ts`).
 *
 * The hub reads the rest of this same response from `page.data` (#2587)
 * instead of asking again; `createdAt` is read off it too, for the chrome's
 * own switcher label (#310). Through the `fetch` that `load` is passed, as
 * SvelteKit asks.
 */
export const load: LayoutLoad = async ({ params, url, untrack, fetch, depends }): Promise<PortalDetail> => {
	depends(PORTAL_ENGAGEMENT_DEPENDENCY);
	const [path, init = {}] = routeRequest(READ, { engagementId: params.engagementId });
	const response = await apiFetch(path, init, fetch);

	if (response.status === 401) {
		forgetHeldReads();
		// Untracked, so moving between this Engagement's pages does not read it again.
		redirect(303, portalLoginAfterRefusal(untrack(() => `${url.pathname}${url.search}`)));
	} else if (!response.ok) {
		forgetHeldReads();
		error(response.status, await apiErrorMessage(response));
	}

	noteEngagementRead();
	holdScope(`portal ${params.engagementId}`);
	return readRoute(READ, response);
};
