import type { IconName } from '#lib/components/atoms/Icon/manifest.js';
import type { ActivityLogList } from '#lib/components/molecules/ActivityLog.svelte';
import type {
	ClientDetail,
	EngagementRequestSummary,
	RecordActivityEntry,
	RecordEngagement
} from '#lib/clientDetail.js';
import { movedWords } from '#lib/clientMergePreview.js';
import { joinList } from '#lib/clientOutcomes.js';
import { callHref, formatAddress } from '#lib/contactDetails.js';
import {
	formatCalendarDay,
	formatClientSince,
	formatInstant,
	formatInstantThisYear,
	formatPostpartum,
	weeksAlong
} from '#lib/dates.js';
import { birthOutcomeLabel, carePhaseWords, engagementStatusText } from '#lib/engagementDetail.js';
import { kindLabel, kindsBirthFirst } from '#lib/engagementRequest.js';
import { formatAmount } from '#lib/invoice.js';
import { personWords } from '#lib/onCall.js';
export interface FactCell {
	lines: string[];
	badge?: string;
	note?: string;
}

export interface HeaderFacts {
	care: FactCell & { label: 'Care' | 'Record' };
	doula?: FactCell;
	owed?: FactCell;
	since?: string;
}

export interface CardRow {
	label: string;
	value: string;
	badge?: { label: string; variant: 'error' | 'warning' };
}

const lower = (kind: string) => kindLabel(kind).toLowerCase();

export function isUnderWay(engagement: RecordEngagement): boolean {
	return engagement.status !== 'completed';
}

