import type { Message, Visit, VisitPlace, VisitType } from './bff.generated.js';
import { bodyOf, heldMessage, unsentState, type UnsentWrite } from './unsentWrites.svelte.js';

/*
 * What a list from the service looks like with what this device has not sent yet
 * laid over it (#1933).
 */

/**
`unsent` where some of it is not sent yet, and whether the person has to settle it.
*/
export type ShownVisit = Visit & { unsent?: 'waiting' | 'unsettled' };

const markOf = (write: UnsentWrite, before?: ShownVisit['unsent']): ShownVisit['unsent'] => {
	if (write.sent) return before;
	return before === 'unsettled' || write.problem ? 'unsettled' : 'waiting';
};

const text = (value: unknown) => (typeof value === 'string' ? value : undefined);

function withWrite(visit: ShownVisit, write: UnsentWrite): ShownVisit {
	const body = bodyOf(write);
	const unsent = markOf(write, visit.unsent);
	switch (write.kind) {
		case 'notes': {
			return { ...visit, unsent, notes: text(body.notes) };
		}
		case 'timing': {
			return {
				...visit,
				unsent,
				...('startedAt' in body && { startedAt: text(body.startedAt) }),
				...('durationMinutes' in body && {
					durationMinutes: typeof body.durationMinutes === 'number' ? body.durationMinutes : undefined
				})
			};
		}
		case 'type': {
			return { ...visit, unsent, type: body.type as VisitType };
		}
		case 'place': {
			return { ...visit, unsent, place: body.place as VisitPlace };
		}
		default: {
			return { ...visit, unsent, scheduledAt: text(body.scheduledAt), scheduledEndAt: text(body.scheduledEndAt) };
		}
	}
}

function addedVisit(write: UnsentWrite): ShownVisit {
	const body = bodyOf(write);
	const { writer } = unsentState;
	const staffId = text(body.staffId) ?? writer?.staffId ?? '';
	return {
		visitId: write.sent ? (write.sent.answer as { visitId: string }).visitId : write.visitId!,
		staffId,
		staffName: staffId === writer?.staffId ? writer.name : '',
		createdAt: write.at,
		scheduledAt: text(body.scheduledAt),
		scheduledEndAt: text(body.scheduledEndAt),
		type: 'prenatal',
		isOffEngagement: false,
		unsent: markOf(write)
	};
}

/**
The length this device holds for a Visit, while the hours it counts for don't have it yet.
*/
export function heldLength(visitId: string): { minutes: number; unsent: ShownVisit['unsent'] } | undefined {
	const write = unsentState.writes.findLast((each) => each.visitId === visitId && each.kind === 'timing' && typeof bodyOf(each).durationMinutes === 'number');
	return write && { minutes: Number(bodyOf(write).durationMinutes), unsent: markOf(write) };
}

export interface VisitRuns {
	upcoming: readonly Visit[];
	earlier: readonly Visit[];
}

const LAST = '9999';
const startOf = (visit: Visit) => visit.scheduledAt ?? LAST;
const bySoonest = (first: Visit, second: Visit) => startOf(first).localeCompare(startOf(second));

/**
A piece of care's Visits, those to come and those before now, with what is not sent
yet of them in its place.
*/
export function visitsWithUnsent(
	engagementId: string,
	runs: VisitRuns,
	now: Date = new Date()
): { upcoming: ShownVisit[]; earlier: ShownVisit[] } {
	const writes = unsentState.writes.filter((write) => write.engagementId === engagementId && write.kind !== 'message');
	const changed = (visit: ShownVisit) => {
		let shown = visit;
		for (const write of writes) if (write.kind !== 'visit' && write.visitId === visit.visitId) shown = withWrite(shown, write);
		return shown;
	};
	const movedIds = new Set(writes.filter((write) => write.kind === 'schedule').map((write) => write.visitId));
	const isToCome = (visit: Visit) => visit.scheduledAt === undefined || Date.parse(visit.scheduledAt) >= now.getTime();
	const upcoming = runs.upcoming.map((visit) => changed(visit));
	const earlier = runs.earlier.map((visit) => changed(visit));
	const listed = new Set([...upcoming, ...earlier].map((visit) => visit.visitId));
	const added = writes
		.filter((write) => write.kind === 'visit')
		.map((write) => addedVisit(write))
		.filter((visit) => !listed.has(visit.visitId))
		.map((visit) => changed(visit));
	if (added.length === 0 && movedIds.size === 0) return { upcoming, earlier };
	const isStaying = (visit: ShownVisit) => !movedIds.has(visit.visitId);
	const placed = [...added, ...[...upcoming, ...earlier].filter((visit) => !isStaying(visit))];
	return {
		upcoming: [...upcoming.filter((visit) => isStaying(visit)), ...placed.filter((visit) => isToCome(visit))].toSorted(bySoonest),
		earlier: [...earlier.filter((visit) => isStaying(visit)), ...placed.filter((visit) => !isToCome(visit))].toSorted((first, second) => bySoonest(second, first))
	};
}

/**
A thread, oldest first, with the Messages not sent yet at its end.
*/
export function messagesWithUnsent(engagementId: string, items: readonly Message[]): Message[] {
	const listed = new Set(items.map((message) => message.messageId));
	const written = unsentState.writes
		.filter((write) => write.engagementId === engagementId && write.kind === 'message')
		.map((write) => (write.sent ? (write.sent.answer as Message) : heldMessage(write)));
	return [...items, ...written.filter((message) => !listed.has(message.messageId))];
}
