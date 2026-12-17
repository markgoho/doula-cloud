import { dueParts, type ClientListItem, type OpenEngagement } from '#lib/client.js';
import { formatCalendarDayNear } from '#lib/dates.js';
import { kindLabel } from '#lib/engagementRequest.js';

/**
 * One piece of care a Visit can be added to, from the Schedule (#3631).
 */
export interface CareChoice {
	engagementId: string;
	clientName: string;
	/**
	 * The kind and, where there is one, the due date: two pieces of care of
	 * one Client read apart.
	 */
	line: string;
}

const UNDER_WAY = new Set(['intake', 'active']);

/**
 * Each piece of care under way, a row each, in the order the Clients came.
 * A Client with none (a Request alone, or care that has ended) is not offered.
 */
export function careChoices(clients: readonly ClientListItem[], timeZone: string, now: Date): CareChoice[] {
	return clients.flatMap((client) =>
		(client.openEngagements ?? [])
			.filter((care) => UNDER_WAY.has(care.engagementStatus))
			.map((care) => ({ engagementId: care.engagementId, clientName: client.name, line: lineOf(care, timeZone, now) }))
	);
}

/*
 * The kind, then where the pregnancy stands, in the Clients list's words
 * (`dueParts`): due, weeks postpartum after a birth, or ended after a loss.
 */
function lineOf(care: OpenEngagement, timeZone: string, now: Date): string {
	const { lead, day, postpartum } = dueParts(care, timeZone, (value) => formatCalendarDayNear(value, timeZone, now));
	const since = care.kind === 'postpartum' ? postpartum.replace(/ postpartum$/, '') : postpartum;
	const stands = since || (day ? `${lead.toLocaleLowerCase()} ${day}` : '');
	return stands ? `${kindLabel(care.kind)}, ${stands}` : kindLabel(care.kind);
}

/**
 * The first and last word of a name, for the initials an Avatar draws.
 */
export function namesOf(name: string): { first: string; last: string } {
	const parts = name.trim().split(/\s+/);
	return { first: parts[0]!, last: parts.length > 1 ? parts.at(-1)! : '' };
}
