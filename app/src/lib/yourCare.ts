/**
 * The Client's "Your care" page (#2007, #3513): what needs her, what comes
 * next, how to reach her Doula, and then the rest, each as a name, a status
 * or a value and never a sentence (Voice rule 10).
 *
 * The facts come from `portal.Detail` (api/internal/portal/detail.go),
 * which reads one line from each owning package rather than the whole
 * document, so the hub carries no Contract prose, no Birth Plan answers
 * and no page of Messages.
 *
 * Every word is fixed for every Client (ADR-0005): it says what the record
 * holds and nothing it does not. A voided Contract reads the Contract
 * page's own notice there, and nothing promises a Visit nobody has booked
 * (CB-G5). No due date, week count or phase is drawn after a loss: the
 * BFF leaves the due date out, and this module asks for none.
 */

import { contractStatusLabel, engagementStatusLabel } from './clientRegister.js';
import { moreHoursWords } from './addedHours.js';
import { usedWords, type PortalHours } from './hours.js';
import { formatVisitClock, type PlannedVisit, formatInstantThisYear, formatPortalVisit } from './dates.js';
import { addDays } from './dayRange.js';
import { formatMoney } from './money.js';
import { inReadingOrder, type PortalVisit } from './portalVisits.js';
import { dayIn } from './zonedTime.js';
import type { ContractsClientGlance, Message, PlansClientGlance, PortalDoula, PortalSupportAccess } from './bff.generated.js';
import type { IconName } from '#lib/components/atoms/Icon/manifest.js';
import type { RecordFact } from '#lib/components/molecules/RecordFacts.types.js';

export type ContractGlance = ContractsClientGlance;
export type BirthPlanGlance = PlansClientGlance;
export type LastMessage = Message;

export const NEEDS_HEADING = 'Needs you';
export const NEXT_VISIT_HEADING = 'Next visit';
export const MESSAGES_HEADING = 'Messages';
const PRACTICE_HEADING = 'Practice';

/**
The heading over the people on her care, and over the way to reach them.
Where nobody is on it, what is left is the thread with the Practice. A person
the care is shared with (ADR-0083) reads about somebody else's Doulas.
*/
export function doulasHeading(doulas: readonly PortalDoula[], access?: PortalSupportAccess): string {
	if (doulas.length === 0) return access?.seesMessages === false ? PRACTICE_HEADING : MESSAGES_HEADING;
	if (access) return doulas.length === 1 ? 'Doula' : 'Doulas';
	return doulas.length === 1 ? 'Your doula' : 'Your doulas';
}
export const VISITS_HEADING = 'Visits';
export const HOURS_HEADING = 'Your hours';
export const SHARED_HOURS_HEADING = 'Hours';
export const PAST_VISITS_HEADING = 'Past visits';

/**
The soonest Visit still to come, the one "Next visit" names.
*/
export function nextVisit(items: PortalVisit[]): PortalVisit | undefined {
	return inReadingOrder(items).find((each) => !each.hasHappened);
}

/**
Every Visit but the next one, in reading order: the ones after it, then the
ones that have happened.
*/
export function otherVisits(items: PortalVisit[]): PortalVisit[] {
	const next = nextVisit(items);
	return inReadingOrder(items).filter((each) => each !== next);
}

type UsedVisit = PortalHours['visits'][number];

/**
The Visits, with one that used hours as having happened: its length can be
recorded before its planned end.
*/
export function withUsedAsPast(items: PortalVisit[], used: readonly UsedVisit[]): PortalVisit[] {
	const usedIds = new Set(used.map((visit) => visit.visitId));
	return items.map((visit) => (usedIds.has(visit.visitId) ? { ...visit, hasHappened: true } : visit));
}

/**
One line of the list of Visits: the hours it used, where it used any, then
when, then who.
*/
export interface VisitRow {
	visitId: string;
	length?: string;
	when: string;
	at?: string;
	/**
	Empty where the Doula was taken off a Visit still to come (#2596).
	*/
	doulaName: string;
	doulaPicture?: string;
}

