/**
 * The Visits waiting for a new Doula, Practice-wide (#2874): the dated ones
 * the Schedule lists and the undated ones only an Engagement shows. Mirrors
 * the Go BFF's WaitingVisitsResponse (api/internal/visit/waiting.go).
 */
import type { Fetcher } from './fetcher.js';
import { apiErrorMessage } from './apiErrorMessage.js';
import { scheduleHref } from './visitSchedule.js';
import type { VisitWaitingEngagement, VisitWaitingVisitsResponse } from './bff.generated.js';
import { readRoute, routeRequest } from './bffRoute.js';

/**
An Engagement holding Visits with no date that wait for a new Doula.
*/
export type WaitingEngagement = VisitWaitingEngagement;

/**
`latestScheduledAt` is the last of the dated ones, so a link can name days that hold them all.
*/
export type WaitingVisits = VisitWaitingVisitsResponse;

const READ = 'GET /api/practices/{practiceId}/visits/waiting' as const;

export async function loadWaitingVisits(fetcher: Fetcher, practiceId: string): Promise<WaitingVisits> {
	const response = await fetcher(...routeRequest(READ, { practiceId }));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readRoute(READ, response);
}

/**
Drawn where a Visit waits, or where the read failed and the line says so.
*/
export function isWaitingLineShown(waiting: WaitingVisits | 'unavailable' | undefined): waiting is WaitingVisits | 'unavailable' {
	return waiting === 'unavailable' || (waiting !== undefined && waiting.total > 0);
}

function visitCount(count: number): string {
	return `${count} ${count === 1 ? 'Visit' : 'Visits'}`;
}

export function datedWaitingLabel(waiting: WaitingVisits): string {
	return `${visitCount(waiting.datedCount)} on the Schedule`;
}

export function undatedWaitingLabel(waiting: WaitingVisits): string {
	return `${visitCount(waiting.undatedCount)} with no date yet`;
}

export function waitingEngagementLabel(item: WaitingEngagement): string {
	return item.undatedCount === 1 ? item.clientName : `${item.clientName}, ${visitCount(item.undatedCount)}`;
}

/**
The Schedule on this month, narrowed to the Visits waiting for a new Doula.
*/
export function datedWaitingHref(basePath: string): string {
	return scheduleHref(basePath, { isMine: false, doula: '', needsDoula: true, type: '' });
}
