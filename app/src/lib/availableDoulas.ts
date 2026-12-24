import { apiErrorMessage } from '#lib/apiErrorMessage.js';
import { readRoute, routePath } from '#lib/bffRoute.js';
import { daysIn } from '#lib/dayRange.js';
import { formatScheduledVisit } from '#lib/dates.js';
import { attachDoula } from '#lib/engagementDetail.js';
import type { Fetcher } from '#lib/fetcher.js';
import { createOffer, type NewOffer } from '#lib/offer.js';
import {
	loadEngagementOnCall,
	rosterSearch,
	saveGap,
	type EngagementOnCall,
	type Roster
} from '#lib/onCall.js';
import type { BarSegment } from '#lib/onCallBar.js';
import { gapDays, type OnCallClock } from '#lib/onCallClock.js';
import type { GapCover } from '#lib/onCallGap.js';
import { draftOf, saveOnCallDays } from '#lib/onCallDays.js';
import { loadStaff, type StaffSummary } from '#lib/staff.js';

/**
 * The days of one birth that nobody is on call for, and the birth they
 * belong to: what a drawer of available Doulas is opened for.
 */
export interface HoleTarget {
	practiceId: string;
	clock: OnCallClock;
	engagementId: string;
	clientName: string;
	dueDate?: string;
	start: string;
	end: string;
	kind: 'nobody' | 'away';
	gapIds: string[];
}

export function holeTarget(
	practiceId: string,
	clock: OnCallClock,
	birth: { engagementId: string; clientName: string; dueDate?: string },
	segment: Pick<BarSegment, 'kind' | 'start' | 'end' | 'gapIds'>
): HoleTarget {
	return {
		practiceId,
		clock,
		engagementId: birth.engagementId,
		clientName: birth.clientName,
		dueDate: birth.dueDate,
		start: segment.start,
		end: segment.end,
		kind: segment.kind === 'away' ? 'away' : 'nobody',
		gapIds: segment.gapIds
	};
}

export interface AvailableDoula {
	staffId: string;
	name: string;
	/**
	What is true of her over these days, as a short fact: free, or how many other births.
	*/
	why: string;
	/**
	A contractor is offered the work and decides; an employee is put on call.
	*/
	isContractor: boolean;
	/**
	Already on this birth, so the act names them as the cover on the recorded time.
	*/
	isOnBirth?: boolean;
}

const isOverlapping = (from: string, to: string, start: string, end: string) => from <= end && to >= start;

/**
 * Who could take these days, from facts the reads already hold: the Practice's
 * Doulas, and an unfiltered roster over the same days, which says which births
 * each is on call for in them. A Doula on call for this birth in those days is
 * not offered it again, and one away without a backup in those days is not offered at all.
 */
export function availableDoulas(staff: readonly StaffSummary[], roster: Roster, target: HoleTarget): AvailableDoula[] {
	const onThisBirth = new Set(
		roster.windows.find((row) => row.engagementId === target.engagementId)?.onCall.map((doula) => doula.staffId)
	);
	const away = new Set(
		roster.doulas
			.filter((doula) =>
				doula.unreachable.some((gap) => {
					const days = gapDays(gap, target.clock);
					return !gap.isCovered && isOverlapping(target.start, target.end, days.start, days.end);
				})
			)
			.map((doula) => doula.staffId)
	);
	const days = daysIn({ from: target.start, to: target.end });
	const others = (staffId: string) =>
		roster.windows.filter(
			(row) =>
				row.engagementId !== target.engagementId &&
				row.onCall.some((doula) => doula.staffId === staffId && doula.days.some(({ start, end }) => isOverlapping(target.start, target.end, start, end)))
		).length;
	return staff
		.filter((member) => member.roles.includes('doula') && !onThisBirth.has(member.staffId) && !away.has(member.staffId))
		.map((member) => {
			const isContractor = member.employmentType === 'contractor';
			const count = others(member.staffId);
			let why = 'Contractor';
			if (!isContractor) {
				if (count > 0) why = `${count} other ${count === 1 ? 'birth' : 'births'}`;
				else if (days === 1) why = 'Free that day';
				else why = days === 2 ? 'Free both days' : `Free all ${days} days`;
			}
			return { staffId: member.staffId, name: member.name, why, isContractor, count };
		})
		.toSorted((a, b) => Number(a.isContractor) - Number(b.isContractor) || a.count - b.count || a.name.localeCompare(b.name))
		.map(({ staffId, name, why, isContractor }) => ({ staffId, name, why, isContractor }));
}

/**
The reads a drawer opens on: the Practice's Staff and a roster over the target's days, no narrowing.
*/
export async function loadAvailableDoulas(fetcher: Fetcher, target: HoleTarget): Promise<AvailableDoula[]> {
	const rosterPath = routePath(
		'GET /api/practices/{practiceId}/on-call',
		{ practiceId: target.practiceId },
		rosterSearch({ from: target.start, to: target.end })
	);
	const [staff, rosterResponse] = await Promise.all([loadStaff(fetcher, target.practiceId), fetcher(rosterPath)]);
	if (!rosterResponse.ok) throw new Error(await apiErrorMessage(rosterResponse));
	return availableDoulas(staff.members, await readRoute('GET /api/practices/{practiceId}/on-call', rosterResponse), target);
}

