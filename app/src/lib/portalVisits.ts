/**
 * #478's "Your visits": the Client portal's own read of the Visits on
 * her Engagement, and the columns the hub renders them through.
 *
 * It lives beside activityLedger.ts rather than inside the route for the
 * same reason that file gives: the DTO, the loader and the columns are
 * one description of one read, and a route that builds its own column
 * literals is a route free to drift from the one this module tests.
 *
 * There is deliberately no Visit type here, and no notes. GLOSSARY.md's
 * Visit entry keeps both staff-only, and the type carries no Client word
 * at all -- `postpartum` "still describes a birth with a baby at the end
 * of it" (docs/journeys/loss-client.md), so it is the wrong word in the
 * portal of a Client whose pregnancy ended in a loss. The server does not
 * send either field; this module could not render one if it tried.
 */

import type { Fetcher } from './fetcher.js';

import { cursorBody, readRoute, routeRequest } from './bffRoute.js';
import { refusalError } from './formErrors.js';
import type { DoulacolorColor } from './bff.generated.js';
import { rememberDoulaColors } from './personHue.js';
import { rememberPortalPictures } from './personPictures.svelte.js';
import type { CursorPage } from './paginatedList.svelte.js';
import { areZonesApart, zoneName } from './zonedTime.js';

/**
 * The one line that says which zone a portal screen's times are in, for a
 * Client whose own zone is another: "Times are in Eastern Time, the time
 * zone Bloom Doulas works in." Nothing for a Client in the Practice's zone.
 */
export function portalZoneNote(
	practiceName: string,
	practiceZone: string,
	readerZone: string,
	now: Date
): string | undefined {
	if (!areZonesApart(practiceZone, readerZone, now)) return undefined;
	return `Times are in ${zoneName(practiceZone, now)}, the time zone ${practiceName} works in.`;
}

/**
 * One Visit as a Client reads it: when it is, who is coming, and whether
 * it has happened. `hasHappened` is the server's own answer (portal.Visit,
 * api/internal/portal/visits.go), so "Thursday at 2pm" and "she came on
 * August 18" are told apart without the browser comparing clocks.
 *
 * `scheduledAt` is not optional, unlike the Staff-side Visit's: a Visit
 * nobody has scheduled never reaches this response -- `created_at` is
 * when a Doula typed the row, not when anyone visited, so showing it
 * would tell her a visit happened that may not have.
 */
export interface PortalVisit {
	visitId: string;
	scheduledAt: string;
	scheduledEndAt?: string;
	/**
	Empty for a booked Visit whose Doula was taken off the work (#2596).
	*/
	doulaName: string;
	/**
	The version of the Doula's picture, when they have one a Client may see.
	*/
	doulaPicture?: string;
	/**
	The color the Practice picked for the Doula, when it picked one.
	*/
	doulaColor?: DoulacolorColor;
	hasHappened: boolean;
}

/**
 * Reading order, which is not the wire's order. The response is one
 * cursor stream ordered furthest-future first (docs/api-design.md
 * section 4's DESC), so a page holds every scheduled Visit before every
 * past one -- but within the scheduled ones that puts the most distant
 * on top, and the question both journeys ask is "when is someone
 * coming", which the *next* Visit answers. So the scheduled ones are
 * turned around for display and the past ones are left newest-first, the
 * drawing's own row order. `message.ListHandler`'s consumer reverses a
 * page for the same reason: the order that pages stably and the order a
 * person reads are different orders.
 *
 * Sorted rather than reversed, and copied rather than sorted in place: a
 * cursor page is guaranteed ordered, and a caller's own array is not
 * this function's to mutate.
 *
 * One limit, and it belongs to pagination rather than to this sort: an
 * Engagement with more than a page of Visits has the furthest-future
 * ones on page one, so the next Visit arrives with a later page. That is
 * the DESC stream's own shape; the richer time model that would answer
 * "the next visit" directly is
 * [#330](https://github.com/markgoho/doula-cloud/issues/330).
 */
export function inReadingOrder(items: PortalVisit[]): PortalVisit[] {
	const scheduled = items.filter((visit) => !visit.hasHappened);
	const happened = items.filter((visit) => visit.hasHappened);
	scheduled.sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
	return [...scheduled, ...happened];
}

/** One page of her own Engagement's Visits (#478) -- furthest-future
 * first, so every scheduled Visit precedes every past one. A cursor holds
 * the day of a Visit, so it goes in the body of a POST and not in a URL
 * (#4011). */
export async function loadPortalVisitsPage(
	fetcher: Fetcher,
	engagementId: string,
	cursor: string
): Promise<CursorPage<PortalVisit>> {
	const route = cursor ? 'POST /api/portal/engagements/{engagementId}/visits/list' : 'GET /api/portal/engagements/{engagementId}/visits';
	const response = await fetcher(...routeRequest(route, { engagementId }, cursor ? cursorBody(cursor) : undefined));
	if (!response.ok) throw await refusalError(response);
	const page = await readRoute(route, response);
	rememberPortalPictures(
		engagementId,
		page.items.map((visit) => visit.doulaPicture)
	);
	rememberDoulaColors(page.items.map((visit) => ({ name: visit.doulaName, color: visit.doulaColor })));
	return page;
}
