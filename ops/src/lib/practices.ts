import type { RecordFact } from '$ui/molecules/RecordFacts.types.js';
import { answer, type Outcome } from './act.ts';
import type { DeletionStanding, PracticeDeletion, PracticePage, PracticeRow } from './bff.generated.ts';
import { cursorQuery, routeRequest } from './bffRoute.ts';
import { credits } from './foundingGrant.ts';
import { newYorkDay } from './dates.ts';
import { dormantFacts, readDormantPractices, type DormantPractice } from './dormantPractices.ts';

export type { DeletionStanding, PracticePage, PracticeRow } from './bff.generated.ts';

export type PracticeList = 'live' | 'deleted';

type Fetch = typeof fetch;

function owners(row: PracticeRow): RecordFact[] {
	if (row.owners.length === 0) return [{ label: 'Owner', value: 'No Owner' }];
	return row.owners.map((owner) => ({
		label: 'Owner',
		avatar: { name: owner.name },
		value: `${owner.name}, ${owner.email}`
	}));
}

function stripeConnect({ stripeConnect: connect }: PracticeRow): string {
	if (!connect.connected) return 'Not connected to Stripe';
	const parts = [`Card payments ${connect.cardPayments}, payouts ${connect.payouts}`];
	if (connect.requirementsDue.length > 0) parts.push(`Still due: ${connect.requirementsDue.join(', ')}`);
	if (connect.updatedAt) parts.push(`Updated ${newYorkDay(connect.updatedAt)}`);
	return parts.join('. ');
}

function foundingGrant({ foundingGrant: grant }: PracticeRow): string {
	if (!grant) return 'Not given';
	if (!grant.givenBy) return `${credits(grant.credits)}, given on ${newYorkDay(grant.givenAt)}, before ops recorded who gave it`;
	return `${credits(grant.credits)}, given by ${grant.givenBy} on ${newYorkDay(grant.givenAt)}`;
}

function deletion(d: PracticeDeletion): string {
	switch (d.standing) {
		case 'deleted': {
			return d.deletedAt ? `Deleted ${newYorkDay(d.deletedAt)}` : 'Deleted';
		}
		case 'finalize_overdue': {
			return `Asked for ${newYorkDay(d.requestedAt)}. Overdue: was due to finalize ${newYorkDay(d.finalizesAt)}`;
		}
		case 'pending_deletion': {
			return `Asked for ${newYorkDay(d.requestedAt)}. Finalizes ${newYorkDay(d.finalizesAt)}`;
		}
	}
}

// A Practice's name, with the mark every ops list gives one made for testing.
export function practiceLabel(practice: { name: string; forTesting: boolean }): string {
	return practice.forTesting ? `${practice.name} (for testing)` : practice.name;
}

export type PracticeNeed = { label: string; variant: 'warning' | 'error' | 'accent' };

// What asks the operator to look: a Practice with none of these is not shown a pill.
export function practiceNeeds(row: PracticeRow): PracticeNeed[] {
	const needs: PracticeNeed[] = [];
	if (row.deletion) {
		needs.push({ label: 'Deletion asked for', variant: row.deletion.standing === 'finalize_overdue' ? 'error' : 'warning' });
	}
	if (row.openFeedback > 0) needs.push({ label: `${row.openFeedback} open Feedback`, variant: 'accent' });
	return needs;
}

export function practiceOwnerLine(row: PracticeRow): string {
	const first = row.owners.at(0);
	if (!first) return 'No Owner';
	const others = row.owners.length - 1;
	return others === 0 ? first.name : `${first.name} and ${others} more`;
}

export function staffLabel(count: number): string {
	return count === 1 ? '1 Staff member' : `${count} Staff`;
}

function engagementsLabel(count: number): string {
	if (count === 0) return 'No Engagements started';
	return count === 1 ? '1 Engagement started' : `${count} Engagements started`;
}

function feedbackLabel(count: number): string {
	return count === 0 ? 'No open Feedback' : `${count} open Feedback`;
}

