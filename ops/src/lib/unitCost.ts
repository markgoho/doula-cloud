import { postAct, refusal, stepUpRefusal, type Outcome, type StepUpOutcome } from './act.ts';
import type { FormError } from './authRefusal.ts';
import { money } from './money.ts';
import { readJson } from './readJson.js';

export const COST_VENDOR_FIELD = 'cost-vendor';
export const COST_KIND_FIELD = 'cost-kind';
export const COST_KIND_TARGET = `${COST_KIND_FIELD}-platform`;
export const COST_AMOUNT_FIELD = 'cost-amount';
export const COST_NOTE_FIELD = 'cost-note';

export type CostKind = 'platform' | 'overhead';
export type CostSource = 'measured' | 'estimated' | 'entered';

export type CostLine = {
	vendor: string;
	kind: CostKind;
	source: CostSource;
	amountCents: number | null;
	note: string;
	enteredBy: string | null;
	enteredAt: string | null;
	estimateCents?: number;
};

export type EnteredCostLine = CostLine & { month: string; amountCents: number };

export type PracticeCost = {
	id: string;
	name: string;
	forTesting: boolean;
	creditsSpent: number;
	eligibilityChecks: number;
	claimSubmissions: number;
	eras: number;
	emailsSent: number;
	marginalCents: number;
	marginalPerEngagementCents: number | null;
};

export type UnitCost = {
	month: string;
	months: string[];
	engagements: { creditsSpent: number; granted: number };
	revenueCents: number;
	lines: CostLine[];
	totals: { platformCents: number; overheadCents: number; platformComplete: boolean; marginalCents: number };
	perEngagement: {
		revenueCents: number | null;
		platformCents: number | null;
		overheadCents: number | null;
		marginalCents: number | null;
	};
	practices: PracticeCost[];
};

export type PracticeTotal = Pick<PracticeCost, 'eligibilityChecks' | 'claimSubmissions' | 'eras' | 'emailsSent'>;

export type CostLineAnswers = { month: string; vendor: string; kind: CostKind | undefined; amount: string; note: string };

const KIND_LABELS: Record<CostKind, string> = { platform: 'Platform', overhead: 'Overhead' };
const SOURCE_LABELS: Record<CostSource, string> = { measured: 'Measured', estimated: 'Estimated', entered: 'Entered' };

export const kindLabel = (kind: CostKind): string => KIND_LABELS[kind];

function listed(words: string[]): string {
	const last = words.pop();
	return words.length === 0 ? (last ?? '') : `${words.join(', ')} and ${last}`;
}

/**
 * How a figure made of several lines was come by: "Measured", "Measured and entered", or "Measured, estimated and entered".
 */
export function sourceLabel(sources: Iterable<CostSource>): string {
	const labels = [...new Set(sources)].map((source) => SOURCE_LABELS[source]);
	return listed(labels.map((label, index) => (index === 0 ? label : label.toLowerCase())));
}

/**
 * What a Platform total leaves out: "Without GCP", "Without GCP and Stripe", or nothing.
 */
export function withoutLabel(lines: CostLine[]): string {
	const missing = lines.filter((line) => line.kind === 'platform' && line.amountCents === null).map((line) => line.vendor);
	return missing.length === 0 ? '' : `Without ${listed(missing)}`;
}

/**
 * What the Practices not for testing add up to.
 */
export function practiceTotal(practices: PracticeCost[]): PracticeTotal {
	const total = { eligibilityChecks: 0, claimSubmissions: 0, eras: 0, emailsSent: 0 };
	for (const practice of practices) {
		if (practice.forTesting) continue;
		total.eligibilityChecks += practice.eligibilityChecks;
		total.claimSubmissions += practice.claimSubmissions;
			total.eras += practice.eras;
		total.emailsSent += practice.emailsSent;
	}
	return total;
}

export function engagements(count: number): string {
	return `${count} ${count === 1 ? 'Engagement' : 'Engagements'}`;
}

export const DASH = '—';

export function perEngagement(cents: number | null): string {
	return cents === null ? DASH : money(cents);
}

export async function readUnitCost(month: string | undefined, fetcher: typeof fetch = fetch): Promise<Outcome<UnitCost>> {
	const query = month ? `?month=${encodeURIComponent(month)}` : '';
	const response = await fetcher(`/api/costs/unit${query}`, { credentials: 'include' });
	if (response.ok) return { kind: 'ok', value: await readJson(response) };
	return refusal(response);
}

const AMOUNT = /^\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/;

/**
 * Dollars as typed to whole cents, or undefined when it is not an amount.
 */
export function amountCents(input: string): number | undefined {
	const match = AMOUNT.exec(input.trim());
	if (!match) return undefined;
	const dollars = Number(match.at(1)?.replaceAll(',', ''));
	const cents = Number((match.at(2) ?? '').padEnd(2, '0'));
	return dollars * 100 + cents;
}

export function costLineErrors(answers: CostLineAnswers): FormError[] {
	const errors: FormError[] = [];
	const vendor = answers.vendor.trim();
	if (vendor === '') errors.push({ message: 'Enter the vendor', targetId: COST_VENDOR_FIELD });
	else if (vendor.length > 80) errors.push({ message: 'Enter a vendor of 80 characters or fewer', targetId: COST_VENDOR_FIELD });
	if (answers.kind === undefined) errors.push({ message: 'Select Platform or Overhead', targetId: COST_KIND_TARGET });
	if (answers.amount.trim() === '') errors.push({ message: 'Enter the amount', targetId: COST_AMOUNT_FIELD });
	else if (amountCents(answers.amount) === undefined) {
		errors.push({ message: 'Enter the amount in dollars, like 1,234.56', targetId: COST_AMOUNT_FIELD });
	}
	if (answers.note.length > 500) errors.push({ message: 'Enter a note of 500 characters or fewer', targetId: COST_NOTE_FIELD });
	return errors;
}

export async function sendCostLine(
	answers: CostLineAnswers,
	key: string,
	fetcher: typeof fetch = fetch
): Promise<StepUpOutcome<EnteredCostLine>> {
	const response = await postAct(
		'/api/costs/lines',
		key,
		{ month: answers.month, vendor: answers.vendor, kind: answers.kind, amountCents: amountCents(answers.amount), note: answers.note },
		fetcher
	);
	if (response.ok) return { kind: 'ok', value: await readJson(response) };
	return stepUpRefusal(response, {
		vendor: COST_VENDOR_FIELD,
		kind: COST_KIND_TARGET,
		amountCents: COST_AMOUNT_FIELD,
		note: COST_NOTE_FIELD
	});
}
