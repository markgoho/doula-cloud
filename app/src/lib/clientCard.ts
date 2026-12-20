import type { Attention, CareGroup, ClientListItem, OpenEngagement } from './client.js';
import type { IconName } from './components/atoms/Icon/manifest.js';
import { dueParts } from './client.js';
import { formatCalendarDayNear, formatNextVisit, weeksAlong } from './dates.js';
import { formatMoney } from './money.js';
import type { NonEmpty } from './nonEmpty.js';
import { YOU } from './roles.js';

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
	clients: NonEmpty<ClientListItem>;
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
	icon: IconName;
}

const STATUSES: Record<Attention, Status> = {
	gap: { label: 'Nobody on call', variant: 'warning', icon: 'phone-x' },
	'no-doula': { label: 'No Doula', variant: 'warning', icon: 'user-plus' },
	reply: { label: 'New message', variant: 'warning', icon: 'chat-circle' },
	request: { label: 'Request waiting', variant: 'accent', icon: 'tray' },
	overdue: { label: 'Overdue', variant: 'error', icon: 'receipt' },
	unsigned: { label: 'Contract unsigned', variant: 'warning', icon: 'signature' }
};

function dollars(cents: number): string {
	return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: cents % 100 === 0 ? 0 : 2 }).format(cents / 100);
}

/**
 * What needs someone on a Client, as the line the card draws: its words, its
 * icon, and whether it is late money (red) or the rest (orange). Late money
 * names the Invoice that is latest: its amount and its days.
 */
export function statusOf(attention: Attention | undefined, client?: ClientListItem): Status | undefined {
	if (!attention) return undefined;
	const status = STATUSES[attention];
	if (attention !== 'overdue') return status;
	const late = (client?.openEngagements ?? []).filter((line) => (line.daysOverdue ?? 0) > 0 && line.invoiceAmountCents !== undefined);
	const latest = late.toSorted((a, b) => b.daysOverdue! - a.daysOverdue!).at(0);
	if (!latest) return status;
	const days = latest.daysOverdue!;
	return { ...status, label: `${dollars(latest.invoiceAmountCents!)}, ${days} ${days === 1 ? 'day' : 'days'} overdue` };
}

/**
 * What a Client owes, as "$750 owed", where it is not already said as late
 * money. Absent for a contractor Doula, who is never told money.
 */
export function owedLine(client: ClientListItem): string | undefined {
	const owedCents = client.owedCents ?? 0;
	if (owedCents === 0 || client.attention === 'overdue') return undefined;
	return `${dollars(owedCents)} owed`;
}

/**
 * A contractor Doula's own fee for this Client, as the labeled fact the card
 * draws. The BFF sends `feeCents` only to the contractor it belongs to, so
 * this is absent for everyone else.
 */
export function feeFact(client: ClientListItem): { label: string; value: string; icon: IconName } | undefined {
	const lines = client.openEngagements ?? [];
	const line = primaryLine(lines.filter((candidate) => candidate.feeCents !== undefined));
	return line ? { label: 'Your fee', value: formatMoney(line.feeCents!, 'USD'), icon: 'coins' } : undefined;
}

function primaryLine(lines: readonly OpenEngagement[]): OpenEngagement | undefined {
	return lines.find((line) => line.kind === 'birth' && !line.pregnancyEndedOn && Boolean(line.dueDate)) ?? lines.find((line) => line.pregnancyEndedOn) ?? lines[0];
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
	return undefined;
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
 * rollup gives them. The reader, given as `ownId`, is 'You' and comes first,
 * as everywhere else her own name would be said back to her.
 */
export function cardDoulas(client: ClientListItem, ownId?: string): CardDoula[] {
	const lines = client.openEngagements ?? [];
	const named = lines.flatMap((line) => (line.doulaNames ?? []).map((name, index) => ({ id: line.doulaIds?.[index] ?? name, name })));
	const once = new Map(named.map((doula) => [doula.id, doula])).values().toArray();
	const doulas = once.map(({ id, name }) => {
		const parts = name.trim().split(/\s+/);
		return { id, name: ownId && id === ownId ? YOU : name, firstName: parts.slice(0, 1).join(''), lastName: parts.length > 1 ? parts.at(-1)! : '' };
	});
	return [...doulas.filter((doula) => doula.id === ownId), ...doulas.filter((doula) => doula.id !== ownId)];
}
