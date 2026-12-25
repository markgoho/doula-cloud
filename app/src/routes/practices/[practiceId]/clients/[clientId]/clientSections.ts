import { dayParts } from '#lib/dayParts.js';
import { defined } from '#lib/defined.js';
import type { IconName } from '#lib/components/atoms/Icon/manifest.js';
import type { RecordFact } from '#lib/components/molecules/RecordFacts.types.js';
import type { ActivityLogList } from '#lib/components/molecules/ActivityLog.types.js';
import type {
	ClientDetail,
	EngagementRequestSummary,
	RecordActivityEntry,
	RecordEngagement
} from '#lib/clientDetail.js';
import { movedWords } from '#lib/clientMergePreview.js';
import { joinList } from '#lib/clientOutcomes.js';
import { callHref, formatAddress, formatPhoneNumber } from '#lib/contactDetails.js';
import {
	formatCalendarDay,
	formatCalendarDayThisYear,
	formatClientSince,
	formatInstantThisYear,
	formatNextVisit,
	weeksAlong
} from '#lib/dates.js';
import { birthOutcomeLabel, engagementStatusText, someBornAlive } from '#lib/engagementDetail.js';
import { kindLabel } from '#lib/engagementRequest.js';
import { formatAmount, lateMoneyWords } from '#lib/invoice.js';
import { personWords } from '#lib/onCall.js';
import { firstName } from '#lib/personName.js';
import { partsIn } from '#lib/zonedTime.js';

export interface CardRow {
	label: string;
	value: string;
}

export interface CareFact {
	label: string;
	icon: IconName;
	value: string;
	tone?: 'attention' | 'overdue';
}

export interface CareDoor {
	label: string;
	section: string;
	icon: IconName;
}

export interface CareCardShape {
	kind: string;
	status: string;
	line?: string;
	due?: { month: string; day: number; datetime: string };
	icon: IconName;
	facts: CareFact[];
	doors: CareDoor[];
}

export function isUnderWay(engagement: RecordEngagement): boolean {
	return engagement.status !== 'completed';
}

