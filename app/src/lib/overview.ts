import type { IconName } from '#lib/components/atoms/Icon/manifest.js';
import { apiErrorMessage } from './apiErrorMessage.js';
import { loadPracticeContracts, type ContractListItem } from './contract.js';
import { formatCalendarDayThisYear, formatCalendarWeekdayDay, formatScheduledVisit, scheduledVisitParts, weeksAlong } from './dates.js';
import type { NoDoulaItem } from './practiceLanding.js';
import type { PendingRequestItem } from './engagementRequest.js';
import type { ConsultationRequestItem } from './consultationRequest.js';
import type { Fetcher } from './fetcher.js';
import { formatAmount, loadPracticeInvoices, type PracticeInvoice } from './invoice.js';
import { type Roster, type RosterWindow, type UnreachableGap } from './onCall.js';
import { dayIn } from './zonedTime.js';
import type { Offer } from './offer.js';
import type { BackupBirth } from './findBackup.js';
import type { BillingNeeds } from './billingNeeds.js';
import { dateLine, rejectionLine, taskLine } from './billingNeeds.js';
import { addDays } from './dayRange.js';
import { practiceSchedulePath, type ScheduledVisit, type SchedulePage } from './visitSchedule.js';

export type NeedTone = 'neutral' | 'attention' | 'overdue';

interface NeedBase {
	id: string;
	name: string;
	status: string;
	tone: NeedTone;
	/**
	What leads the row: a Client's or Doula's avatar, or a toned icon where no person is the subject.
	*/
	lead: { person: { name: string; id: string } } | { icon: IconName };
	amount?: string;
	/**
	The due day of the birth behind the name, so a panel can say the weeks along.
	*/
	dueDate?: string;
}

export type Need = NeedBase &
	(
		| {
				kind: 'cover';
				engagementId: string;
				window: RosterWindow;
				/**
				The days nobody is on call, as the panel says them; none where no Doula is on the birth.
				*/
				when?: string;
				/**
				The days a Doula could be put on call for: the first stretch nobody holds, or the whole window.
				*/
				hole: { start: string; end: string; gapIds: string[] };
		  }
		| { kind: 'away'; days: { from: string; to: string }; gaps: UnreachableGap[]; births: BackupBirth[] }
		| { kind: 'noDoula'; item: NoDoulaItem }
		| { kind: 'messages'; engagementId: string; clientId: string; newCount: number; lastMessageAt: string }
		| { kind: 'invoice'; invoice: PracticeInvoice }
		| { kind: 'offer'; offer: Offer }
		| { kind: 'request'; request: PendingRequestItem }
		| { kind: 'consultation'; request: ConsultationRequestItem }
		| { kind: 'contract'; contract: ContractListItem }
		| { kind: 'billing'; source: 'task' | 'rejection' | 'date'; key: string; staffId?: string }
		| { kind: 'connect'; isOwner: boolean }
		| { kind: 'invitations'; expired: number }
	);

export interface WaitingMessage {
	engagementId: string;
	clientId: string;
	clientName: string;
	lastMessageAt: string;
	newCount: number;
	dueDate?: string;
}

export interface NeedInputs {
	staffId: string;
	timeZone: string;
	now: Date;
	roster?: Roster;
	noDoula?: readonly NoDoulaItem[];
	messages?: readonly WaitingMessage[];
	invoices?: readonly PracticeInvoice[];
	offers?: readonly Offer[];
	requests?: readonly PendingRequestItem[];
	consultations?: readonly ConsultationRequestItem[];
	contracts?: readonly ContractListItem[];
	billing?: BillingNeeds;
	connect?: { status: string; requirementsDue: readonly string[]; isOwner: boolean };
	expiredInvitations?: number;
}

export function nameOnly(name: string): { firstName: string; lastName: string } {
	const trimmed = name.trim();
	const at = trimmed.lastIndexOf(' ');
	return at === -1 ? { firstName: trimmed, lastName: '' } : { firstName: trimmed.slice(0, at), lastName: trimmed.slice(at + 1) };
}

