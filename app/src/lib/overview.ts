import type { IconName } from '#lib/components/atoms/Icon/manifest.js';
import { loadPracticeContracts, type ContractListItem } from './contract.js';
import { formatCalendarDayNear, formatCalendarWeekdayDay, formatInstant, formatPlannedVisit, weeksAlong } from './dates.js';
import type { FamilyPickWaiting, NoDoulaItem } from './practiceLanding.js';
import type { PendingRequestItem } from './engagementRequest.js';
import type { ConsultationRequestItem } from './consultationRequest.js';
import type { Fetcher } from './fetcher.js';
import { formatAmount, loadPracticeInvoices, type PracticeInvoice } from './invoice.js';
import { type Roster, type RosterWindow, type UnreachableGap } from './onCall.js';
import { gapDays, type OnCallClock } from './onCallClock.js';
import type { NonEmpty } from './nonEmpty.js';
import { dayIn } from './zonedTime.js';
import type { OncallWindow } from './bff.generated.js';
import { cantDoTitle, type CantdoRequest } from './cantDo.js';
import type { Offer } from './offer.js';
import type { BackupBirth } from './findBackup.js';
import type { BillingNeeds } from './billingNeeds.js';
import { chargeLine, chargeName, checkLine, dateLine, dateName, rejectionLine, taskLine } from './billingNeeds.js';
import { addDays } from './dayRange.js';
import { loadPracticeSchedule, type ScheduledVisit } from './visitSchedule.js';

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
		| { kind: 'covering'; engagementId: string }
		| { kind: 'cantDo'; request: CantdoRequest }
		| {
				kind: 'cover';
				engagementId: string;
				window: RosterWindow;
				noDoula?: NoDoulaItem;
		  }
		| { kind: 'away'; days: { from: string; to: string }; gaps: UnreachableGap[]; births: BackupBirth[] }
		| { kind: 'noDoula'; item: NoDoulaItem }
		| { kind: 'familyPick'; pick: FamilyPickWaiting }
		| { kind: 'messages'; engagementId: string; clientId: string; newCount: number; lastMessageAt: string }
		| { kind: 'invoice'; invoice: PracticeInvoice }
		| { kind: 'offer'; offer: Offer }
		| { kind: 'request'; request: PendingRequestItem }
		| { kind: 'consultation'; request: ConsultationRequestItem }
		| { kind: 'contract'; contract: ContractListItem }
		| { kind: 'billing'; source: 'task' | 'rejection' | 'date' | 'check' | 'charge'; key: string; staffId?: string }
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
	clock: OnCallClock;
	now: Date;
	roster?: Roster;
	noDoula?: readonly NoDoulaItem[];
	familyPicks?: readonly FamilyPickWaiting[];
	cantDo?: readonly CantdoRequest[];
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
The on-call days a time away covers, as a person says them: "January 10 and 11".
*/
export function awayWords({ start: from, end: to }: OncallWindow): string {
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
export function dueLine(dueDate: string | undefined, timeZone: string, now: Date): string | undefined {
	if (!dueDate) return undefined;
	const weeks = weeksAlong(dueDate, timeZone, now);
	const due = formatCalendarDayNear(dueDate, timeZone, now);
	return weeks === undefined || weeks > LAST_PREGNANCY_WEEK ? `Due ${due}` : `${plural(weeks, 'week', 'weeks')}, due ${due}`;
}

/**
What left the care with no Doula, as its row says it after "No Doula".
*/
export const NO_DOULA_REASONS: Record<NoDoulaItem['reason'], string> = {
	not_offered: 'not offered',
	declined: 'Offer declined',
	offer_expired: 'Offer expired',
	offer_withdrawn: 'Offer withdrawn',
	taken_off: 'Doula removed',
	staff_removed: 'Staff member removed',
	login_deleted: 'login deleted',
	care_reopened: 'care reopened'
};

/**
The same reason with who and when, for the row's panel. Reopened care and care
nobody was asked about say no time: the one the item carries is not theirs.
*/
export function noDoulaFact({ reason, name, at }: NoDoulaItem, timeZone: string): string {
	const when = formatInstant(at, timeZone);
	return {
		not_offered: 'Not offered to a Doula',
		declined: `${name} declined, ${when}`,
		offer_expired: `Offer to ${name} expired, ${when}`,
		offer_withdrawn: `Offer to ${name} withdrawn, ${when}`,
		taken_off: `${name} was removed, ${when}`,
		staff_removed: `${name} was removed from the Practice, ${when}`,
		login_deleted: `Login deleted, ${when}`,
		care_reopened: 'Care reopened'
	}[reason];
}

function coverStatus(window: RosterWindow, noDoula: NoDoulaItem | undefined, timeZone: string, now: Date): string {
	if (noDoula) return `No Doula, ${NO_DOULA_REASONS[noDoula.reason]}`;
	if (window.noDoula) return 'No Doula';
	if (window.tonight?.isNobody) return 'Nobody on call tonight';
	const first = window.unstaffedDays.at(0);
	const last = window.unstaffedDays.at(-1);
	if (!first || !last) return 'Nobody on call';
	return `Nobody on call ${span(first.start, last.end, timeZone, now)}`;
}

function coverUrgency(window: RosterWindow): number {
	if (window.tonight?.isNobody) return 0;
	return window.unstaffedDays[0] ? Date.parse(window.unstaffedDays[0].start) : Number.MAX_SAFE_INTEGER;
}

const PICK_ORDER: readonly FamilyPickWaiting['state'][] = ['day_passed', 'not_available', 'picked'];

function pickStatus(pick: FamilyPickWaiting, timeZone: string, now: Date): string {
	if (pick.state === 'day_passed') return `Nobody booked by ${formatCalendarDayNear(pick.familyDecidesBy, timeZone, now)}`;
	const doula = pick.doulaName ?? 'Doula';
	return pick.state === 'picked' ? `Picked ${doula}` : `${doula} not available`;
}

const MESSAGE_STATUS = (count: number) => plural(count, 'new message', 'new messages');

/**
Everything that needs the reader, most pressing first, each item one thing.
A birth the reader covers tonight leads, then a cover gap or a time away, since a birth may be happening; then work
with no Doula, the family's pick of a Doula, the Client who wrote, overdue money, an Offer, a Request, and
the Contract that waits to be signed.
*/
export function needsFrom(input: NeedInputs): Need[] {
	const { clock, now } = input;
	const { timeZone } = clock;
	const needs: Need[] = [];
	const pickEngagements = new Set((input.familyPicks ?? []).map((pick) => pick.engagementId));
	const noDoula = new Map((input.noDoula ?? []).filter((item) => !pickEngagements.has(item.engagementId)).map((item) => [item.engagementId, item]));
	const away = input.roster?.doulas.find((doula) => doula.staffId === input.staffId)?.unreachable.filter((gap) => !gap.isCovered) ?? [];
	const awayEngagements = new Set(away.map((gap) => gap.engagementId));

	const rosterWindows = input.roster?.windows ?? [];
	for (const window of rosterWindows) {
		const mine = window.tonight?.holders.find((holder) => holder.staffId === input.staffId);
		if (!mine?.coveringFor) continue;
		needs.push({
			kind: 'covering',
			id: `covering-${window.engagementId}`,
			name: window.clientName,
			status: `Covering tonight, for ${mine.coveringFor}`,
			tone: 'neutral',
			lead: { icon: 'phone-call' },
			dueDate: window.dueDate,
			engagementId: window.engagementId
		});
	}

	const askedToStop = input.cantDo ?? [];
	for (const request of askedToStop) {
		needs.push({
			kind: 'cantDo',
			id: `cantdo-${request.id}`,
			name: request.clientName,
			status: cantDoTitle(request),
			tone: 'attention',
			lead: { icon: 'warning' },
			dueDate: request.dueDate,
			request
		});
	}

	const awayGroups = new Map<string, NonEmpty<UnreachableGap>>();
	for (const gap of away) {
		const key = `${gap.startsAt}|${gap.endsAt}`;
		const sameTime = awayGroups.get(key);
		awayGroups.set(key, sameTime ? [...sameTime, gap] : [gap]);
	}
	const awaySorted = [...awayGroups].toSorted(([a], [b]) => a.localeCompare(b));
	for (const [key, gaps] of awaySorted) {
		const days = gapDays(gaps[0], clock);
		needs.push({
			kind: 'away',
			id: `away-${key}`,
			name: awayWords(days),
			status: 'Away, no backup',
			tone: 'attention',
			lead: { icon: 'calendar-x' },
			days: { from: days.start, to: days.end },
			gaps,
			births: gaps.flatMap((gap) => {
				const dueDate = input.roster?.windows.find((window) => window.engagementId === gap.engagementId)?.dueDate;
				if (!dueDate) return [];
				return [
					{
						engagementId: gap.engagementId,
						clientName: gap.clientName,
						dueDate,
						...gapDays(gap, clock)
					}
				];
			})
		});
	}

	const windows = (input.roster?.windows ?? [])
		.filter((window) => window.uncovered && !(window.noDoula && pickEngagements.has(window.engagementId)) && !awayEngagements.has(window.engagementId))
		.toSorted((a, b) => coverUrgency(a) - coverUrgency(b));
	for (const window of windows) {
		const item = noDoula.get(window.engagementId);
		noDoula.delete(window.engagementId);
		needs.push({
			kind: 'cover',
			id: `cover-${window.engagementId}`,
			name: window.clientName,
			status: coverStatus(window, item, timeZone, now),
			tone: 'attention',
			lead: { icon: window.noDoula ? 'user-plus' : 'phone-x' },
			dueDate: window.dueDate ?? undefined,
			engagementId: window.engagementId,
			window,
			noDoula: item
		});
	}

	for (const item of noDoula.values()) {
		needs.push({
			kind: 'noDoula',
			id: `nodoula-${item.engagementId}`,
			name: item.clientName,
			status: `No Doula, ${item.kind}, ${NO_DOULA_REASONS[item.reason]}`,
			tone: 'attention',
			lead: { icon: 'user-plus' },
			item
		});
	}

	const picks = (input.familyPicks ?? []).toSorted((a, b) => PICK_ORDER.indexOf(a.state) - PICK_ORDER.indexOf(b.state));
	for (const pick of picks) {
		needs.push({
			kind: 'familyPick',
			id: `pick-${pick.engagementId}`,
			name: pick.clientName,
			status: pickStatus(pick, timeZone, now),
			tone: 'attention',
			lead: { icon: 'hand-heart' },
			dueDate: pick.dueDate,
			pick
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
		if (request.repliedAt) continue;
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
		for (const charge of input.billing.charges) {
			const name = chargeName(charge);
			needs.push({ kind: 'billing', source: 'charge', key: name, id: `billing-charge-${name}`, name, status: chargeLine(charge), tone: 'attention', lead: { icon: 'clipboard-text' } });
		}
		for (const check of input.billing.checks) {
			needs.push({ kind: 'billing', source: 'check', key: check.engagementId, id: `billing-check-${check.id}`, name: check.clientName, status: checkLine(check), tone: 'attention', lead: { icon: 'clipboard-text' } });
		}
		for (const date of input.billing.dates) {
			needs.push({ kind: 'billing', source: 'date', key: `${date.kind}-${date.staffId}-${date.payerName}`, staffId: date.staffId || undefined, id: `billing-date-${date.kind}-${date.staffId}-${date.payerName}`, name: dateName(date), status: dateLine(date), tone: date.daysLeft < 0 ? 'overdue' : 'attention', lead: { icon: 'clipboard-text' } });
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

	if (input.expiredInvitations !== undefined && input.expiredInvitations > 0) {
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

const GAP_KINDS = new Set<Need['kind']>(['cantDo', 'away', 'cover', 'noDoula']);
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
	clientId: string;
	clientName: string;
	staffName: string;
	when: string;
}

export function visitRows(visits: readonly ScheduledVisit[], timeZone: string, now: Date, limit: number): OverviewVisit[] {
	return visits.slice(0, limit).map((visit) => ({
		visitId: visit.visitId,
		engagementId: visit.engagementId,
		clientId: visit.clientId,
		clientName: visit.clientName,
		staffName: visit.staffName,
		when: formatPlannedVisit(visit, timeZone, now).replace(',', '')
	}));
}

export async function loadOverdueInvoices(fetcher: Fetcher, practiceId: string): Promise<PracticeInvoice[]> {
	const page = await loadPracticeInvoices(fetcher, practiceId, undefined, 'overdue');
	return page.items;
}

export async function loadUnsignedContracts(fetcher: Fetcher, practiceId: string, isMine = false): Promise<ContractListItem[]> {
	const page = await loadPracticeContracts(fetcher, practiceId, { view: 'sent', order: '', isMine, doula: '' });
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
	const page = await loadPracticeSchedule(fetcher, practiceId, {
		range: today.slice(0, 7),
		from: today,
		to: addDays(today, NEXT_VISIT_DAYS - 1),
		timeZone,
		staffId
	});
	return page.items;
}
