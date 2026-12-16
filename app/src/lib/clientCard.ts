import type { Attention, CareGroup, ClientListItem, OpenEngagement } from './client.js';
import { dueParts } from './client.js';
import { formatCalendarDayNear, formatNextVisit, weeksAlong } from './dates.js';

/**
 * The headings of the Clients page, one for each run of Clients who share a
 * care group. The server orders by the group, so a run is never split by a
 * page boundary.
 */
export const CARE_GROUP_HEADINGS: Record<CareGroup, string> = {
	onCall: 'On call now',
	dueLater: 'Due later',
	ongoing: 'Ongoing care',
	notYet: 'Not yet in care',
	past: 'Past'
};

export interface CareRun {
	group: CareGroup;
	heading: string;
	clients: ClientListItem[];
}

export function careRuns(clients: readonly ClientListItem[]): CareRun[] {
	const runs: CareRun[] = [];
	for (const client of clients) {
		const last = runs.at(-1);
		if (last?.group === client.careGroup) last.clients.push(client);
		else runs.push({ group: client.careGroup, heading: CARE_GROUP_HEADINGS[client.careGroup], clients: [client] });
	}
	return runs;
}

export interface Status {
	label: string;
	variant: 'warning' | 'error' | 'accent';
}

const STATUSES: Record<Attention, Status> = {
	gap: { label: 'Gap', variant: 'warning' },
	'no-doula': { label: 'No Doula', variant: 'warning' },
	reply: { label: 'Reply', variant: 'warning' },
	request: { label: 'Request', variant: 'accent' },
	overdue: { label: 'Overdue', variant: 'error' },
	unsigned: { label: 'Unsigned', variant: 'warning' }
};

export function statusOf(attention: Attention | undefined): Status | undefined {
	return attention ? STATUSES[attention] : undefined;
}

function primaryLine(lines: readonly OpenEngagement[]): OpenEngagement | undefined {
	return lines.find((line) => line.kind === 'birth' && !line.pregnancyEndedOn && line.dueDate) ?? lines.find((line) => line.pregnancyEndedOn) ?? lines[0];
}

/**
 * What the card says under the name: how far along a birth is and when it is
 * due, how long ago it was, or the kind of care. A loss or an outcome nobody
 * learned never reads as postpartum. A Client with no Engagement and no
 * Request has nothing to say: her group's heading already names where she
 * stands.
 */
export function careLine(client: ClientListItem, timeZone: string, now: Date = new Date()): string | undefined {
	const line = primaryLine(client.openEngagements ?? []);
	if (!line) {
		if ((client.pendingRequestKinds ?? []).length > 0) {
			return `${client.pendingRequestKinds!.map((kind) => (kind === 'birth' ? 'Birth' : 'Postpartum')).join(' and ')} request`;
		}
		return undefined;
	}
	const formatDay = (day: string) => formatCalendarDayNear(day, timeZone, now);
	if (line.pregnancyEndedOn) {
		const { lead, day, postpartum } = dueParts(line, timeZone, formatDay);
		return postpartum || `${lead} ${day}`;
	}
	if (line.kind === 'postpartum') return 'Postpartum';
	if (line.dueDate) {
		const { day } = dueParts(line, timeZone, formatDay);
		const weeks = weeksAlong(line.dueDate, timeZone, now);
		return weeks === undefined ? `Due ${day}` : `${weeks} weeks, due ${day}`;
	}
	return 'No due date';
}

export function nextVisitLine(client: ClientListItem, timeZone: string, now: Date = new Date()): string | undefined {
	return client.nextVisitAt ? formatNextVisit(client.nextVisitAt, timeZone, now) : undefined;
}

export interface CardDoula {
	id: string;
	name: string;
	firstName: string;
	lastName: string;
}

/**
 * The Doulas on the Client's open Engagements, each once, in the order the
 * rollup gives them.
 */
export function cardDoulas(client: ClientListItem): CardDoula[] {
	const lines = client.openEngagements ?? [];
	const named = lines.flatMap((line) => (line.doulaNames ?? []).map((name, index) => ({ id: line.doulaIds?.[index] ?? name, name })));
	const once = new Map(named.map((doula) => [doula.id, doula])).values().toArray();
	return once.map(({ id, name }) => {
		const parts = name.trim().split(/\s+/);
		return { id, name, firstName: parts[0]!, lastName: parts.length > 1 ? parts.at(-1)! : '' };
	});
}