function plural(count: number, one: string, many: string): string {
	return `${count} ${count === 1 ? one : many}`;
}

function dayWords(day: string, timeZone: string, now: Date): string {
	return formatCalendarWeekdayDay(day, timeZone, now);
}

function span(from: string, to: string, timeZone: string, now: Date): string {
	return from === to ? dayWords(from, timeZone, now) : `${dayWords(from, timeZone, now)} to ${dayWords(to, timeZone, now)}`;
}

function monthName(day: string): string {
	return new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
}

function dayNumber(day: string): number {
	return Number(day.slice(8));
}

/**
The days a time away covers, as a person says them: "January 10 and 11".
*/
export function awayWords(startsAt: string, endsAt: string, timeZone: string): string {
	const from = dayIn(new Date(startsAt), timeZone);
	const to = dayIn(new Date(endsAt), timeZone);
	const month = monthName;
	const number = dayNumber;
	if (from === to) return `${month(from)} ${number(from)}`;
	if (from.slice(0, 7) === to.slice(0, 7)) {
		return to === addDays(from, 1) ? `${month(from)} ${number(from)} and ${number(to)}` : `${month(from)} ${number(from)} to ${number(to)}`;
	}
	return `${month(from)} ${number(from)} to ${month(to)} ${number(to)}`;
}

const LAST_PREGNANCY_WEEK = 42;

/**
The weeks along and the due day, as one short line under a Client's name: "37 weeks, due Jan 4".
*/
export function dueLine(dueDate: string | null | undefined, timeZone: string, now: Date): string | undefined {
	if (!dueDate) return undefined;
	const weeks = weeksAlong(dueDate, timeZone, now);
	const due = formatCalendarDayThisYear(dueDate, timeZone, now);
	return weeks === undefined || weeks > LAST_PREGNANCY_WEEK ? `Due ${due}` : `${plural(weeks, 'week', 'weeks')}, due ${due}`;
}

/**
The stretch a Doula could be put on call for, and how it reads: the recorded times nobody covers that
are in force today or start today, else the first days nobody is on call, else the whole window.
*/
function coverHole(window: RosterWindow, timeZone: string, now: Date): { start: string; end: string; gapIds: string[]; when?: string } {
	const today = dayIn(now, timeZone);
	const out = window.gaps
		.filter((gap) => !gap.coveringStaffName && now < new Date(gap.endsAt) && dayIn(new Date(gap.startsAt), timeZone) <= today)
		.toSorted((a, b) => a.startsAt.localeCompare(b.startsAt));
	if (out.length > 0) {
		const first = out[0]!;
		const last = out.toSorted((a, b) => b.endsAt.localeCompare(a.endsAt))[0]!;
		const endParts = scheduledVisitParts(last.endsAt, timeZone, now);
		const ends = dayIn(new Date(last.endsAt), timeZone) === today ? endParts.clock : `${endParts.day.replace(/,$/, '')} ${endParts.clock}`;
		const startParts = scheduledVisitParts(first.startsAt, timeZone, now);
		const startDay = dayIn(new Date(first.startsAt), timeZone) === today ? 'Tonight' : startParts.day.replace(/,$/, '');
		return {
			start: dayIn(new Date(first.startsAt), timeZone),
			end: dayIn(new Date(new Date(last.endsAt).getTime() - 1), timeZone),
			gapIds: out.map((gap) => gap.id),
			when: new Date(first.startsAt) <= now ? `Until ${ends}` : `${startDay}, ${startParts.clock} to ${ends}`
		};
	}
	const first = window.noDoula ? undefined : window.unstaffedDays[0];
	if (!first) return { ...window.window, gapIds: [] };
	return { ...first, gapIds: [], when: span(first.start, first.end, timeZone, now) };
}

