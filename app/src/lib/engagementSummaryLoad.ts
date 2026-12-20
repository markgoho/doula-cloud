import { error, redirect } from '@sveltejs/kit';
import { apiFetch } from '#lib/api.js';
import { apiErrorMessage } from '#lib/apiErrorMessage.js';
import { refuseRead } from '#lib/errorPage.js';
import { staffLoginAfterRefusal } from '#lib/sessionEnded.js';
import type { EngagementSummary } from '#lib/engagementDetail.js';
import { readRoute, routeRequest } from '#lib/bffRoute.js';

const READ = 'GET /api/practices/{practiceId}/engagements/{engagementId}' as const;

interface EngagementLoadEvent {
	params: { practiceId: string; engagementId: string };
	url: URL;
	fetch: typeof globalThis.fetch;
}

/**
 * The read an Engagement sub-page opens with, so a page opened cold names
 * whose Client and Engagement it is. The refusal carries ADR-0008's
 * attachment rule: an unattached contractor Doula 403s here as she does on
 * the hub, before the sub-page's own read is asked. That read enforces the
 * same rule, so this load is a second door onto the same room, not the
 * only lock. The sub-page's own content loads after mount, so naming the
 * Client never waits on it.
 */
export async function load({
	params,
	url,
	fetch
}: EngagementLoadEvent): Promise<EngagementSummary> {
	const [path] = routeRequest(READ, params);
	const response = await apiFetch(path, {}, fetch);

	if (response.status === 401) {
		redirect(303, staffLoginAfterRefusal(`${url.pathname}${url.search}`));
	} else if (response.status === 403) {
		await refuseRead(response);
	} else if (!response.ok) {
		error(response.status, await apiErrorMessage(response));
	}

	return readRoute(READ, response);
}
