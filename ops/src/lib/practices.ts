import { resolve } from '$app/paths';
import { answer, type Outcome } from './act.ts';
import type { PracticeDeletion, PracticePage, PracticeRow } from './bff.generated.ts';
import { cursorQuery, routeRequest } from './bffRoute.ts';
import { newYorkDay } from './dates.ts';
import type { FactGroup, GroupedFact } from './factGroup.ts';
import { credits } from './foundingGrant.ts';
import { SHOW } from './listAddress.ts';

export type { PracticePage, PracticeRow } from './bff.generated.ts';

export type PracticeList = 'live' | 'deleted';

type Fetch = typeof fetch;

function words(value: string): string {
	return value.charAt(0).toUpperCase() + value.slice(1).replaceAll('_', ' ');
}

function ownerRows({ owners }: PracticeRow): GroupedFact[] {
	const [first, ...others] = owners;
	if (!first) return [{ label: 'Name', value: 'No Owner' }];
	if (others.length > 0) return owners.map((owner) => ({ label: owner.name, value: owner.email }));
	return [
		{ label: 'Name', value: first.name },
		{ label: 'Email', value: first.email }
	];
}

function stripeRows({ stripeConnect: connect }: PracticeRow): GroupedFact[] {
	if (!connect.connected) return [{ label: 'Card payments', value: 'Not connected' }];
	return [
		{ label: 'Card payments', value: words(connect.cardPayments) },
		{ label: 'Payouts', value: words(connect.payouts) },
		...(connect.requirementsDue.length > 0 ? [{ label: 'Still due', value: connect.requirementsDue.join(', ') }] : []),
		...(connect.updatedAt ? [{ label: 'Updated', value: newYorkDay(connect.updatedAt) }] : [])
	];
}

function foundingGrant({ foundingGrant: grant }: PracticeRow): string {
	if (!grant) return 'Not given';
	if (!grant.givenBy) return `${credits(grant.credits)}, given on ${newYorkDay(grant.givenAt)}, before ops recorded who gave it`;
	return `${credits(grant.credits)}, given by ${grant.givenBy} on ${newYorkDay(grant.givenAt)}`;
}

// Where a Deletion stands, as a row in the list says it.
function deletionStanding(d: PracticeDeletion): string {
	switch (d.standing) {
		case 'deleted': {
			return d.deletedAt ? `Deleted ${newYorkDay(d.deletedAt)}` : 'Deleted';
		}
		case 'finalize_overdue': {
			return `Overdue: was due to finalize ${newYorkDay(d.finalizesAt)}`;
		}
		case 'pending_deletion': {
			return `Finalizes ${newYorkDay(d.finalizesAt)}`;
		}
	}
}

// A Practice's name, with the mark every ops list gives one made for testing.
export function practiceLabel(practice: { name: string; forTesting: boolean }): string {
	return practice.forTesting ? `${practice.name} (for testing)` : practice.name;
}

export type PracticeBadge = { label: string; variant: 'warning' | 'error' | 'accent' };

/**
A Deletion asked for and not yet done, red once it is past its date.
*/
export function deletionBadge({ deletion }: PracticeRow): PracticeBadge | undefined {
	if (!deletion || deletion.standing === 'deleted') return undefined;
	return { label: 'Deletion asked for', variant: deletion.standing === 'finalize_overdue' ? 'error' : 'warning' };
}

export function openFeedbackLabel(row: PracticeRow): string | undefined {
	return row.openFeedback > 0 ? `${row.openFeedback} open Feedback` : undefined;
}

/**
The most urgent thing that asks the operator to look, if any.
*/
export function practiceBadge(row: PracticeRow): PracticeBadge | undefined {
	const feedback = openFeedbackLabel(row);
	return deletionBadge(row) ?? (feedback ? { label: feedback, variant: 'accent' } : undefined);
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

/**
What a row says under the name.
*/
export function practiceRowFacts(row: PracticeRow): string[] {
	return [
		practiceOwnerLine(row),
		staffLabel(row.staffCount),
		row.deletion ? deletionStanding(row.deletion) : credits(row.creditsHeld),
		...(row.forTesting ? ['For testing'] : [])
	];
}

/**
When a Deletion was asked for and where it stands, on a Practice's page.
*/
export function deletionDates({ deletion }: PracticeRow): string[] {
	if (!deletion) return [];
	const standing = deletionStanding(deletion);
	return deletion.standing === 'deleted' ? [standing] : [`Asked for ${newYorkDay(deletion.requestedAt)}`, standing];
}

/**
A Practice's facts, by what each is about.
*/
export function practiceGroups(row: PracticeRow): FactGroup[] {
	return [
		{
			heading: row.owners.length > 1 ? 'Owners' : 'Owner',
			rows: [...ownerRows(row), { label: 'Staff', value: String(row.staffCount) }]
		},
		{
			heading: 'Credits',
			rows: [
				{ label: 'Held', value: String(row.creditsHeld) },
				{ label: 'Engagements started', value: String(row.engagementsStarted) },
				{ label: 'Founding grant', value: foundingGrant(row) }
			]
		},
		{ heading: 'Stripe', rows: stripeRows(row) },
		{
			heading: 'Signup',
			rows: [{ label: 'Signed up', value: newYorkDay(row.signedUpAt) }, ...(row.source ? [{ label: 'Source', value: row.source }] : [])]
		}
	];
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

/**
The list an address asks for. One with none, or with none we know, is the live one.
*/
export function practiceListOf(address: { searchParams: Pick<URLSearchParams, 'get'> }): PracticeListKind {
	const shown = address.searchParams.get(SHOW);
	return shown === 'dormant' || shown === 'deleted' ? shown : 'live';
}

export function practicesHref(kind: PracticeListKind) {
	const list = resolve('/practices/(browse)');
	return kind === 'live' ? list : (`${list}?${SHOW}=${kind}` as const);
}

export function practiceHref(practiceId: string) {
	return resolve('/practices/(browse)/[practiceId]', { practiceId });
}