function coverStatus(window: RosterWindow, timeZone: string, now: Date): string {
	if (window.noDoula) return 'No Doula';
	if (window.tonight?.isNobody) return 'Nobody on call tonight';
	const first = window.unstaffedDays[0];
	const last = window.unstaffedDays.at(-1);
	if (!first || !last) return 'Nobody on call';
	return `Nobody on call ${span(first.start, last.end, timeZone, now)}`;
}

function coverUrgency(window: RosterWindow): number {
	if (window.tonight?.isNobody) return 0;
	return window.unstaffedDays[0] ? Date.parse(window.unstaffedDays[0].start) : Number.MAX_SAFE_INTEGER;
}

const MESSAGE_STATUS = (count: number) => plural(count, 'new message', 'new messages');

/**
Everything that needs the reader, most pressing first, each item one thing.
A cover gap or a time away leads, since a birth may be happening; then the
Client who wrote, overdue money, work with no Doula, an Offer, a Request, and
the Contract that waits to be signed.
*/
export function needsFrom(input: NeedInputs): Need[] {
	const { timeZone, now } = input;
	const needs: Need[] = [];
	const noDoulaEngagements = new Set((input.noDoula ?? []).map((item) => item.engagementId));
	const away = input.roster?.doulas.find((doula) => doula.staffId === input.staffId)?.unreachable.filter((gap) => !gap.isCovered) ?? [];
	const awayEngagements = new Set(away.map((gap) => gap.engagementId));

	const awayGroups = new Map<string, UnreachableGap[]>();
	for (const gap of away) {
		const key = `${gap.startsAt}|${gap.endsAt}`;
		awayGroups.set(key, [...(awayGroups.get(key) ?? []), gap]);
	}
	const awaySorted = [...awayGroups].toSorted(([a], [b]) => a.localeCompare(b));
	for (const [key, gaps] of awaySorted) {
		const first = gaps[0]!;
		needs.push({
			kind: 'away',
			id: `away-${key}`,
			name: awayWords(first.startsAt, first.endsAt, timeZone),
			status: 'Away, no backup',
			tone: 'attention',
			lead: { icon: 'calendar-x' },
			days: { from: dayIn(new Date(first.startsAt), timeZone), to: dayIn(new Date(first.endsAt), timeZone) },
			gaps,
			births: gaps.flatMap((gap) => {
				const dueDate = input.roster?.windows.find((window) => window.engagementId === gap.engagementId)?.dueDate;
				if (!dueDate) return [];
				return [
					{
						engagementId: gap.engagementId,
						clientName: gap.clientName,
						dueDate,
						start: dayIn(new Date(gap.startsAt), timeZone),
						end: dayIn(new Date(gap.endsAt), timeZone)
					}
				];
			})
		});
	}

	const windows = (input.roster?.windows ?? [])
		.filter((window) => window.uncovered && !noDoulaEngagements.has(window.engagementId) && !awayEngagements.has(window.engagementId))
		.toSorted((a, b) => coverUrgency(a) - coverUrgency(b));
	for (const window of windows) {
		const hole = coverHole(window, timeZone, now);
		needs.push({
			kind: 'cover',
			id: `cover-${window.engagementId}`,
			name: window.clientName,
			status: coverStatus(window, timeZone, now),
			tone: 'attention',
			lead: { icon: window.noDoula ? 'user-plus' : 'phone-x' },
			dueDate: window.dueDate ?? undefined,
			engagementId: window.engagementId,
			window,
			when: hole.when,
			hole
		});
	}

	const noDoulaItems = input.noDoula ?? [];
	for (const item of noDoulaItems) {
		needs.push({
			kind: 'noDoula',
			id: `nodoula-${item.id}`,
			name: item.clientName,
			status: item.kind === 'postpartum' ? 'No Doula, postpartum' : 'No Doula, birth',
			tone: 'attention',
			lead: { icon: 'user-plus' },
			item
		});
	}

	const messagesOldestFirst = (input.messages ?? []).toSorted((a, b) => Date.parse(a.lastMessageAt) - Date.parse(b.lastMessageAt));
	for (const message of messagesOldestFirst) {
		needs.push({
			kind: 'messages',
			id: `messages-${message.engagementId}`,
			name: message.clientName,
			status: MESSAGE_STATUS(message.newCount),
			tone: 'attention',
			lead: { person: { name: message.clientName, id: message.clientId } },
			dueDate: message.dueDate,
			engagementId: message.engagementId,
			clientId: message.clientId,
			newCount: message.newCount,
			lastMessageAt: message.lastMessageAt
		});
	}

	const overdue = (input.invoices ?? []).filter((item) => item.daysOverdue > 0).toSorted((a, b) => b.daysOverdue - a.daysOverdue);
	for (const invoice of overdue) {
		needs.push({
			kind: 'invoice',
			id: `invoice-${invoice.id}`,
			name: invoice.clientName,
			status: `${plural(invoice.daysOverdue, 'day', 'days')} overdue`,
			tone: 'overdue',
			lead: { person: { name: invoice.clientName, id: invoice.clientId } },
			amount: formatAmount(invoice.amountCents),
			dueDate: invoice.engagementDueDate,
			invoice
		});
	}

	const offers = input.offers ?? [];
	for (const offer of offers) {
		needs.push({
			kind: 'offer',
			id: `offer-${offer.offerId}`,
			name: `${offer.clientFirstInitial}., ${offer.clientArea}`,
			status: 'Offer to answer',
			tone: 'attention',
			lead: { icon: 'hand-heart' },
			amount: offer.amountCents === undefined ? undefined : formatAmount(offer.amountCents),
			offer
		});
	}

	const requests = input.requests ?? [];
	for (const request of requests) {
		needs.push({
			kind: 'request',
			id: `request-${request.requestId}`,
			name: request.clientName,
			status: `Request to start, ${request.kind === 'postpartum' ? 'postpartum' : 'birth'}`,
			tone: 'neutral',
			lead: { icon: 'tray' },
			request
		});
	}

	const consultations = input.consultations ?? [];
	for (const request of consultations) {
		needs.push({
			kind: 'consultation',
			id: `consultation-${request.requestId}`,
			name: request.name,
			status: 'Consultation request',
			tone: 'neutral',
			lead: { icon: 'tray' },
			request
		});
	}

	const contracts = input.contracts ?? [];
	for (const contract of contracts) {
		needs.push({
			kind: 'contract',
			id: `contract-${contract.contractId}`,
			name: contract.clientName,
			status: 'Contract unsigned',
			tone: 'neutral',
			lead: { person: { name: contract.clientName, id: contract.clientId } },
			dueDate: contract.engagementKind === 'birth' && !contract.pregnancyEndedOn ? contract.dueDate : undefined,
			contract
		});
	}

	if (input.billing) {
		for (const task of input.billing.tasks) {
			needs.push({ kind: 'billing', source: 'task', key: task.id, id: `billing-task-${task.id}`, name: task.payerName, status: taskLine(task).replace(`${task.payerName} `, ''), tone: 'neutral', lead: { icon: 'clipboard-text' } });
		}
		for (const rejection of input.billing.rejections) {
			needs.push({ kind: 'billing', source: 'rejection', key: rejection.id, id: `billing-rejection-${rejection.id}`, name: rejection.payerName, status: rejectionLine(rejection).replace(`${rejection.payerName} `, ''), tone: 'attention', lead: { icon: 'clipboard-text' } });
		}
		for (const date of input.billing.dates) {
			needs.push({ kind: 'billing', source: 'date', key: `${date.kind}-${date.staffId}-${date.payerName}`, staffId: date.staffId, id: `billing-date-${date.kind}-${date.staffId}-${date.payerName}`, name: date.doulaName, status: dateLine(date).replace(`${date.doulaName}: `, ''), tone: date.daysLeft < 0 ? 'overdue' : 'attention', lead: { icon: 'clipboard-text' } });
		}
	}

	if (input.connect) {
		needs.push({
			kind: 'connect',
			id: 'connect',
			name: 'Card payments',
			status: input.connect.status === 'not_connected' ? 'Not set up' : `${plural(input.connect.requirementsDue.length, 'detail', 'details')} for Stripe`,
			tone: 'neutral',
			lead: { icon: 'credit-card' },
			isOwner: input.connect.isOwner
		});
	}

	if (input.expiredInvitations) {
		needs.push({
			kind: 'invitations',
			id: 'invitations',
			name: 'Staff invitations',
			status: `${input.expiredInvitations} expired`,
			tone: 'attention',
			lead: { icon: 'identification-card' },
			expired: input.expiredInvitations
		});
	}

	return leadWithEveryKind(needs);
}