export function orderedCare(engagements: readonly RecordEngagement[]): RecordEngagement[] {
	const newestFirst = engagements.toSorted((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
	return [...newestFirst.filter((piece) => isUnderWay(piece)), ...newestFirst.filter((piece) => !isUnderWay(piece))];
}

function daysOverdue(days: number): string {
	return `${days} ${days === 1 ? 'day' : 'days'} overdue`;
}

function careCell(detail: ClientDetail): FactCell {
	const underWay = orderedCare(detail.engagements).filter((piece) => isUnderWay(piece));
	if (underWay.length > 0) {
		return { lines: underWay.map((piece) => `${kindLabel(piece.kind)}, ${engagementStatusText(piece.status)}`) };
	}
	const waiting = detail.requests?.waiting ?? [];
	if (waiting.length > 0) {
		const kinds = kindsBirthFirst(waiting.map((request) => request.kind)).map((kind, index) =>
			index === 0 ? kindLabel(kind) : lower(kind)
		);
		return { lines: [`${joinList(kinds)} asked for`] };
	}
	return { lines: [detail.engagements.length === 0 ? 'No care yet' : 'No care under way'] };
}

function doulaNames(piece: RecordEngagement): string {
	return joinList((piece.doulas ?? []).map((doula) => doula.name)) || 'No Doula yet';
}

function doulaCell(detail: ClientDetail): FactCell | undefined {
	const underWay = orderedCare(detail.engagements).filter((piece) => isUnderWay(piece));
	if (underWay.length === 0) return undefined;
	return {
		lines:
			underWay.length === 1
				? [doulaNames(underWay[0]!)]
				: underWay.map((piece) => `${kindLabel(piece.kind)}: ${doulaNames(piece)}`)
	};
}

function owedWhose(detail: ClientDetail, zone: string): string | undefined {
	const owing = detail.engagements.filter((piece) => (piece.owedCents ?? 0) > 0);
	if (owing.every((piece) => isUnderWay(piece))) return undefined;
	if (owing.length > 1) return `across ${owing.length} pieces of care`;
	const only = owing[0]!;
	const endedOfKind = detail.engagements.filter((piece) => piece.kind === only.kind && !isUnderWay(piece));
	const day = endedOfKind.length > 1 && only.endedAt ? ` ${formatInstant(only.endedAt, zone)}` : '';
	return `on the ${lower(only.kind)} care that ended${day}`;
}

function owedCell(detail: ClientDetail, zone: string): FactCell | undefined {
	if (!detail.owed || detail.engagements.length === 0) return undefined;
	const { cents, oldestOverdueDays } = detail.owed;
	if (cents === 0) return { lines: ['Nothing owed'] };
	return {
		lines: [formatAmount(cents)],
		badge: oldestOverdueDays > 0 ? daysOverdue(oldestOverdueDays) : undefined,
		note: owedWhose(detail, zone)
	};
}

export function headerFacts(detail: ClientDetail, zone: string, options: { showDoula: boolean }): HeaderFacts {
	const since = detail.createdAt ? formatClientSince(detail.createdAt, zone) : undefined;
	if (detail.erasedAt) {
		return { care: { label: 'Record', lines: [`Erased ${formatInstant(detail.erasedAt, zone)}`] }, since };
	}
	return {
		care: { label: 'Care', ...careCell(detail) },
		doula: options.showDoula ? doulaCell(detail) : undefined,
		owed: owedCell(detail, zone),
		since
	};
}

function wholeMonths(from: string, to: string): number {
	const start = new Date(from);
	const end = new Date(to);
	const months = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth();
	return end.getUTCDate() < start.getUTCDate() ? months - 1 : months;
}

function gapWords(months: number): string {
	if (months >= 24) return `about ${Math.round(months / 12)} years`;
	return `${months} ${months === 1 ? 'month' : 'months'}`;
}

const COUNT_WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

function lead(piece: RecordEngagement): string {
	const kind = kindLabel(piece.kind);
	return isUnderWay(piece) ? `${kind} care is ${carePhaseWords(piece.status)}` : `${kind} care has ended`;
}

function endedWords(piece: RecordEngagement, newest: RecordEngagement): string {
	if (!piece.endedAt) return `${lower(piece.kind)} ended`;
	const gap = wholeMonths(piece.endedAt, newest.createdAt);
	return gap >= 1 ? `${lower(piece.kind)} ended ${gapWords(gap)} earlier` : `${lower(piece.kind)} ended just before`;
}

export function careStateLine(engagements: readonly RecordEngagement[]): string | undefined {
	const pieces = orderedCare(engagements);
	const [newest, previous] = pieces;
	if (!newest) return undefined;
	if (!previous) return undefined;
	if (pieces.length > 2) {
		const before = pieces.slice(1).map((piece) => endedWords(piece, newest));
		const count = COUNT_WORDS[before.length] ?? String(before.length);
		return `${lead(newest)}. ${count} pieces of care before it: ${before.join(', ')}.`;
	}
	const gap = previous.endedAt ? wholeMonths(previous.endedAt, newest.createdAt) : 0;
	if (previous.endedAt && !isUnderWay(previous) && gap >= 1) {
		return `${lead(newest)}. The ${lower(previous.kind)} care before it ended ${gapWords(gap)} earlier.`;
	}
	return `${lead(newest)}, following the ${lower(previous.kind)} care.`;
}

export function pieceStrip(piece: RecordEngagement, zone: string) {
	if (isUnderWay(piece)) {
		return {
			hue: 'accent' as const,
			icon: 'hand-heart' as IconName,
			status: engagementStatusText(piece.status),
			day: `since ${formatInstant(piece.createdAt, zone)}`
		};
	}
	return {
		hue: 'neutral' as const,
		icon: (piece.birthOutcome === 'loss' ? 'bookmark-simple' : 'check') as IconName,
		status: 'Ended',
		day: piece.endedAt ? formatInstant(piece.endedAt, zone) : undefined
	};
}

function contractRow(piece: RecordEngagement, zone: string): CardRow {
	const contract = piece.contract;
	if (!contract) return { label: 'Contract', value: 'No Contract yet' };
	if (contract.state === 'signed') {
		return { label: 'Contract', value: `Signed ${formatInstant(contract.signedAt, zone)}` };
	}
	if (contract.state === 'sent') {
		return { label: 'Contract', value: `Sent ${formatInstantThisYear(contract.sentAt, zone)}, not signed` };
	}
	if (contract.state === 'voided') {
		return { label: 'Contract', value: contract.voidedByErasure ? 'Voided by erasure' : 'Voided' };
	}
	return { label: 'Contract', value: 'Drafted, not sent', badge: { label: 'Needs sending', variant: 'warning' } };
}

function dueRow(piece: RecordEngagement, zone: string): CardRow | undefined {
	if (piece.birthOutcome === 'live_birth' && piece.pregnancyEndedOn) {
		const day = formatCalendarDay(piece.pregnancyEndedOn);
		return { label: 'Born', value: isUnderWay(piece) ? `${day} (${formatPostpartum(piece.pregnancyEndedOn, zone)})` : day };
	}
	if (piece.birthOutcome || !piece.dueDate) return undefined;
	return dueOn(piece.dueDate, zone);
}

function dueOn(dueDate: string, zone: string): CardRow {
	const weeks = weeksAlong(dueDate, zone);
	return { label: 'Due', value: `${formatCalendarDay(dueDate)}${weeks === undefined ? '' : ` (${weeks} weeks)`}` };
}

function outcomeRow(piece: RecordEngagement): CardRow | undefined {
	if (!piece.birthOutcome || piece.birthOutcome === 'live_birth') return undefined;
	const day = piece.pregnancyEndedOn ? `, ${formatCalendarDay(piece.pregnancyEndedOn)}` : '';
	return { label: 'Birth outcome', value: `${birthOutcomeLabel(piece.birthOutcome)}${day}` };
}

function owesRow(piece: RecordEngagement, zone: string): CardRow | undefined {
	if (piece.owedCents === undefined) return undefined;
	if (piece.owedCents === 0) return { label: 'Owed', value: 'Nothing owed' };
	if ((piece.overdueCents ?? 0) > 0 && piece.oldestOverdueDays) {
		return {
			label: 'Owed',
			value: formatAmount(piece.owedCents),
			badge: { label: daysOverdue(piece.oldestOverdueDays), variant: 'error' }
		};
	}
	const due = piece.owedDueAt ? `, due ${formatInstantThisYear(piece.owedDueAt, zone)}` : '';
	return { label: 'Owed', value: `${formatAmount(piece.owedCents)}${due}` };
}

export function cardRows(piece: RecordEngagement, zone: string, options: { showDoula: boolean }): CardRow[] {
	const doulas = joinList((piece.doulas ?? []).map((doula) => doula.name)) || 'No Doula yet';
	return [
		dueRow(piece, zone),
		outcomeRow(piece),
		options.showDoula ? { label: 'Doula', value: doulas } : undefined,
		contractRow(piece, zone),
		owesRow(piece, zone)
	].filter((row): row is CardRow => row !== undefined);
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
			rows.push({ label: 'Refused by', value: personWords(request.decidedBy ?? '', request.decidedByName, readerId, true) });
		}
		if (request.reason) rows.push({ label: 'Reason', value: request.reason });
	}
	return rows;
}

export function hasOverdue(detail: ClientDetail): boolean {
	return detail.engagements.some((piece) => (piece.overdueCents ?? 0) > 0);
}

export function hasUnsentContract(detail: ClientDetail): boolean {
	return detail.engagements.some((piece) => piece.contract?.state === 'draft');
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
		if (added.includes(keys[0]!)) facts.added.push(words);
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
			return `${kind} work asked for`;
		}
		case 'request_approved': {
			return `${kind} work approved`;
		}
		case 'request_refused': {
			return `${kind} work refused${request.reason ? `: ${request.reason}` : ''}`;
		}
		case 'request_withdrawn': {
			return `${kind} request withdrawn`;
		}
		default: {
			return `${kind} work started`;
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
	'note_removed'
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
			note_removed: 'notebook'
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

export function questionsGiven(detail: ClientDetail): { given: number; total: number } {
	return countGiven(
		detail.resolvedFields.filter((field) => field.type !== 'section_header' && !field.note).map((field) => field.value)
	);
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

export { isOffline } from '#lib/readWords.js';