/**
Every Visit but the next one, with the length of each that used hours. A
Visit that used hours and is not among `items`, since it was given with no
time booked, takes its place by date once the pages read reach that far.
*/
export function visitRows(items: PortalVisit[], used: readonly UsedVisit[], hasMore: boolean, timeZone: string): VisitRow[] {
	const lengths = new Map(used.map((visit) => [visit.visitId, usedWords(visit.minutes, visit.kind)]));
	const listed = new Set(items.map((visit) => visit.visitId));
	const timeOf = (at?: string) => (at ? Date.parse(at) : -Infinity);
	const reached = hasMore ? timeOf(items.at(-1)?.scheduledAt) : -Infinity;
	const others = otherVisits(items);
	const toRow = (visit: PortalVisit): VisitRow => ({
		visitId: visit.visitId,
		length: lengths.get(visit.visitId),
		when: formatPortalVisit(visit, visit.hasHappened, timeZone),
		at: visit.scheduledAt,
		doulaName: visit.doulaName,
		doulaPicture: visit.doulaPicture
	});
	const unlisted = used
		.filter((visit) => !listed.has(visit.visitId) && timeOf(visit.at) >= reached)
		.map((visit): VisitRow => ({
			visitId: visit.visitId,
			length: lengths.get(visit.visitId),
			when: visit.at ? formatPortalVisit({ scheduledAt: visit.at }, true, timeZone) : 'No date',
			at: visit.at,
			doulaName: visit.doulaName,
			doulaPicture: visit.doulaPicture
		}));
	const past = [...others.filter((visit) => visit.hasHappened).map((visit) => toRow(visit)), ...unlisted];
	past.sort((a, b) => (timeOf(a.at) === timeOf(b.at) ? 0 : (timeOf(a.at) > timeOf(b.at) ? -1 : 1)));
	return [...others.filter((visit) => !visit.hasHappened).map((visit) => toRow(visit)), ...past];
}

/**
A scheduled Visit's day and clock in the Practice's zone: "Today, 5:30pm",
"Tomorrow, 9:00am", then "Sat Dec 19, 11:00am".
*/
export function visitWhen(visit: PlannedVisit, timeZone: string, now: Date = new Date()): string {
	const at = new Date(visit.scheduledAt);
	const day = dayIn(at, timeZone);
	if (day === dayIn(now, timeZone)) return `Today, ${formatVisitClock(visit, timeZone)}`;
	if (day === addDays(dayIn(now, timeZone), 1)) {
		return `Tomorrow, ${formatVisitClock(visit, timeZone)}`;
	}
	return formatPortalVisit(visit, false, timeZone);
}

/**
One thing that is waiting on her: the card's icon, the status it reads
under, what it is, and the move that settles it.
*/
export interface Need {
	kind: 'contract' | 'hours' | 'invoice';
	icon: IconName;
	status: string;
	title?: string;
	figure?: string;
	figureNote?: string;
	actionLabel: string;
}

/**
What waits on her, in the order she would settle it: a Contract to sign,
hours to agree to, then money to pay. Nothing at all when nothing does, so a Client who owes
and has to sign nothing meets no card.
*/
export function whatNeedsYou(
	contract: ContractGlance | undefined,
	openInvoiceCount: number,
	totalToPayCents: number,
	currency = 'usd'
): Need[] {
	const needs: Need[] = [];
	const isToSign = contract !== undefined && contract.status !== 'signed' && contract.status !== 'voided';
	if (isToSign) {
		needs.push({
			kind: 'contract',
			icon: 'signature',
			status: contractStatusLabel(contract.status),
			title: 'Contract',
			actionLabel: 'Read and sign your contract'
		});
	}
	const waiting = contract?.waitingHours;
	if (waiting) {
		needs.push({
			kind: 'hours',
			icon: 'clock',
			status: 'To agree to',
			title: moreHoursWords(waiting),
			figure: waiting.amountCents === undefined ? undefined : formatMoney(waiting.amountCents, currency),
			actionLabel: 'Read and agree'
		});
	}
	if (openInvoiceCount > 0) {
		const amount = formatMoney(totalToPayCents, currency);
		needs.push(
			openInvoiceCount === 1
				? { kind: 'invoice', icon: 'receipt', status: 'To pay', figure: amount, actionLabel: 'Pay this invoice' }
				: {
						kind: 'invoice',
						icon: 'receipt',
						status: 'To pay',
						figure: amount,
						figureNote: `${openInvoiceCount} invoices`,
						actionLabel: 'See your invoices'
					}
		);
	}
	return needs;
}

interface GlanceInput {
	contract?: ContractGlance;
	birthPlan?: BirthPlanGlance;
	offersBirthPlan: boolean;
	totalToPayCents: number;
	paidBy?: string;
	/**
	The reader is a person the care is shared with, so money is no place of theirs.
	*/
	isShared?: boolean;
	timeZone: string;
	hrefs: { contract: string; birthPlan: string; invoices: string };
	now?: Date;
}