/**
How many rows the list shows before "Show more".
*/
export const NEEDS_SHOWN = 8;

const GAP_KINDS = new Set<Need['kind']>(['away', 'cover', 'noDoula']);
const GAPS_LEADING = 3;

const kindGroup = (need: Need): string => (GAP_KINDS.has(need.kind) ? 'gap' : need.kind);

/**
Most pressing first still, but a kind that has many rows, fourteen overdue Invoices say, does not fill
the rows the list shows and bury an unsigned Contract or a request under "Show more". The shown rows
take up to three gaps, then one of each other kind in order of how pressing it is, then a second of
each, and so on; the rest follow in their own order.
*/
export function leadWithEveryKind(needs: readonly Need[]): Need[] {
	const seen = new Map<string, number>();
	const ranked = needs.map((need, index) => {
		const group = kindGroup(need);
		const place = seen.get(group) ?? 0;
		seen.set(group, place + 1);
		return { index, round: group === 'gap' ? Math.floor(place / GAPS_LEADING) : place };
	});
	const leading = ranked.toSorted((a, b) => a.round - b.round || a.index - b.index).slice(0, NEEDS_SHOWN);
	const taken = new Set(leading.map((each) => each.index));
	return [...needs.filter((_, index) => taken.has(index)), ...needs.filter((_, index) => !taken.has(index))];
}