// What a row says under the name: who to call, how many are in it, and, quietly and the same way on every row, that it is for testing.
export function practiceRowStatus(row: PracticeRow): string {
	const parts = [practiceOwnerLine(row), staffLabel(row.staffCount)];
	if (row.forTesting) parts.push('For testing');
	return parts.join(', ');
}

export function practiceBadge(row: PracticeRow): { label: string; variant: PracticeNeed['variant'] } | undefined {
	return practiceNeeds(row)[0];
}

export type PracticeFact = RecordFact;

const DELETION_TONES: Record<DeletionStanding, 'attention' | 'overdue' | undefined> = {
	pending_deletion: 'attention',
	finalize_overdue: 'overdue',
	deleted: undefined
};

// What a Practice's panel states. A fact that says nothing (no Deletion asked for, no Source recorded) is not drawn.
export function practiceFacts(row: PracticeRow): PracticeFact[] {
	const facts: PracticeFact[] = [
		{ label: 'Signed up', value: newYorkDay(row.signedUpAt) },
		...owners(row),
		{ label: 'Staff', icon: 'users', value: staffLabel(row.staffCount) },
		{
			label: 'Stripe Connect',
			icon: 'credit-card',
			value: stripeConnect(row),
			tone: row.stripeConnect.requirementsDue.length > 0 ? 'attention' : undefined
		},
		{ label: 'Credits held', icon: 'coins', value: credits(row.creditsHeld) },
		{ label: 'Engagements started', icon: 'handshake', value: engagementsLabel(row.engagementsStarted) },
		{ label: 'Founding grant', value: foundingGrant(row) },
		...(row.deletion
			? [{ label: 'Deletion', icon: 'calendar-x' as const, value: deletion(row.deletion), tone: DELETION_TONES[row.deletion.standing] }]
			: []),
		...(row.source ? [{ label: 'Source', value: row.source }] : []),
		{
			label: 'Open Feedback',
			icon: 'chat-circle',
			value: feedbackLabel(row.openFeedback),
			tone: row.openFeedback > 0 ? 'attention' : undefined
		}
	];
	return facts;
}

export async function readPractices(
	list: PracticeList,
	cursor: string | undefined,
	fetcher: Fetch = fetch
): Promise<Outcome<PracticePage>> {
	const route = list === 'deleted' ? 'GET /api/practices/deleted' : 'GET /api/practices';
	const [path, init] = routeRequest(route);
	return answer(route, await fetcher(path + cursorQuery(cursor), init));
}

export type PracticeListKind = PracticeList | 'dormant';

export type PracticeListing = {
	id: string;
	name: string;
	status: string;
	badge?: { label: string; variant: PracticeNeed['variant'] };
	facts: PracticeFact[];
	/**
	The live Practice, whose acts the panel draws. A deleted or dormant one has none here.
	*/
	live?: PracticeRow;
};

function mapPage<From, To>(outcome: Outcome<PracticePageOf<From>>, toListing: (row: From) => To): Outcome<PracticePageOf<To>> {
	if (outcome.kind !== 'ok') return outcome;
	return { kind: 'ok', value: { ...outcome.value, items: outcome.value.items.map((row) => toListing(row)) } };
}

type PracticePageOf<Item> = { items: Item[]; nextCursor?: string; hasMore: boolean };

function practiceListing(row: PracticeRow, kind: PracticeList): PracticeListing {
	return {
		id: row.id,
		name: row.name,
		status: practiceRowStatus(row),
		badge: practiceBadge(row),
		facts: practiceFacts(row),
		live: kind === 'live' ? row : undefined
	};
}

function dormantListing(row: DormantPractice): PracticeListing {
	return {
		id: row.id,
		name: row.name,
		status: row.forTesting ? `${credits(row.balance)}, For testing` : credits(row.balance),
		facts: dormantFacts(row)
	};
}

export async function readPracticeListings(
	kind: PracticeListKind,
	cursor: string | undefined,
	fetcher: Fetch
): Promise<Outcome<PracticePageOf<PracticeListing>>> {
	if (kind === 'dormant') return mapPage(await readDormantPractices(cursor, fetcher), dormantListing);
	return mapPage(await readPractices(kind, cursor, fetcher), (row) => practiceListing(row, kind));
}
