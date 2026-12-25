/*
 * What is still open on a Client's care, for the End care question (#4756).
 * Ending care cancels, bills and refunds nothing (ADR-0015), so each line
 * names what stays, and links to where it is dealt with. Pure: every value is
 * something the page already reads. Money the reader may not see is not in
 * what the service sends, so it has no line here.
 */
import type { LinkRow } from '#lib/components/molecules/LinkRows.types.js';
import { hoursKindLabel, lengthWords, type EngagementHours } from '#lib/hours.js';
import { formatAmount, type ContractBilling, type OwedSummary } from '#lib/invoice.js';
import { FAILED_WORDS } from './sectionLines.js';

export interface StillOpenInput {
	visits: { isUnread: boolean; upcoming: readonly { scheduledAt?: string }[] };
	hours: { isUnread: boolean; value?: Pick<EngagementHours, 'balances' | 'money'> };
	invoices: { isUnread: boolean; billing?: ContractBilling; owed?: OwedSummary };
	/**
	The day of an instant, in the Practice's timezone.
	*/
	dayOf: (instant: string) => string;
}

function visitsWords({ visits, dayOf }: StillOpenInput): string | undefined {
	const booked = visits.upcoming.flatMap((visit) => visit.scheduledAt ?? []).toSorted((a, b) => Date.parse(a) - Date.parse(b));
	const next = booked[0];
	if (next === undefined) return undefined;
	return booked.length === 1 ? dayOf(next) : `${booked.length}, next ${dayOf(next)}`;
}

function hoursWords({ hours }: StillOpenInput): string | undefined {
	const left = (hours.value?.balances ?? []).filter((balance) => balance.leftMinutes > 0);
	if (left.length === 0) return undefined;
	const worth = hours.value?.money?.worthCents;
	return [
		...left.map(({ kind, leftMinutes }) => (kind === 'any' ? lengthWords(leftMinutes) : `${lengthWords(leftMinutes)} ${hoursKindLabel(kind).toLowerCase()}`)),
		...(worth === undefined ? [] : [`worth ${formatAmount(worth)}`])
	].join(', ');
}

const amountWords = (cents = 0): string | undefined => (cents > 0 ? formatAmount(cents) : undefined);

/**
The lines, in the order the Client's page holds their tabs. One with nothing in it is left out, and one that could not be read says so.
*/
export function stillOpenRows(input: StillOpenInput): LinkRow[] {
	const { visits, hours, invoices } = input;
	const lines: { label: string; href: string; value?: string }[] = [
		{ label: 'Visits booked', href: '#visits', value: visits.isUnread ? FAILED_WORDS : visitsWords(input) },
		{ label: 'Unused hours', href: '#hours', value: hours.isUnread ? FAILED_WORDS : hoursWords(input) },
		...(invoices.isUnread
			? [{ label: 'Invoices', href: '#invoices', value: FAILED_WORDS }]
			: [
					{ label: 'Not billed yet', href: '#invoices', value: amountWords(invoices.billing?.unbilledCents) },
					{ label: 'Invoices not paid', href: '#invoices', value: amountWords(invoices.owed?.owedCents) }
				])
	];
	return lines.flatMap(({ label, href, value }) => (value === undefined ? [] : [{ label, href, value }]));
}
