import { apiErrorMessage } from './apiErrorMessage.js';
import type { Fetcher } from './fetcher.js';
import { readJson } from './readJson.js';

/** What claims billing asks of an Owner or Admin (#3471), derived by the BFF
 * on every read. */
export interface BillingNeeds {
	tasks: { id: string; payerName: string; assignedTo: string }[];
	rejections: { id: string; payerName: string; transactionType: string; note: string }[];
	dates: BillingDate[];
}

export interface BillingDate {
	kind: 'certification_statement' | 'revalidation';
	staffId: string;
	doulaName: string;
	payerName: string;
	dueOn: string;
	daysLeft: number;
}

export async function loadBillingNeeds(fetcher: Fetcher, practiceId: string): Promise<BillingNeeds> {
	const response = await fetcher(`/api/practices/${practiceId}/billing-needs-you`);
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readJson(response);
}

/** Drawn only when something needs her; a failed read still draws, so the
 * failure is said rather than hidden. */
export function isBillingNeedsShown(needs: BillingNeeds | 'unavailable' | undefined): needs is BillingNeeds | 'unavailable' {
	if (needs === undefined) return false;
	if (needs === 'unavailable') return true;
	return needs.tasks.length + needs.rejections.length + needs.dates.length > 0;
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
	const what =
		date.kind === 'certification_statement'
			? 'Certification Statement renewal'
			: `${date.payerName} revalidation`;
	return `${date.doulaName}: ${what} ${when(date)}`;
}
