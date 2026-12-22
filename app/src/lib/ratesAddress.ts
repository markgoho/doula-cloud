import { resolve } from '$app/paths';
import { readRoute, routeRequest } from './bffRoute.js';
import type { Fetcher } from './fetcher.js';

const PARAM = 'engagement';
const ENGAGEMENT_ID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const READ = 'GET /api/practices/{practiceId}/engagements/{engagementId}' as const;

export interface WayBack {
	href: string;
	label: string;
}

/**
The Rates page, naming the Engagement whose Contract waits on a rate (#3768).
*/
export function ratesHrefFrom(practiceId: string, engagementId: string): string {
	const rates = resolve('/practices/[practiceId]/settings/rates', { practiceId });
	return `${rates}?${new URLSearchParams({ [PARAM]: engagementId }).toString()}`;
}

/**
 * The way back to the Contract the address names, or undefined. Anyone can
 * write the address, so it carries an id and never a path, and the link is
 * drawn only for an Engagement this Practice answers for. A read that fails
 * draws no link and leaves the page standing.
 */
export async function loadWayBack(
	fetcher: Fetcher,
	practiceId: string,
	url: { readonly searchParams: Pick<URLSearchParams, 'get'> }
): Promise<WayBack | undefined> {
	const engagementId = url.searchParams.get(PARAM) ?? '';
	if (!ENGAGEMENT_ID.test(engagementId)) return undefined;
	try {
		const response = await fetcher(...routeRequest(READ, { practiceId, engagementId }));
		if (!response.ok) return undefined;
		const { clientName } = await readRoute(READ, response);
		const engagement = resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId });
		return { href: `${engagement}#contract`, label: `${clientName}'s Contract` };
	} catch {
		return undefined;
	}
}