/**
 * The rows for one gap, the same on the birth's page, the Overview and On call:
 * the Doulas already on the birth first, where a recorded time can name one as
 * its cover, then whoever else is available.
 */
export function gapDoulas(onCall: EngagementOnCall, cover: GapCover, available: readonly AvailableDoula[]): AvailableDoula[] {
	const outIds = new Set(cover.gaps.map((gap) => gap.staffId));
	const onBirth =
		cover.gaps.length === 0
			? []
			: onCall.doulas
					.filter((doula) => !outIds.has(doula.staffId))
					.toSorted((a, b) => a.otherBirthsTonight - b.otherBirthsTonight)
					.map((doula): AvailableDoula => {
						const count = doula.otherBirthsTonight;
						return {
							staffId: doula.staffId,
							name: doula.name,
							why: count === 0 ? 'On this birth already' : `On this birth, ${count} other ${count === 1 ? 'birth' : 'births'} today`,
							isContractor: false,
							isOnBirth: true
						};
					});
	const attached = new Set(onCall.doulas.map((doula) => doula.staffId));
	return [...onBirth, ...available.filter((doula) => !attached.has(doula.staffId) || doula.isContractor)];
}

/**
Does the row's act for a gap, and says what was done.
*/
export async function coverGap(fetcher: Fetcher, target: HoleTarget, cover: GapCover, doula: AvailableDoula): Promise<string> {
	if (!doula.isOnBirth) {
		await putOnCall(fetcher, target, doula.staffId);
		return `${doula.name} is on call.`;
	}
	for (const gap of cover.gaps) {
		await saveGap(
			fetcher,
			target.practiceId,
			target.engagementId,
			{ staffId: gap.staffId, startsAt: gap.startsAt, endsAt: gap.endsAt, reason: gap.reason, coveringStaffId: doula.staffId },
			gap.id
		);
	}
	const last = cover.gaps.at(-1)!;
	return `${doula.name} covers for ${last.staffName} until ${formatScheduledVisit(last.endsAt, target.clock.timeZone, new Date())}.`;
}

/**
 * Puts a Doula on call for the target's days: on the birth if she is not
 * yet, on call for those days beside any already held, and, where she covers a time away, named
 * as the cover on it. Each write is the same one the Engagement page makes,
 * and each is safe to send again, so a press after a refusal finishes the
 * work rather than repeating it.
 */
export async function putOnCall(fetcher: Fetcher, target: HoleTarget, staffId: string): Promise<void> {
	const { practiceId, engagementId } = target;
	await attachDoula(fetcher, { practiceId, engagementId }, staffId, { isForOnCall: true });
	const panel = await loadEngagementOnCall(fetcher, practiceId, engagementId);
	const stretches = panel.doulas.find((doula) => doula.staffId === staffId)?.stretches ?? [];
	const isHeld = draftOf({ staffId, name: '', stretches }).stretches.some(({ from, to }) => from <= target.start && (to === '' || to >= target.end));
	if (!isHeld) {
		await saveOnCallDays(fetcher, target, [{ staffId, stretches: [...stretches, { from: target.start, to: target.end }] }]);
	}
	const named = panel.gaps.filter((each) => target.gapIds.includes(each.id));
	for (const gap of named) {
		await saveGap(
			fetcher,
			practiceId,
			engagementId,
			{
				staffId: gap.staffId,
				startsAt: gap.startsAt,
				endsAt: gap.endsAt,
				reason: gap.reason,
				coveringStaffId: staffId
			},
			gap.id
		);
	}
}

export interface OfferDetails {
	feeCents: number;
	area?: string;
	words?: string;
}

/**
The facts an Offer copies from a birth, which are the Client's initial and the due date.
*/
export function offerFacts(
	birth: { clientName: string; dueDate?: string },
	details: OfferDetails
): Omit<NewOffer, 'staffId' | 'email'> | undefined {
	if (!birth.dueDate) return undefined;
	return {
		amountCents: details.feeCents,
		terms: details.words,
		clientFirstInitial: birth.clientName.trim().slice(0, 1).toUpperCase(),
		clientArea: details.area?.trim() ?? '',
		dueDate: birth.dueDate
	};
}

/**
Offers the work to a contractor already at the Practice, or to an address.
*/
export async function sendOffer(
	fetcher: Fetcher,
	target: Pick<HoleTarget, 'practiceId' | 'engagementId' | 'clientName' | 'dueDate'>,
	to: { staffId: string } | { email: string },
	details: OfferDetails
): Promise<void> {
	const facts = offerFacts(target, details);
	if (!facts) throw new Error('This birth has no due date, so an Offer cannot be made for it.');
	await createOffer(fetcher, target.practiceId, target.engagementId, { ...to, ...facts, getsWork: 'first_yes' });
}

/**
A fee typed in dollars, as cents, or nothing where it is blank, not a number or not above zero.
*/
export function feeCentsOf(typed: string): number | undefined {
	if (typed.trim() === '') return undefined;
	const dollars = Number(typed);
	return Number.isFinite(dollars) && dollars > 0 ? Math.round(dollars * 100) : undefined;
}

/**
What an Offer says of the days it asks for.
*/
export const coverWords = (span: string) => `Cover ${span}`;