export interface OverviewVisit {
	visitId: string;
	engagementId: string;
	clientName: string;
	staffName: string;
	when: string;
}

export function visitRows(visits: readonly ScheduledVisit[], timeZone: string, now: Date, limit: number): OverviewVisit[] {
	return visits.slice(0, limit).map((visit) => ({
		visitId: visit.visitId,
		engagementId: visit.engagementId,
		clientName: visit.clientName,
		staffName: visit.staffName,
		when: formatScheduledVisit(visit.scheduledAt, timeZone, now).replace(',', '')
	}));
}

export async function loadOverdueInvoices(fetcher: Fetcher, practiceId: string): Promise<PracticeInvoice[]> {
	const page = await loadPracticeInvoices(fetcher, practiceId, undefined, 'overdue');
	return page.items;
}

export async function loadUnsignedContracts(fetcher: Fetcher, practiceId: string): Promise<ContractListItem[]> {
	const page = await loadPracticeContracts(fetcher, practiceId, { view: 'sent', order: '', isMine: false, doula: '' });
	return page.items;
}

const NEXT_VISIT_DAYS = 7;

export async function loadNextVisits(
	fetcher: Fetcher,
	practiceId: string,
	timeZone: string,
	now: Date,
	staffId: string | undefined
): Promise<ScheduledVisit[]> {
	const today = dayIn(now, timeZone);
	const path = practiceSchedulePath(practiceId, { month: today.slice(0, 7), from: today, to: addDays(today, NEXT_VISIT_DAYS - 1), timeZone, staffId });
	const response = await fetcher(path);
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	const page: SchedulePage = await response.json();
	return page.items;
}
