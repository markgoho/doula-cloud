import { refusal, type Outcome } from './act.ts';
import { credits } from './foundingGrant.ts';
import { newYorkDay } from './dates.ts';

type Instant = string;

/**
 * A Practice's deletion standing as the server reads it at the request's
 * instant (00172's practice_standing_at). An active Practice carries no
 * deletion at all, so it is not one of these. finalize_overdue is a
 * deletion still pending after its finalize date: nothing retries it on
 * its own, so this list is where it shows.
 */
export type DeletionStanding = 'pending_deletion' | 'finalize_overdue' | 'deleted';

/**
 * A request always carries both its dates, and only a deleted one a
 * deletion date.
 */
export type Deletion =
	| { standing: 'pending_deletion' | 'finalize_overdue'; requestedAt: Instant; finalizesAt: Instant; deletedAt: null }
	| { standing: 'deleted'; requestedAt: Instant; finalizesAt: Instant; deletedAt: Instant };

export type PracticeRow = {
	id: string;
	name: string;
	signedUpAt: Instant;
	owners: { name: string; email: string }[];
	staffCount: number;
	stripeConnect: {
		connected: boolean;
		cardPayments: string;
		payouts: string;
		requirementsDue: string[];
		updatedAt: Instant | null;
	};
	creditsHeld: number;
	engagementsStarted: number;
	foundingGrant: { credits: number; givenBy: string | null; givenAt: Instant } | null;
	deletion: Deletion | null;
	source: string | null;
	openFeedback: number;
	forTesting: boolean;
};

export type PracticePage = { items: PracticeRow[]; nextCursor?: string; hasMore: boolean };

export type PracticeList = 'live' | 'deleted';

type Fetch = typeof fetch;

function owners(row: PracticeRow): { label: string; value: string } {
	const named = row.owners.map((owner) => `${owner.name}, ${owner.email}`);
	if (named.length === 0) return { label: 'Owner', value: 'No Owner' };
	return { label: named.length === 1 ? 'Owner' : 'Owners', value: named.join('; ') };
}

function stripeConnect({ stripeConnect: connect }: PracticeRow): string {
	if (!connect.connected) return 'Not connected';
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

function deletion({ deletion: d }: PracticeRow): string {
	if (!d) return 'Not asked for';
	switch (d.standing) {
		case 'deleted': {
			return `Deleted ${newYorkDay(d.deletedAt)}`;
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
	if (!row.stripeConnect.connected) needs.push({ label: 'Stripe not connected', variant: 'warning' });
	if (row.deletion) {
		needs.push({ label: 'Deletion asked for', variant: row.deletion.standing === 'finalize_overdue' ? 'error' : 'warning' });
	}
	if (row.openFeedback > 0) needs.push({ label: `${row.openFeedback} open Feedback`, variant: 'accent' });
	return needs;
}

export function practiceOwnerLine(row: PracticeRow): string {
	const [first, ...others] = row.owners;
	if (!first) return 'No Owner';
	return others.length === 0 ? first.name : `${first.name} and ${others.length} more`;
}

export function practiceFacts(row: PracticeRow): { label: string; value: string }[] {
	return [
		{ label: 'Signed up', value: newYorkDay(row.signedUpAt) },
		owners(row),
		{ label: 'Staff', value: String(row.staffCount) },
		{ label: 'Stripe Connect', value: stripeConnect(row) },
		{ label: 'Credits held', value: credits(row.creditsHeld) },
		{ label: 'Engagements started', value: String(row.engagementsStarted) },
		{ label: 'Founding grant', value: foundingGrant(row) },
		{ label: 'Deletion', value: deletion(row) },
		{ label: 'Source', value: row.source ?? 'Not recorded yet' },
		{ label: 'Open Feedback', value: String(row.openFeedback) }
	];
}

export async function readPractices(
	list: PracticeList,
	cursor: string | undefined,
	fetcher: Fetch = fetch
): Promise<Outcome<PracticePage>> {
	const path = list === 'deleted' ? '/api/practices/deleted' : '/api/practices';
	const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
	const response = await fetcher(path + query, { credentials: 'include' });
	if (response.ok) return { kind: 'ok', value: await response.json() };
	return refusal(response);
}
