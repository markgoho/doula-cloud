import { apiErrorMessage } from './apiErrorMessage.js';
import type { Fetcher } from './fetcher.js';
import { readRoute, routeRequest } from './bffRoute.js';
import { chargeCode, chargeUnit } from './claimCharges.js';
import type { BillingneedsDueDate, BillingneedsResponse } from './bff.generated.js';

/** What claims billing asks of an Owner or Admin (#3471), derived by the BFF
 * on every read. */
export type BillingNeeds = BillingneedsResponse;

export type BillingDate = BillingneedsDueDate;

const READ = 'GET /api/practices/{practiceId}/billing-needs-you' as const;

export async function loadBillingNeeds(fetcher: Fetcher, practiceId: string): Promise<BillingNeeds> {
	const response = await fetcher(...routeRequest(READ, { practiceId }));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readRoute(READ, response);
}

/** Drawn only when something needs her; a failed read still draws, so the
 * failure is said rather than hidden. */
export function isBillingNeedsShown(needs: BillingNeeds | 'unavailable' | undefined): needs is BillingNeeds | 'unavailable' {
	if (needs === undefined) return false;
	if (needs === 'unavailable') return true;
	return needs.tasks.length + needs.rejections.length + needs.dates.length + needs.checks.length + needs.charges.length > 0;
}

const TRANSACTIONS: Record<string, string> = {
	eligibility: 'eligibility checks',
	claim_status: 'claim status',
	claims: 'claims',
	remittance: 'payments'
};

export function taskLine(task: BillingNeeds['tasks'][number]): string {
	const who = task.assignedTo ? `waiting on ${task.assignedTo}` : 'nobody has it yet';
	return `${task.payerName} enrollment task, ${who}`;
}

export function rejectionLine(rejection: BillingNeeds['rejections'][number]): string {
	const what = TRANSACTIONS[rejection.transactionType] ?? rejection.transactionType;
	return `${rejection.payerName} turned down enrolling for ${what}`;
}

function when(date: BillingDate): string {
	if (date.daysLeft < 0) return `was due ${date.dueOn}`;
	if (date.daysLeft === 0) return 'is due today';
	return `is due ${date.dueOn}, in ${date.daysLeft} ${date.daysLeft === 1 ? 'day' : 'days'}`;
}

export function dateLine(date: BillingDate): string {
	const what = date.kind === 'revalidation' ? `${date.payerName} revalidation` : 'Certification Statement renewal';
	return `${what} ${when(date)}`;
}

export function dateName(date: BillingDate): string {
	return date.kind === 'group_certification_statement' ? 'Your group' : date.doulaName;
}

export function checkLine(check: BillingNeeds['checks'][number]): string {
	return `Eligibility check, ${check.payerName}`;
}

type MissingCharge = BillingNeeds['charges'][number];

export function chargeName(charge: MissingCharge): string {
	return `${chargeCode(charge)} ${chargeUnit(charge)}`;
}

export function chargeLine(charge: MissingCharge): string {
	return `No charge set, ${charge.draftClaims} draft ${charge.draftClaims === 1 ? 'Claim' : 'Claims'}`;
}