function newestFirst(engagements: readonly RecordEngagement[]): RecordEngagement[] {
	return engagements.toSorted((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function currentCare(engagements: readonly RecordEngagement[]): RecordEngagement[] {
	return newestFirst(engagements).filter((piece) => isUnderWay(piece));
}

export function pastCare(engagements: readonly RecordEngagement[]): RecordEngagement[] {
	return newestFirst(engagements).filter((piece) => !isUnderWay(piece));
}

function careLine(piece: RecordEngagement, zone: string, now: Date): string {
	if (piece.birthOutcome === 'live_birth' && piece.pregnancyEndedOn) {
		return [`Born ${formatCalendarDayThisYear(piece.pregnancyEndedOn, zone, now)}`, someBornAlive(piece)].filter(Boolean).join(', ');
	}
	if (piece.birthOutcome === 'loss') {
		return piece.pregnancyEndedOn ? `Pregnancy ended ${formatCalendarDayThisYear(piece.pregnancyEndedOn, zone, now)}` : 'Pregnancy ended';
	}
	if (piece.birthOutcome) return birthOutcomeLabel(piece.birthOutcome);
	if (piece.dueDate) {
		const weeks = weeksAlong(piece.dueDate, zone, now);
		const day = formatCalendarDayThisYear(piece.dueDate, zone, now);
		return weeks === undefined ? `Due ${day}` : `${weeks} weeks, due ${day}`;
	}
	return `Since ${formatInstantThisYear(piece.createdAt, zone, now)}`;
}

function contractFact(piece: RecordEngagement, zone: string): CareFact {
	const contract = piece.contract;
	const fact = (value: string, tone?: CareFact['tone']): CareFact => ({ label: 'Contract', icon: 'signature', value, ...(tone && { tone }) });
	if (!contract) return fact('No Contract yet');
	switch (contract.state) {
		case 'signed': {
			return fact(`Contract signed ${formatInstantThisYear(contract.signedAt, zone)}`);
		}
		case 'sent': {
			return fact(`Contract sent ${formatInstantThisYear(contract.sentAt, zone)}, not signed`);
		}
		case 'voided': {
			return fact(contract.voidedByErasure ? 'Contract voided by erasure' : 'Contract voided');
		}
		default: {
			return fact('Contract not sent', 'attention');
		}
	}
}

export function owedWords(piece: RecordEngagement, zone: string): { value: string; tone?: 'overdue' } | undefined {
	if (piece.owedCents === undefined) return undefined;
	if (piece.owedCents === 0) return { value: 'Nothing owed' };
	const late = lateMoneyWords(piece, formatAmount);
	if (late) return { value: late, tone: 'overdue' };
	const due = piece.owedDueAt ? `, due ${formatInstantThisYear(piece.owedDueAt, zone)}` : ' owed';
	return { value: `${formatAmount(piece.owedCents)}${due}` };
}

/**
What a Client owes across every piece of care, where the pieces alone do not say it (#4600): all that is late, once more than one piece is, and all that is owed, once some of it is late and some is not.
*/
export function owedInAll(detail: Pick<ClientDetail, 'owed' | 'engagements'>): RecordFact[] {
	const { owed, engagements } = detail;
	const late = owed && lateMoneyWords(owed, formatAmount);
	if (!late) return [];
	const latePieces = engagements.filter((piece) => (piece.overdueCents ?? 0) > 0);
	return [
		...(latePieces.length > 1 ? [{ label: 'Late in all', value: late, tone: 'overdue' as const }] : []),
		...(owed.cents > owed.overdueCents ? [{ label: 'Owed in all', value: formatAmount(owed.cents) }] : [])
	];
}

function visitWords(piece: RecordEngagement, zone: string, now: Date): string {
	if (!piece.nextVisitAt) return 'No Visit booked';
	const when = formatNextVisit(piece.nextVisitAt, zone, now);
	return `Visit ${/^(Today|Tomorrow)/.test(when) ? when.charAt(0).toLowerCase() + when.slice(1) : when}`;
}

export function careCard(piece: RecordEngagement, zone: string, options: { isDoulaShown: boolean }, now: Date = new Date()): CareCardShape {
	const isBirthAhead = piece.kind === 'birth' && !piece.birthOutcome && piece.dueDate !== undefined;
	const facts: CareFact[] = [];
	if (options.isDoulaShown) {
		facts.push({ label: 'Doula', icon: 'hand-heart', value: joinList(piece.doulas.map((doula) => doula.name)) || 'No Doula' });
	}
	facts.push({ label: 'Next Visit', icon: 'calendar-blank', value: visitWords(piece, zone, now) }, contractFact(piece, zone));
	const owed = owedWords(piece, zone);
	if (owed) facts.push({ label: 'Owed', icon: 'receipt', ...owed });
	const newMessages = piece.newMessages;
	const doors: CareDoor[] = [
		{ label: newMessages > 0 ? `Messages, ${newMessages} new` : 'Messages', section: 'messages', icon: 'chat-circle' },
		...(piece.kind === 'birth' ? [{ label: 'Birth Plan', section: 'birth-plan', icon: 'clipboard-text' as IconName }] : []),
		{ label: 'Care Plan', section: 'care-plan', icon: 'notebook' }
	];
	let due: CareCardShape['due'];
	if (isBirthAhead) {
		const [year, month, day] = dayParts(piece.dueDate!);
		due = { month: partsIn(new Date(Date.UTC(year, month - 1, day, 12)), 'UTC').month, day: day, datetime: piece.dueDate! };
	}
	return {
		kind: kindLabel(piece.kind),
		status: engagementStatusText(piece.status),
		line: careLine(piece, zone, now),
		due,
		icon: piece.birthOutcome === 'loss' ? 'bookmark-simple' : 'hand-heart',
		facts,
		doors
	};
}

function careSpan(piece: RecordEngagement, zone: string): string {
	const start = formatClientSince(piece.createdAt, zone);
	if (!piece.endedAt) return `From ${start}`;
	const end = formatClientSince(piece.endedAt, zone);
	if (start === end) return end;
	const [startMonth, startYear] = start.split(' ', 2);
	return startYear === end.split(' ', 2)[1] ? `${startMonth} to ${end}` : `${start} to ${end}`;
}

export function pastLine(piece: RecordEngagement, zone: string, options: { isDoulaShown: boolean }): { words: string; owed?: { value: string; tone?: 'overdue' } } {
	const parts = [careSpan(piece, zone)];
	if (piece.birthOutcome === 'loss') parts.push('pregnancy ended');
	if (options.isDoulaShown && piece.doulas.length > 0) parts.push(joinList(piece.doulas.map((doula) => doula.name)));
	const owed = owedWords(piece, zone);
	return { words: parts.join(', '), ...(owed && piece.owedCents! > 0 && { owed }) };
}

function dueOn(dueDate: string, zone: string): CardRow {
	const weeks = weeksAlong(dueDate, zone);
	return { label: 'Due', value: `${formatCalendarDay(dueDate)}${weeks === undefined ? '' : ` (${weeks} weeks)`}` };
}

export function requestRows(request: EngagementRequestSummary, zone: string, readerId: string): CardRow[] {
	const rows: CardRow[] = request.dueDate ? [dueOn(request.dueDate, zone)] : [];
	rows.push({ label: 'Asked by', value: personWords(request.requestedBy, request.requestedByName, readerId, true) });
	if (request.doulaStaffId && request.doulaName) {
		rows.push({ label: 'Doula asked for', value: personWords(request.doulaStaffId, request.doulaName, readerId, true) });
	}
	if (request.state !== 'refused') {
		rows.push({ label: 'Asked', value: formatInstantThisYear(request.requestedAt, zone) });
	}
	if (request.state === 'refused') {
		if (request.decidedByName) {
			rows.push({ label: 'Declined by', value: personWords(request.decidedBy ?? '', request.decidedByName, readerId, true) });
		}
		if (request.reason) rows.push({ label: 'Reason', value: request.reason });
	}
	return rows;
}

const FACT_WORDS: readonly (readonly [keys: readonly string[], words: string])[] = [
	[['givenName'], 'Given name'],
	[['familyName'], 'Family name'],
	[['preferredName'], 'Preferred name'],
	[['dateOfBirth'], 'Date of birth'],
	[['email'], 'Email address'],
	[['phone'], 'Phone number'],
	[['addressLine1', 'addressLine2', 'addressLocality', 'addressRegion', 'addressPostalCode'], 'Address']
];

function touchedFacts(entry: RecordActivityEntry): { added: string[]; removed: string[]; changed: string[] } {
	const changed = entry.changed ?? [];
	const added = entry.added ?? [];
	const removed = entry.removed ?? [];
	const facts = { added: [] as string[], removed: [] as string[], changed: [] as string[] };
	for (const [keys, words] of FACT_WORDS) {
		const touched = keys.filter((key) => changed.includes(key));
		if (touched.length === 0) continue;
		if (added.includes(defined(keys[0]))) facts.added.push(words);
		else if (touched.every((key) => removed.includes(key))) facts.removed.push(words);
		else facts.changed.push(words);
	}
	return facts;
}

function sentenceCase(words: string): string {
	return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

function listLower(words: readonly string[]): string {
	return joinList(words.map((word, index) => (index === 0 ? word : word.toLowerCase())));
}

const QUESTIONS_NAMED = 3;

function questionWords(labels: readonly string[]): string {
	if (labels.length <= QUESTIONS_NAMED) return labels.join(', ');
	return `${labels.slice(0, QUESTIONS_NAMED).join(', ')} and ${labels.length - QUESTIONS_NAMED} more`;
}

function touchedQuestions(entry: RecordActivityEntry): {
	added: readonly string[];
	removed: readonly string[];
	changed: readonly string[];
} {
	const added = entry.addedQuestions ?? [];
	const removed = (entry.removedQuestions ?? []).filter((label) => !added.includes(label));
	return {
		added,
		removed,
		changed: (entry.changedQuestions ?? []).filter((label) => !added.includes(label) && !removed.includes(label))
	};
}

function requestWords(entry: RecordActivityEntry): string {
	const request = entry.request!;
	const kind = kindLabel(request.kind);
	switch (entry.event) {
		case 'request_asked': {
			return `${kind} care asked for`;
		}
		case 'request_approved': {
			return `${kind} care approved`;
		}
		case 'request_refused': {
			return `${kind} care declined${request.reason ? `: ${request.reason}` : ''}`;
		}
		case 'request_withdrawn': {
			return `${kind} request withdrawn`;
		}
		default: {
			return `${kind} care added`;
		}
	}
}

function touchedWords(entry: RecordActivityEntry): string[] {
	const facts = touchedFacts(entry);
	const questions = touchedQuestions(entry);
	const parts: string[] = [];
	if (facts.added.length > 0) parts.push(`${sentenceCase(listLower(facts.added))} added`);
	if (facts.removed.length > 0) parts.push(`${sentenceCase(listLower(facts.removed))} removed`);
	if (facts.changed.length > 0) parts.push(`${sentenceCase(listLower(facts.changed))} changed`);
	if (questions.added.length > 0) parts.push(`Answers added: ${questionWords(questions.added)}`);
	if (questions.removed.length > 0) parts.push(`Answers removed: ${questionWords(questions.removed)}`);
	if (questions.changed.length > 0) parts.push(`Answers changed: ${questionWords(questions.changed)}`);
	return parts;
}

const UNTOUCHED_EVENTS: ReadonlySet<string> = new Set([
	'absorbed',
	'created',
	'erased',
	'note_added',
	'note_changed',
	'note_removed',
	'telehealth_consent_recorded',
	'written_recommendation_recorded'
]);

export function activityFactLists(entry: RecordActivityEntry): ActivityLogList[] | undefined {
	if (entry.unreadable || entry.request || UNTOUCHED_EVENTS.has(entry.event)) return undefined;
	const questions = touchedQuestions(entry);
	const lists = [
		{ items: questions.added, verb: 'added' },
		{ items: questions.removed, verb: 'removed' },
		{ items: questions.changed, verb: 'changed' }
	]
		.filter(({ items }) => items.length > QUESTIONS_NAMED)
		.map(({ items, verb }) => ({ summary: `All ${items.length} answers ${verb}`, items }));
	return lists.length > 0 ? lists : undefined;
}

function joinedWords(entry: RecordActivityEntry): string {
	const parts = ['Joined with another record', ...touchedWords(entry)];
	const moved = entry.moved ? movedWords(entry.moved, { isNamingWithdrawn: true }) : 'None';
	if (moved !== 'None') parts.push(`Moved here: ${moved}`);
	return parts.join('. ');
}

export function activityWords(entry: RecordActivityEntry): string {
	if (entry.event === 'absorbed') return 'Closed as a duplicate when the two records were joined';
	const sentence = (() => {
		if (entry.request) return requestWords(entry);
		switch (entry.event) {
			case 'created': {
				return 'Record added';
			}
			case 'joined': {
				return joinedWords(entry);
			}
			case 'erased': {
				return 'Data erased on request';
			}
			case 'note_added': {
				return 'Note added';
			}
			case 'note_changed': {
				return 'Note changed';
			}
			case 'note_removed': {
				return 'Note removed';
			}
			case 'telehealth_consent_recorded': {
				return 'Telehealth consent added';
			}
			case 'written_recommendation_recorded': {
				return 'Written recommendation added';
			}
			default: {
				if (entry.unreadable) return 'Details changed (erased since)';
				const parts = touchedWords(entry);
				return parts.length > 0 ? parts.join('. ') : 'Details changed';
			}
		}
	})();
	return entry.fromMergedRecord ? `${sentence} (on the record that was closed)` : sentence;
}

export function activityIconFor(entry: RecordActivityEntry): IconName {
	if (entry.request) return 'hand-heart';
	return (
		{
			created: 'identification-card',
			updated: 'pencil-simple',
			joined: 'users',
			absorbed: 'users',
			erased: 'eraser',
			note_added: 'notebook',
			note_changed: 'notebook',
			note_removed: 'notebook',
			telehealth_consent_recorded: 'phone',
			written_recommendation_recorded: 'signature'
		} as Record<string, IconName>
	)[entry.event] ?? 'clock-counter-clockwise';
}

function countGiven(slots: unknown[]): { given: number; total: number } {
	const given = slots.filter(
		(value) => value !== undefined && value !== null && value !== '' && !(Array.isArray(value) && value.length === 0)
	).length;
	return { given, total: slots.length };
}

export function detailsGiven(detail: ClientDetail): { given: number; total: number } {
	return countGiven([
		detail.givenName,
		detail.familyName,
		detail.preferredName,
		detail.dateOfBirth,
		detail.email,
		detail.phone,
		formatAddress(detail)
	]);
}

export function callHrefOf(detail: ClientDetail): string | undefined {
	return detail.erasedAt ? undefined : callHref(detail.phone);
}

export function mapsHref(address: ClientDetail): string | undefined {
	const line = formatAddress(address);
	return line ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(line)}` : undefined;
}

export function mailHref(email: string): string {
	return `mailto:${email}`;
}

export interface ErasedContact {
	name: string;
	email: string;
	emailHref?: string;
	phoneNumber: string;
	phoneHref?: string;
}

/** How to reach a Client, read before an Erasure destroys it, with the
 * words to pass on already in the email. */
export function erasedContact(detail: ClientDetail, notice: string): ErasedContact {
	const words = `subject=${encodeURIComponent('Your request to delete your information')}&body=${encodeURIComponent(notice)}`;
	return {
		name: firstName(detail),
		email: detail.email,
		emailHref: detail.email ? `${mailHref(detail.email)}?${words}` : undefined,
		phoneNumber: formatPhoneNumber(detail.phone),
		phoneHref: callHref(detail.phone)
	};
}