/**
The rest of her care in one list, each a place she can open with its state:
her Contract once it has reached her, her Birth plan where one is offered,
her Invoices, and who pays for her care where that is confirmed. A Contract
waiting for her signature is a need above, not a line here.
*/
export function careFacts(input: GlanceInput): RecordFact[] {
	const { contract, birthPlan, offersBirthPlan, totalToPayCents, paidBy, isShared = false, timeZone, hrefs, now = new Date() } = input;
	const facts: RecordFact[] = [];
	if (contract?.status === 'signed') {
		const signed = contract.signedAt ? `, signed ${formatInstantThisYear(contract.signedAt, timeZone, now)}` : ', signed';
		facts.push({ label: 'Contract', icon: 'signature', value: `Contract${signed}`, href: hrefs.contract });
	} else if (contract?.status === 'voided') {
		facts.push({ label: 'Contract', icon: 'signature', value: 'Contract, no longer active', href: hrefs.contract });
	}
	if (offersBirthPlan) {
		const state = birthPlan?.acknowledgedAt
			? `Birth plan, read ${formatInstantThisYear(birthPlan.acknowledgedAt, timeZone, now)}`
			: (birthPlan
				? 'Birth plan, ready to read'
				: 'No birth plan yet');
		facts.push({ label: 'Birth plan', icon: 'file-text', value: state, href: hrefs.birthPlan });
	}
	if (isShared) return facts;
	facts.push({
		label: 'Invoices',
		icon: 'receipt',
		value: totalToPayCents > 0 ? 'Invoices' : 'Invoices, nothing to pay',
		href: hrefs.invoices
	});
	if (paidBy) facts.push({ label: 'Paid by', icon: 'hand-coins', value: `Paid by ${paidBy}` });
	return facts;
}

/**
"Care ended" once care has ended: the register's one label for a
`completed` Engagement (#2217), true for every Client after a loss
included (ADR-0015).
*/
export function careEndedLabel(hasCareEnded: boolean): string | undefined {
	return hasCareEnded ? engagementStatusLabel('completed') : undefined;
}

/**
The person to reach: the Doula coming next, else whoever wrote last, else
the Practice. Only a person is given a hue; the Practice is a
neutral mark.
*/
export interface Contact {
	name: string;
	isPerson: boolean;
	/*
	 * The version of the person's picture, from the read that names them: the
	 * next Visit, or the Message they sent.
	 */
	picture?: string;
	preview?: string;
	when?: string;
}

function wordsOf(last: LastMessage): string {
	return last.body || last.attachmentFilename || '';
}

/**
Who wrote a Message on the Client's side: the Client, or the person the care
is shared with. `readerId` is that person's id when that is who is reading.
*/
function speakerOf(last: LastMessage, readerId: string | undefined): string {
	return last.senderType === 'client' && last.supportPersonId === readerId ? 'You' : last.senderName;
}

/**
The last thing said in the thread, under the name of whoever said it, for a
card that names several people: "Priya Raman: See you Saturday.".
*/
export function lastSaid(
	last: LastMessage | undefined,
	timeZone: string,
	now: Date,
	readerId?: string
): { words: string; when: string } | undefined {
	const words = last ? wordsOf(last) : '';
	if (!last || !words) return undefined;
	return { words: `${speakerOf(last, readerId)}: ${words}`, when: formatInstantThisYear(last.createdAt, timeZone, now) };
}

/**
Who her message goes to, and the last thing said in the thread: her own
words as "You, ..." and a file by its name.
*/
export function contactOf(
	next: PortalVisit | undefined,
	last: LastMessage | undefined,
	practiceName: string,
	timeZone: string,
	now: Date,
	readerId?: string
): Contact {
	const fromStaff = last && last.senderType !== 'client' ? last.senderName : undefined;
	const person = next?.doulaName || fromStaff;
	const said = last ? wordsOf(last) : '';
	return {
		name: person || practiceName,
		isPerson: Boolean(person),
		picture: next?.doulaName ? next.doulaPicture : (fromStaff ? last?.senderPicture : undefined),
		preview: said ? (last!.senderType === 'client' ? `${speakerOf(last!, readerId)}: ${said}` : said) : undefined,
		when: last ? formatInstantThisYear(last.createdAt, timeZone, now) : undefined
	};
}
